//! Message commands: timeline, threads, send, edit and delete.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use base64::Engine as _;
use chrono::{DateTime, Utc};
use rustyex_core::{MessageView, SearchHit, ThreadView, UploadFile};
use tauri::State;
use webex_api::Attachment;

#[tauri::command]
pub async fn messages(
    state: State<'_, AppState>,
    room_id: String,
    with_replies: Option<bool>,
) -> CmdResult<Vec<MessageView>> {
    let engine = engine(&state).await?;
    let with_replies = with_replies.unwrap_or(false);
    let cached = engine
        .store
        .timeline(&room_id, None, 50, with_replies)
        .map_err(err)?;
    if cached.is_empty() {
        return engine
            .load_older(&room_id, None, with_replies)
            .await
            .map_err(err);
    }
    Ok(cached)
}

fn parse_time(s: Option<String>) -> CmdResult<Option<DateTime<Utc>>> {
    s.map(|s| DateTime::parse_from_rfc3339(&s).map(|t| t.with_timezone(&Utc)))
        .transpose()
        .map_err(err)
}

/// `before` is an RFC 3339 time stamp.
#[tauri::command]
pub async fn load_older(
    state: State<'_, AppState>,
    room_id: String,
    before: Option<String>,
    with_replies: Option<bool>,
) -> CmdResult<Vec<MessageView>> {
    let engine = engine(&state).await?;
    let before = parse_time(before)?;
    let with_replies = with_replies.unwrap_or(false);
    let cached = engine
        .store
        .timeline(&room_id, before, 50, with_replies)
        .map_err(err)?;
    if cached.len() >= 50 {
        return Ok(cached);
    }
    engine
        .load_older(&room_id, before, with_replies)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn thread(state: State<'_, AppState>, parent_id: String) -> CmdResult<Vec<MessageView>> {
    engine(&state).await?.store.thread(&parent_id).map_err(err)
}

/// Threads with replies in all rooms. Unread threads first, then the newest activity.
#[tauri::command]
pub async fn threads(state: State<'_, AppState>) -> CmdResult<Vec<ThreadView>> {
    engine(&state).await?.store.threads(100).map_err(err)
}

/// Marks the replies of one thread as read.
#[tauri::command]
pub async fn mark_thread_read(state: State<'_, AppState>, parent_id: String) -> CmdResult<()> {
    engine(&state)
        .await?
        .mark_thread_read(&parent_id)
        .map_err(err)
}

#[tauri::command]
pub async fn send_message(
    state: State<'_, AppState>,
    room_id: String,
    parent_id: Option<String>,
    markdown: String,
) -> CmdResult<MessageView> {
    engine(&state)
        .await?
        .send(&room_id, parent_id.as_deref(), &markdown)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn send_file(
    state: State<'_, AppState>,
    room_id: String,
    parent_id: Option<String>,
    markdown: String,
    file: UploadFile,
) -> CmdResult<MessageView> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(file.data_base64.trim())
        .map_err(err)?;
    let attachment = Attachment {
        file_name: file.file_name,
        mime_type: file.mime_type,
        bytes,
    };
    engine(&state)
        .await?
        .send_file(&room_id, parent_id.as_deref(), &markdown, attachment)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn edit_message(
    state: State<'_, AppState>,
    message_id: String,
    room_id: String,
    markdown: String,
) -> CmdResult<MessageView> {
    engine(&state)
        .await?
        .edit_message(&message_id, &room_id, &markdown)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn delete_message(state: State<'_, AppState>, message_id: String) -> CmdResult<()> {
    engine(&state)
        .await?
        .delete_message(&message_id)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn mentions(state: State<'_, AppState>) -> CmdResult<Vec<SearchHit>> {
    engine(&state).await?.store.mentions(100).map_err(err)
}
