//! Draft commands. T2.4 owns this file.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use serde::Serialize;
use tauri::State;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftView {
    pub scope: String,
    pub markdown: String,
    pub updated: i64,
}

/// Saves the draft of a room or thread. Empty text deletes it.
#[tauri::command]
pub async fn save_draft(
    state: State<'_, AppState>,
    scope: String,
    markdown: String,
) -> CmdResult<()> {
    let engine = engine(&state).await?;
    engine.store.save_draft(&scope, &markdown).map_err(err)
}

/// Returns all saved drafts, newest first.
#[tauri::command]
pub async fn drafts(state: State<'_, AppState>) -> CmdResult<Vec<DraftView>> {
    let engine = engine(&state).await?;
    let rows = engine.store.list_drafts().map_err(err)?;
    Ok(rows
        .into_iter()
        .map(|d| DraftView {
            scope: d.scope,
            markdown: d.markdown,
            updated: d.updated,
        })
        .collect())
}
