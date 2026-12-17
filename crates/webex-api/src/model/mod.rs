//! Data types that mirror the Webex REST API JSON. Field names use camelCase on the wire.

mod meetings;
mod memberships;
mod messages;
mod people;
mod recordings;
mod rooms;
mod teams;
mod transcripts;

pub use meetings::*;
pub use memberships::*;
pub use messages::*;
pub use people::*;
#[allow(unused_imports)]
pub use recordings::*;
pub use rooms::*;
pub use teams::*;
pub use transcripts::*;

use serde::Deserialize;

/// Metadata of a file URL, read from the headers of a HEAD request.
#[derive(Debug, Clone, PartialEq)]
pub struct FileMeta {
    pub name: String,
    pub size: Option<u64>,
    pub mime_type: Option<String>,
}

/// Envelope of all list endpoints: `{ "items": [...] }`.
#[derive(Debug, Clone, Deserialize)]
pub struct ListResponse<T> {
    pub items: Vec<T>,
}
