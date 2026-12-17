//! Preferences per room.

use super::*;

impl Store {
    pub fn room_prefs(&self, room_id: &str) -> Result<RoomPrefs> {
        let conn = self.lock();
        let prefs = conn
            .query_row(
                "SELECT pinned, muted, folder, notify FROM room_prefs WHERE room_id = ?1",
                [room_id],
                |r| {
                    Ok(RoomPrefs {
                        pinned: r.get(0)?,
                        muted: r.get(1)?,
                        folder: r.get(2)?,
                        notify: Some(NotifyLevel::parse(&r.get::<_, String>(3)?)),
                    })
                },
            )
            .optional()?;
        Ok(prefs.unwrap_or_else(|| RoomPrefs {
            notify: Some(NotifyLevel::All),
            ..RoomPrefs::default()
        }))
    }

    /// Notification level of a room. `All` when the room has no prefs.
    pub fn notify_level(&self, room_id: &str) -> Result<NotifyLevel> {
        Ok(self.room_prefs(room_id)?.notify.unwrap_or_default())
    }

    /// Saves prefs and marks them as not synced with Webex.
    /// A `None` level keeps the stored level.
    pub fn set_room_prefs(&self, room_id: &str, prefs: &RoomPrefs) -> Result<()> {
        let level = prefs.notify.map(|n| n.as_str());
        self.lock().execute(
            "INSERT INTO room_prefs (room_id, pinned, muted, folder, notify, synced)
             VALUES (?1, ?2, ?3, ?4, COALESCE(?5, 'all'), 0)
             ON CONFLICT(room_id) DO UPDATE SET pinned = excluded.pinned, muted = excluded.muted,
               folder = excluded.folder, notify = COALESCE(?5, notify), synced = 0",
            params![room_id, prefs.pinned, prefs.muted, prefs.folder, level],
        )?;
        Ok(())
    }

    /// Records that the bridge pushed the prefs of a room to Webex.
    pub fn mark_room_prefs_synced(&self, room_id: &str) -> Result<()> {
        self.lock().execute(
            "UPDATE room_prefs SET synced = 1 WHERE room_id = ?1",
            [room_id],
        )?;
        Ok(())
    }

    /// True when the prefs of a room match Webex. False without a row or after a local write.
    pub fn room_prefs_synced(&self, room_id: &str) -> Result<bool> {
        let conn = self.lock();
        let v: Option<i64> = conn
            .query_row(
                "SELECT synced FROM room_prefs WHERE room_id = ?1",
                [room_id],
                |r| r.get(0),
            )
            .optional()?;
        Ok(v.unwrap_or(0) != 0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::testutil::*;

    #[test]
    fn prefs_affect_room_order() {
        let s = store();
        s.upsert_teams(&[Team {
            id: "t1".into(),
            name: "Team One".into(),
            description: None,
            created: t(0),
        }])
        .unwrap();
        s.upsert_rooms(&[
            room("new", "Newest", Some(30), None),
            room("mid", "Middle", Some(20), Some("t1")),
            room("old", "Oldest", Some(10), None),
        ])
        .unwrap();
        let ids = |s: &Store| {
            s.rooms()
                .unwrap()
                .into_iter()
                .map(|r| r.id)
                .collect::<Vec<_>>()
        };
        assert_eq!(ids(&s), ["new", "mid", "old"]);
        assert_eq!(s.rooms().unwrap()[1].team_name.as_deref(), Some("Team One"));

        assert_eq!(
            s.room_prefs("old").unwrap(),
            RoomPrefs {
                notify: Some(NotifyLevel::All),
                ..RoomPrefs::default()
            }
        );
        let prefs = RoomPrefs {
            pinned: true,
            muted: true,
            folder: Some("Work".into()),
            notify: Some(NotifyLevel::All),
        };
        s.set_room_prefs("old", &prefs).unwrap();
        assert_eq!(s.room_prefs("old").unwrap(), prefs);
        assert_eq!(ids(&s), ["old", "new", "mid"]);
        let first = &s.rooms().unwrap()[0];
        assert!(first.pinned && first.muted);
        assert_eq!(first.folder.as_deref(), Some("Work"));
    }

    #[test]
    fn notify_level_is_kept_and_gates_notifications() {
        let s = store();
        s.upsert_rooms(&[room("r", "Room", Some(1), None)]).unwrap();
        assert_eq!(s.notify_level("r").unwrap(), NotifyLevel::All);
        s.set_room_prefs(
            "r",
            &RoomPrefs {
                notify: Some(NotifyLevel::Mentions),
                ..RoomPrefs::default()
            },
        )
        .unwrap();
        assert_eq!(s.notify_level("r").unwrap(), NotifyLevel::Mentions);
        // A write without a level keeps the stored level.
        s.set_room_prefs(
            "r",
            &RoomPrefs {
                pinned: true,
                ..RoomPrefs::default()
            },
        )
        .unwrap();
        assert_eq!(s.notify_level("r").unwrap(), NotifyLevel::Mentions);
        assert!(s.room_prefs("r").unwrap().pinned);

        let level = s.notify_level("r").unwrap();
        assert!(!level.allows(false, false, false));
        assert!(level.allows(false, false, true));
        assert!(level.allows(false, true, false));
        assert!(NotifyLevel::All.allows(false, false, false));
        assert!(!NotifyLevel::All.allows(true, false, true));
        assert!(!NotifyLevel::Off.allows(false, true, true));
    }

    #[test]
    fn local_write_marks_prefs_not_synced() {
        let s = store();
        s.upsert_rooms(&[room("r", "Room", Some(1), None)]).unwrap();
        assert!(!s.room_prefs_synced("r").unwrap());
        s.set_room_prefs(
            "r",
            &RoomPrefs {
                notify: Some(NotifyLevel::Off),
                ..RoomPrefs::default()
            },
        )
        .unwrap();
        s.mark_room_prefs_synced("r").unwrap();
        assert!(s.room_prefs_synced("r").unwrap());
        s.set_room_prefs(
            "r",
            &RoomPrefs {
                notify: Some(NotifyLevel::All),
                ..RoomPrefs::default()
            },
        )
        .unwrap();
        assert!(!s.room_prefs_synced("r").unwrap());
    }
}
