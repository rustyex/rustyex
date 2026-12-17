//! Outbox of unsent messages. Queued, scheduled and failed messages live here until Webex accepts them.
//!
//! States. `queued` goes out as soon as possible. `scheduled` waits for `due_at`. `sending` is in
//! flight. `failed` stays until the user retries or cancels it.

use super::*;
use serde::{Deserialize, Serialize};

pub const STATE_QUEUED: &str = "queued";
pub const STATE_SCHEDULED: &str = "scheduled";

/// A file of an outbox item. `path` is a copy in the app data folder.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OutboxFile {
    pub file_name: String,
    pub mime_type: String,
    pub path: String,
}

/// One message that waits to be sent.
#[derive(Debug, Clone, PartialEq)]
pub struct OutboxItem {
    pub id: String,
    pub room_id: String,
    pub parent_id: Option<String>,
    pub markdown: String,
    pub files: Vec<OutboxFile>,
    pub due_at: Option<DateTime<Utc>>,
    pub state: String,
    pub error: Option<String>,
    /// The due time passed while rustyex was closed or offline.
    pub late: bool,
    pub created: DateTime<Utc>,
}

/// A file as the UI sees it. The path stays in the core.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OutboxFileView {
    pub file_name: String,
    pub mime_type: String,
}

/// An outbox item as the UI sees it. Mirrored in `src/lib/types/outbox.ts`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OutboxView {
    pub id: String,
    pub room_id: String,
    pub parent_id: Option<String>,
    pub markdown: String,
    pub files: Vec<OutboxFileView>,
    pub due_at: Option<DateTime<Utc>>,
    /// "queued", "scheduled", "sending" or "failed".
    pub state: String,
    pub error: Option<String>,
    pub late: bool,
    pub created: DateTime<Utc>,
}

impl OutboxItem {
    pub fn view(&self) -> OutboxView {
        OutboxView {
            id: self.id.clone(),
            room_id: self.room_id.clone(),
            parent_id: self.parent_id.clone(),
            markdown: self.markdown.clone(),
            files: self
                .files
                .iter()
                .map(|f| OutboxFileView {
                    file_name: f.file_name.clone(),
                    mime_type: f.mime_type.clone(),
                })
                .collect(),
            due_at: self.due_at,
            state: self.state.clone(),
            error: self.error.clone(),
            late: self.late,
            created: self.created,
        }
    }
}

const COLUMNS: &str =
    "id, room_id, parent_id, markdown, files, due_at, state, error, late, created";
const ORDER: &str = "ORDER BY COALESCE(due_at, created), created, rowid";

fn row_item(r: &Row) -> rusqlite::Result<OutboxItem> {
    let files: String = r.get(4)?;
    Ok(OutboxItem {
        id: r.get(0)?,
        room_id: r.get(1)?,
        parent_id: r.get(2)?,
        markdown: r.get(3)?,
        files: serde_json::from_str(&files).unwrap_or_default(),
        due_at: r.get::<_, Option<i64>>(5)?.map(from_ms),
        state: r.get(6)?,
        error: r.get(7)?,
        late: r.get::<_, i64>(8)? != 0,
        created: from_ms(r.get(9)?),
    })
}

impl Store {
    /// Adds a message to the outbox. A due time in the future makes it `scheduled`, else `queued`.
    /// Each file is (file name, MIME type, path of the copy). The sync code cannot name the item
    /// types, so this takes plain values and returns the view.
    #[allow(clippy::too_many_arguments)]
    pub fn outbox_add(
        &self,
        id: &str,
        room_id: &str,
        parent_id: Option<&str>,
        markdown: &str,
        files: &[(String, String, String)],
        due_at: Option<DateTime<Utc>>,
        now: DateTime<Utc>,
    ) -> Result<OutboxView> {
        let later = due_at.filter(|d| *d > now);
        let item = OutboxItem {
            id: id.to_string(),
            room_id: room_id.to_string(),
            parent_id: parent_id.map(str::to_string),
            markdown: markdown.to_string(),
            files: files
                .iter()
                .map(|(n, m, p)| OutboxFile {
                    file_name: n.clone(),
                    mime_type: m.clone(),
                    path: p.clone(),
                })
                .collect(),
            due_at: later,
            state: if later.is_some() {
                STATE_SCHEDULED
            } else {
                STATE_QUEUED
            }
            .to_string(),
            error: None,
            late: false,
            created: now,
        };
        self.outbox_insert(&item)?;
        Ok(item.view())
    }

