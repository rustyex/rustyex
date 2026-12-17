//! Full text search and mentions.

use super::messages::{MSG_COLS, MSG_FROM, msg_from_row};
use super::*;
use chrono::NaiveDate;
use rusqlite::types::Value;

/// Builds a safe FTS5 query. Each word is quoted and the last word is a prefix match.
pub(super) fn fts_query(input: &str) -> Option<String> {
    let words: Vec<String> = input
        .split_whitespace()
        .map(|w| w.replace('"', ""))
        .filter(|w| !w.is_empty())
        .map(|w| format!("\"{w}\""))
        .collect();
    if words.is_empty() {
        return None;
    }
    let mut q = words.join(" ");
    q.push('*');
    Some(q)
}

/// Words of the query. Quotes group a value, so `from:"Anna Schmidt"` is one word.
fn split_words(input: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut cur = String::new();
    let mut quoted = false;
    for c in input.chars() {
        match c {
            '"' => quoted = !quoted,
            c if c.is_whitespace() && !quoted => {
                if !cur.is_empty() {
                    words.push(std::mem::take(&mut cur));
                }
            }
            c => cur.push(c),
        }
    }
    if !cur.is_empty() {
        words.push(cur);
    }
    words
}

/// Splits a query into the search text and the filters that it names with tokens.
/// Tokens are `from:`, `in:`, `before:`, `after:` and `has:file`. A token with no value or with
/// a bad date is dropped. Other words stay in the text.
pub fn parse_query(input: &str) -> (String, SearchFilters) {
    let mut filters = SearchFilters::default();
    let mut text = Vec::new();
    for word in split_words(input) {
        let Some((key, value)) = word.split_once(':') else {
            text.push(word);
            continue;
        };
        let value = value.trim();
        match key.to_ascii_lowercase().as_str() {
            "from" => filters.from = (!value.is_empty()).then(|| value.to_string()),
            "in" => filters.room = (!value.is_empty()).then(|| value.to_string()),
            "after" if parse_time(value).is_some() => filters.after = Some(value.to_string()),
            "before" if parse_time(value).is_some() => filters.before = Some(value.to_string()),
            "after" | "before" => {}
            "has" if matches!(value.to_ascii_lowercase().as_str(), "file" | "files") => {
                filters.has_file = true
            }
            _ => text.push(word),
        }
    }
    (text.join(" "), filters)
}

/// Reads a day (YYYY-MM-DD, start of that day in UTC) or an RFC 3339 time as milliseconds.
fn parse_time(value: &str) -> Option<i64> {
    let value = value.trim();
    if let Ok(day) = NaiveDate::parse_from_str(value, "%Y-%m-%d") {
        return Some(day.and_hms_opt(0, 0, 0)?.and_utc().timestamp_millis());
    }
    DateTime::parse_from_rfc3339(value)
        .ok()
        .map(|t| t.timestamp_millis())
}

impl SearchFilters {
    /// True when at least one filter is set.
    pub fn is_active(&self) -> bool {
        self.from.is_some()
            || self.room_id.is_some()
            || self.room.is_some()
            || self.after.is_some()
            || self.before.is_some()
            || self.has_file
            || self.mentions_me
    }

    /// Values of `tokens` replace the values of `self`.
    fn merged(mut self, tokens: SearchFilters) -> SearchFilters {
        self.from = tokens.from.or(self.from);
        self.room = tokens.room.or(self.room);
        self.after = tokens.after.or(self.after);
        self.before = tokens.before.or(self.before);
        self.has_file |= tokens.has_file;
        self
    }
}

