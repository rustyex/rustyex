//! Rooms, spaces and their list view.

use super::read::{THREAD_UNREAD, TOP_UNREAD};
use super::*;

impl Store {
    pub fn upsert_rooms(&self, rooms: &[Room]) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        {
            let mut st = tx.prepare(
                "INSERT INTO rooms (id, title, is_direct, is_locked, team_id, last_activity, creator_id, created, description, is_announcement_only)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
                 ON CONFLICT(id) DO UPDATE SET title = excluded.title, is_direct = excluded.is_direct,
                   is_locked = excluded.is_locked, team_id = excluded.team_id,
                   last_activity = excluded.last_activity, creator_id = excluded.creator_id,
                   created = excluded.created, description = excluded.description,
                   is_announcement_only = excluded.is_announcement_only",
            )?;
            for r in rooms {
                st.execute(params![
                    r.id,
                    r.title,
                    r.room_type == RoomType::Direct,
                    r.is_locked,
                    r.team_id,
                    r.last_activity.map(ms),
                    r.creator_id,
                    ms(r.created),
                    r.description
                        .as_deref()
                        .map(str::trim)
                        .filter(|d| !d.is_empty()),
                    r.is_announcement_only
                ])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    /// Rooms joined with prefs, teams and unread counts. Pinned first, then by last activity.
    /// The last activity is the later of the room value and the newest cached message,
    /// so a live message moves its room up even when the room list is stale.
    pub fn rooms(&self) -> Result<Vec<RoomView>> {
        let conn = self.lock();
        let sql = format!(
            "SELECT r.id, r.title, r.is_direct, r.team_id, t.name,
               MAX(COALESCE(r.last_activity, 0), COALESCE((SELECT MAX(m.created) FROM messages m WHERE m.room_id = r.id), 0)) AS act,
               (SELECT COUNT(*) FROM messages m
                 WHERE m.room_id = r.id AND ({TOP_UNREAD} OR {THREAD_UNREAD})),
               COALESCE(rp.pinned, 0), COALESCE(rp.muted, 0), rp.folder,
               CASE WHEN r.is_direct = 0 THEN NULL ELSE
                 (SELECT p.avatar FROM people p
                   WHERE p.avatar IS NOT NULL
                     AND p.id != COALESCE((SELECT person_id FROM me), '')
                     AND (p.id IN (SELECT person_id FROM messages WHERE room_id = r.id) OR p.display_name = r.title)
                   LIMIT 1)
               END,
               (SELECT COUNT(*) FROM messages m
                 WHERE m.room_id = r.id AND ({TOP_UNREAD} OR {THREAD_UNREAD}) AND {MENTIONS_ME}),
               r.is_locked, r.description,
               (SELECT COUNT(*) FROM messages m WHERE m.room_id = r.id AND {THREAD_UNREAD}),
               CASE WHEN r.is_direct = 0 THEN NULL ELSE
                 COALESCE((SELECT p.id FROM people p WHERE p.id != COALESCE((SELECT person_id FROM me), '') AND p.display_name = r.title LIMIT 1),
                          (SELECT p.id FROM people p WHERE p.id != COALESCE((SELECT person_id FROM me), '') AND p.id IN (SELECT person_id FROM messages WHERE room_id = r.id) LIMIT 1))
               END,
               CASE WHEN r.is_direct = 0 THEN NULL ELSE
                 COALESCE((SELECT p.email FROM people p WHERE p.id != COALESCE((SELECT person_id FROM me), '') AND p.display_name = r.title LIMIT 1),
                          (SELECT p.email FROM people p WHERE p.id != COALESCE((SELECT person_id FROM me), '') AND p.id IN (SELECT person_id FROM messages WHERE room_id = r.id) LIMIT 1))
               END,
               r.creator_id, r.is_moderator, r.my_membership_id, COALESCE(rp.notify, 'all'),
               r.is_announcement_only
             FROM rooms r
             LEFT JOIN teams t ON t.id = r.team_id
             LEFT JOIN room_prefs rp ON rp.room_id = r.id
             WHERE r.is_hidden = 0
             ORDER BY COALESCE(rp.pinned, 0) DESC, act DESC, r.title ASC"
        );
        let mut st = conn.prepare(&sql)?;
        let rows = st.query_map([], |r| {
            Ok(RoomView {
                id: r.get(0)?,
                title: r.get(1)?,
                is_direct: r.get::<_, i64>(2)? != 0,
                team_id: r.get(3)?,
                team_name: r.get(4)?,
                last_activity: Some(r.get::<_, i64>(5)?).filter(|v| *v > 0).map(from_ms),
                unread_count: r.get::<_, i64>(6)? as u32,
                pinned: r.get::<_, i64>(7)? != 0,
                muted: r.get::<_, i64>(8)? != 0,
                folder: r.get(9)?,
                avatar: r.get(10)?,
                last_message: None,
                last_author: None,
                mention_count: r.get::<_, i64>(11)? as u32,
                is_locked: r.get::<_, i64>(12)? != 0,
                description: r.get(13)?,
                thread_unread: r.get::<_, i64>(14)? as u32,
                person_id: r.get(15)?,
                person_email: r.get(16)?,
                creator_id: r.get(17)?,
                is_moderator: r.get::<_, i64>(18)? != 0,
                my_membership_id: r.get(19)?,
                notify: NotifyLevel::parse(&r.get::<_, String>(20)?),
                is_announcement_only: r.get::<_, i64>(21)? != 0,
            })
        })?;
        let mut rooms: Vec<RoomView> = rows.collect::<rusqlite::Result<_>>()?;
        let mut last = conn.prepare(
            "SELECT m.text, m.files, COALESCE(p.display_name, m.person_email, m.person_id)
             FROM messages m LEFT JOIN people p ON p.id = m.person_id
             WHERE m.room_id = ?1 AND m.parent_id IS NULL
             ORDER BY m.created DESC, m.id DESC LIMIT 1",
        )?;
        for room in &mut rooms {
            let found = last
                .query_row([&room.id], |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                    ))
                })
                .optional()?;
            if let Some((text, files, author)) = found {
                let has_files = files != "[]" && !files.is_empty();
                room.last_message = Some(plain_preview(&text, has_files));
                room.last_author = Some(author);
            }
        }
        Ok(rooms)
    }

    /// Deletes a room with its messages, prefs and read marker.
    pub fn remove_room(&self, room_id: &str) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        tx.execute("DELETE FROM thread_markers WHERE parent_id IN (SELECT id FROM messages WHERE room_id = ?1)", [room_id])?;
        tx.execute("DELETE FROM messages WHERE room_id = ?1", [room_id])?;
        tx.execute("DELETE FROM room_prefs WHERE room_id = ?1", [room_id])?;
        tx.execute("DELETE FROM read_markers WHERE room_id = ?1", [room_id])?;
        tx.execute("DELETE FROM rooms WHERE id = ?1", [room_id])?;
        tx.commit()?;
        Ok(())
    }

    /// Title, direct flag and mute flag of one room. Used for notifications.
    pub fn room_brief(&self, room_id: &str) -> Result<Option<(String, bool, bool)>> {
        let conn = self.lock();
        Ok(conn
            .query_row(
                "SELECT r.title, r.is_direct, COALESCE(rp.muted, 0) FROM rooms r
                 LEFT JOIN room_prefs rp ON rp.room_id = r.id WHERE r.id = ?1",
                [room_id],
                |r| {
                    Ok((
                        r.get(0)?,
                        r.get::<_, i64>(1)? != 0,
                        r.get::<_, i64>(2)? != 0,
                    ))
                },
            )
            .optional()?)
    }

    pub fn has_room(&self, room_id: &str) -> Result<bool> {
        let conn = self.lock();
        Ok(conn
            .query_row("SELECT 1 FROM rooms WHERE id = ?1", [room_id], |_| Ok(()))
            .optional()?
            .is_some())
    }

    /// Raises the last activity of a room to `at` when it is newer than the stored value.
    /// A newer message also shows a hidden room again.
    pub fn touch_room(&self, room_id: &str, at: DateTime<Utc>) -> Result<()> {
        self.lock().execute(
            "UPDATE rooms SET last_activity = ?2, is_hidden = 0 WHERE id = ?1 AND COALESCE(last_activity, 0) < ?2",
            params![room_id, ms(at)],
        )?;
        Ok(())
    }

    /// Hides or shows a direct room in the list. Group rooms are never hidden.
    pub fn set_room_hidden(&self, room_id: &str, hidden: bool) -> Result<()> {
        self.lock().execute(
            "UPDATE rooms SET is_hidden = ?2 WHERE id = ?1 AND is_direct = 1",
            params![room_id, hidden],
        )?;
        Ok(())
    }

    /// Stores my membership id and my moderator flag for a room.
    pub fn set_my_membership(
        &self,
        room_id: &str,
        membership_id: &str,
        moderator: bool,
    ) -> Result<()> {
        self.lock().execute(
            "UPDATE rooms SET my_membership_id = ?2, is_moderator = ?3 WHERE id = ?1",
            params![room_id, membership_id, moderator],
        )?;
        Ok(())
    }

    /// The id of my membership in a room, when stored.
    pub fn my_membership_id(&self, room_id: &str) -> Result<Option<String>> {
        let conn = self.lock();
        Ok(conn
            .query_row(
                "SELECT my_membership_id FROM rooms WHERE id = ?1",
                [room_id],
                |r| r.get::<_, Option<String>>(0),
            )
            .optional()?
            .flatten())
    }
}

