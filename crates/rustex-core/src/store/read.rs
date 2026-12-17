//! Read markers for rooms and threads.

use super::*;

/// SQL condition on the alias `m`: a top level message that is unread and not mine.
pub(super) const TOP_UNREAD: &str = "(m.parent_id IS NULL \
    AND m.person_id != COALESCE((SELECT person_id FROM me), '') \
    AND m.created > COALESCE((SELECT rm.read_at FROM read_markers rm WHERE rm.room_id = m.room_id), 0))";

/// SQL condition on the alias `m`: a thread reply that is newer than the marker of its thread and not mine.
/// A thread without marker uses the room's `thread_base`.
pub(super) const THREAD_UNREAD: &str = "(m.parent_id IS NOT NULL \
    AND m.person_id != COALESCE((SELECT person_id FROM me), '') \
    AND m.created > COALESCE(
      (SELECT tm.read_at FROM thread_markers tm WHERE tm.parent_id = m.parent_id),
      (SELECT rm.thread_base FROM read_markers rm WHERE rm.room_id = m.room_id), 0))";

impl Store {
    /// Marks all replies of a thread up to now as read.
    pub fn mark_thread_read(&self, parent_id: &str) -> Result<()> {
        let conn = self.lock();
        let latest: Option<i64> = conn.query_row(
            "SELECT MAX(created) FROM messages WHERE parent_id = ?1",
            [parent_id],
            |r| r.get(0),
        )?;
        let at = ms(Utc::now()).max(latest.unwrap_or(0));
        conn.execute(
            "INSERT INTO thread_markers (parent_id, read_at) VALUES (?1, ?2)
             ON CONFLICT(parent_id) DO UPDATE SET read_at = excluded.read_at",
            params![parent_id, at],
        )?;
        Ok(())
    }

    /// Marks all messages of the room up to now as read.
    pub fn mark_read(&self, room_id: &str) -> Result<()> {
        let conn = self.lock();
        let latest: Option<i64> = conn.query_row(
            "SELECT MAX(created) FROM messages WHERE room_id = ?1",
            [room_id],
            |r| r.get(0),
        )?;
        let at = ms(Utc::now()).max(latest.unwrap_or(0));
        Self::set_marker(&conn, room_id, at)?;
        let newest = Self::newest_id(&conn, room_id)?;
        conn.execute(
            "UPDATE read_markers SET last_seen_id = ?2 WHERE room_id = ?1",
            params![room_id, newest],
        )?;
        Ok(())
    }

    /// Returns the id of the newest cached message of the room. The bridge sends it to Webex as last seen.
    pub fn newest_message_id(&self, room_id: &str) -> Result<Option<String>> {
        let conn = self.lock();
        Self::newest_id(&conn, room_id)
    }

    fn newest_id(conn: &Connection, room_id: &str) -> Result<Option<String>> {
        Ok(conn
            .query_row(
                "SELECT id FROM messages WHERE room_id = ?1 ORDER BY created DESC, id DESC LIMIT 1",
                [room_id],
                |r| r.get(0),
            )
            .optional()?)
    }

    /// Stores a read marker that the bridge read from Webex. The marker only moves forward.
    /// The time comes from the cached message. When the message is not cached, for example after
    /// deletion, the time comes from `seen_at` (RFC 3339). Returns true when the marker moved.
    pub fn set_server_marker(
        &self,
        room_id: &str,
        message_id: &str,
        seen_at: &str,
    ) -> Result<bool> {
        let conn = self.lock();
        let cached: Option<i64> = conn
            .query_row(
                "SELECT created FROM messages WHERE id = ?1 AND room_id = ?2",
                params![message_id, room_id],
                |r| r.get(0),
            )
            .optional()?;
        let at = match cached {
            Some(at) => at,
            None => match DateTime::parse_from_rfc3339(seen_at) {
                Ok(d) => d.timestamp_millis(),
                Err(_) => return Ok(false),
            },
        };
        let current: Option<i64> = conn
            .query_row(
                "SELECT read_at FROM read_markers WHERE room_id = ?1",
                [room_id],
                |r| r.get(0),
            )
            .optional()?;
        if current.is_some_and(|c| c >= at) {
            return Ok(false);
        }
        conn.execute(
            "INSERT INTO read_markers (room_id, read_at, thread_base, last_seen_id, source) VALUES (?1, ?2, ?2, ?3, 'server')
             ON CONFLICT(room_id) DO UPDATE SET read_at = excluded.read_at, last_seen_id = excluded.last_seen_id, source = 'server'",
            params![room_id, at, message_id],
        )?;
        Ok(true)
    }

