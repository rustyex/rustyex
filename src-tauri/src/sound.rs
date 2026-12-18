//! Notification sounds.
//!
//! The system notification sound list is limited to the sounds of the app bundle. rustyex plays the
//! chosen sound itself and posts the notification without a sound. A sound is either a file of the
//! macOS system sound folder or a short tone that rustyex makes in memory. Playing runs on macOS only.

// Other systems build the sounds but cannot play them.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use rustyex_core::attention::Sound;
use serde::Serialize;
use std::path::{Path, PathBuf};

const SYSTEM_DIR: &str = "/System/Library/Sounds";
const RATE: u32 = 22_050;

/// A sound that rustyex makes itself.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Builtin {
    pub id: &'static str,
    pub label: &'static str,
}

pub const BUILTINS: &[Builtin] = &[
    Builtin { id: "chime", label: "Chime" },
    Builtin { id: "pop", label: "Pop" },
    Builtin { id: "knock", label: "Knock" },
    Builtin { id: "sparkle", label: "Sparkle" },
];

/// One note with a quick attack and an exponential fade.
fn note(freq: f32, ms: u32, volume: f32) -> Vec<i16> {
    let n = (RATE as u64 * u64::from(ms) / 1000) as usize;
    (0..n)
        .map(|i| {
            let t = i as f32 / RATE as f32;
            let attack = (i as f32 / 120.0).min(1.0);
            let fade = (-5.0 * i as f32 / n as f32).exp();
            let wave = (2.0 * std::f32::consts::PI * freq * t).sin();
            (wave * attack * fade * volume * f32::from(i16::MAX)) as i16
        })
        .collect()
}

fn silence(ms: u32) -> Vec<i16> {
    vec![0; (RATE as u64 * u64::from(ms) / 1000) as usize]
}

/// The samples of a built in sound.
fn samples(id: &str) -> Option<Vec<i16>> {
    let parts: Vec<Vec<i16>> = match id {
        "chime" => vec![note(880.0, 160, 0.5), note(1318.5, 380, 0.45)],
        "pop" => vec![note(520.0, 90, 0.6)],
        "knock" => vec![note(180.0, 70, 0.7), silence(70), note(180.0, 70, 0.7)],
        "sparkle" => vec![note(1568.0, 90, 0.35), note(1976.0, 90, 0.35), note(2349.0, 220, 0.3)],
        _ => return None,
    };
    Some(parts.concat())
}

/// A mono 16 bit WAV file of a built in sound. None for an unknown id.
pub fn wav(id: &str) -> Option<Vec<u8>> {
    let data = samples(id)?;
    let bytes = (data.len() * 2) as u32;
    let mut out = Vec::with_capacity(44 + bytes as usize);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + bytes).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&RATE.to_le_bytes());
    out.extend_from_slice(&(RATE * 2).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&bytes.to_le_bytes());
    for s in data {
        out.extend_from_slice(&s.to_le_bytes());
    }
    Some(out)
}

/// The names of the sounds in a folder, without the extension and sorted.
pub fn list_in(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            (p.extension()?.to_str()? == "aiff").then(|| p.file_stem()?.to_str().map(str::to_owned))?
        })
        .collect();
    names.sort();
    names
}

/// The sounds in the system sound folder. Empty on systems without it.
pub fn system_sounds() -> Vec<String> {
    list_in(Path::new(SYSTEM_DIR))
}

/// The file of a system sound, when it exists in the system folder.
fn system_file(name: &str) -> Option<PathBuf> {
    let path = Path::new(SYSTEM_DIR).join(format!("{name}.aiff"));
    path.is_file().then_some(path)
}

/// The file of a built in sound. Writes it to the temp folder on first use.
fn builtin_file(id: &str) -> Option<PathBuf> {
    let dir = std::env::temp_dir().join("rustyex-sounds");
    let path = dir.join(format!("{id}.wav"));
    if !path.is_file() {
        std::fs::create_dir_all(&dir).ok()?;
        std::fs::write(&path, wav(id)?).ok()?;
    }
    Some(path)
}

/// The file that plays for a sound. None for the default sound, for silence and for a missing file.
pub fn file_for(sound: &Sound) -> Option<PathBuf> {
    match sound {
        Sound::System(name) => system_file(name),
        Sound::Builtin(id) => builtin_file(id),
        Sound::Default | Sound::Silent => None,
    }
}

/// True when the notification should carry the sound of the system. A sound that rustyex plays
/// itself, or silence, needs a silent notification.
pub fn use_system_default(sound: &Sound) -> bool {
    match sound {
        Sound::Default => true,
        Sound::Silent => false,
        other => file_for(other).is_none(),
    }
}

/// Plays a sound in the background. Returns false when nothing plays.
pub fn play(sound: &Sound) -> bool {
    let Some(path) = file_for(sound) else {
        return false;
    };
    play_file(&path)
}

#[cfg(target_os = "macos")]
fn play_file(path: &Path) -> bool {
    match std::process::Command::new("afplay").arg(path).spawn() {
        Ok(mut child) => {
            // Wait on a thread, so the finished process does not stay as a zombie.
            std::thread::spawn(move || {
                let _ = child.wait();
            });
            true
        }
        Err(e) => {
            tracing::warn!("could not play the sound: {e}");
            false
        }
    }
}

#[cfg(not(target_os = "macos"))]
fn play_file(_path: &Path) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_builtin_makes_a_valid_wav() {
        for b in BUILTINS {
            let w = wav(b.id).unwrap();
            assert_eq!(&w[0..4], b"RIFF");
            assert_eq!(&w[8..16], b"WAVEfmt ");
            let data_len = u32::from_le_bytes(w[40..44].try_into().unwrap()) as usize;
            assert_eq!(w.len(), 44 + data_len);
            assert!(data_len > 1000 && data_len < 100_000);
            assert!(w[44..].chunks(2).any(|c| c != [0, 0]));
        }
    }

    #[test]
    fn unknown_builtin_has_no_wav() {
        assert!(wav("nope").is_none());
        assert!(file_for(&Sound::Builtin("nope".into())).is_none());
    }

    #[test]
    fn default_and_silent_have_no_file() {
        assert!(file_for(&Sound::Default).is_none());
        assert!(file_for(&Sound::Silent).is_none());
        assert!(use_system_default(&Sound::Default));
        assert!(!use_system_default(&Sound::Silent));
    }

    #[test]
    fn missing_system_sound_falls_back_to_the_default() {
        let s = Sound::System("NoSuchSoundXyz".into());
        assert!(file_for(&s).is_none());
        assert!(use_system_default(&s));
    }

    #[test]
    fn folder_listing_keeps_only_aiff_names_sorted() {
        let dir = std::env::temp_dir().join(format!("rustyex-sound-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for f in ["Pop.aiff", "Glass.aiff", "notes.txt"] {
            std::fs::write(dir.join(f), b"x").unwrap();
        }
        assert_eq!(list_in(&dir), vec!["Glass".to_string(), "Pop".to_string()]);
        let _ = std::fs::remove_dir_all(&dir);
        assert!(list_in(&dir).is_empty());
    }
}
