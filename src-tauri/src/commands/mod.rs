//! Tauri commands. Errors are returned to the UI as strings.
//! Core events are forwarded to the window as the Tauri event "core-event".
//! One file per area. Each file owns its commands.

pub mod avatars;
pub mod calendar;
pub mod cards;
pub mod desk;
pub mod drafts;
pub mod export;
pub mod files;
pub mod forward;
pub mod linkpreview;
pub mod llm;
pub mod mcp;
pub mod meetings;
pub mod messages;
pub mod outbox;
pub mod people;
pub mod prefs;
pub mod reactions;
pub mod read;
pub mod recordings;
pub mod repair;
pub mod rooms;
pub mod saved;
pub mod sdk;
pub mod sdkhttp;
pub mod sdkws;
pub mod search;
pub mod session;
pub mod settings;
pub mod shell;
pub mod sound;
pub mod spotlight;
pub mod sync;
pub mod teams;
pub mod transcribe;
pub mod webex_notes;
pub mod window;

use crate::state::AppState;
use rustyex_core::{Engine, Store};
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};

pub(crate) type CmdResult<T> = Result<T, String>;

pub(crate) fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

pub(crate) async fn engine(state: &State<'_, AppState>) -> CmdResult<Arc<Engine>> {
    state
        .engine
        .read()
        .await
        .clone()
        .ok_or_else(|| "not logged in".to_string())
}

pub(crate) async fn open_store(
    app: &AppHandle,
    state: &State<'_, AppState>,
) -> CmdResult<Arc<Store>> {
    if let Some(s) = state.store.read().await.clone() {
        return Ok(s);
    }
    let dir = app.path().app_data_dir().map_err(err)?;
    std::fs::create_dir_all(&dir).map_err(err)?;
    let store = Arc::new(Store::open(&dir.join("cache.db")).map_err(err)?);
    *state.store.write().await = Some(store.clone());
    Ok(store)
}
