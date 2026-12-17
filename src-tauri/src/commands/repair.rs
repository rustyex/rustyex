//! Repair of the local data. The UI calls the steps one by one and shows the progress.

use super::{CmdResult, engine, err, open_store};
use crate::notify::update_badge;
use crate::state::AppState;
use rustyex_core::CoreEvent;
use rustyex_core::store::repair::{CacheStats, SearchRebuild, UnreadRecount};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

/// What the cache holds and how big the database file is.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepairInfo {
    #[serde(flatten)]
    pub stats: CacheStats,
    pub db_bytes: u64,
}

fn db_bytes(app: &AppHandle) -> u64 {
    let Ok(dir) = app.path().app_data_dir() else {
        return 0;
    };
    ["cache.db", "cache.db-wal"]
        .iter()
        .filter_map(|n| std::fs::metadata(dir.join(n)).ok())
        .map(|m| m.len())
        .sum()
}

#[tauri::command]
pub async fn repair_info(app: AppHandle, state: State<'_, AppState>) -> CmdResult<RepairInfo> {
    let store = open_store(&app, &state).await?;
    Ok(RepairInfo {
        stats: store.cache_stats().map_err(err)?,
        db_bytes: db_bytes(&app),
    })
}

/// Rebuilds the full text search indexes from the cached rows.
#[tauri::command]
pub async fn repair_rebuild_search(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CmdResult<SearchRebuild> {
    let store = open_store(&app, &state).await?;
    store.rebuild_search_index().map_err(err)
}

/// Counts unread messages again from the read markers, then refreshes the badge and the room list.
#[tauri::command]
pub async fn repair_recount_unread(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CmdResult<UnreadRecount> {
    let store = open_store(&app, &state).await?;
    let result = store.recount_unread().map_err(err)?;
    update_badge(&app, &store);
    if let Ok(engine) = engine(&state).await {
        let _ = engine.events.send(CoreEvent::RoomsChanged);
    }
    Ok(result)
}

/// Deletes the cached messages and starts the history backfill again. Returns the deleted count.
#[tauri::command]
pub async fn repair_clear_cache(app: AppHandle, state: State<'_, AppState>) -> CmdResult<u64> {
    let store = open_store(&app, &state).await?;
    let n = store.clear_message_cache().map_err(err)?;
    update_badge(&app, &store);
    if let Ok(engine) = engine(&state).await {
        engine.ensure_backfill();
        let _ = engine.events.send(CoreEvent::RoomsChanged);
    }
    Ok(n)
}
