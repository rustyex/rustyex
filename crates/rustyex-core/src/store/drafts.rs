//! Drafts of the composer.
//!
//! A scope is a room id or, for a thread reply, the id of the parent message.

use super::*;

/// One saved draft.
#[derive(Debug, Clone, PartialEq)]
pub struct DraftRow {
    pub scope: String,
    pub markdown: String,
    pub updated: i64,
}

impl Store {
    /// Saves the draft of a scope. Empty text deletes the draft.
    pub fn save_draft(&self, scope: &str, markdown: &str) -> Result<()> {
        let conn = self.lock();
        if markdown.trim().is_empty() {
            conn.execute("DELETE FROM drafts WHERE scope = ?1", [scope])?;
        } else {
            conn.execute(
                "INSERT INTO drafts (scope, markdown, updated) VALUES (?1, ?2, ?3)
                 ON CONFLICT(scope) DO UPDATE SET markdown = excluded.markdown, updated = excluded.updated",
                params![scope, markdown, ms(Utc::now())],
            )?;
        }
        Ok(())
    }

    /// Returns all drafts, newest first.
    pub fn list_drafts(&self) -> Result<Vec<DraftRow>> {
        let conn = self.lock();
        let mut stmt = conn
            .prepare("SELECT scope, markdown, updated FROM drafts ORDER BY updated DESC, scope")?;
        let rows = stmt
            .query_map([], |r| {
                Ok(DraftRow {
                    scope: r.get(0)?,
                    markdown: r.get(1)?,
                    updated: r.get(2)?,
                })
            })?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn save_replace_and_delete() {
        let s = Store::open_in_memory().unwrap();
        s.save_draft("r1", "hello").unwrap();
        s.save_draft("r2", "other").unwrap();
        s.save_draft("r1", "hello again").unwrap();
        let all = s.list_drafts().unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(
            all.iter().find(|d| d.scope == "r1").unwrap().markdown,
            "hello again"
        );
        s.save_draft("r1", "  \n").unwrap();
        let all = s.list_drafts().unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].scope, "r2");
    }
}
