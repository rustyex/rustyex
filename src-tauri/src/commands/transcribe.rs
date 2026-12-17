//! Local meeting transcription: model, session and saved transcripts.
//! Audio and text stay on this computer. Only "share" sends a saved transcript to a space.
//! Privacy rule: never log transcript text or audio. Log only counts and timings.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use base64::Engine as _;
use chrono::{DateTime, FixedOffset, Local};
use rustyex_transcribe::{
    Engine as SpeechEngine, Line, ModelManager, ModelSpec, ModelStatus, ParakeetEngine,
    SegmenterConfig, Session, SessionEvent, Source, markdown,
};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;
use webex_api::Attachment;

/// The Tauri event that carries [`TranscribeEvent`].
const EVENT: &str = "transcribe-event";

/// State of this area. Registered with `.manage()` in lib.rs.
#[derive(Default)]
pub struct TranscribeState {
    active: Mutex<Option<Active>>,
    downloading: AtomicBool,
    cancel: AtomicBool,
}

struct Active {
    id: String,
    session: Session,
    title: String,
    room_id: Option<String>,
    started: DateTime<FixedOffset>,
}

/// Events to the UI. Mirrors `TranscribeEvent` in src/lib/types/transcribe.ts.
#[derive(Debug, Clone, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum TranscribeEvent {
    Progress { downloaded: u64, total: u64 },
    Ready { session_id: String },
    Line { session_id: String, line: Line },
    Error { session_id: String, message: String },
}

/// A saved transcript. Mirrors `TranscriptInfo` in src/lib/types/transcribe.ts.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TranscriptInfo {
    /// File name with ".md". Commands take this name.
    pub name: String,
    pub title: String,
    /// ISO time of the start.
    pub started: String,
    pub room_id: Option<String>,
    pub lines: usize,
    pub duration_seconds: f64,
    pub size_bytes: u64,
    pub path: String,
}

/// Sidecar file next to each transcript with the facts the list needs.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Meta {
    title: String,
    started: String,
    room_id: Option<String>,
    lines: usize,
    duration_seconds: f64,
}

fn data_dir(app: &AppHandle) -> CmdResult<PathBuf> {
    app.path().app_data_dir().map_err(err)
}

fn manager(app: &AppHandle) -> CmdResult<ModelManager> {
    Ok(ModelManager::new(
        data_dir(app)?.join("models"),
        ModelSpec::parakeet_v3_int8(),
    ))
}

pub(crate) fn transcripts_dir(app: &AppHandle) -> CmdResult<PathBuf> {
    Ok(data_dir(app)?.join("transcripts"))
}

/// Status of the speech model on disk.
#[tauri::command]
pub fn transcribe_model_status(app: AppHandle) -> CmdResult<ModelStatus> {
    Ok(manager(&app)?.status())
}

/// Downloads the speech model. Progress comes as "transcribe-event" of kind "progress".
#[tauri::command]
pub async fn transcribe_model_download(
    app: AppHandle,
    state: State<'_, TranscribeState>,
) -> CmdResult<ModelStatus> {
    if state.downloading.swap(true, Ordering::SeqCst) {
        return Err("the model download is already running".into());
    }
    state.cancel.store(false, Ordering::SeqCst);
    let res = async {
        let m = manager(&app)?;
        let client = reqwest::Client::builder()
            .user_agent("rustyex")
            .build()
            .map_err(err)?;
        m.download(&client, &state.cancel, |p| {
            let _ = app.emit(
                EVENT,
                TranscribeEvent::Progress {
                    downloaded: p.downloaded,
                    total: p.total,
                },
            );
        })
        .await
        .map_err(err)?;
        Ok(m.status())
    }
    .await;
    state.downloading.store(false, Ordering::SeqCst);
    res
}

/// Stops a running model download. Complete files stay on disk.
#[tauri::command]
pub fn transcribe_model_cancel(state: State<'_, TranscribeState>) {
    state.cancel.store(true, Ordering::SeqCst);
}

