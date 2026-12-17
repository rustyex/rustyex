use serde::{Deserialize, Serialize};

/// One entry of `phoneNumbers` in the People API.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct PhoneNumber {
    #[serde(default, rename = "type")]
    pub kind: Option<String>,
    #[serde(default)]
    pub value: String,
}

/// One entry of `sipAddresses` in the People API. The type `personal-room` marks the personal room.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct SipAddress {
    #[serde(default, rename = "type")]
    pub kind: Option<String>,
    #[serde(default)]
    pub value: String,
    #[serde(default, deserialize_with = "null_as_default")]
    pub primary: bool,
}

/// One entry of `addresses` in the People API. Every part is optional.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PersonAddress {
    #[serde(default, rename = "type")]
    pub kind: Option<String>,
    #[serde(default)]
    pub country: Option<String>,
    #[serde(default)]
    pub locality: Option<String>,
    #[serde(default)]
    pub region: Option<String>,
    #[serde(default)]
    pub street_address: Option<String>,
    #[serde(default)]
    pub postal_code: Option<String>,
}

fn null_as_default<'de, D, T>(d: D) -> Result<T, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Default + Deserialize<'de>,
{
    Ok(Option::<T>::deserialize(d)?.unwrap_or_default())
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
    #[serde(default)]
    pub sip_addresses: Vec<SipAddress>,
    /// Job title. The API returns it only when the directory has one.
    #[serde(default)]
    pub title: Option<String>,
    /// Department. The API returns it only when the directory has one.
    #[serde(default)]
    pub department: Option<String>,
    /// Time of the last activity as the API sends it.
    #[serde(default)]
    pub last_activity: Option<String>,
    /// Extension of the phone line.
    #[serde(default)]
    pub extension: Option<String>,
    /// Display name of the manager.
    #[serde(default)]
    pub manager: Option<String>,
    #[serde(default)]
    pub manager_id: Option<String>,
    #[serde(default, deserialize_with = "null_as_default")]
    pub addresses: Vec<PersonAddress>,
    /// IANA time zone, for example `Europe/Berlin`.
    #[serde(default)]
    pub timezone: Option<String>,
    /// Creation time as the API sends it.
    #[serde(default)]
    pub created: Option<String>,
    /// `person`, `bot` or `appuser`.
    #[serde(default, rename = "type")]
    pub kind: Option<String>,
}
