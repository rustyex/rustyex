//! Local summaries with a language model on this computer.
//! The model is downloaded only when the user asks for it. Texts never leave the Mac.
//! Privacy rule: never log prompts or generated text. Log only counts and timings.

use super::transcribe::{info, resolve, transcripts_dir};
use super::{CmdResult, engine, err};
use crate::state::AppState;
use rustyex_core::SearchFilters;
use rustyex_llm::{AskSource, ask};
use rustyex_llm::{
    ChatLine, Engine, Error as LlmError, Event, LlamaEngine, Line, LocalNow, ModelManager, ModelSpec, ModelStatus,
    Preset, Scope, UnreadMessage, UnreadSpace, render_summary_file, rewrite, summarize_messages,
    extract_meeting, summarize_transcript, summarize_unread, translate,
};
use rustyex_transcribe::markdown;
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

/// The Tauri event that carries [`LlmEvent`].
const EVENT: &str = "llm-event";

/// Spaces in one unread summary. Older spaces stay out so the run stays short.
const MAX_SPACES: usize = 10;

/// State of this area. Registered with `.manage()` in lib.rs.
#[derive(Default)]
pub struct LlmState {
    downloading: AtomicBool,
    cancel_download: AtomicBool,
    job: Mutex<Option<(String, Arc<AtomicBool>)>>,
}

/// Events to the UI. Mirrors `LlmEvent` in src/lib/types/llm.ts.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum LlmEvent {
    Progress { downloaded: u64, total: u64 },
    Stage { job_id: String, done: usize, total: usize },
    Text { job_id: String, text: String },
    /// `saved` is the name of the summary file for a transcript summary.
    Done { job_id: String, text: String, saved: Option<String> },
    Error { job_id: String, message: String },
    Cancelled { job_id: String },
}

/// One cached message. Mirrors `UnreadMessageInput` in src/lib/types/llm.ts.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnreadMessageInput {
    pub author: String,
    pub time: String,
    pub text: String,
    #[serde(default)]
    pub mentions_me: bool,
}

/// The unread messages of one space. Mirrors `UnreadSpaceInput` in src/lib/types/llm.ts.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnreadSpaceInput {
    pub title: String,
    pub messages: Vec<UnreadMessageInput>,
}

fn manager(app: &AppHandle) -> CmdResult<ModelManager> {
    Ok(ModelManager::new(
        app.path().app_data_dir().map_err(err)?.join("models"),
        ModelSpec::qwen3_4b_q4(),
    ))
}

/// Status of the language model on disk, with size and license.
#[tauri::command]
pub fn llm_model_status(app: AppHandle) -> CmdResult<ModelStatus> {
    Ok(manager(&app)?.status())
}