/// Starts a session and returns its id. The model loads in the background.
/// A "ready" event follows, or an "error" event when the load fails.
#[tauri::command]
pub fn transcribe_start(
    app: AppHandle,
    state: State<'_, TranscribeState>,
    title: String,
    room_id: Option<String>,
) -> CmdResult<String> {
    let mut active = state.active.lock().map_err(err)?;
    if active.is_some() {
        return Err("a transcription is already running".into());
    }
    let m = manager(&app)?;
    if !m.status().present {
        return Err("the speech model is not downloaded".into());
    }
    let dir = m.dir();
    let started = Local::now().fixed_offset();
    let id = format!("t{}", started.timestamp_millis());
    let sid = id.clone();
    let session = Session::start(
        SegmenterConfig::default(),
        move || Ok(Box::new(ParakeetEngine::load(&dir)?) as Box<dyn SpeechEngine>),
        move |ev| {
            let session_id = sid.clone();
            let payload = match ev {
                SessionEvent::Ready => TranscribeEvent::Ready { session_id },
                SessionEvent::Line(line) => TranscribeEvent::Line { session_id, line },
                SessionEvent::Error(message) => TranscribeEvent::Error {
                    session_id,
                    message,
                },
            };
            let _ = app.emit(EVENT, payload);
        },
    );
    tracing::info!("transcribe: session started");
    *active = Some(Active {
        id: id.clone(),
        session,
        title,
        room_id,
        started,
    });
    Ok(id)
}

/// Adds about 200 ms of 16 kHz mono s16le PCM, as base64.
#[tauri::command]
pub fn transcribe_push(
    state: State<'_, TranscribeState>,
    session_id: String,
    source: Source,
    speaker: String,
    pcm_base64: String,
) -> CmdResult<()> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(pcm_base64.trim())
        .map_err(err)?;
    let pcm = rustyex_transcribe::pcm_from_le_bytes(&bytes);
    let active = state.active.lock().map_err(err)?;
    match active.as_ref() {
        Some(a) if a.id == session_id => {
            a.session.push(source, &speaker, pcm);
            Ok(())
        }
        _ => Err("no transcription with this id is running".into()),
    }
}

/// Stops the session and saves the transcript. Returns None when nothing was said.
#[tauri::command]
pub async fn transcribe_stop(
    app: AppHandle,
    state: State<'_, TranscribeState>,
    session_id: String,
) -> CmdResult<Option<TranscriptInfo>> {
    let a = {
        let mut active = state.active.lock().map_err(err)?;
        match active.as_ref() {
            Some(a) if a.id == session_id => active.take(),
            _ => None,
        }
    }
    .ok_or("no transcription with this id is running")?;
    let duration_seconds = a.session.elapsed().as_secs_f64();
    let session = a.session;
    let lines = tauri::async_runtime::spawn_blocking(move || session.finish())
        .await
        .map_err(err)?;
    tracing::info!("transcribe: session stopped with {} lines", lines.len());
    if lines.is_empty() {
        return Ok(None);
    }
    let meta = Meta {
        title: a.title,
        started: a.started.to_rfc3339(),
        room_id: a.room_id,
        lines: lines.len(),
        duration_seconds,
    };
    save(&transcripts_dir(&app)?, a.started, &meta, &lines).map(Some)
}

/// Writes the Markdown file and its sidecar. A taken name gets " (1)", " (2)".
fn save(
    dir: &Path,
    started: DateTime<FixedOffset>,
    meta: &Meta,
    lines: &[Line],
) -> CmdResult<TranscriptInfo> {
    std::fs::create_dir_all(dir).map_err(err)?;
    let stem = markdown::file_stem(&meta.title, started);
    let text = markdown::render(&meta.title, started, lines);
    for n in 0..1000 {
        let name = if n == 0 {
            format!("{stem}.md")
        } else {
            format!("{stem} ({n}).md")
        };
        let path = dir.join(&name);
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
        {
            Ok(mut f) => {
                use std::io::Write;
                f.write_all(text.as_bytes()).map_err(err)?;
                let json = serde_json::to_vec_pretty(meta).map_err(err)?;
                std::fs::write(sidecar(&path), json).map_err(err)?;
                return info(&path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(err(e)),
        }
    }
    Err("too many transcripts with the same name".into())
}

fn sidecar(md: &Path) -> PathBuf {
    md.with_extension("json")
}

pub(crate) fn info(path: &Path) -> CmdResult<TranscriptInfo> {
    let size_bytes = std::fs::metadata(path).map_err(err)?.len();
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let meta: Option<Meta> = std::fs::read(sidecar(path))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok());
    let meta = meta.unwrap_or_else(|| {
        let started = std::fs::metadata(path)
            .and_then(|m| m.modified())
            .map(|t| DateTime::<Local>::from(t).to_rfc3339())
            .unwrap_or_default();
        Meta {
            title: name.trim_end_matches(".md").to_string(),
            started,
            room_id: None,
            lines: 0,
            duration_seconds: 0.0,
        }
    });
    Ok(TranscriptInfo {
        name,
        title: meta.title,
        started: meta.started,
        room_id: meta.room_id,
        lines: meta.lines,
        duration_seconds: meta.duration_seconds,
        size_bytes,
        path: path.to_string_lossy().into_owned(),
    })
}

/// Saved transcripts, newest first.
#[tauri::command]
pub fn transcripts(app: AppHandle) -> CmdResult<Vec<TranscriptInfo>> {
    list(&transcripts_dir(&app)?)
}

fn list(dir: &Path) -> CmdResult<Vec<TranscriptInfo>> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Ok(Vec::new());
    };
    let mut out: Vec<TranscriptInfo> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "md"))
        .filter(|p| {
            !p.file_name()
                .is_some_and(|n| super::llm::is_summary_name(&n.to_string_lossy()))
        })
        .filter_map(|p| info(&p).ok())
        .collect();
    out.sort_by(|a, b| b.started.cmp(&a.started));
    Ok(out)
}

