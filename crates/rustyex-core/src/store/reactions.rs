//! Reactions and read receipts of other people.

use super::*;

impl Store {
    /// Replaces all reactions of one message.
    pub fn store_reactions(&self, message_id: &str, reactions: &[ReactionView]) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        tx.execute("DELETE FROM reactions WHERE message_id = ?1", [message_id])?;
        for r in reactions {
            tx.execute(
                "INSERT OR REPLACE INTO reactions (message_id, emoji, person_id, created) VALUES (?1, ?2, ?3, ?4)",
                params![message_id, r.emoji, r.person_id, r.created],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Returns the reactions of the cached messages of a room, grouped by message and emoji.
    pub fn reactions_for(&self, room_id: &str) -> Result<Vec<ReactionSummary>> {
        let conn = self.lock();
        let mut stmt = conn.prepare(
            "SELECT r.message_id, r.emoji, r.person_id,
                    r.person_id = COALESCE((SELECT person_id FROM me), ''), r.created
             FROM reactions r JOIN messages m ON m.id = r.message_id
             WHERE m.room_id = ?1
             ORDER BY r.message_id, MIN(r.created) OVER (PARTITION BY r.message_id, r.emoji), r.emoji, r.created, r.person_id",
        )?;
        let rows = stmt.query_map([room_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, bool>(3)?,
                r.get::<_, i64>(4)?,
            ))
        })?;
        let mut out: Vec<ReactionSummary> = Vec::new();
        for row in rows {
            let (message_id, emoji, person_id, mine, created) = row?;
            let known = !person_id.starts_with("unknown:");
            match out.last_mut() {
                Some(s) if s.message_id == message_id && s.emoji == emoji => {
                    s.count += 1;
                    s.mine |= mine;
                    if known {
                        s.person_ids.push(person_id);
                        s.times.push(created);
                    }
                }
                _ => out.push(ReactionSummary {
                    message_id,
                    emoji,
                    count: 1,
                    person_ids: if known { vec![person_id] } else { vec![] },
                    times: if known { vec![created] } else { vec![] },
                    mine,
                }),
            }
        }
        Ok(out)
    }

    /// Stores who read up to which message. A row only moves forward in time.
    pub fn store_seen_by(&self, room_id: &str, rows: &[SeenView]) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        for r in rows {
            tx.execute(
                "INSERT INTO seen_by (room_id, person_id, last_seen_id, last_seen_at) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(room_id, person_id) DO UPDATE SET last_seen_id = excluded.last_seen_id, last_seen_at = excluded.last_seen_at
                 WHERE COALESCE(excluded.last_seen_at, 0) >= COALESCE(seen_by.last_seen_at, 0)",
                params![room_id, r.person_id, r.last_seen_id, r.last_seen_at],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Returns the read receipts of a room, without my own.
    pub fn seen_by_for(&self, room_id: &str) -> Result<Vec<SeenView>> {
        let conn = self.lock();
        let mut stmt = conn.prepare(
            "SELECT person_id, last_seen_id, last_seen_at FROM seen_by
             WHERE room_id = ?1 AND person_id != COALESCE((SELECT person_id FROM me), '')
             ORDER BY person_id",
        )?;
        let rows = stmt.query_map([room_id], |r| {
            Ok(SeenView {
                person_id: r.get(0)?,
                last_seen_id: r.get(1)?,
                last_seen_at: r.get(2)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::testutil::*;

    fn rv(emoji: &str, who: &str, at: i64) -> ReactionView {
        ReactionView {
            emoji: emoji.into(),
            person_id: who.into(),
            created: at,
        }
    }

    #[test]
    fn reaction_summaries_group_by_message_and_emoji() {
        let s = store();
        s.upsert_rooms(&[room("r1", "One", Some(10), None)])
            .unwrap();
        s.upsert_messages(&[
            msg("a", "r1", "bob", "hi", 1),
            msg("b", "r1", "bob", "yo", 2),
        ])
        .unwrap();
        s.store_reactions(
            "a",
            &[
                rv("👍", "bob", 1),
                rv("👍", "me", 2),
                rv("👍", "unknown:1", 3),
                rv("🎉", "bob", 4),
            ],
        )
        .unwrap();
        s.store_reactions("b", &[rv("❤️", "bob", 5)]).unwrap();
        let list = s.reactions_for("r1").unwrap();
        assert_eq!(list.len(), 3);
        let thumbs = list
            .iter()
            .find(|r| r.message_id == "a" && r.emoji == "👍")
            .unwrap();
        assert_eq!(thumbs.count, 3);
        assert!(thumbs.mine);
        assert_eq!(thumbs.person_ids, vec!["bob".to_string(), "me".to_string()]);
        assert_eq!(thumbs.times, vec![1, 2]);
        let party = list.iter().find(|r| r.emoji == "🎉").unwrap();
        assert!(!party.mine);
        assert_eq!(party.count, 1);
    }

    #[test]
    fn store_reactions_replaces_the_old_list() {
        let s = store();
        s.upsert_rooms(&[room("r1", "One", Some(10), None)])
            .unwrap();
        s.upsert_messages(&[msg("a", "r1", "bob", "hi", 1)])
            .unwrap();
        s.store_reactions("a", &[rv("👍", "bob", 1)]).unwrap();
        s.store_reactions("a", &[]).unwrap();
        assert!(s.reactions_for("r1").unwrap().is_empty());
    }

    #[test]
    fn seen_by_moves_only_forward_and_skips_me() {
        let s = store();
        let row = |who: &str, id: &str, at: i64| SeenView {
            person_id: who.into(),
            last_seen_id: Some(id.into()),
            last_seen_at: Some(at),
        };
        s.store_seen_by("r1", &[row("bob", "m2", 20), row("me", "m3", 30)])
            .unwrap();
        s.store_seen_by("r1", &[row("bob", "m1", 10)]).unwrap();
        let list = s.seen_by_for("r1").unwrap();
        assert_eq!(list, vec![row("bob", "m2", 20)]);
        s.store_seen_by("r1", &[row("bob", "m3", 30)]).unwrap();
        assert_eq!(
            s.seen_by_for("r1").unwrap()[0].last_seen_id.as_deref(),
            Some("m3")
        );
    }
}
