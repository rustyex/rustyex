use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use super::rooms::RoomType;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: String,
    pub room_id: String,
    #[serde(default)]
    pub room_type: Option<RoomType>,
    /// Set when the message is a reply in a thread.
    #[serde(default)]
    pub parent_id: Option<String>,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub markdown: Option<String>,
    #[serde(default)]
    pub html: Option<String>,
    /// URLs of attached files.
    #[serde(default)]
    pub files: Vec<String>,
    pub person_id: String,
    #[serde(default)]
    pub person_email: Option<String>,
    #[serde(default)]
    pub mentioned_people: Vec<String>,
    /// Group mentions, for example `["all"]` for @all.
    #[serde(default)]
    pub mentioned_groups: Vec<String>,
    pub created: DateTime<Utc>,
    #[serde(default)]
    pub updated: Option<DateTime<Utc>>,
    /// Raw attachments, for example adaptive cards. `GET /messages` returns them with the message.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub attachments: Vec<serde_json::Value>,
}

/// Content type of an adaptive card attachment.
pub const ADAPTIVE_CARD_TYPE: &str = "application/vnd.microsoft.card.adaptive";

/// The attachments of one message from GET /messages. Other fields are ignored.
/// Each attachment is kept as raw JSON: `{"contentType": "...", "content": {...}}`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MessageCards {
    pub id: String,
    #[serde(default)]
    pub attachments: Vec<serde_json::Value>,
}

/// Body for POST /attachment/actions.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NewAttachmentAction {
    /// Always "submit".
    #[serde(rename = "type")]
    pub kind: String,
    pub message_id: String,
    pub inputs: serde_json::Value,
}

/// Response of POST /attachment/actions.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentAction {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub message_id: Option<String>,
}

/// Body for POST /messages. Set exactly one of `room_id` or `to_person_email`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NewMessage {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub room_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub to_person_email: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub markdown: Option<String>,
}

/// A local file to upload with a message.
#[derive(Debug, Clone)]
pub struct Attachment {
    pub file_name: String,
    pub mime_type: String,
    pub bytes: Vec<u8>,
}

/// Query for GET /messages.
#[derive(Debug, Clone, Default)]
pub struct MessageQuery {
    pub room_id: String,
    pub parent_id: Option<String>,
    /// Return messages sent before this time.
    pub before: Option<DateTime<Utc>>,
    /// Return messages sent before this message id.
    pub before_message: Option<String>,
    pub max: Option<u32>,
}
