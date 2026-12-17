use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// A transcript from GET /meetingTranscripts. Webex makes it for an ended meeting instance.
/// Needs the scope meeting:transcripts_read.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MeetingTranscript {
    pub id: String,
    /// The meeting instance. Summaries use the same id.
    #[serde(default)]
    pub meeting_id: Option<String>,
    #[serde(default)]
    pub meeting_topic: String,
    #[serde(default)]
    pub scheduled_meeting_id: Option<String>,
    #[serde(default)]
    pub meeting_series_id: Option<String>,
    #[serde(default)]
    pub start_time: Option<DateTime<Utc>>,
    /// Length in seconds, when Webex sends it.
    #[serde(default)]
    pub duration: Option<u64>,
    /// "available" or "deleted".
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub vtt_download_link: Option<String>,
    #[serde(default)]
    pub txt_download_link: Option<String>,
}

/// The AI summary of an ended meeting instance. Needs the scope meeting:summaries_read.
/// Every field is optional because the response shape is not confirmed against the real API.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MeetingSummary {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub meeting_id: Option<String>,
    /// The summary text. Webex may call it summary, note or notes.
    #[serde(default, alias = "note", alias = "notes")]
    pub summary: Option<Value>,
    /// Strings or objects with a text field.
    #[serde(default)]
    pub action_items: Vec<Value>,
}

impl MeetingSummary {
    /// The summary as plain text. A list of strings joins with new lines.
    pub fn text(&self) -> String {
        match &self.summary {
            Some(Value::String(s)) => s.trim().to_string(),
            Some(Value::Array(a)) => a
                .iter()
                .filter_map(item_text)
                .collect::<Vec<_>>()
                .join("\n"),
            Some(v @ Value::Object(_)) => item_text(v).unwrap_or_default(),
            _ => String::new(),
        }
    }

    /// One plain text line for each action item.
    pub fn action_item_texts(&self) -> Vec<String> {
        self.action_items.iter().filter_map(item_text).collect()
    }
}

fn item_text(v: &Value) -> Option<String> {
    let s = match v {
        Value::String(s) => s.clone(),
        Value::Object(o) => ["text", "description", "title", "actionItem", "content", "summary"]
            .iter()
            .find_map(|k| o.get(*k).and_then(Value::as_str))?
            .to_string(),
        _ => return None,
    };
    let s = s.trim();
    (!s.is_empty()).then(|| s.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn summary_accepts_text_and_objects() {
        let s: MeetingSummary = serde_json::from_str(
            r#"{"meetingId":"m1","note":"We agreed on the plan.","actionItems":["Send the notes",{"text":"Book a room","assignee":"Ana"},{"x":1}]}"#,
        )
        .unwrap();
        assert_eq!(s.text(), "We agreed on the plan.");
        assert_eq!(s.action_item_texts(), ["Send the notes", "Book a room"]);
    }

    #[test]
    fn summary_without_fields_is_empty() {
        let s: MeetingSummary = serde_json::from_str("{}").unwrap();
        assert_eq!(s.text(), "");
        assert!(s.action_item_texts().is_empty());
    }
}
