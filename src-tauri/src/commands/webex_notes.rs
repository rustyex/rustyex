//! Transcripts and AI summaries that Webex made for past meetings.
//! Both need an optional scope. A missing scope gives a short hint and no error.
//! Untested against the real Webex API.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use chrono::{DateTime, Utc};
use serde::Serialize;
use tauri::State;
use webex_api::{MeetingTranscript, WebexClient};

pub const TRANSCRIPT_SCOPE: &str = "meeting:transcripts_read";
pub const SUMMARY_SCOPE: &str = "meeting:summaries_read";

/// One Webex transcript. Mirrors `WebexTranscriptView` in src/lib/types/recordings.ts.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebexTranscriptView {
    pub id: String,
    /// The meeting instance. A summary needs it.
    pub meeting_id: Option<String>,
    pub scheduled_meeting_id: Option<String>,
    pub series_id: Option<String>,
    pub title: String,
    /// ISO time of the start. Empty when Webex sends none.
    pub started: String,
    pub duration_seconds: Option<u64>,
}

/// The list of transcripts, or a hint when the token lacks the scope.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TranscriptList {
    pub items: Vec<WebexTranscriptView>,
    pub hint: Option<String>,
}

/// The summary of one meeting. Mirrors `WebexSummaryView` in src/lib/types/recordings.ts.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebexSummaryView {
    pub text: String,
    pub action_items: Vec<String>,
}

/// A summary, nothing, or a hint.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SummaryResult {
    pub summary: Option<WebexSummaryView>,
    pub hint: Option<String>,
}

/// A short hint when Webex refused because of a missing scope. None for other errors.
pub fn scope_hint(e: &webex_api::Error, scope: &str) -> Option<String> {
    let denied = match e {
        webex_api::Error::Api {
            status, message, ..
        } => *status == 403 || message.to_ascii_lowercase().contains("scope"),
        _ => false,
    };
    denied.then(|| {
        format!(
            "Webex did not allow this. It needs the optional scope {scope}. See the login steps in the README."
        )
    })
}

fn view(t: MeetingTranscript) -> Option<WebexTranscriptView> {
    if t.status.as_deref() == Some("deleted") {
        return None;
    }
    Some(WebexTranscriptView {
        id: t.id,
        meeting_id: t.meeting_id,
        scheduled_meeting_id: t.scheduled_meeting_id,
        series_id: t.meeting_series_id,
        title: if t.meeting_topic.trim().is_empty() {
            "Untitled meeting".to_string()
        } else {
            t.meeting_topic
        },
        started: t.start_time.map(|s| s.to_rfc3339()).unwrap_or_default(),
        duration_seconds: t.duration,
    })
}

async fn list(client: &WebexClient, from: DateTime<Utc>, to: DateTime<Utc>) -> CmdResult<TranscriptList> {
    match client.list_meeting_transcripts(from, to).await {
        Ok(list) => {
            let mut items: Vec<WebexTranscriptView> = list.into_iter().filter_map(view).collect();
            items.sort_by(|a, b| b.started.cmp(&a.started));
            Ok(TranscriptList { items, hint: None })
        }
        Err(e) => match scope_hint(&e, TRANSCRIPT_SCOPE) {
            Some(hint) => Ok(TranscriptList {
                items: Vec::new(),
                hint: Some(hint),
            }),
            None => Err(err(e)),
        },
    }
}

fn parse_time(text: &str, what: &str) -> CmdResult<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(text)
        .map(|t| t.with_timezone(&Utc))
        .map_err(|e| format!("invalid {what} time: {e}"))
}

/// Transcripts that Webex made between two ISO times, newest first.
#[tauri::command]
pub async fn webex_transcripts(
    state: State<'_, AppState>,
    from: String,
    to: String,
) -> CmdResult<TranscriptList> {
    let engine = engine(&state).await?;
    list(&engine.client, parse_time(&from, "from")?, parse_time(&to, "to")?).await
}

/// The plain text of one Webex transcript.
#[tauri::command]
pub async fn webex_transcript_read(state: State<'_, AppState>, id: String) -> CmdResult<String> {
    let engine = engine(&state).await?;
    match engine.client.download_meeting_transcript(&id, "txt").await {
        Ok(text) => Ok(text),
        Err(e) => Err(scope_hint(&e, TRANSCRIPT_SCOPE).unwrap_or_else(|| err(e))),
    }
}

/// The AI summary and the action items of one meeting instance.
#[tauri::command]
pub async fn webex_summary(
    state: State<'_, AppState>,
    meeting_id: String,
) -> CmdResult<SummaryResult> {
    let engine = engine(&state).await?;
    match engine.client.get_meeting_summary(&meeting_id).await {
        Ok(found) => Ok(SummaryResult {
            summary: found.map(|s| WebexSummaryView {
                text: s.text(),
                action_items: s.action_item_texts(),
            }),
            hint: None,
        }),
        Err(e) => match scope_hint(&e, SUMMARY_SCOPE) {
            Some(hint) => Ok(SummaryResult {
                summary: None,
                hint: Some(hint),
            }),
            None => Err(err(e)),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use webex_api::Error;

    fn api(status: u16, message: &str) -> Error {
        Error::Api {
            status,
            message: message.into(),
            tracking_id: None,
        }
    }

    #[test]
    fn a_403_gives_a_hint_with_the_scope() {
        let h = scope_hint(&api(403, "Forbidden"), TRANSCRIPT_SCOPE).unwrap();
        assert!(h.contains("meeting:transcripts_read"));
        assert!(scope_hint(&api(400, "Missing required scope"), SUMMARY_SCOPE).is_some());
    }

    #[test]
    fn other_errors_give_no_hint() {
        assert!(scope_hint(&api(500, "boom"), TRANSCRIPT_SCOPE).is_none());
        assert!(scope_hint(&Error::Unauthorized, TRANSCRIPT_SCOPE).is_none());
    }

    #[test]
    fn deleted_transcripts_are_hidden_and_titles_default() {
        let t = MeetingTranscript {
            id: "a".into(),
            status: Some("deleted".into()),
            ..Default::default()
        };
        assert!(view(t).is_none());
        let t = MeetingTranscript {
            id: "b".into(),
            ..Default::default()
        };
        assert_eq!(view(t).unwrap().title, "Untitled meeting");
    }
}
