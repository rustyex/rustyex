//! Notification sound commands. The sound picker lists and previews sounds with them.

use super::CmdResult;
use crate::sound::{self, Builtin};
use rustyex_core::attention::Sound;
use serde::Serialize;

/// The sounds that the picker offers.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundOptions {
    /// Names of the macOS system sounds. Empty on other systems.
    pub system: Vec<String>,
    /// Sounds that rustyex makes itself.
    pub builtin: Vec<Builtin>,
    /// True when this system plays the chosen sounds.
    pub can_play: bool,
}

/// Lists the system sounds and the built in sounds.
#[tauri::command]
pub fn sound_options() -> SoundOptions {
    SoundOptions {
        system: sound::system_sounds(),
        builtin: sound::BUILTINS.to_vec(),
        can_play: cfg!(target_os = "macos"),
    }
}

/// Plays a sound once. The text has the form of the setting, for example "system:Glass".
#[tauri::command]
pub fn preview_sound(sound: String) -> CmdResult<()> {
    if sound::play(&Sound::parse(&sound)) {
        Ok(())
    } else {
        Err("This sound cannot play here.".into())
    }
}
