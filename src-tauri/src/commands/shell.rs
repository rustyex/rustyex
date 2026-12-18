//! Commands of the menu bar item and the global shortcut.

use super::{CmdResult, err};
use crate::shell::{self, TrayInfo};
use tauri::AppHandle;

/// Updates the dock badge and the menu bar item with the unread count, the next meeting and the quiet hours state.
#[tauri::command]
pub fn update_tray(app: AppHandle, info: TrayInfo) -> CmdResult<()> {
    // The UI count leaves out archived and low priority spaces. The dock badge shows the same number.
    crate::notify::set_ui_badge(&app, info.unread);
    shell::update(&app, info).map_err(err)
}

/// Sets the system wide shortcut. An empty text turns it off.
#[tauri::command]
pub fn set_global_hotkey(app: AppHandle, accelerator: String) -> CmdResult<()> {
    shell::set_hotkey(&app, &accelerator)
}
