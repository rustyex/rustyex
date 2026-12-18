//! Saved and reminder commands. T2.2 owns this file.

use super::{CmdResult, engine, err};
use chrono::DateTime;
use rustyex_core::CoreEvent;
use rustyex_core::settings::Settings;
use rustyex_core::store::SavedView;
use tauri::{AppHandle, State};
use tauri_plugin_notification::NotificationExt;

use crate::state::AppState;

/// Saves a message as a flag, a reminder or a read later item.
/// due_at is an RFC 3339 time and is required for a reminder. room_id is the fallback for a message that is not cached.
#[tauri::command]
pub async fn save_message(
    state: State<'_, AppState>,
    message_id: String,
    kind: String,
    due_at: Option<String>,
    room_id: Option<String>,
) -> CmdResult<()> {
    let engine = engine(&state).await?;
    let due = match due_at {
        Some(s) => Some(
            DateTime::parse_from_rfc3339(&s)
                .map_err(err)?
                .timestamp_millis(),
        ),
        None => None,
    };
    engine
        .store
        .save_message(&message_id, &kind, due, room_id.as_deref())
        .map_err(err)
}

#[tauri::command]
pub async fn unsave_message(
    state: State<'_, AppState>,
    message_id: String,
    kind: String,
) -> CmdResult<()> {
    let engine = engine(&state).await?;
    engine.store.unsave_message(&message_id, &kind).map_err(err)
}

#[tauri::command]
pub async fn saved(state: State<'_, AppState>, kind: Option<String>) -> CmdResult<Vec<SavedView>> {
    let engine = engine(&state).await?;
    engine.store.saved(kind.as_deref()).map_err(err)
}

/// Stores or clears the id of a flag on the Webex server. The bridge calls it after flag.create or flag.delete.
#[tauri::command]
pub async fn set_remote_flag(
    state: State<'_, AppState>,
    message_id: String,
    remote_id: Option<String>,
) -> CmdResult<()> {
    let engine = engine(&state).await?;
    engine
        .store
        .set_remote_flag(&message_id, remote_id.as_deref())
        .map_err(err)
}

/// Fires the reminders that are due. Shows one desktop notification for each and returns them.
#[tauri::command]
pub async fn fire_due_reminders(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CmdResult<Vec<SavedView>> {
    let engine = engine(&state).await?;
    let fired = engine.fire_due_reminders().map_err(err)?;
    if !fired.is_empty() {
        let _ = engine.events.send(CoreEvent::RoomsChanged);
        if Settings::load().unwrap_or_default().notifications {
            let labels = crate::shell::labels();
            for item in &fired {
                let title = if item.missed {
                    &labels.reminder_missed
                } else {
                    &labels.reminder
                };
                let place = item.room_title.clone().unwrap_or_default();
                let body = if item.deleted {
                    labels.message_deleted.clone()
                } else {
                    format!("{place}: {}", item.text)
                };
                if let Err(e) = app.notification().builder().title(title).body(body).show() {
                    tracing::warn!("could not show reminder notification: {e}");
                }
            }
        }
    }
    Ok(fired)
}