#[cfg(test)]
mod tests {
    use crate::store::testutil::*;

    #[test]
    fn room_description_is_stored_and_trimmed() {
        let s = store();
        let mut a = room("a", "Alpha", Some(10), None);
        a.description = Some("  Daily sync  ".into());
        let mut b = room("b", "Beta", Some(5), None);
        b.description = Some("   ".into());
        s.upsert_rooms(&[a, b]).unwrap();
        let rooms = s.rooms().unwrap();
        assert_eq!(
            rooms
                .iter()
                .find(|r| r.id == "a")
                .unwrap()
                .description
                .as_deref(),
            Some("Daily sync")
        );
        assert_eq!(
            rooms.iter().find(|r| r.id == "b").unwrap().description,
            None
        );
    }

    #[test]
    fn hidden_direct_room_leaves_the_list_until_a_new_message() {
        let s = store();
        let mut d = room("d", "Bob", Some(10), None);
        d.room_type = webex_api::RoomType::Direct;
        s.upsert_rooms(&[d, room("g", "Group", Some(5), None)])
            .unwrap();
        s.set_room_hidden("d", true).unwrap();
        s.set_room_hidden("g", true).unwrap();
        let ids: Vec<_> = s.rooms().unwrap().into_iter().map(|r| r.id).collect();
        assert_eq!(ids, ["g"]);
        // A sync keeps the flag.
        s.upsert_rooms(&[room("g", "Group", Some(5), None)])
            .unwrap();
        s.touch_room("d", t(5)).unwrap();
        assert_eq!(s.rooms().unwrap().len(), 1);
        s.touch_room("d", t(50)).unwrap();
        assert_eq!(s.rooms().unwrap().len(), 2);
    }

