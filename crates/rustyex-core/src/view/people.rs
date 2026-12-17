//! Views of people, profiles and members.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PersonView {
    pub id: String,
    pub display_name: String,
    pub email: Option<String>,
    pub avatar: Option<String>,
    /// Presence from the People API. `None` when the API sends none.
    pub status: Option<String>,
    /// Job title. `None` when the directory has none.
    #[serde(default)]
    pub title: Option<String>,
    /// Department. `None` when the directory has none.
    #[serde(default)]
    pub department: Option<String>,
}

/// One phone number of a person.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PhoneView {
    pub kind: Option<String>,
    pub value: String,
}

/// Fields of the profile card. Only what GET /people/{id} returns.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PersonProfile {
    pub id: String,
    pub display_name: String,
    pub emails: Vec<String>,
    pub phone_numbers: Vec<PhoneView>,
    pub title: Option<String>,
    pub department: Option<String>,
    pub status: Option<String>,
    pub last_activity: Option<String>,
    pub avatar: Option<String>,
    /// SIP address of the personal room. `None` when the person has none.
    #[serde(default)]
    pub personal_room_sip: Option<String>,
    /// Link of the personal room, derived from the SIP address.
    #[serde(default)]
    pub personal_room_link: Option<String>,
    #[serde(default)]
    pub nickname: Option<String>,
    /// All SIP addresses, the personal room first.
    #[serde(default)]
    pub sip_addresses: Vec<String>,
    #[serde(default)]
    pub extension: Option<String>,
    #[serde(default)]
    pub manager_name: Option<String>,
    #[serde(default)]
    pub manager_id: Option<String>,
    /// The first address as one line.
    #[serde(default)]
    pub address: Option<String>,
    /// IANA time zone, for example `Europe/Berlin`.
    #[serde(default)]
    pub timezone: Option<String>,
    #[serde(default)]
    pub created: Option<String>,
    /// `person`, `bot` or `appuser`.
    #[serde(default)]
    pub person_type: Option<String>,
}

/// Presence of one person.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PersonStatus {
    pub id: String,
    pub status: Option<String>,
}

/// My personal meeting room.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PersonalRoom {
    pub topic: Option<String>,
    pub link: Option<String>,
    pub sip_address: Option<String>,
    pub meeting_number: Option<String>,
    pub host_pin: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MemberView {
    pub membership_id: String,
    pub person_id: String,
    pub display_name: String,
    pub email: Option<String>,
    pub avatar: Option<String>,
    pub is_moderator: bool,
    pub status: Option<String>,
}
