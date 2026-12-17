//! Files of a room and the file name index.

use super::messages::{MSG_COLS, MSG_FROM, msg_from_row};
use super::search::fts_query;
use super::*;
use webex_api::FileMeta;

impl Store {
    /// Cached messages of a room that have files, newest first.
    pub fn room_files(&self, room_id: &str, limit: u32) -> Result<Vec<MessageView>> {
        let conn = self.lock();
        let sql = format!(
            "SELECT {MSG_COLS} FROM {MSG_FROM}
             WHERE m.room_id = ?1 AND m.files != '[]'
             ORDER BY m.created DESC, m.id DESC LIMIT ?2"
        );
        let mut st = conn.prepare(&sql)?;
        let rows = st.query_map(params![room_id, limit], msg_from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Files whose name matches `query`, newest first. An empty query lists all files, also
    /// those whose name is not known yet.
    pub fn search_files(
        &self,
        query: &str,
        room_id: Option<&str>,
        limit: u32,
    ) -> Result<Vec<FileHit>> {
        let fts = fts_query(query);
        let join = if fts.is_some() {
            "JOIN files_fts ON files_fts.rowid = f.id"
        } else {
            ""
        };
        let cond = if fts.is_some() {
            "AND files_fts MATCH ?3"
        } else {
            "AND ?3 IS NULL"
        };
        let sql = format!(
            "SELECT f.url, COALESCE(f.name, ''), f.size, f.mime, f.room_id, COALESCE(r.title, ''), f.message_id, f.created
             FROM files f {join} LEFT JOIN rooms r ON r.id = f.room_id
             WHERE (?1 IS NULL OR f.room_id = ?1) {cond}
             ORDER BY f.created DESC, f.id DESC LIMIT ?2"
        );
        let conn = self.lock();
        let mut st = conn.prepare(&sql)?;
        let rows = st.query_map(params![room_id, limit, fts], |r| {
            Ok(FileHit {
                url: r.get(0)?,
                name: r.get(1)?,
                size: r.get::<_, Option<i64>>(2)?.map(|n| n.max(0) as u64),
                mime_type: r.get(3)?,
                room_id: r.get(4)?,
                room_title: r.get(5)?,
                message_id: r.get(6)?,
                created: from_ms(r.get(7)?),
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// URLs of files that have no name yet and no failed lookup, newest first.
    pub fn files_to_name(&self, limit: u32) -> Result<Vec<String>> {
        let conn = self.lock();
        let mut st = conn.prepare(
            "SELECT url FROM files WHERE checked = 0 ORDER BY created DESC, id DESC LIMIT ?1",
        )?;
        let urls = st.query_map([limit], |r| r.get(0))?;
        Ok(urls.collect::<rusqlite::Result<_>>()?)
    }

    /// Stores the HEAD result of a file.
    pub fn set_file_meta(&self, url: &str, meta: &FileMeta) -> Result<()> {
        self.lock().execute(
            "UPDATE files SET name = ?2, size = ?3, mime = ?4, checked = 1 WHERE url = ?1",
            params![url, meta.name, meta.size.map(|n| n as i64), meta.mime_type],
        )?;
        Ok(())
    }

    /// Records that the HEAD request of a file failed for good, so the worker does not try again.
    pub fn mark_file_checked(&self, url: &str) -> Result<()> {
        self.lock()
            .execute("UPDATE files SET checked = 1 WHERE url = ?1", [url])?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::testutil::*;

    fn with_files(id: &str, room: &str, at: i64, urls: &[&str]) -> Message {
        Message {
            files: urls.iter().map(|u| u.to_string()).collect(),
            ..msg(id, room, "bob", "see file", at)
        }
    }

    fn meta(name: &str, size: u64) -> FileMeta {
        FileMeta {
            name: name.into(),
            size: Some(size),
            mime_type: Some("application/pdf".into()),
        }
    }

    #[test]
    fn file_rows_follow_the_messages() {
        let s = store();
        s.upsert_rooms(&[
            room("r1", "Alpha", Some(1), None),
            room("r2", "Beta", Some(2), None),
        ])
        .unwrap();
        s.upsert_messages(&[
            with_files("a", "r1", 1, &["https://f/1", "https://f/2"]),
            with_files("b", "r2", 2, &["https://f/3"]),
        ])
        .unwrap();
        assert_eq!(s.search_files("", None, 10).unwrap().len(), 3);
        // An edit that drops a file removes its row. Upserting again adds no copy.
        s.upsert_messages(&[with_files("a", "r1", 1, &["https://f/1"])])
            .unwrap();
        assert_eq!(s.search_files("", Some("r1"), 10).unwrap().len(), 1);
        s.upsert_messages(&[with_files("a", "r1", 1, &["https://f/1"])])
            .unwrap();
        assert_eq!(s.search_files("", Some("r1"), 10).unwrap().len(), 1);
        s.delete_message("b").unwrap();
        assert_eq!(s.search_files("", None, 10).unwrap().len(), 1);
    }

    #[test]
    fn search_files_by_name() {
        let s = store();
        s.upsert_rooms(&[room("r1", "Alpha", Some(1), None)])
            .unwrap();
        s.upsert_messages(&[
            with_files("a", "r1", 1, &["https://f/1"]),
            with_files("b", "r1", 2, &["https://f/2", "https://f/3"]),
        ])
        .unwrap();
        assert_eq!(
            s.files_to_name(10).unwrap(),
            ["https://f/3", "https://f/2", "https://f/1"]
        );
        s.set_file_meta("https://f/1", &meta("Quarterly report.pdf", 2048))
            .unwrap();
        s.set_file_meta("https://f/2", &meta("Notes.pdf", 10))
            .unwrap();
        s.mark_file_checked("https://f/3").unwrap();
        assert!(s.files_to_name(10).unwrap().is_empty());

        let hits = s.search_files("quarterly rep", None, 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].name, "Quarterly report.pdf");
        assert_eq!(hits[0].size, Some(2048));
        assert_eq!(hits[0].room_title, "Alpha");
        assert_eq!(hits[0].message_id, "a");
        assert_eq!(s.search_files("notes", Some("r1"), 10).unwrap().len(), 1);
        assert!(s.search_files("notes", Some("r2"), 10).unwrap().is_empty());
        // A name that changes is searchable under the new name only.
        s.set_file_meta("https://f/2", &meta("Minutes.pdf", 10))
            .unwrap();
        assert!(s.search_files("notes", None, 10).unwrap().is_empty());
        assert_eq!(s.search_files("minutes", None, 10).unwrap().len(), 1);
        // A file that never got a name is listed without a query.
        assert_eq!(s.search_files("", None, 10).unwrap().len(), 3);
    }

    #[test]
    fn index_status_and_backfill_state() {
        let s = store();
        s.upsert_rooms(&[
            room("r1", "Alpha", Some(1), None),
            room("r2", "Beta", Some(2), None),
        ])
        .unwrap();
        s.upsert_messages(&[
            with_files("a", "r1", 5, &["https://f/1"]),
            msg("b", "r2", "bob", "x", 9),
        ])
        .unwrap();
        assert_eq!(s.rooms_to_backfill().unwrap(), ["r2", "r1"]);
        s.mark_backfill_done("r2").unwrap();
        assert_eq!(s.rooms_to_backfill().unwrap(), ["r1"]);
        s.mark_backfill_done("r2").unwrap();
        let st = s.index_status().unwrap();
        assert_eq!(
            (
                st.messages,
                st.rooms_total,
                st.rooms_done,
                st.files_total,
                st.files_named
            ),
            (2, 2, 1, 1, 0)
        );
        assert_eq!(st.oldest, Some(t(5)));
        assert!(st.enabled);
        s.set_backfill_enabled(false).unwrap();
        assert!(!s.backfill_enabled().unwrap());
        assert!(!s.index_status().unwrap().enabled);
    }
}
