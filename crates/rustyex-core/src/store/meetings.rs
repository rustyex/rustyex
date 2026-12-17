//! Cache of scheduled meetings.

use super::*;
use std::collections::HashSet;

const COLS: &str = "id, title, start, \"end\", web_link, sip, room_id, series_id, host, meeting_number, timezone, recurrence, agenda";

fn row_to_view(r: &Row) -> rusqlite::Result<MeetingView> {
    Ok(MeetingView {
        id: r.get(0)?,
        title: r.get(1)?,
        start: from_ms(r.get(2)?),
        end: from_ms(r.get(3)?),
        web_link: r.get::<_, Option<String>>(4)?.unwrap_or_default(),
        sip_address: r.get(5)?,
        room_id: r.get(6)?,
        series_id: r.get(7)?,
        host_display_name: r.get(8)?,
        meeting_number: r.get(9)?,
        timezone: r.get(10)?,
        recurrence: r.get(11)?,
        agenda: r.get(12)?,
    })
}

impl Store {
    /// Saves meetings. A changed start time clears the reminder flag.
    pub fn upsert_meetings(&self, list: &[MeetingView]) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        for m in list {
            tx.execute(
                "INSERT INTO meetings (id, title, start, \"end\", web_link, sip, room_id, series_id, host, meeting_number, timezone, recurrence, agenda)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                 ON CONFLICT(id) DO UPDATE SET
                   notified = CASE WHEN start = excluded.start THEN notified ELSE 0 END,
                   title = excluded.title, start = excluded.start, \"end\" = excluded.\"end\",
                   web_link = excluded.web_link, sip = excluded.sip, room_id = excluded.room_id,
                   series_id = excluded.series_id, host = excluded.host, meeting_number = excluded.meeting_number,
                   timezone = excluded.timezone, recurrence = excluded.recurrence, agenda = excluded.agenda",
                params![
                    m.id, m.title, ms(m.start), ms(m.end), m.web_link, m.sip_address, m.room_id, m.series_id,
                    m.host_display_name, m.meeting_number, m.timezone, m.recurrence, m.agenda
                ],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Saves a full answer for a time range and drops cached meetings in the range that Webex no longer lists.
    pub fn replace_meetings_between(
        &self,
        from: DateTime<Utc>,
        to: DateTime<Utc>,
        list: &[MeetingView],
    ) -> Result<()> {
        self.upsert_meetings(list)?;
        let keep: HashSet<&str> = list.iter().map(|m| m.id.as_str()).collect();
        let stale: Vec<String> = {
            let conn = self.lock();
            let mut stmt =
                conn.prepare("SELECT id FROM meetings WHERE start >= ?1 AND start <= ?2")?;
            let rows = stmt.query_map(params![ms(from), ms(to)], |r| r.get::<_, String>(0))?;
            rows.collect::<rusqlite::Result<Vec<_>>>()?
        };
        let conn = self.lock();
        for id in stale.iter().filter(|id| !keep.contains(id.as_str())) {
            conn.execute("DELETE FROM meetings WHERE id = ?1", [id])?;
        }
        Ok(())
    }

    /// Meetings that overlap the range, sorted by start.
    pub fn meetings_between(
        &self,
        from: DateTime<Utc>,
        to: DateTime<Utc>,
    ) -> Result<Vec<MeetingView>> {
        let conn = self.lock();
        let mut stmt = conn.prepare(&format!(
            "SELECT {COLS} FROM meetings WHERE \"end\" >= ?1 AND start <= ?2 ORDER BY start, id"
        ))?;
        let rows = stmt.query_map(params![ms(from), ms(to)], row_to_view)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn meeting_series_id(&self, id: &str) -> Result<Option<String>> {
        let v: Option<Option<String>> = self
            .lock()
            .query_row("SELECT series_id FROM meetings WHERE id = ?1", [id], |r| {
                r.get(0)
            })
            .optional()?;
        Ok(v.flatten())
    }

    pub fn delete_series_cache(&self, series_id: &str) -> Result<()> {
        self.lock()
            .execute("DELETE FROM meetings WHERE series_id = ?1", [series_id])?;
        Ok(())
    }

    pub fn delete_meeting_cache(&self, id: &str) -> Result<()> {
        self.lock()
            .execute("DELETE FROM meetings WHERE id = ?1", [id])?;
        Ok(())
    }

    /// Meetings that start within `lead_secs` or have started and not ended, and have no reminder yet.
    /// Marks them as notified and returns them.
    pub fn take_due_meetings(
        &self,
        now: DateTime<Utc>,
        lead_secs: i64,
    ) -> Result<Vec<MeetingView>> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        let due = {
            let mut stmt = tx.prepare(&format!(
                "SELECT {COLS} FROM meetings WHERE notified = 0 AND start <= ?1 AND \"end\" > ?2 ORDER BY start"
            ))?;
            let rows = stmt.query_map(params![ms(now) + lead_secs * 1000, ms(now)], row_to_view)?;
            rows.collect::<rusqlite::Result<Vec<_>>>()?
        };
        for m in &due {
            tx.execute("UPDATE meetings SET notified = 1 WHERE id = ?1", [&m.id])?;
        }
        tx.commit()?;
        Ok(due)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::testutil::t;

    fn meeting(id: &str, start: i64, end: i64) -> MeetingView {
        MeetingView {
            id: id.into(),
            title: format!("Meeting {id}"),
            start: t(start),
            end: t(end),
            web_link: "https://x/".to_string() + id,
            host_display_name: None,
            meeting_number: None,
            room_id: None,
            series_id: None,
            timezone: None,
            recurrence: None,
            sip_address: None,
            agenda: None,
        }
    }

    #[test]
    fn replace_drops_meetings_that_vanished_in_the_range() {
        let s = Store::open_in_memory().unwrap();
        s.upsert_meetings(&[
            meeting("a", 100, 200),
            meeting("b", 300, 400),
            meeting("far", 9000, 9100),
        ])
        .unwrap();
        s.replace_meetings_between(t(0), t(1000), &[meeting("a", 100, 200)])
            .unwrap();
        let ids: Vec<String> = s
            .meetings_between(t(0), t(10_000))
            .unwrap()
            .into_iter()
            .map(|m| m.id)
            .collect();
        assert_eq!(ids, vec!["a", "far"]);
    }

    #[test]
    fn due_meetings_fire_once() {
        let s = Store::open_in_memory().unwrap();
        s.upsert_meetings(&[
            meeting("a", 100, 1000),
            meeting("later", 500, 900),
            meeting("over", 0, 20),
        ])
        .unwrap();
        assert_eq!(
            s.take_due_meetings(t(50), 60)
                .unwrap()
                .iter()
                .map(|m| m.id.as_str())
                .collect::<Vec<_>>(),
            vec!["a"]
        );
        assert!(s.take_due_meetings(t(55), 60).unwrap().is_empty());
        // A new start time arms the reminder again.
        s.upsert_meetings(&[meeting("a", 2000, 3000)]).unwrap();
        assert_eq!(s.take_due_meetings(t(1990), 60).unwrap().len(), 1);
    }
}
