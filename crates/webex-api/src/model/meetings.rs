use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// A meeting from GET /meetings.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Meeting {
    pub id: String,
    #[serde(default)]
    pub title: String,
    pub start: DateTime<Utc>,
    pub end: DateTime<Utc>,
    #[serde(default)]
    pub web_link: String,
    #[serde(default)]
    pub host_display_name: Option<String>,
    #[serde(default)]
    pub meeting_number: Option<String>,
    /// TODO: check in the docs that GET /meetings returns the space id for scheduled meetings.
    #[serde(default)]
    pub room_id: Option<String>,
    /// Id of the series when this meeting is one occurrence of a recurring series.
    #[serde(default)]
    pub meeting_series_id: Option<String>,
    /// "meetingSeries", "scheduledMeeting" or "meeting".
    #[serde(default)]
    pub meeting_type: Option<String>,
    /// IANA time zone of the meeting.
    #[serde(default)]
    pub timezone: Option<String>,
    /// Recurrence rule in RFC 2445 form, for example `FREQ=WEEKLY;INTERVAL=1;COUNT=10`.
    #[serde(default)]
    pub recurrence: Option<String>,
    #[serde(default)]
    pub sip_address: Option<String>,
    #[serde(default)]
    pub agenda: Option<String>,
}

/// An invitee in the body of POST /meetings.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MeetingInvitee {
    pub email: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub display_name: Option<String>,
    #[serde(default)]
    pub co_host: bool,
}

/// Body of POST /meetings and PUT /meetings/{id}.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NewMeetingBody {
    pub title: String,
    pub start: String,
    pub end: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timezone: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recurrence: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agenda: Option<String>,
    /// Not confirmed in the reference page. Webex ignores unknown fields.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub room_id: Option<String>,
    /// Only POST accepts invitees. Edits use /meetingInvitees.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub invitees: Vec<MeetingInvitee>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub send_email: Option<bool>,
}

/// Answer of GET /rooms/{id}/meetingInfo.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoomMeeting {
    #[serde(default)]
    pub meeting_link: Option<String>,
    #[serde(default)]
    pub sip_address: Option<String>,
    #[serde(default)]
    pub meeting_number: Option<String>,
}

/// Answer of GET /meetingPreferences/personalMeetingRoom.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PersonalMeetingRoom {
    #[serde(default)]
    pub topic: Option<String>,
    #[serde(default)]
    pub host_pin: Option<String>,
    #[serde(default)]
    pub personal_meeting_room_link: Option<String>,
    #[serde(default)]
    pub sip_address: Option<String>,
    #[serde(default)]
    pub telephony: Option<PersonalTelephony>,
}

/// The `telephony` part of the personal room. `access_code` is the meeting number.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PersonalTelephony {
    #[serde(default)]
    pub access_code: Option<String>,
}