    fn outbox_insert(&self, item: &OutboxItem) -> Result<()> {
        let files =
            serde_json::to_string(&item.files).map_err(|e| Error::Message(e.to_string()))?;
        self.lock().execute(
            "INSERT INTO outbox (id, room_id, parent_id, markdown, files, due_at, state, error, late, created)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                item.id,
                item.room_id,
                item.parent_id,
                item.markdown,
                files,
                item.due_at.map(ms),
                item.state,
                item.error,
                item.late as i64,
                ms(item.created)
            ],
        )?;
        Ok(())
    }

    /// All items in send order. Items with a due time sort by that time.
    pub fn outbox_list(&self) -> Result<Vec<OutboxItem>> {
        let conn = self.lock();
        let mut stmt = conn.prepare(&format!("SELECT {COLUMNS} FROM outbox {ORDER}"))?;
        let rows = stmt.query_map([], row_item)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn outbox_get(&self, id: &str) -> Result<Option<OutboxItem>> {
        let conn = self.lock();
        Ok(conn
            .query_row(
                &format!("SELECT {COLUMNS} FROM outbox WHERE id = ?1"),
                [id],
                row_item,
            )
            .optional()?)
    }

    /// The first item that is ready to go out at `now`.
    pub fn outbox_next_due(&self, now: DateTime<Utc>) -> Result<Option<OutboxItem>> {
        let conn = self.lock();
        Ok(conn
            .query_row(
                &format!(
                    "SELECT {COLUMNS} FROM outbox WHERE state IN ('queued', 'scheduled')
                     AND (due_at IS NULL OR due_at <= ?1) {ORDER} LIMIT 1"
                ),
                [ms(now)],
                row_item,
            )
            .optional()?)
    }

    /// The earliest due time of a scheduled item that is still in the future.
    pub fn outbox_next_wake(&self, now: DateTime<Utc>) -> Result<Option<DateTime<Utc>>> {
        let conn = self.lock();
        let t: Option<i64> = conn.query_row(
            "SELECT MIN(due_at) FROM outbox WHERE state = 'scheduled' AND due_at > ?1",
            [ms(now)],
            |r| r.get(0),
        )?;
        Ok(t.map(from_ms))
    }

    pub fn outbox_set_state(&self, id: &str, state: &str, error: Option<&str>) -> Result<()> {
        self.lock().execute(
            "UPDATE outbox SET state = ?2, error = ?3 WHERE id = ?1",
            params![id, state, error],
        )?;
        Ok(())
    }

    pub fn outbox_mark_late(&self, id: &str) -> Result<()> {
        self.lock()
            .execute("UPDATE outbox SET late = 1 WHERE id = ?1", [id])?;
        Ok(())
    }

    /// Records the progress of a multi file item. The text and the files that are left.
    pub fn outbox_set_rest(
        &self,
        id: &str,
        markdown: &str,
        files: &[(String, String, String)],
    ) -> Result<()> {
        let files: Vec<OutboxFile> = files
            .iter()
            .map(|(n, m, p)| OutboxFile {
                file_name: n.clone(),
                mime_type: m.clone(),
                path: p.clone(),
            })
            .collect();
        let files = serde_json::to_string(&files).map_err(|e| Error::Message(e.to_string()))?;
        self.lock().execute(
            "UPDATE outbox SET markdown = ?2, files = ?3 WHERE id = ?1",
            params![id, markdown, files],
        )?;
        Ok(())
    }

    /// Makes an item due now. Works for scheduled and failed items.
    pub fn outbox_send_now(&self, id: &str) -> Result<bool> {
        let n = self.lock().execute(
            "UPDATE outbox SET state = 'queued', due_at = NULL, error = NULL, late = 0
             WHERE id = ?1 AND state IN ('scheduled', 'failed', 'queued')",
            [id],
        )?;
        Ok(n > 0)
    }

    /// Puts items that a crash left in `sending` back in the queue.
    pub fn outbox_recover(&self) -> Result<usize> {
        Ok(self.lock().execute(
            "UPDATE outbox SET state = 'queued' WHERE state = 'sending'",
            [],
        )?)
    }

    pub fn outbox_delete(&self, id: &str) -> Result<()> {
        self.lock()
            .execute("DELETE FROM outbox WHERE id = ?1", [id])?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::testutil::t;

    fn item(id: &str, due: Option<i64>, created: i64) -> OutboxItem {
        OutboxItem {
            id: id.into(),
            room_id: "r".into(),
            parent_id: None,
            markdown: format!("text {id}"),
            files: vec![],
            due_at: due.map(t),
            state: if due.is_some() {
                STATE_SCHEDULED
            } else {
                STATE_QUEUED
            }
            .into(),
            error: None,
            late: false,
            created: t(created),
        }
    }

    #[test]
    fn next_due_follows_send_order() {
        let s = Store::open_in_memory().unwrap();
        s.outbox_insert(&item("b", None, 2)).unwrap();
        s.outbox_insert(&item("a", None, 1)).unwrap();
        s.outbox_insert(&item("later", Some(100), 0)).unwrap();
        assert_eq!(s.outbox_next_due(t(10)).unwrap().unwrap().id, "a");
        s.outbox_delete("a").unwrap();
        assert_eq!(s.outbox_next_due(t(10)).unwrap().unwrap().id, "b");
        s.outbox_delete("b").unwrap();
        assert!(s.outbox_next_due(t(10)).unwrap().is_none());
        assert_eq!(s.outbox_next_wake(t(10)).unwrap(), Some(t(100)));
        assert_eq!(s.outbox_next_due(t(100)).unwrap().unwrap().id, "later");
    }

    #[test]
    fn failed_items_wait_until_retry() {
        let s = Store::open_in_memory().unwrap();
        s.outbox_insert(&item("a", None, 1)).unwrap();
        s.outbox_set_state("a", "failed", Some("403 forbidden"))
            .unwrap();
        assert!(s.outbox_next_due(t(10)).unwrap().is_none());
        let got = s.outbox_get("a").unwrap().unwrap();
        assert_eq!(got.error.as_deref(), Some("403 forbidden"));
        assert!(s.outbox_send_now("a").unwrap());
        let got = s.outbox_get("a").unwrap().unwrap();
        assert_eq!((got.state.as_str(), got.error), (STATE_QUEUED, None));
        assert_eq!(s.outbox_next_due(t(10)).unwrap().unwrap().id, "a");
    }

    #[test]
    fn send_now_clears_the_due_time_and_recover_requeues() {
        let s = Store::open_in_memory().unwrap();
        s.outbox_insert(&item("a", Some(500), 1)).unwrap();
        assert!(s.outbox_next_due(t(10)).unwrap().is_none());
        assert!(s.outbox_send_now("a").unwrap());
        assert_eq!(s.outbox_get("a").unwrap().unwrap().due_at, None);
        s.outbox_set_state("a", "sending", None).unwrap();
        assert!(s.outbox_next_due(t(10)).unwrap().is_none());
        assert_eq!(s.outbox_recover().unwrap(), 1);
        assert_eq!(s.outbox_next_due(t(10)).unwrap().unwrap().id, "a");
        assert!(!s.outbox_send_now("missing").unwrap());
    }

    #[test]
    fn files_round_trip_and_shrink() {
        let s = Store::open_in_memory().unwrap();
        let mut i = item("a", None, 1);
        i.files = vec![
            OutboxFile {
                file_name: "a.txt".into(),
                mime_type: "text/plain".into(),
                path: "/x/a.txt".into(),
            },
            OutboxFile {
                file_name: "b.txt".into(),
                mime_type: "text/plain".into(),
                path: "/x/b.txt".into(),
            },
        ];
        s.outbox_insert(&i).unwrap();
        assert_eq!(s.outbox_get("a").unwrap().unwrap().files.len(), 2);
        s.outbox_set_rest(
            "a",
            "",
            &[("b.txt".into(), "text/plain".into(), "/x/b.txt".into())],
        )
        .unwrap();
        let got = s.outbox_get("a").unwrap().unwrap();
        assert_eq!((got.markdown.as_str(), got.files.len()), ("", 1));
        assert_eq!(got.view().files[0].file_name, "b.txt");
    }
}
