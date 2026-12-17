use serde::{Deserialize, Serialize};

/// One entry of `phoneNumbers` in the People API.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct PhoneNumber {
    #[serde(default, rename = "type")]
    pub kind: Option<String>,
    #[serde(default)]
    pub value: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    pub id: String,
    #[serde(default)]
    pub emails: Vec<String>,
    pub display_name: String,
    #[serde(default)]
    pub nick_name: Option<String>,
    #[serde(default)]
    pub avatar: Option<String>,
    #[serde(default)]
    pub org_id: Option<String>,
    /// Presence, for example `active`, `inactive`, `DoNotDisturb`, `meeting`, `call`, `OutOfOffice`, `presenting`.
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub phone_numbers: Vec<PhoneNumber>,
    /// Job title. The API returns it only when the directory has one.
    #[serde(default)]
    pub title: Option<String>,
    /// Department. The API returns it only when the directory has one.
    #[serde(default)]
    pub department: Option<String>,
    /// Time of the last activity as the API sends it.
    #[serde(default)]
    pub last_activity: Option<String>,
}
