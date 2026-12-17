//! Sync commands. T1.3 owns this file.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use tauri::State;

/// Checks the cached messages of a space against the server and returns the number of removed messages.
#[tauri::command]
pub async fn reconcile_room(state: State<'_, AppState>, room_id: String) -> CmdResult<u32> {
    let engine = engine(&state).await?;
    engine.reconcile_room(&room_id).await.map_err(err)
}
