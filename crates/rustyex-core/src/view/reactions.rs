//! Views of reactions and read receipts.

use serde::{Deserialize, Serialize};

/// One reaction of one person. The bridge sends the full list of a message to the core.
/// A person that Webex does not name has an id that starts with `unknown:`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReactionView {
    pub emoji: String,
    pub person_id: String,
    /// Milliseconds since the Unix epoch.
    pub created: i64,
}

/// All reactions of one emoji on one message.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReactionSummary {
    pub message_id: String,
    pub emoji: String,
    pub count: u32,
    /// Ids of the people who reacted, without the ones that Webex does not name.
    pub person_ids: Vec<String>,
    /// Reaction times in milliseconds since the Unix epoch, in the order of person_ids. Zero means unknown.
    #[serde(default)]
    pub times: Vec<i64>,
    pub mine: bool,
}

/// The newest message that one person read in a space.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SeenView {
    pub person_id: String,
    pub last_seen_id: Option<String>,
    /// Milliseconds since the Unix epoch.
    pub last_seen_at: Option<i64>,
}
