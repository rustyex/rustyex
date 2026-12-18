//! Events that the engine sends to the UI.

use crate::view::MessageView;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum CoreEvent {
    RoomsChanged,
    /// The outbox changed. The UI loads the list again.
    OutboxChanged,
    MessageAdded {
        message: MessageView,
    },
    /// A message was edited. The UI replaces the message with the same id.
    MessageUpdated {
        message: MessageView,
    },
    MessageRemoved {
        message_id: String,
        room_id: String,
    },
    /// "online", "connecting", "offline"
    ConnectionChanged {
        status: String,
    },
    SyncError {
        error: String,
    },
    /// I read a space in rustyex. The bridge sends `message_id` to Webex as last seen.
    ReadMarkerChanged {
        room_id: String,
        message_id: String,
    },
    /// Another client of mine read a space. The bridge reads the new marker from Webex.
    ReadMarkerMoved {
        room_id: String,
        message_id: String,
    },
    /// Someone else types in a space. The UI shows the name for a few seconds.
    Typing {
        room_id: String,
        person_id: String,
        name: String,
    },
    /// An OAuth refresh made a new access token. The UI passes it to the call SDK.
    TokenRefreshed,
    /// The background refresh keeps failing and the session may end soon. The UI shows a banner
    /// with a log in button. The next `TokenRefreshed` clears it.
    RefreshFailed,
    /// The refresh token ended or Webex rejected it. The UI asks the user to log in again.
    SessionEnded,
    /// The user clicked a notification. The UI opens the space and highlights the message.
    OpenMessage {
        room_id: String,
        message_id: String,
    },
    /// The user focused the window within 10 seconds of a meeting reminder. The UI joins the meeting.
    JoinMeeting {
        title: String,
        web_link: String,
    },
}
