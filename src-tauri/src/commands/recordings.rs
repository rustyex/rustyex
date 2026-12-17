//! Recording commands: list, play and download. T3.3 owns this file.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use chrono::{DateTime, Utc};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;
use webex_api::Recording;

/// One row of the Recordings tab. Mirrors `src/lib/types/recordings.ts`.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecordingView {
    pub id: String,
    pub title: String,
    /// ISO time of the recording, empty when Webex sends none.
    pub created: String,
    pub duration_seconds: Option<u64>,
    pub size_bytes: Option<u64>,
    pub format: Option<String>,
    pub has_playback: bool,
}

fn view(r: Recording) -> RecordingView {
    let created = r
        .time_recorded
        .or(r.create_time)
        .map(|t| t.to_rfc3339())
        .unwrap_or_default();
    RecordingView {
        id: r.id,
        title: if r.topic.trim().is_empty() {
            "Untitled recording".to_string()
        } else {
            r.topic
        },
        created,
        duration_seconds: r.duration_seconds,
        size_bytes: r.size_bytes,
        format: r.format,
        has_playback: r.playback_url.as_deref().is_some_and(|u| !u.is_empty()),
    }
}

fn parse_time(text: &str, what: &str) -> CmdResult<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(text)
        .map(|t| t.with_timezone(&Utc))
        .map_err(|e| format!("invalid {what} time: {e}"))
}

/// Recordings between two ISO times, newest first.
#[tauri::command]
pub async fn recordings(
    state: State<'_, AppState>,
    from: String,
    to: String,
) -> CmdResult<Vec<RecordingView>> {
    let engine = engine(&state).await?;
    let list = engine
        .client
        .list_recordings(parse_time(&from, "from")?, parse_time(&to, "to")?)
        .await
        .map_err(err)?;
    let mut views: Vec<RecordingView> = list.into_iter().map(view).collect();
    views.sort_by(|a, b| b.created.cmp(&a.created));
    Ok(views)
}

/// Opens the stream page of a recording in the browser. It reads the detail first to get a current link.
#[tauri::command]
pub async fn recording_play(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> CmdResult<()> {
    let engine = engine(&state).await?;
    let rec = engine.client.get_recording(&id).await.map_err(err)?;
    let url = rec
        .playback_url
        .filter(|u| u.to_ascii_lowercase().starts_with("https://"))
        .ok_or("this recording has no playback link")?;
    app.opener().open_url(url, None::<&str>).map_err(err)
}

/// Downloads a recording into the Downloads folder and returns the saved path.
/// The download link expires, so the command reads the detail again each time.
#[tauri::command]
pub async fn recording_download(state: State<'_, AppState>, id: String) -> CmdResult<String> {
    let engine = engine(&state).await?;
    let dir = dirs::download_dir().ok_or("no Downloads folder on this system")?;
    let rec = engine.client.get_recording(&id).await.map_err(err)?;
    let link = rec
        .temporary_direct_download_links
        .and_then(|l| l.recording_download_link.or(l.audio_download_link))
        .ok_or("Webex gave no download link for this recording")?;
    let name = file_name(&rec.topic, rec.format.as_deref(), &id);
    let path = unique_path(&dir, &name).map_err(err)?;
    if let Err(e) = engine.client.download_recording_link(&link, &path).await {
        let _ = std::fs::remove_file(&path);
        return Err(err(e));
    }
    Ok(path.to_string_lossy().into_owned())
}

/// Builds a safe file name from the topic and the format.
fn file_name(topic: &str, format: Option<&str>, id: &str) -> String {
    let cleaned: String = topic
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '/' | '\\' | ':'))
        .collect();
    let cleaned = cleaned.trim().trim_start_matches('.');
    let stem: String = if cleaned.is_empty() {
        format!("recording-{}", id.chars().take(8).collect::<String>())
    } else {
        cleaned.chars().take(100).collect()
    };
    let ext = match format.map(str::to_ascii_lowercase).as_deref() {
        Some("mp3") => "mp3",
        _ => "mp4",
    };
    format!("{stem}.{ext}")
}

/// Creates an empty file with a free name in `dir`. A taken name gets " (1)", " (2)" before the extension.
fn unique_path(dir: &Path, name: &str) -> std::io::Result<PathBuf> {
    std::fs::create_dir_all(dir)?;
    let (stem, ext) = match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    };
    for n in 0..10_000 {
        let candidate = if n == 0 {
            name.to_string()
        } else {
            format!("{stem} ({n}){ext}")
        };
        let path = dir.join(candidate);
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
        {
            Ok(_) => return Ok(path),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(std::io::Error::other("too many files with the same name"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_name_is_safe() {
        assert_eq!(
            file_name("Team/Sync: Q4", Some("MP4"), "abcdef123"),
            "TeamSync Q4.mp4"
        );
        assert_eq!(
            file_name("  ", Some("mp3"), "abcdef123456"),
            "recording-abcdef12.mp3"
        );
        assert_eq!(file_name("..hidden", None, "x"), "hidden.mp4");
    }

    #[test]
    fn view_defaults() {
        let v = view(Recording {
            id: "r".into(),
            ..Default::default()
        });
        assert_eq!(v.title, "Untitled recording");
        assert!(!v.has_playback);
    }
}
