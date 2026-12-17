//! Commands for the meetings of the Mac calendar. The UI asks for permission first.

use super::{CmdResult, err};
use crate::calendar::{self, CalendarAccess, CalendarEvent};
use chrono::DateTime;

/// The state of the calendar permission. It never shows a prompt.
#[tauri::command]
pub fn calendar_access() -> CalendarAccess {
    calendar::access()
}

/// Shows the system prompt when the user has not decided yet. Returns the new state.
#[tauri::command]
pub async fn calendar_request_access() -> CmdResult<CalendarAccess> {
    tokio::task::spawn_blocking(calendar::request_access)
        .await
        .map_err(err)
}

/// Events with a Webex, Zoom, Teams or Meet link between two RFC 3339 times.
/// Returns an empty list when the permission is missing.
#[tauri::command]
pub async fn calendar_events(from: String, to: String) -> CmdResult<Vec<CalendarEvent>> {
    let from = DateTime::parse_from_rfc3339(&from).map_err(err)?.timestamp() as f64;
    let to = DateTime::parse_from_rfc3339(&to).map_err(err)?.timestamp() as f64;
    tokio::task::spawn_blocking(move || calendar::events(from, to))
        .await
        .map_err(err)
}