    #[test]
    fn my_membership_is_stored() {
        let s = store();
        s.upsert_rooms(&[room("a", "Alpha", Some(10), None)])
            .unwrap();
        assert_eq!(s.my_membership_id("a").unwrap(), None);
        s.set_my_membership("a", "m1", true).unwrap();
        let r = room_of(&s, "a");
        assert!(r.is_moderator);
        assert_eq!(r.my_membership_id.as_deref(), Some("m1"));
        assert_eq!(s.my_membership_id("a").unwrap().as_deref(), Some("m1"));
    }

    #[test]
    fn newest_message_moves_room_up() {
        let s = store();
        s.upsert_rooms(&[
            room("old", "Old", Some(1), None),
            room("new", "New", Some(50), None),
        ])
        .unwrap();
        s.upsert_messages(&[msg("m", "old", "bob", "fresh", 100)])
            .unwrap();
        let ids: Vec<_> = s.rooms().unwrap().into_iter().map(|r| r.id).collect();
        assert_eq!(ids, ["old", "new"]);
    }

    #[test]
    fn files_and_remove_room() {
        let s = store();
        s.upsert_rooms(&[room("r1", "One", Some(1), None)]).unwrap();
        let mut f = msg("f", "r1", "bob", "", 2);
        f.files = vec!["https://f/1".into()];
        s.upsert_messages(&[msg("a", "r1", "bob", "plain", 1), f])
            .unwrap();
        assert_eq!(s.room_files("r1", 10).unwrap().len(), 1);
        assert_eq!(
            s.rooms().unwrap()[0].last_message.as_deref(),
            Some("Sent a file")
        );
        assert_eq!(
            s.room_brief("r1").unwrap(),
            Some(("One".to_string(), false, false))
        );
        s.remove_room("r1").unwrap();
        assert!(s.rooms().unwrap().is_empty());
        assert!(s.messages("r1", None, 10).unwrap().is_empty());
        assert!(s.room_brief("r1").unwrap().is_none());
    }

    #[test]
    fn missing_people_and_touch_room() {
        let s = store();
        let missing = s
            .missing_people(&["bob".into(), "x".into(), "x".into()])
            .unwrap();
        assert_eq!(missing, vec!["x".to_string()]);
        s.upsert_rooms(&[room("r1", "One", Some(10), None)])
            .unwrap();
        s.touch_room("r1", t(5)).unwrap();
        assert_eq!(s.rooms().unwrap()[0].last_activity, Some(t(10)));
        s.touch_room("r1", t(20)).unwrap();
        assert_eq!(s.rooms().unwrap()[0].last_activity, Some(t(20)));
        assert!(s.has_room("r1").unwrap());
        assert!(!s.has_room("zz").unwrap());
    }
}