    /// Returns the id of the oldest unread top level message of another person.
    pub fn first_unread(&self, room_id: &str) -> Result<Option<String>> {
        let conn = self.lock();
        Ok(conn
            .query_row(
                &format!("SELECT m.id FROM messages m WHERE m.room_id = ?1 AND {TOP_UNREAD} ORDER BY m.created ASC, m.id ASC LIMIT 1"),
                [room_id],
                |r| r.get(0),
            )
            .optional()?)
    }

    /// Marks the room as unread. The read marker moves to 1 ms before the newest top level message
    /// of another person. Returns false when there is no such message.
    pub fn mark_unread(&self, room_id: &str) -> Result<bool> {
        let conn = self.lock();
        let newest: Option<i64> = conn.query_row(
            "SELECT MAX(created) FROM messages WHERE room_id = ?1 AND parent_id IS NULL
               AND person_id != COALESCE((SELECT person_id FROM me), '')",
            [room_id],
            |r| r.get(0),
        )?;
        let Some(at) = newest else { return Ok(false) };
        Self::set_marker(&conn, room_id, at - 1)?;
        Ok(true)
    }

    pub(super) fn set_marker(conn: &Connection, room_id: &str, at: i64) -> Result<()> {
        conn.execute(
            "INSERT INTO read_markers (room_id, read_at, thread_base) VALUES (?1, ?2, ?2)
             ON CONFLICT(room_id) DO UPDATE SET read_at = excluded.read_at, last_seen_id = NULL, source = 'local'",
            params![room_id, at],
        )?;
        Ok(())
    }

