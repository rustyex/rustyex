//! Forward commands. Spec S12.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use rustyex_core::MessageView;
use tauri::State;

/// Forwards a message with its files to a space or to a person. Set exactly one target.
#[tauri::command]
pub async fn forward_message(
    state: State<'_, AppState>,
    message_id: String,
    target_room_id: Option<String>,
    target_email: Option<String>,
    comment: String,
) -> CmdResult<MessageView> {
    engine(&state)
        .await?
        .forward_message(
            &message_id,
            target_room_id.as_deref(),
            target_email.as_deref(),
            &comment,
        )
        .await
        .map_err(err)
}
