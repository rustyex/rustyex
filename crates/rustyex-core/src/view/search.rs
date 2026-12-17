//! Views of search results.

use super::messages::MessageView;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub message: MessageView,
    pub room_title: String,
    /// Text with matches wrapped in <mark> tags.
    pub snippet: String,
}

/// Filters of a message search. Every field is optional. The query text can also carry them
/// as tokens such as `from:anna`. A token wins over the field.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct SearchFilters {
    /// Part of the author name or email, or the person id. `me` means myself.
    pub from: Option<String>,
    /// Exact space id.
    pub room_id: Option<String>,
    /// Part of the space title.
    pub room: Option<String>,
    /// Day (YYYY-MM-DD) or RFC 3339 time. Matches messages from that time on.
    pub after: Option<String>,
    /// Day (YYYY-MM-DD) or RFC 3339 time. Matches messages before that time.
    pub before: Option<String>,
    pub has_file: bool,
    pub mentions_me: bool,
}

/// A file in a message, found by name.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileHit {
    pub url: String,
    /// Empty while the name is not known yet.
    pub name: String,
    pub size: Option<u64>,
    pub mime_type: Option<String>,
    pub room_id: String,
    pub room_title: String,
    pub message_id: String,
    pub created: DateTime<Utc>,
}

/// How much history the cache holds.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IndexStatus {
    pub messages: u64,
    pub oldest: Option<DateTime<Utc>>,
    pub rooms_total: u64,
    pub rooms_done: u64,
    pub files_total: u64,
    pub files_named: u64,
    /// The backfill switch.
    pub enabled: bool,
    /// The backfill worker runs.
    pub running: bool,
}