/// Downloads the language model. Progress comes as "llm-event" of kind "progress".
#[tauri::command]
pub async fn llm_model_download(
    app: AppHandle,
    state: State<'_, LlmState>,
) -> CmdResult<ModelStatus> {
    if state.downloading.swap(true, Ordering::SeqCst) {
        return Err("the model download is already running".into());
    }
    state.cancel_download.store(false, Ordering::SeqCst);
    let res = async {
        let m = manager(&app)?;
        let client = reqwest::Client::builder()
            .user_agent("rustyex")
            .build()
            .map_err(err)?;
        m.download(&client, &state.cancel_download, |p| {
            let _ = app.emit(
                EVENT,
                LlmEvent::Progress {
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

/// Stops a running model download. The partial file is deleted.
#[tauri::command]
pub fn llm_model_cancel(state: State<'_, LlmState>) {
    state.cancel_download.store(true, Ordering::SeqCst);
}

/// Deletes the downloaded model.
#[tauri::command]
pub fn llm_model_remove(app: AppHandle, state: State<'_, LlmState>) -> CmdResult<ModelStatus> {
    if state.job.lock().map_err(err)?.is_some() {
        return Err("a summary is running".into());
    }
    let m = manager(&app)?;
    m.remove().map_err(err)?;
    Ok(m.status())
}

/// One cached message that may answer a question. Mirrors `AskSource` in src/lib/types/llm.ts.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AskSourceView {
    pub room_id: String,
    pub space: String,
    pub message_id: String,
    pub parent_id: Option<String>,
    pub author: String,
    /// Day and time for the prompt, like "2026-12-17 09:10".
    pub date: String,
    /// The message text on one line, cut to the prompt limit.
    pub text: String,
}

/// Finds cached messages for a question with the full text index. Nothing leaves the Mac.
/// Each keyword and all keywords together run as searches. The messages that hold the most
/// keywords come first. The best ones fill the prompt budget and sit in time order.
#[tauri::command]
pub async fn ask_retrieve(
    state: State<'_, AppState>,
    question: String,
    room_id: Option<String>,
) -> CmdResult<Vec<AskSourceView>> {
    let words = ask::keywords(&question);
    if words.is_empty() {
        return Ok(Vec::new());
    }
    let engine = engine(&state).await?;
    let filters = SearchFilters { room_id, ..SearchFilters::default() };
    let mut queries: Vec<String> = vec![words.join(" ")];
    queries.extend(words.iter().cloned());
    let mut found = Vec::new();
    for q in &queries {
        found.extend(engine.store.search(q, &filters, 80).map_err(err)?);
    }
    Ok(pick_sources(found, &words))
}

/// Ranks hits, keeps the best within the budget and orders them by time.
fn pick_sources(hits: Vec<rustyex_core::SearchHit>, words: &[String]) -> Vec<AskSourceView> {
    let mut seen = std::collections::HashSet::new();
    let mut ranked: Vec<(usize, rustyex_core::SearchHit)> = hits
        .into_iter()
        .filter(|h| !h.message.text.trim().is_empty() && seen.insert(h.message.id.clone()))
        .map(|h| (ask::score(&h.message.text, words), h))
        .collect();
    ranked.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.message.created.cmp(&a.1.message.created)));
    let mut budget = ask::BUDGET_CHARS;
    let mut picked = Vec::new();
    for (_, h) in ranked {
        let text = ask::clip(&h.message.text);
        let len = text.chars().count();
        if picked.len() == ask::MAX_SOURCES || len > budget {
            continue;
        }
        budget -= len;
        picked.push((h, text));
    }
    picked.sort_by_key(|a| a.0.message.created);
    picked
        .into_iter()
        .map(|(h, text)| AskSourceView {
            room_id: h.message.room_id.clone(),
            space: h.room_title,
            message_id: h.message.id.clone(),
            parent_id: h.message.parent_id.clone(),
            author: h.message.author_name.clone(),
            date: h.message.created.format("%Y-%m-%d %H:%M").to_string(),
            text,
        })
        .collect()
}

/// Answers a question with the messages that `ask_retrieve` found. The answer streams as events.
/// Citations like [2] name the message number from 1 in the given order. Returns the job id.
#[tauri::command]
pub fn llm_ask(
    app: AppHandle,
    state: State<'_, LlmState>,
    question: String,
    sources: Vec<AskSourceView>,
) -> CmdResult<String> {
    let sources: Vec<AskSource> = sources
        .into_iter()
        .take(ask::MAX_SOURCES)
        .map(|s| AskSource { space: s.space, author: s.author, date: s.date, text: s.text })
        .collect();
    start_job(&app, &state, move |engine, _label, cancel, emit| {
        let text = ask::answer(engine, &question, &sources, cancel, emit).map_err(JobError::from)?;
        Ok((text, None))
    })
}

/// Stops the running summary. A "cancelled" event follows.
#[tauri::command]
pub fn llm_cancel(state: State<'_, LlmState>, job_id: String) -> CmdResult<()> {
    if let Some((id, flag)) = state.job.lock().map_err(err)?.as_ref()
        && *id == job_id
    {
        flag.store(true, Ordering::SeqCst);
    }
    Ok(())
}

/// Summarizes a saved transcript and saves the result next to it.
/// Returns the job id. Events follow as "llm-event".
#[tauri::command]
pub fn llm_summarize_transcript(
    app: AppHandle,
    state: State<'_, LlmState>,
    name: String,
) -> CmdResult<String> {
    let dir = transcripts_dir(&app)?;
    resolve(&dir, &name)?;
    if is_summary_name(&name) {
        return Err("this file is a summary".into());
    }
    start_job(&app, &state, move |engine, label, cancel, emit| {
        summarize_file(engine, &dir, &name, label, cancel, emit).map(|s| (s.text, Some(s.saved)))
    })
}

/// Summarizes unread messages that the UI read from the cache. Nothing is saved.
/// Returns the job id. Events follow as "llm-event".
#[tauri::command]
pub fn llm_summarize_unread(
    app: AppHandle,
    state: State<'_, LlmState>,
    spaces: Vec<UnreadSpaceInput>,
) -> CmdResult<String> {
    let spaces = unread_spaces(spaces);
    if spaces.is_empty() {
        return Err("there are no unread messages to summarize".into());
    }
    start_job(&app, &state, move |engine, _label, cancel, emit| {
        let text = summarize_unread(engine, &spaces, cancel, emit).map_err(JobError::from)?;
        Ok((text, None))
    })
}

/// Summarizes the cached messages of a time range. The label reads like "the last hour".
/// Returns the job id. Events follow as "llm-event".
#[tauri::command]
pub fn llm_summarize_range(
    app: AppHandle,
    state: State<'_, LlmState>,
    spaces: Vec<UnreadSpaceInput>,
    label: String,
) -> CmdResult<String> {
    summarize_scope(&app, &state, spaces, Scope::Range(label))
}

/// Summarizes the cached messages of one thread. The first space holds the thread.
/// Returns the job id. Events follow as "llm-event".
#[tauri::command]
pub fn llm_summarize_thread(
    app: AppHandle,
    state: State<'_, LlmState>,
    spaces: Vec<UnreadSpaceInput>,
) -> CmdResult<String> {
    summarize_scope(&app, &state, spaces.into_iter().take(1).collect(), Scope::Thread)
}

fn summarize_scope(
    app: &AppHandle,
    state: &State<'_, LlmState>,
    spaces: Vec<UnreadSpaceInput>,
    scope: Scope,
) -> CmdResult<String> {
    let spaces = unread_spaces(spaces);
    if spaces.is_empty() {
        return Err("there are no messages to summarize".into());
    }
    start_job(app, state, move |engine, _label, cancel, emit| {
        let text = summarize_messages(engine, &spaces, &scope, cancel, emit).map_err(JobError::from)?;
        Ok((text, None))
    })
}

/// Rewrites a draft with a preset and returns the new text. The UI picks the job id so it can cancel.
#[tauri::command]
pub async fn llm_rewrite(
    app: AppHandle,
    job_id: String,
    preset: String,
    text: String,
) -> CmdResult<String> {
    let preset = Preset::from_id(&preset).ok_or_else(|| "unknown rewrite preset".to_string())?;
    run_oneshot(&app, job_id, move |engine, cancel| rewrite(engine, preset, &text, cancel)).await
}

/// Translates a message and returns the translation. The UI picks the job id so it can cancel.
#[tauri::command]
pub async fn llm_translate(
    app: AppHandle,
    job_id: String,
    language: String,
    text: String,
) -> CmdResult<String> {
    run_oneshot(&app, job_id, move |engine, cancel| translate(engine, &language, &text, cancel)).await
}

/// Looks for a meeting in the newest chat lines. Returns the hint as JSON, or "null" when there is none.
/// `now` is the local time as "YYYY-MM-DD HH:MM". The UI picks the job id so it can cancel.
#[tauri::command]
pub async fn llm_extract_meeting(
    app: AppHandle,
    job_id: String,
    lines: Vec<ChatLine>,
    now: String,
) -> CmdResult<String> {
    let now = LocalNow::parse(&now).ok_or_else(|| "the local time is not valid".to_string())?;
    run_oneshot(&app, job_id, move |engine, cancel| {
        let hint = extract_meeting(engine, &lines, now, cancel)?;
        serde_json::to_string(&hint).map_err(|e| LlmError::Engine(e.to_string()))
    })
    .await
}

/// The saved summary of a transcript, or None.
#[tauri::command]
pub fn llm_summary_read(app: AppHandle, name: String) -> CmdResult<Option<String>> {
    let dir = transcripts_dir(&app)?;
    resolve(&dir, &name)?;
    match std::fs::read_to_string(dir.join(summary_name(&name))) {
        Ok(t) => Ok(Some(t)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(err(e)),
    }
}

/// True for the name of a summary file. The transcript list and the search skip these.
pub(crate) fn is_summary_name(name: &str) -> bool {
    name.ends_with(".summary.md")
}

/// The file name of the summary of a transcript. "a.md" gives "a.summary.md".
fn summary_name(transcript: &str) -> String {
    format!("{}.summary.md", transcript.trim_end_matches(".md"))
}

enum JobError {
    Cancelled,
    Failed(String),
}

impl From<LlmError> for JobError {
    fn from(e: LlmError) -> Self {
        match e {
            LlmError::Cancelled => Self::Cancelled,
            other => Self::Failed(other.to_string()),
        }
    }
}

impl From<String> for JobError {
    fn from(e: String) -> Self {
        Self::Failed(e)
    }
}

type JobResult = Result<(String, Option<String>), JobError>;

/// Takes the job slot, then loads the model and runs `work` on a thread.
fn start_job(
    app: &AppHandle,
    state: &State<'_, LlmState>,
    work: impl FnOnce(&mut dyn Engine, &str, &AtomicBool, &mut dyn FnMut(Event)) -> JobResult
    + Send
    + 'static,
) -> CmdResult<String> {
    let m = manager(app)?;
    if !m.status().present {
        return Err("the language model is not downloaded".into());
    }
    let id = format!("j{}", chrono::Utc::now().timestamp_millis());
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut job = state.job.lock().map_err(err)?;
        if job.is_some() {
            return Err("a summary is already running".into());
        }
        *job = Some((id.clone(), cancel.clone()));
    }
    let app = app.clone();
    let job_id = id.clone();
    std::thread::spawn(move || {
        let emit = |ev: LlmEvent| {
            let _ = app.emit(EVENT, ev);
        };
        let started = std::time::Instant::now();
        let spec = m.spec().clone();
        // A panic must not keep the job slot, or no later job could start.
        let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            LlamaEngine::load(&m.file(), spec.no_think)
                .map_err(JobError::from)
                .and_then(|mut engine| {
                    let jid = job_id.clone();
                    work(&mut engine, &spec.label, &cancel, &mut |ev| match ev {
                        Event::Stage { done, total } => emit(LlmEvent::Stage {
                            job_id: jid.clone(),
                            done,
                            total,
                        }),
                        Event::Text(text) => emit(LlmEvent::Text {
                            job_id: jid.clone(),
                            text,
                        }),
                    })
                })
        }))
        .unwrap_or_else(|_| Err(JobError::Failed("the language model stopped unexpectedly".into())));
        tracing::info!("llm: job finished after {} ms", started.elapsed().as_millis());
        if let Ok(mut job) = app.state::<LlmState>().job.lock() {
            *job = None;
        }
        emit(match res {
            Ok((text, saved)) => LlmEvent::Done {
                job_id,
                text,
                saved,
            },
            Err(JobError::Cancelled) => LlmEvent::Cancelled { job_id },
            Err(JobError::Failed(message)) => LlmEvent::Error { job_id, message },
        });
    });
    Ok(id)
}

