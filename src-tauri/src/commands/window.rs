//! Commands of the window life cycle. The switch for launch at login reads the system as the
//! truth, because the user can remove the login item in System Settings.

use super::{CmdResult, err};
use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;

/// True when the system starts rustyex at login.
#[tauri::command]
pub fn autostart_status(app: AppHandle) -> CmdResult<bool> {
    app.autolaunch().is_enabled().map_err(err)
}

/// Turns launch at login on or off and returns the state that the system reports.
#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> CmdResult<bool> {
    let manager = app.autolaunch();
    if enabled {
        manager.enable().map_err(err)?;
    } else {
        manager.disable().map_err(err)?;
    }
    manager.is_enabled().map_err(err)
}

/// Turns the translucent sidebar material on or off.
#[tauri::command]
pub fn set_window_vibrancy(app: AppHandle, enabled: bool) -> CmdResult<()> {
    crate::window::set_vibrancy(&app, enabled)
}
