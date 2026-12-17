//! Search commands.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use rustyex_core::{FileHit, IndexStatus, SearchFilters, SearchHit};
use tauri::State;

const MESSAGE_LIMIT: u32 = 100;
const FILE_LIMIT: u32 = 100;

#[tauri::command]
pub async fn search(
    state: State<'_, AppState>,
    query: String,
    filters: Option<SearchFilters>,
) -> CmdResult<Vec<SearchHit>> {
    let filters = filters.unwrap_or_default();
    engine(&state)
        .await?
        .store
        .search(&query, &filters, MESSAGE_LIMIT)
        .map_err(err)
}

#[tauri::command]
pub async fn search_files(
    state: State<'_, AppState>,
    query: String,
    room_id: Option<String>,
) -> CmdResult<Vec<FileHit>> {
    engine(&state)
        .await?
        .store
        .search_files(&query, room_id.as_deref(), FILE_LIMIT)
        .map_err(err)
}

/// Returns how much history is cached. It also starts the backfill worker when it does not run.
#[tauri::command]
pub async fn index_status(state: State<'_, AppState>) -> CmdResult<IndexStatus> {
    let engine = engine(&state).await?;
    engine.ensure_backfill();
    let mut status = engine.store.index_status().map_err(err)?;
    status.running = status.enabled && engine.backfill_running();
    Ok(status)
}

#[tauri::command]
pub async fn set_backfill(state: State<'_, AppState>, enabled: bool) -> CmdResult<()> {
    let engine = engine(&state).await?;
    engine.store.set_backfill_enabled(enabled).map_err(err)?;
    if enabled {
        engine.ensure_backfill();
    }
    Ok(())
}
