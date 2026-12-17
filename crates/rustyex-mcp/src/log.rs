//! The activity log of the MCP server. It keeps the newest entries in memory.

use serde::Serialize;
use serde_json::Value;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

const CAPACITY: usize = 300;
const MAX_TEXT: usize = 600;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    Ok,
    Error,
    /// The user denied the call or did not answer in time.
    Denied,
    /// The tool is off.
    Off,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityEntry {
    pub id: u64,
    /// RFC 3339.
    pub time: String,
    pub tool: String,
    pub arguments: Value,
    pub outcome: Outcome,
    /// A short text of the result or the error.
    pub result: String,
}

type Listener = Arc<dyn Fn(&ActivityEntry) + Send + Sync>;

pub struct ActivityLog {
    entries: Mutex<VecDeque<ActivityEntry>>,
    next: AtomicU64,
    listener: Mutex<Option<Listener>>,
}

impl Default for ActivityLog {
    fn default() -> Self {
        Self {
            entries: Mutex::new(VecDeque::new()),
            next: AtomicU64::new(1),
            listener: Mutex::new(None),
        }
    }
}

pub fn clip(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let mut out: String = s.chars().take(max).collect();
    out.push_str("...");
    out
}

/// Shortens long strings inside a value so the log stays small.
fn shorten(v: &Value) -> Value {
    match v {
        Value::String(s) => Value::String(clip(s, MAX_TEXT)),
        Value::Array(a) => Value::Array(a.iter().map(shorten).collect()),
        Value::Object(o) => Value::Object(o.iter().map(|(k, v)| (k.clone(), shorten(v))).collect()),
        other => other.clone(),
    }
}

impl ActivityLog {
    pub fn new() -> Self {
        Self::default()
    }

    /// Called for each new entry. The app uses it to tell the window.
    pub fn set_listener(&self, f: impl Fn(&ActivityEntry) + Send + Sync + 'static) {
        *self.listener.lock().unwrap() = Some(Arc::new(f));
    }

    pub fn record(&self, tool: &str, arguments: &Value, outcome: Outcome, result: &str) -> ActivityEntry {
        let entry = ActivityEntry {
            id: self.next.fetch_add(1, Ordering::Relaxed),
            time: chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
            tool: tool.to_string(),
            arguments: shorten(arguments),
            outcome,
            result: clip(result, MAX_TEXT),
        };
        {
            let mut list = self.entries.lock().unwrap();
            list.push_back(entry.clone());
            while list.len() > CAPACITY {
                list.pop_front();
            }
        }
        let listener = self.listener.lock().unwrap().clone();
        if let Some(f) = listener {
            f(&entry);
        }
        entry
    }

    /// The entries, newest first.
    pub fn list(&self) -> Vec<ActivityEntry> {
        self.entries.lock().unwrap().iter().rev().cloned().collect()
    }

    pub fn clear(&self) {
        self.entries.lock().unwrap().clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn newest_entry_comes_first_and_ids_grow() {
        let log = ActivityLog::new();
        log.record("a", &json!({}), Outcome::Ok, "one");
        log.record("b", &json!({"x": 1}), Outcome::Error, "two");
        let list = log.list();
        assert_eq!(list[0].tool, "b");
        assert_eq!(list[1].tool, "a");
        assert!(list[0].id > list[1].id);
    }

    #[test]
    fn long_text_is_cut() {
        let log = ActivityLog::new();
        let long = "x".repeat(5000);
        log.record("a", &json!({"markdown": long}), Outcome::Ok, &long);
        let e = &log.list()[0];
        assert!(e.result.chars().count() <= MAX_TEXT + 3);
        assert!(e.arguments["markdown"].as_str().unwrap().chars().count() <= MAX_TEXT + 3);
    }

    #[test]
    fn the_log_keeps_the_newest_entries() {
        let log = ActivityLog::new();
        for i in 0..(CAPACITY + 20) {
            log.record("t", &json!({ "i": i }), Outcome::Ok, "");
        }
        let list = log.list();
        assert_eq!(list.len(), CAPACITY);
        assert_eq!(list[0].arguments["i"], CAPACITY + 19);
    }

    #[test]
    fn the_listener_sees_each_entry_and_clear_empties() {
        let log = ActivityLog::new();
        let seen = Arc::new(Mutex::new(Vec::new()));
        let s = seen.clone();
        log.set_listener(move |e| s.lock().unwrap().push(e.tool.clone()));
        log.record("a", &json!({}), Outcome::Denied, "");
        assert_eq!(seen.lock().unwrap().as_slice(), ["a"]);
        log.clear();
        assert!(log.list().is_empty());
    }
}
