//! Saved messages: flags, reminders and read later items (S10).

use super::*;
use serde::Serialize;

/// Flags, reminders and read later items.
pub const KINDS: [&str; 3] = ["flag", "reminder", "later"];

/// One saved item with the data of its message. Mirrored in src/lib/types/saved.ts.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SavedView {
    pub message_id: String,
    pub room_id: String,
    pub parent_id: Option<String>,
    pub kind: String,
    /// RFC 3339 time. Only reminders have one.
    pub due_at: Option<String>,
    pub created: String,
    /// Id of the flag on the Webex server, when the bridge synced it.
    pub remote_id: Option<String>,
    pub room_title: Option<String>,
    pub author_name: Option<String>,
    /// One line of plain text. Empty when the message is deleted.
    pub text: String,
    /// The message is not in the cache any more.
    pub deleted: bool,
    /// A reminder that has fired.
    pub due: bool,
    /// A reminder that fired at the next start, after its due time.
    pub missed: bool,
}

fn rfc3339(v: i64) -> String {
    from_ms(v).to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

const SELECT: &str = "SELECT s.message_id, s.room_id, s.kind, s.due_at, s.created, s.remote_id, s.fired_at, s.missed,
        m.id, m.parent_id, m.text, m.files, p.display_name, r.title
     FROM saved s
     LEFT JOIN messages m ON m.id = s.message_id
     LEFT JOIN people p ON p.id = m.person_id
     LEFT JOIN rooms r ON r.id = s.room_id";

fn view(r: &Row) -> rusqlite::Result<SavedView> {
    let cached: Option<String> = r.get(8)?;
    let text: Option<String> = r.get(10)?;
    let files: Option<String> = r.get(11)?;
    let has_files = files.as_deref().is_some_and(|f| f != "[]" && !f.is_empty());
    let due_at: Option<i64> = r.get(3)?;
    let fired: Option<i64> = r.get(6)?;
    let deleted = cached.is_none();
    Ok(SavedView {
        message_id: r.get(0)?,
        room_id: r.get(1)?,
        kind: r.get(2)?,
        due_at: due_at.map(rfc3339),
        created: rfc3339(r.get(4)?),
        remote_id: r.get(5)?,
        parent_id: r.get(9)?,
        text: if deleted {
            String::new()
        } else {
            plain_preview(&text.unwrap_or_default(), has_files)
        },
        author_name: r.get(12)?,
        room_title: r.get(13)?,
        deleted,
        due: fired.is_some(),
        missed: r.get::<_, i64>(7)? != 0,
    })
}

impl Store {
    /// Saves a message. A second save of the same kind replaces the first one.
    /// The room comes from the cached message. The room_id argument is the fallback for a message that is not cached.
    /// A reminder needs due_at in ms. Other kinds ignore it.
    pub fn save_message(
        &self,
        message_id: &str,
        kind: &str,
        due_at: Option<i64>,
        room_id: Option<&str>,
    ) -> Result<()> {
        if !KINDS.contains(&kind) {
            return Err(Error::Message(format!("unknown saved kind: {kind}")));
        }
        let due = if kind == "reminder" {
            Some(due_at.ok_or_else(|| Error::Message("a reminder needs a time".into()))?)
        } else {
            None
        };
        let conn = self.lock();
        let cached: Option<String> = conn
            .query_row(
                "SELECT room_id FROM messages WHERE id = ?1",
                [message_id],
                |r| r.get(0),
            )
            .optional()?;
        let room = cached.or_else(|| room_id.map(Into::into)).ok_or_else(|| {
            Error::Message("the message is not cached and no space was given".into())
        })?;
        conn.execute(
            "INSERT INTO saved (message_id, kind, due_at, created, room_id) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(message_id, kind) DO UPDATE SET due_at = excluded.due_at, room_id = excluded.room_id,
               fired_at = NULL, missed = 0",
            params![message_id, kind, due, ms(Utc::now()), room],
        )?;
        Ok(())
    }

    /// Removes one saved item. Does nothing when it does not exist.
    pub fn unsave_message(&self, message_id: &str, kind: &str) -> Result<()> {
        self.lock().execute(
            "DELETE FROM saved WHERE message_id = ?1 AND kind = ?2",
            params![message_id, kind],
        )?;
        Ok(())
    }

    /// Lists saved items. Reminders come first by due time, then the others by save time, newest first.
    pub fn saved(&self, kind: Option<&str>) -> Result<Vec<SavedView>> {
        let conn = self.lock();
        let mut stmt = conn.prepare(&format!(
            "{SELECT} WHERE (?1 IS NULL OR s.kind = ?1)
             ORDER BY (s.kind = 'reminder') DESC, s.due_at ASC, s.created DESC"
        ))?;
        let rows = stmt
            .query_map([kind], view)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    /// Stores or clears the id of the flag on the Webex server.
    pub fn set_remote_flag(&self, message_id: &str, remote_id: Option<&str>) -> Result<()> {
        self.lock().execute(
            "UPDATE saved SET remote_id = ?2 WHERE message_id = ?1 AND kind = 'flag'",
            params![message_id, remote_id],
        )?;
        Ok(())
    }

    /// Number of flags. The UI warns at 190, because Webex limits flags (the figure is unconfirmed).
    pub fn flag_count(&self) -> Result<i64> {
        Ok(self
            .lock()
            .query_row("SELECT COUNT(*) FROM saved WHERE kind = 'flag'", [], |r| {
                r.get(0)
            })?)
    }

    /// Marks every reminder with a due time up to now as fired and returns them, oldest first.
    /// A reminder that is more than grace_ms past its time counts as missed.
    pub fn fire_due_reminders(&self, now: i64, grace_ms: i64) -> Result<Vec<SavedView>> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        let ids: Vec<String> = {
            let mut stmt = tx.prepare(
                "UPDATE saved SET fired_at = ?1, missed = (?1 - due_at > ?2)
                 WHERE kind = 'reminder' AND fired_at IS NULL AND due_at <= ?1
                 RETURNING message_id",
            )?;
            stmt.query_map(params![now, grace_ms], |r| r.get(0))?
                .collect::<rusqlite::Result<_>>()?
        };
        let mut fired = Vec::new();
        for id in ids {
            let mut stmt = tx.prepare(&format!(
                "{SELECT} WHERE s.kind = 'reminder' AND s.message_id = ?1"
            ))?;
            fired.extend(
                stmt.query_map([id], view)?
                    .collect::<rusqlite::Result<Vec<_>>>()?,
            );
        }
        fired.sort_by(|a, b| a.due_at.cmp(&b.due_at));
        tx.commit()?;
        Ok(fired)
    }

    /// Time of the next reminder that has not fired, in ms.
    pub fn next_reminder(&self) -> Result<Option<i64>> {
        Ok(self.lock().query_row(
            "SELECT MIN(due_at) FROM saved WHERE kind = 'reminder' AND fired_at IS NULL",
            [],
            |r| r.get(0),
        )?)
    }
}

#[cfg(test)]
mod tests {
    use super::testutil::*;
    use super::*;

    fn store() -> Store {
        let s = Store::open_in_memory().unwrap();
        s.set_me(&person("me", "Me")).unwrap();
        s.upsert_people(&[person("bob", "Bob")]).unwrap();
        s.upsert_rooms(&[room("r1", "Alpha", Some(10), None)])
            .unwrap();
        s.upsert_messages(&[
            msg("m1", "r1", "bob", "Hello **there**", 1),
            msg("m2", "r1", "bob", "Second", 2),
        ])
        .unwrap();
        s
    }

    #[test]
    fn save_lists_with_message_data() {
        let s = store();
        s.save_message("m1", "flag", None, None).unwrap();
        s.save_message("m1", "later", Some(5), None).unwrap();
        let all = s.saved(None).unwrap();
        assert_eq!(all.len(), 2);
        let flag = s.saved(Some("flag")).unwrap().remove(0);
        assert_eq!(flag.room_id, "r1");
        assert_eq!(flag.room_title.as_deref(), Some("Alpha"));
        assert_eq!(flag.author_name.as_deref(), Some("Bob"));
        assert!(flag.text.contains("Hello"));
        assert!(!flag.deleted);
        assert_eq!(flag.due_at, None);
        s.unsave_message("m1", "flag").unwrap();
        assert!(s.saved(Some("flag")).unwrap().is_empty());
        assert_eq!(s.flag_count().unwrap(), 0);
    }

    #[test]
    fn rejects_bad_input() {
        let s = store();
        assert!(s.save_message("m1", "star", None, None).is_err());
        assert!(s.save_message("m1", "reminder", None, None).is_err());
        assert!(s.save_message("gone", "flag", None, None).is_err());
        // An uncached message works with a space id and shows as deleted.
        s.save_message("gone", "flag", None, Some("r1")).unwrap();
        let v = s.saved(Some("flag")).unwrap().remove(0);
        assert!(v.deleted);
        assert_eq!(v.text, "");
    }

    #[test]
    fn due_reminders_fire_once_with_a_fake_clock() {
        let s = store();
        s.save_message("m1", "reminder", Some(1_000), None).unwrap();
        s.save_message("m2", "reminder", Some(90_000), None)
            .unwrap();
        assert_eq!(s.next_reminder().unwrap(), Some(1_000));
        assert!(s.fire_due_reminders(500, 60_000).unwrap().is_empty());
        // 30 s after the first reminder. On time.
        let fired = s.fire_due_reminders(31_000, 60_000).unwrap();
        assert_eq!(fired.len(), 1);
        assert_eq!(fired[0].message_id, "m1");
        assert!(fired[0].due && !fired[0].missed);
        assert!(s.fire_due_reminders(31_000, 60_000).unwrap().is_empty());
        assert_eq!(s.next_reminder().unwrap(), Some(90_000));
        // The app starts 10 minutes after the second reminder. It is missed.
        let fired = s.fire_due_reminders(690_000, 60_000).unwrap();
        assert_eq!(fired.len(), 1);
        assert!(fired[0].missed);
        assert_eq!(s.next_reminder().unwrap(), None);
        // A new time resets the reminder.
        s.save_message("m1", "reminder", Some(700_000), None)
            .unwrap();
        let v = s.saved(Some("reminder")).unwrap();
        assert!(
            v.iter()
                .find(|x| x.message_id == "m1")
                .is_some_and(|x| !x.due && !x.missed)
        );
    }

    #[test]
    fn remote_id_only_applies_to_flags() {
        let s = store();
        s.save_message("m1", "flag", None, None).unwrap();
        s.save_message("m1", "later", None, None).unwrap();
        s.set_remote_flag("m1", Some("f-1")).unwrap();
        assert_eq!(
            s.saved(Some("flag")).unwrap()[0].remote_id.as_deref(),
            Some("f-1")
        );
        assert_eq!(s.saved(Some("later")).unwrap()[0].remote_id, None);
    }
}