/// Resolves a bare transcript file name. Rejects paths and other files.
pub(crate) fn resolve(dir: &Path, name: &str) -> CmdResult<PathBuf> {
    let bad = name.is_empty()
        || name.starts_with('.')
        || name.contains(['/', '\\', '\0'])
        || !name.ends_with(".md");
    if bad {
        return Err("invalid transcript name".into());
    }
    let path = dir.join(name);
    if !path.is_file() {
        return Err("the transcript does not exist".into());
    }
    Ok(path)
}

/// The Markdown text of a saved transcript.
#[tauri::command]
pub fn transcript_read(app: AppHandle, name: String) -> CmdResult<String> {
    std::fs::read_to_string(resolve(&transcripts_dir(&app)?, &name)?).map_err(err)
}

/// Shows a saved transcript in Finder.
#[tauri::command]
pub fn transcript_reveal(app: AppHandle, name: String) -> CmdResult<()> {
    let path = resolve(&transcripts_dir(&app)?, &name)?;
    app.opener().reveal_item_in_dir(path).map_err(err)
}

/// Uploads a saved transcript as a file message with a short text.
/// `room_id` defaults to the space saved with the transcript.
#[tauri::command]
pub async fn transcript_share(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    room_id: Option<String>,
) -> CmdResult<()> {
    let path = resolve(&transcripts_dir(&app)?, &name)?;
    let i = info(&path)?;
    let room = room_id
        .or(i.room_id.clone())
        .ok_or("this transcript has no space. Choose a space to share it to")?;
    let bytes = std::fs::read(&path).map_err(err)?;
    let attachment = Attachment {
        file_name: name,
        mime_type: "text/markdown".into(),
        bytes,
    };
    engine(&state)
        .await?
        .send_file(&room, None, &share_text(&i.title), attachment)
        .await
        .map_err(err)?;
    tracing::info!("transcribe: transcript shared, {} bytes", i.size_bytes);
    Ok(())
}

/// One search result inside a saved transcript. Mirrors `TranscriptHit` in src/lib/types/transcribe.ts.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TranscriptHit {
    pub name: String,
    pub title: String,
    pub started: String,
    pub room_id: Option<String>,
    /// Position of the line in the transcript, counted from 0.
    pub line: usize,
    /// Clock time of the line as "HH:MM:SS".
    pub time: String,
    pub speaker: String,
    pub snippet: String,
}

const HIT_LIMIT: usize = 50;
const SNIPPET_CHARS: usize = 160;

/// Searches the saved transcripts. Every word of the query must appear in a line.
/// Newest transcripts come first. `room_id` limits the search to one space.
#[tauri::command]
pub fn transcript_search(
    app: AppHandle,
    query: String,
    room_id: Option<String>,
) -> CmdResult<Vec<TranscriptHit>> {
    Ok(search_dir(
        &transcripts_dir(&app)?,
        &query,
        room_id.as_deref(),
        HIT_LIMIT,
    ))
}

