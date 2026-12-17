//! Live events from the Mercury websocket.
//!
//! The activity payloads on Mercury can be end to end encrypted. This crate does not
//! decrypt them. It maps each activity to a `WebexEvent` with ids only, and the caller
//! fetches the full object through REST.

use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tokio::sync::mpsc;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum WebexEvent {
    /// A message was posted. Fetch it with `get_message`.
    MessageCreated {
        message_id: String,
        room_id: String,
    },
    MessageDeleted {
        message_id: String,
        room_id: String,
    },
    /// Someone read a space up to a message. `actor_uuid` is the raw person uuid from the activity.
    /// The caller compares it with its own user. The activity shape is unconfirmed.
    ReadMarkerMoved {
        room_id: String,
        message_id: String,
        actor_uuid: String,
    },
    /// A message was edited. Fetch it with `get_message`. The activity shape is unconfirmed.
    MessageUpdated {
        message_id: String,
        room_id: String,
    },
    /// Someone types in a space. `actor_uuid` is the raw person uuid from the frame.
    /// The frame shape is unconfirmed. The caller compares the uuid with its own user.
    Typing {
        room_id: String,
        actor_uuid: String,
    },
    /// Rooms changed, for example a new room or a new member.
    RoomUpdated {
        room_id: String,
    },
    /// The websocket connected or reconnected. Callers should resync.
    Connected,
    Disconnected {
        reason: String,
    },
}

/// Receiving side of the event stream. Drop it to close the connection.
pub struct EventStream {
    pub rx: mpsc::Receiver<WebexEvent>,
    pub(crate) device_url: Arc<Mutex<String>>,
}

impl EventStream {
    /// Url of the registered device. It can change when Webex deletes the device and
    /// the stream registers a new one. Store it after each `WebexEvent::Connected`.
    pub fn device_url(&self) -> String {
        self.device_url
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    pub async fn next(&mut self) -> Option<WebexEvent> {
        self.rx.recv().await
    }
}
