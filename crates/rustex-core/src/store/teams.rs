//! Teams.

use super::*;

impl Store {
    pub fn upsert_teams(&self, teams: &[Team]) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        {
            let mut st = tx.prepare(
                "INSERT INTO teams (id, name, description, created) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(id) DO UPDATE SET name = excluded.name,
                   description = excluded.description, created = excluded.created",
            )?;
            for t in teams {
                st.execute(params![t.id, t.name, t.description, ms(t.created)])?;
            }
        }
        tx.commit()?;
        Ok(())
    }
}
