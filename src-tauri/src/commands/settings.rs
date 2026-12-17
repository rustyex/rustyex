//! Settings commands.

use super::{CmdResult, err};
use rustex_core::settings::Settings;

#[tauri::command]
pub async fn get_settings() -> CmdResult<Settings> {
    Settings::load().map_err(err)
}

#[tauri::command]
pub async fn save_settings(settings: Settings) -> CmdResult<()> {
    settings.save().map_err(err)
}
