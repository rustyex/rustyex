//! Views of messages and threads.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// A person who replied in a thread. Shown as an avatar on the thread card.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReplyAuthor {
    pub id: String,
    pub name: String,
    pub avatar: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MessageView {
    pub id: String,
    pub room_id: String,
    pub parent_id: Option<String>,
    pub author_id: String,
    pub author_name: String,
    pub author_avatar: Option<String>,
    pub text: String,
    pub html: Option<String>,
    pub files: Vec<String>,
    pub created: DateTime<Utc>,
    pub edited: bool,
    pub is_mine: bool,
    pub reply_count: u32,
    /// True when the mentioned people contain me or "all".
    pub mentions_me: bool,
    /// Replies in this thread that are newer than the thread read marker and not mine.
    pub thread_unread: u32,
    pub last_reply_at: Option<DateTime<Utc>>,
    pub last_reply_author: Option<String>,
    /// Plain text of the newest reply, at most 140 chars.
    pub last_reply_preview: Option<String>,
    /// Up to 3 people who replied, the most recent replier first.
    pub reply_authors: Vec<ReplyAuthor>,
    /// For a reply: display name of the author of the parent message.
    pub parent_author: Option<String>,
    /// For a reply: plain text of the parent message, at most 140 chars.
    pub parent_preview: Option<String>,
}

/// A thread with activity, for the Threads view.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ThreadView {
    /// The parent message. `thread_unread` tells how many replies are new.
    pub parent: MessageView,
    pub room_title: String,
    pub last_activity: DateTime<Utc>,
    /// The newest replies, oldest first, at most 3.
    pub replies: Vec<MessageView>,
}

/// A file for upload. `data_base64` is base64 without a data: prefix.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UploadFile {
    pub file_name: String,
    pub mime_type: String,
    pub data_base64: String,
}
