//! Repair of the local cache. The UI offers these steps in Settings, Advanced.

use super::*;
use serde::Serialize;

/// Row counts of the search indexes after a rebuild.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SearchRebuild {
    pub messages: u64,
    pub files: u64,
    pub people: u64,
}

/// Unread counts after a recount.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UnreadRecount {
    /// Spaces that have at least one unread message.
    pub rooms_with_unread: u32,
    /// Unread messages in all spaces.
    pub total_unread: u32,
    /// Spaces that had no read marker. The recount gave them one, so their history is not unread.
    pub markers_added: u32,
}

/// What the cache holds.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CacheStats {
    pub messages: u64,
    pub rooms: u64,
    pub files: u64,
}

impl Store {
    /// Rebuilds the three full text indexes from their tables. Use it when search misses messages.
    pub fn rebuild_search_index(&self) -> Result<SearchRebuild> {
        let conn = self.lock();
        conn.execute_batch(
            "INSERT INTO messages_fts(messages_fts) VALUES ('rebuild');
             INSERT INTO files_fts(files_fts) VALUES ('rebuild');
             INSERT INTO people_fts(people_fts) VALUES ('rebuild');",
        )?;
        let count = |sql: &str| -> Result<u64> { Ok(conn.query_row(sql, [], |r| r.get::<_, i64>(0))? as u64) };
        Ok(SearchRebuild {
            messages: count("SELECT COUNT(*) FROM messages_fts")?,
            files: count("SELECT COUNT(*) FROM files_fts")?,
            people: count("SELECT COUNT(*) FROM people_fts")?,
        })
    }

    /// Counts unread messages again from the read markers. A space without a read marker gets one
    /// first, because it would show its whole history as unread.
    pub fn recount_unread(&self) -> Result<UnreadRecount> {
        let missing: Vec<String> = {
            let conn = self.lock();
            let mut st = conn.prepare(
                "SELECT id FROM rooms WHERE is_hidden = 0
                   AND id NOT IN (SELECT room_id FROM read_markers)",
            )?;
            st.query_map([], |r| r.get(0))?
                .collect::<rusqlite::Result<_>>()?
        };
        if !missing.is_empty() {
            self.init_read_markers(&missing)?;
        }
        let rooms = self.rooms()?;
        Ok(UnreadRecount {
            rooms_with_unread: rooms.iter().filter(|r| r.unread_count > 0).count() as u32,
            total_unread: rooms.iter().map(|r| r.unread_count).sum(),
            markers_added: missing.len() as u32,
        })
    }

    /// Counts the cached rows.
    pub fn cache_stats(&self) -> Result<CacheStats> {
        let conn = self.lock();
        let count = |sql: &str| -> Result<u64> { Ok(conn.query_row(sql, [], |r| r.get::<_, i64>(0))? as u64) };
        Ok(CacheStats {
            messages: count("SELECT COUNT(*) FROM messages")?,
            rooms: count("SELECT COUNT(*) FROM rooms")?,
            files: count("SELECT COUNT(*) FROM files")?,
        })
    }

    /// Deletes all cached messages, files, reactions and seen marks, and resets the sync state so
    /// that the next sync loads the history again. Spaces, people, read markers, drafts, the outbox,
    /// saved items and settings stay. Returns the number of deleted messages.
    pub fn clear_message_cache(&self) -> Result<u64> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        let n = tx.execute("DELETE FROM messages", [])? as u64;
        tx.execute("DELETE FROM files", [])?;
        tx.execute("DELETE FROM reactions", [])?;
        tx.execute("DELETE FROM seen_by", [])?;
        tx.execute(
            "UPDATE sync_state SET backfill_done = 0, reconciled_at = NULL, oldest_cached = NULL",
            [],
        )?;
        tx.commit()?;
        Ok(n)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::testutil::*;

    fn filled() -> Store {
        let s = store();
        s.upsert_rooms(&[room("r1", "One", Some(10), None), room("r2", "Two", Some(20), None)])
            .unwrap();
        s.upsert_messages(&[
            msg("a", "r1", "bob", "quarterly budget", 1),
            msg("b", "r1", "bob", "lunch plans", 2),
            msg("c", "r2", "bob", "budget review", 3),
        ])
        .unwrap();
        s
    }

    #[test]
    fn rebuild_restores_a_broken_index() {
        let s = filled();
        assert_eq!(s.search("budget", &SearchFilters::default(), 10).unwrap().len(), 2);
        s.lock()
            .execute("INSERT INTO messages_fts(messages_fts) VALUES ('delete-all')", [])
            .unwrap();
        assert!(s.search("budget", &SearchFilters::default(), 10).unwrap().is_empty());
        let r = s.rebuild_search_index().unwrap();
        assert_eq!(r.messages, 3);
        assert_eq!(s.search("budget", &SearchFilters::default(), 10).unwrap().len(), 2);
    }

    #[test]
    fn recount_gives_a_marker_to_a_room_without_one() {
        let s = filled();
        // A room without a marker counts its whole history as unread.
        assert_eq!(s.rooms().unwrap().iter().map(|r| r.unread_count).sum::<u32>(), 3);
        let r = s.recount_unread().unwrap();
        assert_eq!(r.markers_added, 2);
        assert_eq!(r.total_unread, 0);
        assert_eq!(r.rooms_with_unread, 0);
        // A second run changes nothing.
        assert_eq!(s.recount_unread().unwrap().markers_added, 0);
    }

    #[test]
    fn recount_keeps_real_unread() {
        let s = filled();
        s.init_read_markers(&["r1".to_string(), "r2".to_string()]).unwrap();
        s.mark_unread("r1").unwrap();
        let r = s.recount_unread().unwrap();
        assert_eq!(r.markers_added, 0);
        assert_eq!(r.rooms_with_unread, 1);
        assert_eq!(r.total_unread, 1);
    }

    #[test]
    fn clear_drops_messages_and_keeps_rooms_and_markers() {
        let s = filled();
        s.init_read_markers(&["r1".to_string()]).unwrap();
        s.mark_reconciled("r1", t(5), Some(t(1))).unwrap();
        let stats = s.cache_stats().unwrap();
        assert_eq!((stats.messages, stats.rooms), (3, 2));
        assert_eq!(s.clear_message_cache().unwrap(), 3);
        let stats = s.cache_stats().unwrap();
        assert_eq!((stats.messages, stats.rooms), (0, 2));
        assert!(s.search("budget", &SearchFilters::default(), 10).unwrap().is_empty());
        assert!(s.reconciled_at("r1").unwrap().is_none());
        assert_eq!(s.rooms().unwrap().len(), 2);
    }
}
