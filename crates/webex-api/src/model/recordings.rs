use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// A recording from GET /recordings or GET /recordings/{id}.
/// The detail answer has `temporary_direct_download_links`. The list answer has none.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Recording {
    pub id: String,
    /// The meeting instance. Transcripts and summaries use the same id.
    #[serde(default)]
    pub meeting_id: Option<String>,
    #[serde(default)]
    pub topic: String,
    #[serde(default)]
    pub create_time: Option<DateTime<Utc>>,
    #[serde(default)]
    pub time_recorded: Option<DateTime<Utc>>,
    #[serde(default)]
    pub duration_seconds: Option<u64>,
    #[serde(default)]
    pub size_bytes: Option<u64>,
    #[serde(default)]
    pub format: Option<String>,
    #[serde(default)]
    pub service_type: Option<String>,
    #[serde(default)]
    pub playback_url: Option<String>,
    #[serde(default)]
    pub download_url: Option<String>,
    #[serde(default)]
    pub temporary_direct_download_links: Option<RecordingLinks>,
}

/// Short lived download links of one recording. They expire at `expiration`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecordingLinks {
    #[serde(default)]
    pub recording_download_link: Option<String>,
    #[serde(default)]
    pub audio_download_link: Option<String>,
    #[serde(default)]
    pub transcript_download_link: Option<String>,
    #[serde(default)]
    pub expiration: Option<DateTime<Utc>>,
}