/// Frees the job slot when it goes out of scope.
struct SlotGuard<'a>(&'a Mutex<Option<(String, Arc<AtomicBool>)>>);

impl Drop for SlotGuard<'_> {
    fn drop(&mut self) {
        if let Ok(mut job) = self.0.lock() {
            *job = None;
        }
    }
}

/// Takes the job slot, loads the model on a worker thread and runs one short prompt.
async fn run_oneshot(
    app: &AppHandle,
    job_id: String,
    work: impl FnOnce(&mut dyn Engine, &AtomicBool) -> Result<String, LlmError> + Send + 'static,
) -> CmdResult<String> {
    let m = manager(app)?;
    if !m.status().present {
        return Err("the language model is not downloaded".into());
    }
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let state = app.state::<LlmState>();
        let mut job = state.job.lock().map_err(err)?;
        if job.is_some() {
            return Err("the language model is busy".into());
        }
        *job = Some((job_id, cancel.clone()));
    }
    let app2 = app.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        let state = app2.state::<LlmState>();
        let _slot = SlotGuard(&state.job);
        let started = std::time::Instant::now();
        let spec = m.spec().clone();
        let out = LlamaEngine::load(&m.file(), spec.no_think)
            .and_then(|mut engine| work(&mut engine, &cancel));
        tracing::info!("llm: short job finished after {} ms", started.elapsed().as_millis());
        out
    })
    .await
    .map_err(err)?;
    res.map_err(|e| match e {
        LlmError::Cancelled => "cancelled".to_string(),
        other => other.to_string(),
    })
}

