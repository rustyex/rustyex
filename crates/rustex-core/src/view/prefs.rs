//! Local per room preferences.

use serde::{Deserialize, Serialize};

/// Which messages of a room raise a desktop notification.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum NotifyLevel {
    /// Every message from someone else.
    #[default]
    All,
    /// Only messages that mention me. Direct spaces still notify for every message.
    Mentions,
    /// No notifications.
    Off,
}

impl NotifyLevel {
    pub fn as_str(self) -> &'static str {
        match self {
            NotifyLevel::All => "all",
            NotifyLevel::Mentions => "mentions",
            NotifyLevel::Off => "off",
        }
    }

    /// Reads the stored text. Unknown text means `All`.
    pub fn parse(s: &str) -> Self {
        match s {
            "mentions" => NotifyLevel::Mentions,
            "off" => NotifyLevel::Off,
            _ => NotifyLevel::All,
        }
    }

    /// True when a message raises a desktop notification at this level.
    /// A muted room acts like `Off`.
    pub fn allows(self, muted: bool, is_direct: bool, mentions_me: bool) -> bool {
        if muted {
            return false;
        }
        match self {
            NotifyLevel::All => true,
            NotifyLevel::Mentions => is_direct || mentions_me,
            NotifyLevel::Off => false,
        }
    }
}

/// Local, per room preferences.
///
/// `notify` is `None` when the caller does not set it. A write with `None` keeps the stored level.
/// A read always returns `Some`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoomPrefs {
    pub pinned: bool,
    pub muted: bool,
    pub folder: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub notify: Option<NotifyLevel>,
}
