//! Settings commands.
//!
//! The OAuth client secret never stays in settings.toml. It goes to the credential store, the
//! keychain in release builds. The webview only sees SECRET_SAVED when a secret exists.

use super::{CmdResult, err};
use crate::state::AppState;
use rustyex_core::{auth, settings::Settings};
use tauri::{AppHandle, Manager};

/// Stands in for the client secret in the webview. Saving it back changes nothing.
pub const SECRET_SAVED: &str = "saved-in-keychain";

/// Moves a client secret from the settings file to the credential store. Returns true when it moved one.
pub fn migrate_secret(s: &mut Settings) -> CmdResult<bool> {
    match s.oauth_client_secret.take() {
        Some(v) if !v.trim().is_empty() && v != SECRET_SAVED => {
            auth::save_client_secret(&v).map_err(err)?;
            Ok(true)
        }
        _ => Ok(false),
    }
}

#[tauri::command]
pub async fn get_settings() -> CmdResult<Settings> {
    let mut s = Settings::load().map_err(err)?;
    if migrate_secret(&mut s)? {
        s.save().map_err(err)?;
    }
    if auth::load_client_secret().map_err(err)?.is_some() {
        s.oauth_client_secret = Some(SECRET_SAVED.into());
    }
    Ok(s)
}

/// An empty secret clears the stored one. SECRET_SAVED or no secret keeps it.
#[tauri::command]
pub async fn save_settings(app: AppHandle, mut settings: Settings) -> CmdResult<()> {
    match settings.oauth_client_secret.as_deref() {
        Some("") => auth::clear_client_secret().map_err(err)?,
        _ => {
            migrate_secret(&mut settings)?;
        }
    }
    settings.oauth_client_secret = None;
    crate::window::set_keep_running(settings.keep_running);
    settings.save().map_err(err)?;
    // Focus mode changes which spaces count in the dock badge.
    let engine = app.state::<AppState>().engine.read().await.clone();
    if let Some(engine) = engine {
        crate::notify::update_badge(&app, &engine.store);
    }
    Ok(())
}
