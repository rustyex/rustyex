//! Read state commands.

use super::{CmdResult, engine, err};
use crate::notify::update_badge;
use crate::state::AppState;
use rustyex_core::CoreEvent;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn mark_read(
    app: AppHandle,
    state: State<'_, AppState>,
    room_id: String,
) -> CmdResult<()> {
    let engine = engine(&state).await?;
    engine.store.mark_read(&room_id).map_err(err)?;
    update_badge(&app, &engine.store);
    // Other windows, such as a popped out space, load the room list again.
    let _ = engine.events.send(CoreEvent::RoomsChanged);
    // The bridge sends the newest message to Webex. A room without messages has nothing to send.
    if let Some(message_id) = engine.store.newest_message_id(&room_id).map_err(err)? {
        let _ = engine.events.send(CoreEvent::ReadMarkerChanged {
            room_id,
            message_id,
        });
    }
    Ok(())
}

/// Marks the room as unread and returns false when no message of another person exists.
#[tauri::command]
pub async fn mark_unread(
    app: AppHandle,
    state: State<'_, AppState>,
    room_id: String,
) -> CmdResult<bool> {
    let engine = engine(&state).await?;
    let done = engine.store.mark_unread(&room_id).map_err(err)?;
    update_badge(&app, &engine.store);
    let _ = engine.events.send(CoreEvent::RoomsChanged);
    Ok(done)
}

/// Stores a read marker that the bridge read from Webex. Returns true when the marker moved.
/// `seen_at` is an RFC 3339 time. It is used when the marker message is not cached.
#[tauri::command]
pub async fn set_server_read_marker(
    app: AppHandle,
    state: State<'_, AppState>,
    room_id: String,
    message_id: String,
    seen_at: String,
) -> CmdResult<bool> {
    let engine = engine(&state).await?;
    let moved = engine
        .store
        .set_server_marker(&room_id, &message_id, &seen_at)
        .map_err(err)?;
    if moved {
        update_badge(&app, &engine.store);
        let _ = engine.events.send(CoreEvent::RoomsChanged);
    }
    Ok(moved)
}

/// Returns the id of the oldest unread message of another person in the room.
#[tauri::command]
pub async fn first_unread(
    state: State<'_, AppState>,
    room_id: String,
) -> CmdResult<Option<String>> {
    let engine = engine(&state).await?;
    engine.store.first_unread(&room_id).map_err(err)
}
