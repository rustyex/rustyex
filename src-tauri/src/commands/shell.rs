//! Commands of the menu bar item and the global shortcut.

use super::{CmdResult, err};
use crate::shell::{self, TrayInfo};
use tauri::AppHandle;

/// Updates the menu bar item with the unread count, the next meeting and the quiet hours state.
#[tauri::command]
pub fn update_tray(app: AppHandle, info: TrayInfo) -> CmdResult<()> {
    shell::update(&app, info).map_err(err)
}

/// Sets the system wide shortcut. An empty text turns it off.
#[tauri::command]
pub fn set_global_hotkey(app: AppHandle, accelerator: String) -> CmdResult<()> {
    shell::set_hotkey(&app, &accelerator)
}
