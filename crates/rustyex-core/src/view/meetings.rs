//! Views of meetings.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MeetingView {
    pub id: String,
    pub title: String,
    pub start: DateTime<Utc>,
    pub end: DateTime<Utc>,
    pub web_link: String,
    pub host_display_name: Option<String>,
    pub meeting_number: Option<String>,
    pub room_id: Option<String>,
    /// Set when the meeting is one occurrence of a recurring series.
    #[serde(default)]
    pub series_id: Option<String>,
    #[serde(default)]
    pub timezone: Option<String>,
    /// Recurrence rule of the series, for example `FREQ=WEEKLY;COUNT=4`.
    #[serde(default)]
    pub recurrence: Option<String>,
    #[serde(default)]
    pub sip_address: Option<String>,
    #[serde(default)]
    pub agenda: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoomMeetingInfo {
    pub meeting_link: Option<String>,
    pub sip_address: Option<String>,
    pub meeting_number: Option<String>,
}

/// Input of `create_meeting` and `update_meeting`. Mirrored in `src/lib/types/meetings.ts`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NewMeeting {
    pub title: String,
    pub start: DateTime<Utc>,
    pub end: DateTime<Utc>,
    /// IANA name such as `Europe/Berlin`.
    pub timezone: Option<String>,
    /// RFC 2445 rule. `None` means a single meeting.
    pub recurrence: Option<String>,
    pub agenda: Option<String>,
    pub room_id: Option<String>,
    /// Email addresses. Webex takes them on create only.
    #[serde(default)]
    pub invitees: Vec<String>,
    /// "occurrence" or "series". Used by update and cancel of a recurring meeting.
    #[serde(default)]
    pub scope: Option<String>,
    /// Ask Webex to mail the invitees. Defaults to true.
    #[serde(default)]
    pub send_email: Option<bool>,
}
