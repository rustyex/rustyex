//! Space commands: list, prefs, create, rename, members and delete.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use rustyex_core::{CoreEvent, MemberView, RoomPrefs, RoomView, SpaceDetails};
use tauri::State;

#[tauri::command]
pub async fn rooms(state: State<'_, AppState>) -> CmdResult<Vec<RoomView>> {
    engine(&state).await?.store.rooms().map_err(err)
}

#[tauri::command]
pub async fn set_room_prefs(
    state: State<'_, AppState>,
    room_id: String,
    prefs: RoomPrefs,
) -> CmdResult<()> {
    let engine = engine(&state).await?;
    engine.store.set_room_prefs(&room_id, &prefs).map_err(err)?;
    let _ = engine.events.send(CoreEvent::RoomsChanged);
    Ok(())
}

#[tauri::command]
pub async fn members(state: State<'_, AppState>, room_id: String) -> CmdResult<Vec<MemberView>> {
    engine(&state).await?.members(&room_id).await.map_err(err)
}

#[tauri::command]
pub async fn create_space(
    state: State<'_, AppState>,
    title: String,
    emails: Vec<String>,
) -> CmdResult<RoomView> {
    engine(&state)
        .await?
        .create_space(&title, &emails)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn rename_space(
    state: State<'_, AppState>,
    room_id: String,
    title: String,
) -> CmdResult<()> {
    engine(&state)
        .await?
        .rename_space(&room_id, &title)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn add_member(
    state: State<'_, AppState>,
    room_id: String,
    email: String,
) -> CmdResult<MemberView> {
    engine(&state)
        .await?
        .add_member(&room_id, &email)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn remove_member(state: State<'_, AppState>, membership_id: String) -> CmdResult<()> {
    engine(&state)
        .await?
        .remove_member(&membership_id)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn leave_space(state: State<'_, AppState>, room_id: String) -> CmdResult<()> {
    engine(&state)
        .await?
        .leave_space(&room_id)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn start_direct(
    state: State<'_, AppState>,
    email: String,
    markdown: String,
) -> CmdResult<RoomView> {
    engine(&state)
        .await?
        .start_direct(&email, &markdown)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn update_space(
    state: State<'_, AppState>,
    room_id: String,
    title: String,
    description: String,
) -> CmdResult<()> {
    engine(&state)
        .await?
        .update_space(&room_id, &title, &description)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn delete_space(state: State<'_, AppState>, room_id: String) -> CmdResult<()> {
    engine(&state)
        .await?
        .delete_space(&room_id)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn hide_direct(
    state: State<'_, AppState>,
    room_id: String,
    hidden: bool,
) -> CmdResult<()> {
    engine(&state)
        .await?
        .hide_direct(&room_id, hidden)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn set_moderator(
    state: State<'_, AppState>,
    membership_id: String,
    moderator: bool,
) -> CmdResult<MemberView> {
    engine(&state)
        .await?
        .set_moderator(&membership_id, moderator)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn set_locked(
    state: State<'_, AppState>,
    room_id: String,
    locked: bool,
) -> CmdResult<()> {
    engine(&state)
        .await?
        .set_locked(&room_id, locked)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn set_announcement_only(
    state: State<'_, AppState>,
    room_id: String,
    on: bool,
) -> CmdResult<()> {
    engine(&state)
        .await?
        .set_announcement_only(&room_id, on)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn space_details(state: State<'_, AppState>, room_id: String) -> CmdResult<SpaceDetails> {
    engine(&state)
        .await?
        .space_details(&room_id)
        .await
        .map_err(err)
}
