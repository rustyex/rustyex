//! Commands for links and pop out windows.

use super::{CmdResult, err};
use tauri::AppHandle;

/// Returns the rustyex:// links that arrived and empties the queue. The UI parses them.
#[tauri::command]
pub fn take_deep_links() -> Vec<String> {
    crate::links::take_all()
}

/// Opens a space in its own window, or brings the open window to the front.
#[tauri::command]
pub async fn open_space_window(app: AppHandle, room_id: String, title: String) -> CmdResult<()> {
    crate::popout::open(&app, &room_id, &title).map_err(err)
}
