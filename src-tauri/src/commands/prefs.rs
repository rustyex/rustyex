//! Room prefs commands. The notification level lives here.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use rustyex_core::RoomPrefs;
use tauri::State;

/// Local prefs of one space, with its notification level.
#[tauri::command]
pub async fn room_prefs(state: State<'_, AppState>, room_id: String) -> CmdResult<RoomPrefs> {
    engine(&state)
        .await?
        .store
        .room_prefs(&room_id)
        .map_err(err)
}

/// Do not disturb. Desktop notifications stay silent while it is on.
#[tauri::command]
pub fn set_dnd(active: bool) {
    crate::notify::set_dnd(active);
}

/// Records that the bridge pushed the prefs of a space to Webex.
#[tauri::command]
pub async fn mark_room_prefs_synced(state: State<'_, AppState>, room_id: String) -> CmdResult<()> {
    engine(&state)
        .await?
        .store
        .mark_room_prefs_synced(&room_id)
        .map_err(err)
}