    /// Marks the given rooms as read when they have no read marker yet.
    /// The sync engine uses this after the first sync, so old history does not show as unread.
    pub fn init_read_markers(&self, room_ids: &[String]) -> Result<()> {
        let conn = self.lock();
        let now = ms(Utc::now());
        for id in room_ids {
            conn.execute(
                "INSERT OR IGNORE INTO read_markers (room_id, read_at, thread_base) VALUES (?1, ?2, ?2)",
                params![id, now],
            )?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::testutil::*;

    #[test]
    fn mark_unread_moves_marker_before_newest_message_of_others() {
        let s = store();
        s.upsert_rooms(&[room("r1", "One", Some(10), None)])
            .unwrap();
        s.upsert_messages(&[
            msg("a", "r1", "bob", "hi", 1),
            msg("b", "r1", "bob", "hi again", 2),
            msg("c", "r1", "me", "mine", 3),
        ])
        .unwrap();
        s.mark_read("r1").unwrap();
        assert_eq!(s.rooms().unwrap()[0].unread_count, 0);
        assert!(s.mark_unread("r1").unwrap());
        assert_eq!(s.rooms().unwrap()[0].unread_count, 1);
        assert!(!s.mark_unread("none").unwrap());
    }

    #[test]
    fn unread_counts_and_mark_read() {
        let s = store();
        s.upsert_rooms(&[
            room("r1", "One", Some(10), None),
            room("r2", "Two", Some(5), None),
        ])
        .unwrap();
        s.upsert_messages(&[
            msg("a", "r1", "bob", "hi", 1),
            msg("b", "r1", "bob", "hi again", 2),
            msg("c", "r1", "me", "my own", 3),
            msg("d", "r2", "bob", "other room", 4),
        ])
        .unwrap();
        let rooms = s.rooms().unwrap();
        assert_eq!(rooms.iter().find(|r| r.id == "r1").unwrap().unread_count, 2);
        assert_eq!(rooms.iter().find(|r| r.id == "r2").unwrap().unread_count, 1);

        s.mark_read("r1").unwrap();
        let rooms = s.rooms().unwrap();
        assert_eq!(rooms.iter().find(|r| r.id == "r1").unwrap().unread_count, 0);
        assert_eq!(rooms.iter().find(|r| r.id == "r2").unwrap().unread_count, 1);

        s.upsert_messages(&[msg("e", "r1", "bob", "new", 0)])
            .unwrap();
        // Message time t(0) is in the past of the marker, so it stays read.
        assert_eq!(
            s.rooms()
                .unwrap()
                .iter()
                .find(|r| r.id == "r1")
                .unwrap()
                .unread_count,
            0
        );

        let future = Message {
            created: Utc::now() + chrono::Duration::seconds(60),
            ..msg("f", "r1", "bob", "later", 0)
        };
        s.upsert_messages(&[future]).unwrap();
        assert_eq!(
            s.rooms()
                .unwrap()
                .iter()
                .find(|r| r.id == "r1")
                .unwrap()
                .unread_count,
            1
        );
    }

    #[test]
    fn server_marker_moves_forward_and_sets_unread() {
        let s = store();
        s.upsert_rooms(&[room("r1", "One", Some(10), None)])
            .unwrap();
        s.upsert_messages(&[
            msg("a", "r1", "bob", "1", 1),
            msg("b", "r1", "bob", "2", 2),
            msg("c", "r1", "me", "mine", 3),
            msg("d", "r1", "bob", "4", 4),
        ])
        .unwrap();
        s.set_server_marker("r1", "a", "").unwrap();
        // Messages b and d are after the marker. The own message c never counts.
        assert_eq!(s.rooms().unwrap()[0].unread_count, 2);
        assert_eq!(s.first_unread("r1").unwrap().as_deref(), Some("b"));
        assert!(s.set_server_marker("r1", "b", "").unwrap());
        assert_eq!(s.first_unread("r1").unwrap().as_deref(), Some("d"));
        // An older server marker does not move the marker back.
        assert!(!s.set_server_marker("r1", "a", "").unwrap());
        assert_eq!(s.first_unread("r1").unwrap().as_deref(), Some("d"));
        assert!(s.set_server_marker("r1", "d", "").unwrap());
        assert_eq!(s.rooms().unwrap()[0].unread_count, 0);
        assert_eq!(s.first_unread("r1").unwrap(), None);
    }

    #[test]
    fn server_marker_with_deleted_message_uses_seen_date() {
        let s = store();
        s.upsert_rooms(&[room("r1", "One", Some(10), None)])
            .unwrap();
        s.upsert_messages(&[msg("a", "r1", "bob", "1", 1), msg("b", "r1", "bob", "2", 2)])
            .unwrap();
        // The marker message is gone. The date is between a and b.
        let date = t(1)
            .checked_add_signed(chrono::Duration::milliseconds(500))
            .unwrap()
            .to_rfc3339();
        assert!(s.set_server_marker("r1", "deleted", &date).unwrap());
        assert_eq!(s.first_unread("r1").unwrap().as_deref(), Some("b"));
        assert!(!s.set_server_marker("r1", "deleted2", "not a date").unwrap());
    }

    #[test]
    fn mark_read_records_newest_message() {
        let s = store();
        s.upsert_rooms(&[room("r1", "One", Some(10), None)])
            .unwrap();
        assert_eq!(s.newest_message_id("r1").unwrap(), None);
        s.upsert_messages(&[msg("a", "r1", "bob", "1", 1), msg("b", "r1", "bob", "2", 2)])
            .unwrap();
        s.mark_read("r1").unwrap();
        assert_eq!(s.newest_message_id("r1").unwrap().as_deref(), Some("b"));
        let conn = s.lock();
        let (id, src): (Option<String>, String) = conn
            .query_row(
                "SELECT last_seen_id, source FROM read_markers WHERE room_id = 'r1'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!((id.as_deref(), src.as_str()), (Some("b"), "local"));
    }

    #[test]
    fn init_read_markers_keeps_existing() {
        let s = store();
        s.upsert_rooms(&[room("r1", "One", Some(10), None)])
            .unwrap();
        s.upsert_messages(&[msg("a", "r1", "bob", "hi", 1)])
            .unwrap();
        s.init_read_markers(&["r1".to_string()]).unwrap();
        assert_eq!(s.rooms().unwrap()[0].unread_count, 0);
    }

    #[test]
    fn thread_unread_follows_marker_and_ignores_mine() {
        let s = store();
        s.upsert_rooms(&[room("r1", "One", Some(1), None)]).unwrap();
        s.upsert_messages(&[msg("p", "r1", "bob", "parent", 1)])
            .unwrap();
        s.init_read_markers(&["r1".to_string()]).unwrap();
        // Replies from before the room marker are read.
        s.upsert_messages(&[reply("old", "r1", "bob", "old reply", 2, "p")])
            .unwrap();
        assert_eq!(s.message("p").unwrap().unwrap().thread_unread, 0);

        let now = Utc::now();
        let late = |id: &str, who: &str, secs: i64| Message {
            created: now + chrono::Duration::seconds(secs),
            ..reply(id, "r1", who, "later", 0, "p")
        };
        s.upsert_messages(&[
            late("n1", "bob", 10),
            late("n2", "me", 11),
            late("n3", "bob", 12),
        ])
        .unwrap();
        let p = s.message("p").unwrap().unwrap();
        assert_eq!(p.thread_unread, 2);
        let room = room_of(&s, "r1");
        assert_eq!(room.unread_count, 2);
        assert_eq!(room.thread_unread, 2);

        // Reading the room does not read the thread.
        s.mark_read("r1").unwrap();
        assert_eq!(s.message("p").unwrap().unwrap().thread_unread, 2);
        let room = room_of(&s, "r1");
        assert_eq!((room.unread_count, room.thread_unread), (2, 2));

        s.mark_thread_read("p").unwrap();
        assert_eq!(s.message("p").unwrap().unwrap().thread_unread, 0);
        let room = room_of(&s, "r1");
        assert_eq!((room.unread_count, room.thread_unread), (0, 0));

        // A newer reply is unread again.
        let newer = Message {
            created: Utc::now() + chrono::Duration::seconds(60),
            ..reply("n4", "r1", "bob", "x", 0, "p")
        };
        s.upsert_messages(&[newer]).unwrap();
        assert_eq!(s.message("p").unwrap().unwrap().thread_unread, 1);
    }

    #[test]
    fn top_level_and_thread_unread_add_up() {
        let s = store();
        s.upsert_rooms(&[room("r1", "One", Some(1), None)]).unwrap();
        s.upsert_messages(&[msg("p", "r1", "bob", "parent", 1)])
            .unwrap();
        s.init_read_markers(&["r1".to_string()]).unwrap();
        let now = Utc::now();
        let top = Message {
            created: now + chrono::Duration::seconds(5),
            ..msg("q", "r1", "bob", "hello <@personId:me|Me>", 0)
        };
        let top = Message {
            mentioned_people: vec!["me".into()],
            ..top
        };
        let rep = Message {
            created: now + chrono::Duration::seconds(6),
            ..reply("r", "r1", "bob", "reply", 0, "p")
        };
        s.upsert_messages(&[top, rep]).unwrap();
        let room = room_of(&s, "r1");
        assert_eq!(room.unread_count, 2);
        assert_eq!(room.thread_unread, 1);
        assert_eq!(room.mention_count, 1);
        s.mark_read("r1").unwrap();
        let room = room_of(&s, "r1");
        assert_eq!((room.unread_count, room.thread_unread), (1, 1));
    }
}