fn search_dir(dir: &Path, query: &str, room_id: Option<&str>, limit: usize) -> Vec<TranscriptHit> {
    if query.trim().is_empty() {
        return Vec::new();
    }
    let mut out = Vec::new();
    for t in list(dir).unwrap_or_default() {
        if room_id.is_some() && t.room_id.as_deref() != room_id {
            continue;
        }
        let Ok(md) = std::fs::read_to_string(dir.join(&t.name)) else {
            continue;
        };
        for l in markdown::search_lines(&md, query) {
            out.push(TranscriptHit {
                name: t.name.clone(),
                title: t.title.clone(),
                started: t.started.clone(),
                room_id: t.room_id.clone(),
                line: l.index,
                time: l.time,
                speaker: l.speaker,
                snippet: l.text.chars().take(SNIPPET_CHARS).collect(),
            });
            if out.len() >= limit {
                return out;
            }
        }
    }
    out
}

fn share_text(title: &str) -> String {
    format!(
        "Transcript of {}. It was made on my computer and may contain errors.",
        title.split_whitespace().collect::<Vec<_>>().join(" ")
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp() -> PathBuf {
        let d = std::env::temp_dir().join(format!(
            "rustyex-transcripts-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn line(start: f64, text: &str) -> Line {
        Line {
            start,
            end: start + 1.0,
            speaker: "Priya".into(),
            source: Source::Remote,
            text: text.into(),
        }
    }

    #[test]
    fn save_list_and_resolve() {
        let dir = temp();
        let started = DateTime::parse_from_rfc3339("2026-12-17T15:30:00+01:00").unwrap();
        let meta = Meta {
            title: "Weekly sync".into(),
            started: started.to_rfc3339(),
            room_id: Some("room-1".into()),
            lines: 1,
            duration_seconds: 60.0,
        };
        let a = save(&dir, started, &meta, &[line(1.0, "Hi")]).unwrap();
        let b = save(&dir, started, &meta, &[line(1.0, "Hi")]).unwrap();
        assert_eq!(a.name, "2026-12-17 1530 Weekly sync.md");
        assert_eq!(b.name, "2026-12-17 1530 Weekly sync (1).md");
        assert_eq!(a.room_id.as_deref(), Some("room-1"));
        assert_eq!(list(&dir).unwrap().len(), 2);
        assert!(resolve(&dir, &a.name).is_ok());
        assert!(resolve(&dir, "../x.md").is_err());
        assert!(resolve(&dir, "a.json").is_err());
        assert!(resolve(&dir, "missing.md").is_err());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn summary_files_are_not_transcripts() {
        let dir = temp();
        std::fs::write(dir.join("a.md"), "# A\n").unwrap();
        std::fs::write(dir.join("a.summary.md"), "# Summary of A\n").unwrap();
        let names: Vec<String> = list(&dir).unwrap().into_iter().map(|t| t.name).collect();
        assert_eq!(names, vec!["a.md".to_string()]);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn list_of_a_missing_folder_is_empty() {
        assert!(
            list(Path::new("/nonexistent/rustyex/transcripts"))
                .unwrap()
                .is_empty()
        );
    }

    #[test]
    fn event_shape_matches_the_ui() {
        let v = serde_json::to_value(TranscribeEvent::Line {
            session_id: "t1".into(),
            line: line(2.0, "x"),
        })
        .unwrap();
        assert_eq!(v["kind"], "line");
        assert_eq!(v["sessionId"], "t1");
        assert_eq!(v["line"]["source"], "remote");
    }

    #[test]
    fn search_finds_lines_and_filters_by_space() {
        let dir = temp();
        let started = DateTime::parse_from_rfc3339("2026-12-17T15:30:00+01:00").unwrap();
        let meta = |room: Option<&str>| Meta {
            title: "Weekly sync".into(),
            started: started.to_rfc3339(),
            room_id: room.map(str::to_string),
            lines: 2,
            duration_seconds: 60.0,
        };
        let lines = [line(1.0, "Hello team"), line(9.0, "Move the migration")];
        save(&dir, started, &meta(Some("room-1")), &lines).unwrap();
        let hits = search_dir(&dir, "MIGRATION", None, 10);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].line, 1);
        assert_eq!(hits[0].time, "15:30:09");
        assert_eq!(hits[0].speaker, "Priya");
        assert_eq!(search_dir(&dir, "migration", Some("room-2"), 10).len(), 0);
        assert_eq!(search_dir(&dir, "migration", Some("room-1"), 10).len(), 1);
        assert!(search_dir(&dir, "  ", None, 10).is_empty());
        assert_eq!(search_dir(&dir, "priya", None, 1).len(), 1);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn share_text_is_one_line() {
        assert_eq!(
            share_text("Weekly\nsync"),
            "Transcript of Weekly sync. It was made on my computer and may contain errors."
        );
    }
}
