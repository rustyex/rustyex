//! Outbox commands. T2.3 owns this file.
//! They return `OutboxView`. The type is in `rustyex_core::store` and mirrored in
//! `src/lib/types/outbox.ts`.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use base64::Engine as _;
use chrono::{DateTime, Utc};
use rustyex_core::{OutboxView, UploadFile};
use tauri::{AppHandle, Manager, State};
use webex_api::Attachment;

/// Stores a message in the outbox. Without `due_at` it goes out as soon as there is a network.
/// `due_at` is an RFC 3339 time stamp. The files are copied to the app data folder.
#[tauri::command]
pub async fn queue_message(
    app: AppHandle,
    state: State<'_, AppState>,
    room_id: String,
    parent_id: Option<String>,
    markdown: String,
    files: Vec<UploadFile>,
    due_at: Option<String>,
) -> CmdResult<OutboxView> {
    let engine = engine(&state).await?;
    let due = due_at
        .map(|s| DateTime::parse_from_rfc3339(&s).map(|t| t.with_timezone(&Utc)))
        .transpose()
        .map_err(err)?;
    let mut attachments = Vec::with_capacity(files.len());
    for f in files {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(f.data_base64.trim())
            .map_err(err)?;
        attachments.push(Attachment {
            file_name: f.file_name,
            mime_type: f.mime_type,
            bytes,
        });
    }
    let dir = app.path().app_data_dir().map_err(err)?.join("outbox");
    let view = engine
        .queue_message(
            &dir,
            &room_id,
            parent_id.as_deref(),
            &markdown,
            attachments,
            due,
        )
        .await
        .map_err(err)?;
    engine.ensure_outbox_worker();
    Ok(view)
}

/// Lists the unsent messages in send order. It also starts the send worker.
#[tauri::command]
pub async fn outbox(state: State<'_, AppState>) -> CmdResult<Vec<OutboxView>> {
    let engine = engine(&state).await?;
    engine.ensure_outbox_worker();
    engine.outbox().map_err(err)
}

/// Removes an unsent message.
#[tauri::command]
pub async fn cancel_outbox(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    engine(&state).await?.cancel_outbox(&id).map_err(err)
}

/// Sends a scheduled message now, or tries a failed message again.
#[tauri::command]
pub async fn send_outbox_now(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    let engine = engine(&state).await?;
    engine.ensure_outbox_worker();
    engine.send_outbox_now(&id).map_err(err)
}