struct Saved {
    text: String,
    saved: String,
}

/// Reads a transcript, summarizes it and writes "<stem>.summary.md" next to it.
fn summarize_file(
    engine: &mut dyn Engine,
    dir: &Path,
    name: &str,
    model_label: &str,
    cancel: &AtomicBool,
    emit: &mut dyn FnMut(Event),
) -> Result<Saved, JobError> {
    let path = resolve(dir, name)?;
    let md = std::fs::read_to_string(&path).map_err(err)?;
    let title = info(&path)?.title;
    let lines: Vec<Line> = markdown::parse_lines(&md)
        .into_iter()
        .map(|l| Line {
            speaker: l.speaker,
            text: l.text,
        })
        .collect();
    let text = summarize_transcript(engine, &title, &lines, cancel, emit)?;
    let saved = summary_name(name);
    let file = render_summary_file(&title, name, model_label, &text);
    std::fs::write(dir.join(&saved), file).map_err(err)?;
    Ok(Saved { text, saved })
}

fn unread_spaces(spaces: Vec<UnreadSpaceInput>) -> Vec<UnreadSpace> {
    spaces
        .into_iter()
        .take(MAX_SPACES)
        .map(|s| UnreadSpace {
            title: s.title,
            messages: s
                .messages
                .into_iter()
                .map(|m| UnreadMessage {
                    author: m.author,
                    time: m.time,
                    text: m.text,
                    mentions_me: m.mentions_me,
                })
                .collect(),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use rustyex_llm::MockEngine;
    use std::path::PathBuf;

    fn temp() -> PathBuf {
        let d = std::env::temp_dir().join(format!(
            "rustyex-llm-cmd-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn summary_names_follow_the_transcript() {
        assert_eq!(summary_name("2026-12-17 1530 Sync.md"), "2026-12-17 1530 Sync.summary.md");
        assert!(is_summary_name("a.summary.md"));
        assert!(!is_summary_name("a.md"));
    }

    #[test]
    fn a_transcript_summary_is_saved_next_to_the_transcript() {
        let dir = temp();
        std::fs::write(
            dir.join("2026-12-17 1530 Sync.md"),
            "# Sync\n\nDate: 2026-12-17 15:30\n\n- 15:30:01 **Ana**: I will ship it.\n- 15:30:09 **Ben**: Fine.\n",
        )
        .unwrap();
        let mut engine = MockEngine::new("## Summary\nOk.");
        let prompts = engine.prompts();
        let mut events = Vec::new();
        let out = summarize_file(
            &mut engine,
            &dir,
            "2026-12-17 1530 Sync.md",
            "Qwen3 4B",
            &AtomicBool::new(false),
            &mut |e| events.push(e),
        )
        .ok()
        .unwrap();
        assert_eq!(out.saved, "2026-12-17 1530 Sync.summary.md");
        let file = std::fs::read_to_string(dir.join(&out.saved)).unwrap();
        assert!(file.contains("## Summary\nOk."));
        assert!(file.contains("Transcript: 2026-12-17 1530 Sync.md"));
        assert!(prompts.lock().unwrap()[0].1.contains("Ana: I will ship it."));
        assert!(!events.is_empty());
        // The summary file is not a transcript.
        assert!(resolve(&dir, "../x.md").is_err());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_cancelled_summary_saves_nothing() {
        let dir = temp();
        std::fs::write(dir.join("a.md"), "# A\n\n- 15:30:01 **Ana**: Hi.\n").unwrap();
        let r = summarize_file(
            &mut MockEngine::new("x"),
            &dir,
            "a.md",
            "m",
            &AtomicBool::new(true),
            &mut |_| {},
        );
        assert!(matches!(r, Err(JobError::Cancelled)));
        assert!(!dir.join("a.summary.md").exists());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn unread_input_is_limited_and_parsed() {
        let v: Vec<UnreadSpaceInput> = serde_json::from_str(
            r#"[{"title":"Team","messages":[{"author":"Ana","time":"09:00","text":"Hi","mentionsMe":true}]}]"#,
        )
        .unwrap();
        let s = unread_spaces(v);
        assert_eq!(s.len(), 1);
        assert!(s[0].messages[0].mentions_me);
        let many: Vec<UnreadSpaceInput> = (0..30)
            .map(|i| UnreadSpaceInput { title: format!("S{i}"), messages: vec![] })
            .collect();
        assert_eq!(unread_spaces(many).len(), MAX_SPACES);
    }

    #[test]
    fn event_shape_matches_the_ui() {
        let v = serde_json::to_value(LlmEvent::Done {
            job_id: "j1".into(),
            text: "x".into(),
            saved: Some("a.summary.md".into()),
        })
        .unwrap();
        assert_eq!(v["kind"], "done");
        assert_eq!(v["jobId"], "j1");
        assert_eq!(v["saved"], "a.summary.md");
    }
}
