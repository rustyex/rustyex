//! Meeting transcripts and meeting summaries. Webex makes both for ended meeting instances.
//! Untested against the real API. The paths come from the public reference.

use chrono::{DateTime, Duration, SecondsFormat, Utc};
use serde_json::Value;

use super::{WebexClient, api_msg};
use crate::error::{Error, Result};
use crate::model::*;

/// The list endpoint accepts a range of at most 30 days.
const WINDOW_DAYS: i64 = 30;
/// At most one year of windows.
const MAX_WINDOWS: usize = 13;
/// A transcript text above this size is an error.
const MAX_TEXT_BYTES: usize = 8 * 1024 * 1024;

impl WebexClient {
    /// GET /meetingTranscripts between `from` and `to`. Needs meeting:transcripts_read.
    /// The endpoint takes 30 days at most, so this asks window by window and joins the answers.
    /// A 403 means the token lacks the scope or the site has no transcripts.
    pub async fn list_meeting_transcripts(
        &self,
        from: DateTime<Utc>,
        to: DateTime<Utc>,
    ) -> Result<Vec<MeetingTranscript>> {
        let mut out: Vec<MeetingTranscript> = Vec::new();
        let mut end = to;
        for _ in 0..MAX_WINDOWS {
            if end <= from {
                break;
            }
            let start = (end - Duration::days(WINDOW_DAYS)).max(from);
            let mut url = self.url(&["meetingTranscripts"])?;
            url.query_pairs_mut()
                .append_pair("from", &start.to_rfc3339_opts(SecondsFormat::Secs, true))
                .append_pair("to", &end.to_rfc3339_opts(SecondsFormat::Secs, true))
                .append_pair("max", "100");
            let page: Vec<MeetingTranscript> = self.list_all(url).await?;
            for t in page {
                if !out.iter().any(|o| o.id == t.id) {
                    out.push(t);
                }
            }
            end = start;
        }
        out.sort_by_key(|t| std::cmp::Reverse(t.start_time));
        Ok(out)
    }

    /// GET /meetingTranscripts/{id}/download?format=txt|vtt. Returns the text.
    pub async fn download_meeting_transcript(&self, id: &str, format: &str) -> Result<String> {
        let format = if format == "vtt" { "vtt" } else { "txt" };
        let mut url = self.url(&["meetingTranscripts", id, "download"])?;
        url.query_pairs_mut().append_pair("format", format);
        let resp = self.execute(|| self.http.get(url.clone())).await?;
        let bytes = resp.bytes().await?;
        if bytes.len() > MAX_TEXT_BYTES {
            return Err(api_msg("the transcript is too large to show".into()));
        }
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }

    /// GET /meetingSummaries?meetingId=... Needs meeting:summaries_read.
    /// Returns None when Webex has no summary for the meeting (HTTP 404).
    pub async fn get_meeting_summary(&self, meeting_id: &str) -> Result<Option<MeetingSummary>> {
        let mut url = self.url(&["meetingSummaries"])?;
        url.query_pairs_mut().append_pair("meetingId", meeting_id);
        let resp = match self.execute(|| self.http.get(url.clone())).await {
            Ok(r) => r,
            Err(Error::Api { status: 404, .. }) => return Ok(None),
            Err(e) => return Err(e),
        };
        let body: Value = serde_json::from_slice(&resp.bytes().await?)?;
        // The answer may be one object or a list in "items".
        let one = match body.get("items").and_then(Value::as_array) {
            Some(items) => match items.first() {
                Some(v) => v.clone(),
                None => return Ok(None),
            },
            None => body,
        };
        Ok(Some(serde_json::from_value(one)?))
    }
}
