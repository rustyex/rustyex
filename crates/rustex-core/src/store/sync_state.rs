//! State of the live connection and the sync.

use super::*;

impl Store {
    /// Url of the Webex device that this user registered, if any.
    pub fn device_url(&self, user_id: &str) -> Result<Option<String>> {
        let conn = self.lock();
        Ok(conn
            .query_row(
                "SELECT url FROM devices WHERE user_id = ?1",
                [user_id],
                |r| r.get(0),
            )
            .optional()?)
    }

    pub fn set_device_url(&self, user_id: &str, url: &str) -> Result<()> {
        self.lock().execute(
            "INSERT INTO devices (user_id, url) VALUES (?1, ?2)
             ON CONFLICT(user_id) DO UPDATE SET url = excluded.url",
            [user_id, url],
        )?;
        Ok(())
    }

    /// Time of the last cache check of a room.
    pub fn reconciled_at(&self, room_id: &str) -> Result<Option<DateTime<Utc>>> {
        let conn = self.lock();
        let v: Option<Option<i64>> = conn
            .query_row(
                "SELECT reconciled_at FROM sync_state WHERE room_id = ?1",
                [room_id],
                |r| r.get(0),
            )
            .optional()?;
        Ok(v.flatten().map(from_ms))
    }

    /// Records a finished cache check with the oldest message that the check covered.
    pub fn mark_reconciled(
        &self,
        room_id: &str,
        at: DateTime<Utc>,
        oldest: Option<DateTime<Utc>>,
    ) -> Result<()> {
        self.lock().execute(
            "INSERT INTO sync_state (room_id, reconciled_at, oldest_cached) VALUES (?1, ?2, ?3)
             ON CONFLICT(room_id) DO UPDATE SET reconciled_at = excluded.reconciled_at,
               oldest_cached = excluded.oldest_cached",
            params![room_id, ms(at), oldest.map(ms)],
        )?;
        Ok(())
    }

    /// Ids of the most active rooms that were not checked since `before`. Newest activity first.
    pub fn rooms_to_reconcile(&self, limit: usize, before: DateTime<Utc>) -> Result<Vec<String>> {
        let conn = self.lock();
        let mut st = conn.prepare(
            "SELECT r.id FROM (SELECT id FROM rooms ORDER BY COALESCE(last_activity, 0) DESC LIMIT ?1) r
             LEFT JOIN sync_state s ON s.room_id = r.id
             WHERE s.reconciled_at IS NULL OR s.reconciled_at < ?2",
        )?;
        let ids = st
            .query_map(params![limit as i64, ms(before)], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(ids)
    }

    /// Ids of the cached messages of a room that were created in the closed range.
    pub fn message_ids_between(
        &self,
        room_id: &str,
        from: DateTime<Utc>,
        to: DateTime<Utc>,
    ) -> Result<Vec<String>> {
        let conn = self.lock();
        let mut st = conn.prepare(
            "SELECT id FROM messages WHERE room_id = ?1 AND created >= ?2 AND created <= ?3",
        )?;
        let ids = st
            .query_map(params![room_id, ms(from), ms(to)], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(ids)
    }

    /// Creation time of the oldest cached message of a room.
    pub fn oldest_message_time(&self, room_id: &str) -> Result<Option<DateTime<Utc>>> {
        let conn = self.lock();
        let v: Option<i64> = conn.query_row(
            "SELECT MIN(created) FROM messages WHERE room_id = ?1",
            [room_id],
            |r| r.get(0),
        )?;
        Ok(v.map(from_ms))
    }

    /// Deletes the check state of a room, for example after the user left the room.
    pub fn clear_sync_state(&self, room_id: &str) -> Result<()> {
        self.lock()
            .execute("DELETE FROM sync_state WHERE room_id = ?1", [room_id])?;
        Ok(())
    }

    pub fn clear_device_url(&self, user_id: &str) -> Result<()> {
        self.lock()
            .execute("DELETE FROM devices WHERE user_id = ?1", [user_id])?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn reconcile_state_and_candidates() {
        let s = Store::open_in_memory().unwrap();
        let rooms: Vec<webex_api::Room> = ["a", "b"]
            .iter()
            .enumerate()
            .map(|(i, id)| {
                serde_json::from_str(&format!(
                    r#"{{"id":"{id}","title":"{id}","type":"group","lastActivity":"2024-0{}-01T00:00:00.000Z","created":"2024-01-01T00:00:00.000Z"}}"#,
                    i + 1
                ))
                .unwrap()
            })
            .collect();
        s.upsert_rooms(&rooms).unwrap();
        let now = Utc::now();
        assert_eq!(s.rooms_to_reconcile(10, now).unwrap(), vec!["b", "a"]);
        assert_eq!(s.rooms_to_reconcile(1, now).unwrap(), vec!["b"]);
        s.mark_reconciled("b", now, None).unwrap();
        assert_eq!(
            s.reconciled_at("b").unwrap().map(|t| t.timestamp_millis()),
            Some(now.timestamp_millis())
        );
        assert_eq!(
            s.rooms_to_reconcile(10, now - chrono::Duration::hours(1))
                .unwrap(),
            vec!["a"]
        );
        s.clear_sync_state("b").unwrap();
        assert_eq!(s.reconciled_at("b").unwrap(), None);
    }

    #[test]
    fn message_ids_between_uses_the_closed_range() {
        let s = Store::open_in_memory().unwrap();
        let msgs: Vec<webex_api::Message> = (1..=3)
            .map(|i| {
                serde_json::from_str(&format!(
                    r#"{{"id":"m{i}","roomId":"r","personId":"p","text":"x","created":"2024-01-0{i}T00:00:00.000Z"}}"#
                ))
                .unwrap()
            })
            .collect();
        s.upsert_messages(&msgs).unwrap();
        let t = |d: u32| Utc.with_ymd_and_hms(2024, 1, d, 0, 0, 0).unwrap();
        let mut ids = s.message_ids_between("r", t(2), t(3)).unwrap();
        ids.sort();
        assert_eq!(ids, vec!["m2", "m3"]);
        assert!(
            s.message_ids_between("other", t(1), t(3))
                .unwrap()
                .is_empty()
        );
    }

    #[test]
    fn device_url_is_kept_per_user() {
        let s = Store::open_in_memory().unwrap();
        assert_eq!(s.device_url("u1").unwrap(), None);
        s.set_device_url("u1", "https://wdm/devices/a").unwrap();
        s.set_device_url("u2", "https://wdm/devices/b").unwrap();
        s.set_device_url("u1", "https://wdm/devices/c").unwrap();
        assert_eq!(
            s.device_url("u1").unwrap().as_deref(),
            Some("https://wdm/devices/c")
        );
        assert_eq!(
            s.device_url("u2").unwrap().as_deref(),
            Some("https://wdm/devices/b")
        );
        s.clear_device_url("u1").unwrap();
        assert_eq!(s.device_url("u1").unwrap(), None);
        assert_eq!(
            s.device_url("u2").unwrap().as_deref(),
            Some("https://wdm/devices/b")
        );
    }
}
