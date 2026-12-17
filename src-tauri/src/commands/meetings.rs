//! Meeting commands.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use chrono::{DateTime, Utc};
use rustyex_core::{MeetingView, NewMeeting, RoomMeetingInfo};
use tauri::{AppHandle, State};

/// Scheduled meetings. Without a range the answer covers one hour ago to seven days ahead.
#[tauri::command]
pub async fn meetings(
    state: State<'_, AppState>,
    from: Option<DateTime<Utc>>,
    to: Option<DateTime<Utc>>,
) -> CmdResult<Vec<MeetingView>> {
    engine(&state)
        .await?
        .meetings_in(from, to)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn room_meeting_info(
    state: State<'_, AppState>,
    room_id: String,
) -> CmdResult<RoomMeetingInfo> {
    engine(&state)
        .await?
        .room_meeting_info(&room_id)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn create_meeting(
    state: State<'_, AppState>,
    input: NewMeeting,
) -> CmdResult<MeetingView> {
    engine(&state)
        .await?
        .create_meeting(input)
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn update_meeting(
    state: State<'_, AppState>,
    meeting_id: String,
    input: NewMeeting,
) -> CmdResult<MeetingView> {
    engine(&state)
        .await?
        .update_meeting(&meeting_id, input)
        .await
        .map_err(err)
}

/// `scope` is "occurrence" or "series". `send_email` defaults to true.
#[tauri::command]
pub async fn cancel_meeting(
    state: State<'_, AppState>,
    meeting_id: String,
    scope: Option<String>,
    send_email: Option<bool>,
) -> CmdResult<()> {
    engine(&state)
        .await?
        .cancel_meeting(&meeting_id, scope.as_deref(), send_email.unwrap_or(true))
        .await
        .map_err(err)
}

/// Meetings that start within one minute. Each meeting is returned once.
#[tauri::command]
pub async fn due_meeting_reminders(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CmdResult<Vec<MeetingView>> {
    let due = engine(&state)
        .await?
        .due_meeting_reminders()
        .await
        .map_err(err)?;
    for meeting in &due {
        crate::notify::notify_meeting(&app, meeting);
    }
    Ok(due)
}