/// Escapes a value for LIKE with `ESCAPE '\\'`, and wraps it for a contains match.
fn like_contains(value: &str) -> String {
    let mut out = String::from("%");
    for c in value.chars() {
        if matches!(c, '%' | '_' | '\\') {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('%');
    out
}

/// Adds a value to the bound values and returns its placeholder.
fn bind(args: &mut Vec<Value>, value: impl Into<Value>) -> String {
    args.push(value.into());
    format!("?{}", args.len())
}

impl Store {
    /// Full text search over cached messages, newest first. `query` can carry filter tokens.
    /// Without search text the filters alone select the messages.
    pub fn search(
        &self,
        query: &str,
        filters: &SearchFilters,
        limit: u32,
    ) -> Result<Vec<SearchHit>> {
        let (text, tokens) = parse_query(query);
        let f = filters.clone().merged(tokens);
        let fts = fts_query(&text);
        if fts.is_none() && !f.is_active() {
            return Ok(Vec::new());
        }
        let mut args: Vec<Value> = Vec::new();
        let mut conds: Vec<String> = Vec::new();
        let (from, snippet) = match &fts {
            Some(q) => {
                conds.push(format!("messages_fts MATCH {}", bind(&mut args, q.clone())));
                (
                    "messages_fts JOIN messages m ON m.rowid = messages_fts.rowid LEFT JOIN people p ON p.id = m.person_id",
                    "snippet(messages_fts, 0, '<mark>', '</mark>', '...', 16)",
                )
            }
            None => ("messages m LEFT JOIN people p ON p.id = m.person_id", "''"),
        };
        if let Some(who) = f.from.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
            if who.eq_ignore_ascii_case("me") {
                conds.push("m.person_id = (SELECT person_id FROM me)".into());
            } else {
                let like = bind(&mut args, like_contains(who));
                let id = bind(&mut args, who.to_string());
                conds.push(format!(
                    "(p.display_name LIKE {like} ESCAPE '\\' OR COALESCE(m.person_email, p.email, '') LIKE {like} ESCAPE '\\' OR m.person_id = {id})"
                ));
            }
        }
        if let Some(id) = f.room_id.as_deref().filter(|v| !v.is_empty()) {
            conds.push(format!("m.room_id = {}", bind(&mut args, id.to_string())));
        }
        if let Some(title) = f.room.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
            conds.push(format!(
                "r.title LIKE {} ESCAPE '\\'",
                bind(&mut args, like_contains(title))
            ));
        }
        if let Some(t) = f.after.as_deref().and_then(parse_time) {
            conds.push(format!("m.created >= {}", bind(&mut args, t)));
        }
        if let Some(t) = f.before.as_deref().and_then(parse_time) {
            conds.push(format!("m.created < {}", bind(&mut args, t)));
        }
        if f.has_file {
            conds.push("m.files != '[]'".into());
        }
        if f.mentions_me {
            conds.push(format!(
                "{MENTIONS_ME} AND m.person_id != COALESCE((SELECT person_id FROM me), '')"
            ));
        }
        let limit = bind(&mut args, i64::from(limit));
        let sql = format!(
            "SELECT {MSG_COLS}, COALESCE(r.title, ''), {snippet}
             FROM {from} LEFT JOIN rooms r ON r.id = m.room_id
             WHERE {} ORDER BY m.created DESC, m.id DESC LIMIT {limit}",
            conds.join(" AND ")
        );
        let conn = self.lock();
        let mut st = conn.prepare(&sql)?;
        let rows = st.query_map(rusqlite::params_from_iter(args), |r| {
            let message = msg_from_row(r)?;
            let mut snippet: String = r.get(15)?;
            if snippet.is_empty() {
                snippet = plain_preview(&message.text, !message.files.is_empty());
            }
            Ok(SearchHit {
                message,
                room_title: r.get(14)?,
                snippet,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Whether the backfill worker may run.
    pub fn backfill_enabled(&self) -> Result<bool> {
        let conn = self.lock();
        Ok(conn.query_row(
            "SELECT enabled FROM backfill_config WHERE singleton = 1",
            [],
            |r| r.get::<_, i64>(0),
        )? != 0)
    }

    pub fn set_backfill_enabled(&self, enabled: bool) -> Result<()> {
        self.lock().execute(
            "UPDATE backfill_config SET enabled = ?1 WHERE singleton = 1",
            [enabled],
        )?;
        Ok(())
    }

    /// Ids of the rooms whose history is not fully cached yet, most recent room first.
    pub fn rooms_to_backfill(&self) -> Result<Vec<String>> {
        let conn = self.lock();
        let mut st = conn.prepare(
            "SELECT r.id FROM rooms r LEFT JOIN sync_state s ON s.room_id = r.id
             WHERE COALESCE(s.backfill_done, 0) = 0
             ORDER BY r.last_activity IS NULL, r.last_activity DESC, r.id",
        )?;
        let ids = st.query_map([], |r| r.get(0))?;
        Ok(ids.collect::<rusqlite::Result<_>>()?)
    }

    /// Records that the cache of a room reaches back to its first message.
    pub fn mark_backfill_done(&self, room_id: &str) -> Result<()> {
        self.lock().execute(
            "INSERT INTO sync_state (room_id, backfill_done) VALUES (?1, 1)
             ON CONFLICT(room_id) DO UPDATE SET backfill_done = 1",
            [room_id],
        )?;
        Ok(())
    }

    /// Counts of the cached history and the files index.
    pub fn index_status(&self) -> Result<IndexStatus> {
        let conn = self.lock();
        let count = |sql: &str| {
            conn.query_row(sql, [], |r| r.get::<_, i64>(0))
                .map(|n| n.max(0) as u64)
        };
        let oldest: Option<i64> =
            conn.query_row("SELECT MIN(created) FROM messages", [], |r| r.get(0))?;
        Ok(IndexStatus {
            messages: count("SELECT COUNT(*) FROM messages")?,
            oldest: oldest.map(from_ms),
            rooms_total: count("SELECT COUNT(*) FROM rooms")?,
            rooms_done: count(
                "SELECT COUNT(*) FROM rooms r JOIN sync_state s ON s.room_id = r.id WHERE s.backfill_done = 1",
            )?,
            files_total: count("SELECT COUNT(*) FROM files")?,
            files_named: count("SELECT COUNT(*) FROM files WHERE name IS NOT NULL")?,
            enabled: conn.query_row(
                "SELECT enabled FROM backfill_config WHERE singleton = 1",
                [],
                |r| r.get::<_, i64>(0),
            )? != 0,
            running: false,
        })
    }

    /// Messages that mention me, newest first.
    pub fn mentions(&self, limit: u32) -> Result<Vec<SearchHit>> {
        let conn = self.lock();
        let sql = format!(
            "SELECT {MSG_COLS}, COALESCE(r.title, '') FROM {MSG_FROM}
             LEFT JOIN rooms r ON r.id = m.room_id
             WHERE {MENTIONS_ME} AND m.person_id != COALESCE((SELECT person_id FROM me), '')
             ORDER BY m.created DESC, m.id DESC LIMIT ?1"
        );
        let mut st = conn.prepare(&sql)?;
        let rows = st.query_map([limit], |r| {
            let message = msg_from_row(r)?;
            let snippet = plain_preview(&message.text, !message.files.is_empty());
            Ok(SearchHit {
                message,
                room_title: r.get(14)?,
                snippet,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::testutil::*;

    fn none() -> SearchFilters {
        SearchFilters::default()
    }

    fn in_room(id: &str) -> SearchFilters {
        SearchFilters {
            room_id: Some(id.into()),
            ..SearchFilters::default()
        }
    }

    fn ids(hits: &[SearchHit]) -> Vec<&str> {
        hits.iter().map(|h| h.message.id.as_str()).collect()
    }

    fn day(d: &str) -> i64 {
        parse_time(d).unwrap()
    }

    #[test]
    fn query_tokens_become_filters() {
        let (text, f) = parse_query(
            "budget from:\"Anna Schmidt\" in:planning after:2024-03-01 before:2024-04-01 has:file",
        );
        assert_eq!(text, "budget");
        assert_eq!(f.from.as_deref(), Some("Anna Schmidt"));
        assert_eq!(f.room.as_deref(), Some("planning"));
        assert_eq!(f.after.as_deref(), Some("2024-03-01"));
        assert_eq!(f.before.as_deref(), Some("2024-04-01"));
        assert!(f.has_file);
        // Unknown keys and bad values do not become filters.
        let (text, f) = parse_query("note:x from: after:soon has:video");
        assert_eq!(text, "note:x has:video");
        assert!(!f.is_active());
        assert!(day("2024-03-02") - day("2024-03-01") == 86_400_000);
    }

    #[test]
    fn filters_narrow_the_search() {
        let s = store();
        s.upsert_people(&[person("ann", "Anna Schmidt")]).unwrap();
        s.upsert_rooms(&[
            room("r1", "Planning", Some(1), None),
            room("r2", "Random_50%", Some(2), None),
        ])
        .unwrap();
        let mut with_file = msg("a", "r1", "ann", "budget sheet", 10);
        with_file.files = vec!["https://files/1".into()];
        let mut mention = msg("b", "r2", "bob", "budget for <@personId:me|Me>", 20);
        mention.mentioned_people = vec!["me".into()];
        let old = Message {
            created: t(-10 * 86_400),
            ..msg("c", "r1", "bob", "budget draft", 0)
        };
        s.upsert_messages(&[
            with_file,
            mention,
            old,
            msg("d", "r1", "me", "budget mine", 30),
        ])
        .unwrap();

        let q = |query: &str, f: SearchFilters| s.search(query, &f, 10).unwrap();
        assert_eq!(ids(&q("budget", none())), ["d", "b", "a", "c"]);
        assert_eq!(ids(&q("budget from:anna", none())), ["a"]);
        assert_eq!(
            ids(&q(
                "budget",
                SearchFilters {
                    from: Some("bob@example.com".into()),
                    ..none()
                }
            )),
            ["b", "c"]
        );
        assert_eq!(ids(&q("budget from:me", none())), ["d"]);
        assert_eq!(ids(&q("budget in:plan", none())), ["d", "a", "c"]);
        assert_eq!(ids(&q("budget in:%", none())), ["b"]);
        assert_eq!(ids(&q("budget has:file", none())), ["a"]);
        assert_eq!(
            ids(&q(
                "budget",
                SearchFilters {
                    mentions_me: true,
                    ..none()
                }
            )),
            ["b"]
        );
        let cut = t(5).format("%Y-%m-%dT%H:%M:%SZ").to_string();
        assert_eq!(
            ids(&q(&format!("budget after:{cut}"), none())),
            ["d", "b", "a"]
        );
        assert_eq!(ids(&q(&format!("budget before:{cut}"), none())), ["c"]);
        // Filters alone select messages. Nothing at all selects none.
        assert_eq!(ids(&q("has:file", none())), ["a"]);
        assert_eq!(q("", none()).len(), 0);
        assert_eq!(q("in:plan", none())[0].snippet, "budget mine");
        // A token wins over the field.
        assert_eq!(
            ids(&q(
                "budget from:anna",
                SearchFilters {
                    from: Some("bob".into()),
                    ..none()
                }
            )),
            ["a"]
        );
    }

    #[test]
    fn search_finds_marks_and_follows_changes() {
        let s = store();
        s.upsert_rooms(&[
            room("r1", "Alpha", Some(1), None),
            room("r2", "Beta", Some(2), None),
        ])
        .unwrap();
        s.upsert_messages(&[
            msg("a", "r1", "bob", "the quarterly report is ready", 1),
            msg("b", "r2", "me", "report for the board", 2),
            msg("c", "r2", "bob", "lunch plans", 3),
        ])
        .unwrap();
        let hits = s.search("report", &none(), 10).unwrap();
        assert_eq!(
            hits.iter()
                .map(|h| h.message.id.as_str())
                .collect::<Vec<_>>(),
            ["b", "a"]
        );
        assert!(hits[1].snippet.contains("<mark>report</mark>"));
        assert_eq!(hits[1].room_title, "Alpha");

        assert_eq!(s.search("report", &in_room("r1"), 10).unwrap().len(), 1);
        assert_eq!(s.search("repo", &none(), 10).unwrap().len(), 2);
        assert!(s.search("   ", &none(), 10).unwrap().is_empty());
        assert!(s.search("\"unbalanced AND (", &none(), 10).is_ok());

        s.upsert_messages(&[msg("a", "r1", "bob", "nothing here anymore", 1)])
            .unwrap();
        assert_eq!(s.search("report", &none(), 10).unwrap().len(), 1);
        s.delete_message("b").unwrap();
        assert!(s.search("report", &none(), 10).unwrap().is_empty());
        assert_eq!(s.search("lunch", &none(), 10).unwrap().len(), 1);
    }

    #[test]
    fn mentions_and_room_list_fields() {
        let s = store();
        s.upsert_rooms(&[
            room("r1", "One", Some(10), None),
            room("r2", "Two", Some(5), None),
        ])
        .unwrap();
        let mut direct = msg("a", "r1", "bob", "hey <@personId:me|Me Myself> look", 1);
        direct.mentioned_people = vec!["me".into()];
        let mut all = msg("b", "r1", "bob", "**everyone** read this", 2);
        all.mentioned_groups = vec!["all".into()];
        let mut other = msg("c", "r2", "bob", "for someone else", 3);
        other.mentioned_people = vec!["zed".into()];
        s.upsert_messages(&[direct, all, other]).unwrap();
        Store::set_marker(&s.lock(), "r1", ms(t(0))).unwrap();
        Store::set_marker(&s.lock(), "r2", ms(t(0))).unwrap();

        let v = s.messages("r1", None, 10).unwrap();
        assert!(v[0].mentions_me && v[1].mentions_me);
        assert!(!s.messages("r2", None, 10).unwrap()[0].mentions_me);
        let rooms = s.rooms().unwrap();
        let r1 = rooms.iter().find(|r| r.id == "r1").unwrap();
        assert_eq!(r1.mention_count, 2);
        assert_eq!(r1.unread_count, 2);
        assert_eq!(r1.last_message.as_deref(), Some("everyone read this"));
        assert_eq!(r1.last_author.as_deref(), Some("Bob"));
        assert_eq!(
            rooms.iter().find(|r| r.id == "r2").unwrap().mention_count,
            0
        );

        let hits = s.mentions(10).unwrap();
        assert_eq!(
            hits.iter()
                .map(|h| h.message.id.as_str())
                .collect::<Vec<_>>(),
            ["b", "a"]
        );
        assert_eq!(hits[1].snippet, "hey @Me Myself look");
        assert_eq!(hits[1].room_title, "One");
    }
}
