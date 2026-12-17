//! People and the signed in user.

use super::*;

impl Store {
    pub fn upsert_people(&self, people: &[Person]) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        Self::upsert_people_tx(&tx, people)?;
        tx.commit()?;
        Ok(())
    }

    pub(super) fn upsert_people_tx(
        tx: &rusqlite::Transaction<'_>,
        people: &[Person],
    ) -> Result<()> {
        let mut st = tx.prepare(
            "INSERT INTO people (id, display_name, email, avatar, title, department) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name,
               email = excluded.email, avatar = excluded.avatar,
               title = COALESCE(excluded.title, title), department = COALESCE(excluded.department, department)",
        )?;
        for p in people {
            st.execute(params![
                p.id,
                p.display_name,
                p.emails.first(),
                p.avatar,
                p.title,
                p.department
            ])?;
        }
        Ok(())
    }

    pub fn set_me(&self, me: &Person) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        Self::upsert_people_tx(&tx, std::slice::from_ref(me))?;
        tx.execute(
            "INSERT INTO me (singleton, person_id) VALUES (1, ?1)
             ON CONFLICT(singleton) DO UPDATE SET person_id = excluded.person_id",
            [&me.id],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn me(&self) -> Result<Option<MeView>> {
        let conn = self.lock();
        Ok(conn
            .query_row(
                "SELECT p.id, p.display_name, p.email, p.avatar FROM me JOIN people p ON p.id = me.person_id",
                [],
                |r| {
                    Ok(MeView {
                        id: r.get(0)?,
                        display_name: r.get(1)?,
                        email: r.get(2)?,
                        avatar: r.get(3)?,
                    })
                },
            )
            .optional()?)
    }

    /// One cached person.
    pub fn person(&self, id: &str) -> Result<Option<PersonView>> {
        let conn = self.lock();
        Ok(conn
            .query_row("SELECT id, display_name, email, avatar, title, department FROM people WHERE id = ?1", [id], |r| {
                Ok(PersonView {
                    id: r.get(0)?,
                    display_name: r.get(1)?,
                    email: r.get(2)?,
                    avatar: r.get(3)?,
                    status: None,
                    title: r.get(4)?,
                    department: r.get(5)?,
                })
            })
            .optional()?)
    }

    /// Searches the cached people by name or email. Every word of the query matches the start of a word.
    /// Returns at most `limit` people, best match first. An empty query returns nothing.
    pub fn search_people_local(&self, query: &str, limit: usize) -> Result<Vec<PersonView>> {
        let Some(fts) = fts_prefix_query(query) else {
            return Ok(Vec::new());
        };
        let conn = self.lock();
        let mut st = conn.prepare(
            "SELECT p.id, p.display_name, p.email, p.avatar, p.title, p.department
             FROM people_fts f JOIN people p ON p.rowid = f.rowid
             WHERE people_fts MATCH ?1 ORDER BY f.rank LIMIT ?2",
        )?;
        let rows = st.query_map(params![fts, limit as i64], |r| {
            Ok(PersonView {
                id: r.get(0)?,
                display_name: r.get(1)?,
                email: r.get(2)?,
                avatar: r.get(3)?,
                status: None,
                title: r.get(4)?,
                department: r.get(5)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
    }

    /// Returns the ids from `ids` that have no row in the people table.
    /// True when a cached person has exactly this display name.
    pub fn has_person_named(&self, name: &str) -> Result<bool> {
        let conn = self.lock();
        Ok(conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM people WHERE display_name = ?1)",
            [name],
            |r| r.get(0),
        )?)
    }

    pub fn missing_people(&self, ids: &[String]) -> Result<Vec<String>> {
        let conn = self.lock();
        let mut st = conn.prepare("SELECT 1 FROM people WHERE id = ?1")?;
        let mut out = Vec::new();
        for id in ids {
            if !st.exists([id])? && !out.contains(id) {
                out.push(id.clone());
            }
        }
        Ok(out)
    }
}

/// Builds an FTS5 query where every word is a quoted prefix. `None` when the query has no word.
fn fts_prefix_query(query: &str) -> Option<String> {
    let words: Vec<String> = query
        .split_whitespace()
        .filter(|w| w.chars().any(char::is_alphanumeric))
        .map(|w| format!("\"{}\"*", w.replace('"', "\"\"")))
        .collect();
    if words.is_empty() {
        None
    } else {
        Some(words.join(" "))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::testutil::*;

    #[test]
    fn me_roundtrip() {
        let s = Store::open_in_memory().unwrap();
        assert!(s.me().unwrap().is_none());
        s.set_me(&person("me", "Me Myself")).unwrap();
        let me = s.me().unwrap().unwrap();
        assert_eq!(me.id, "me");
        assert_eq!(me.display_name, "Me Myself");
        assert_eq!(me.email.as_deref(), Some("me@example.com"));
    }

    fn named(id: &str, name: &str, email: &str, title: Option<&str>) -> Person {
        Person {
            emails: vec![email.into()],
            title: title.map(Into::into),
            ..person(id, name)
        }
    }

    #[test]
    fn local_search_matches_name_words_and_email() {
        let s = Store::open_in_memory().unwrap();
        s.upsert_people(&[
            named(
                "a",
                "Anna Schmidt",
                "anna.schmidt@example.com",
                Some("Engineer"),
            ),
            named("b", "Bernd Anders", "bernd@example.com", None),
            named("c", "Clara Meyer", "clara@corp.example.com", None),
        ])
        .unwrap();
        let ids = |q: &str| {
            s.search_people_local(q, 10)
                .unwrap()
                .into_iter()
                .map(|p| p.id)
                .collect::<Vec<_>>()
        };
        assert_eq!(ids("sch"), vec!["a"]);
        assert_eq!(ids("anna sch"), vec!["a"]);
        assert_eq!(ids("meyer clara"), vec!["c"]);
        assert_eq!(ids("bernd@ex"), vec!["b"]);
        let mut both = ids("an");
        both.sort();
        assert_eq!(both, vec!["a", "b"]);
        assert!(ids("zzz").is_empty());
        assert!(ids("  ").is_empty());
        assert!(ids("\"").is_empty());
        assert_eq!(
            s.search_people_local("anna", 10).unwrap()[0]
                .title
                .as_deref(),
            Some("Engineer")
        );
    }

    #[test]
    fn local_search_follows_updates() {
        let s = Store::open_in_memory().unwrap();
        s.upsert_people(&[named(
            "a",
            "Anna Schmidt",
            "a@example.com",
            Some("Engineer"),
        )])
        .unwrap();
        s.upsert_people(&[named("a", "Anna Weber", "a@example.com", None)])
            .unwrap();
        assert!(s.search_people_local("schmidt", 10).unwrap().is_empty());
        let found = s.search_people_local("weber", 10).unwrap();
        assert_eq!(found.len(), 1);
        // An update without a title keeps the title that the store has.
        assert_eq!(found[0].title.as_deref(), Some("Engineer"));
    }
}
