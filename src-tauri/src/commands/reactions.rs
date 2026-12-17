//! Reaction and read receipt commands. The bridge reads them from Webex and stores them here.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use rustyex_core::{ReactionSummary, ReactionView, SeenView};
use tauri::State;

/// Replaces the reactions of one message.
#[tauri::command]
pub async fn store_reactions(
    state: State<'_, AppState>,
    message_id: String,
    reactions: Vec<ReactionView>,
) -> CmdResult<()> {
    let engine = engine(&state).await?;
    engine
        .store
        .store_reactions(&message_id, &reactions)
        .map_err(err)
}

/// Stores the read receipts of a space.
#[tauri::command]
pub async fn store_seen_by(
    state: State<'_, AppState>,
    room_id: String,
    rows: Vec<SeenView>,
) -> CmdResult<()> {
    let engine = engine(&state).await?;
    engine.store.store_seen_by(&room_id, &rows).map_err(err)
}

/// Returns the reactions of the cached messages of a space.
#[tauri::command]
pub async fn reactions_for(
    state: State<'_, AppState>,
    room_id: String,
) -> CmdResult<Vec<ReactionSummary>> {
    let engine = engine(&state).await?;
    engine.store.reactions_for(&room_id).map_err(err)
}

/// Returns who read up to which message in a space.
#[tauri::command]
pub async fn seen_by_for(state: State<'_, AppState>, room_id: String) -> CmdResult<Vec<SeenView>> {
    let engine = engine(&state).await?;
    engine.store.seen_by_for(&room_id).map_err(err)
}
