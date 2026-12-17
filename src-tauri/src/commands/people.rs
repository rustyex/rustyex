//! People commands: directory search, profiles and presence.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use rustyex_core::{PersonProfile, PersonStatus, PersonView, PersonalRoom};
use tauri::State;

#[tauri::command]
pub async fn search_people(
    state: State<'_, AppState>,
    query: String,
) -> CmdResult<Vec<PersonView>> {
    engine(&state)
        .await?
        .search_people(&query)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn person_profile(
    state: State<'_, AppState>,
    person_id: String,
) -> CmdResult<PersonProfile> {
    engine(&state)
        .await?
        .person_profile(&person_id)
        .await
        .map_err(err)
}

/// Presence of many people in one batched call.
#[tauri::command]
pub async fn people_status(
    state: State<'_, AppState>,
    ids: Vec<String>,
) -> CmdResult<Vec<PersonStatus>> {
    engine(&state).await?.people_status(&ids).await.map_err(err)
}

/// My personal meeting room. `null` when the account has no access to it.
#[tauri::command]
pub async fn personal_room(state: State<'_, AppState>) -> CmdResult<Option<PersonalRoom>> {
    engine(&state).await?.personal_room().await.map_err(err)
}
