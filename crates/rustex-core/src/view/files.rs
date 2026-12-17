//! Views of files.

use serde::{Deserialize, Serialize};

/// Metadata of a Webex file URL. Fetched with a HEAD request and cached.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileInfo {
    pub url: String,
    pub name: String,
    pub size: Option<u64>,
    pub mime_type: Option<String>,
}
