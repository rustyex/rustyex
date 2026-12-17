//! Views of the signed in person and of rooms.

use super::prefs::NotifyLevel;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MeView {
    pub id: String,
    pub display_name: String,
    pub email: Option<String>,
    pub avatar: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoomView {
    pub id: String,
    pub title: String,
    pub is_direct: bool,
    pub team_id: Option<String>,
    pub team_name: Option<String>,
    pub last_activity: Option<DateTime<Utc>>,
    pub unread_count: u32,
    pub pinned: bool,
    pub muted: bool,
    pub folder: Option<String>,
    /// Picture of the other person in a direct room. `None` for group rooms.
    pub avatar: Option<String>,
    /// Plain text of the newest cached top level message, at most 140 chars.
    pub last_message: Option<String>,
    /// Display name of the author of `last_message`.
    pub last_author: Option<String>,
    /// Unread messages that mention me, including thread replies.
    pub mention_count: u32,
    pub is_locked: bool,
    /// Description of the space. Empty for direct rooms.
    pub description: Option<String>,
    /// Part of `unread_count` that comes from unread thread replies.
    pub thread_unread: u32,
    /// Id of the other person in a direct room, when the cache knows them.
    pub person_id: Option<String>,
    /// Email of the other person in a direct room.
    pub person_email: Option<String>,
    /// Person who created the space.
    pub creator_id: Option<String>,
    /// I am a moderator of the space, as far as the cache knows.
    pub is_moderator: bool,
    /// My membership id in the space, when the cache knows it.
    pub my_membership_id: Option<String>,
    /// Which messages raise a desktop notification.
    #[serde(default)]
    pub notify: NotifyLevel,
    /// Announcement mode. Only moderators can post.
    #[serde(default)]
    pub is_announcement_only: bool,
}

/// Live details of one space, for the details panel and the menu.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SpaceDetails {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub is_direct: bool,
    pub is_locked: bool,
    /// Announcement mode. Only moderators can post.
    #[serde(default)]
    pub is_announcement_only: bool,
    pub created: DateTime<Utc>,
    pub creator_id: Option<String>,
    pub creator_name: Option<String>,
    pub team_id: Option<String>,
    pub team_name: Option<String>,
    pub meeting_link: Option<String>,
    pub sip_address: Option<String>,
    pub meeting_number: Option<String>,
    /// I am a moderator of the space.
    pub is_moderator: bool,
    /// I am a moderator or the creator, so I can delete the space.
    pub can_delete: bool,
}
