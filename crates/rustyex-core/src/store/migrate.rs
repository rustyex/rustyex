//! Schema migrations. The SQL lives in `migrations/NNNN_name.sql`.
//!
//! The number in the file name is the schema version. Numbers 0001 to 0099 are the base schema.
//! 0101 to 0199 are for M1, 0201 to 0299 for M2, and so on. A file with only whitespace is skipped
//! and not recorded, so a later task can fill it in.

use super::*;

/// All migrations as (version, name, SQL). Sorted by version.
pub(super) const MIGRATIONS: &[(i64, &str, &str)] = &[
    (1, "base", include_str!("migrations/0001_base.sql")),
    (2, "mentions", include_str!("migrations/0002_mentions.sql")),
    (
        3,
        "room_description",
        include_str!("migrations/0003_room_description.sql"),
    ),
    (
        4,
        "thread_markers",
        include_str!("migrations/0004_thread_markers.sql"),
    ),
    (5, "devices", include_str!("migrations/0005_devices.sql")),
    (
        101,
        "people_search",
        include_str!("migrations/0101_people_search.sql"),
    ),
    (
        102,
        "sync_state",
        include_str!("migrations/0102_sync_state.sql"),
    ),
    (
        103,
        "room_menu",
        include_str!("migrations/0103_room_menu.sql"),
    ),
    (
        104,
        "search_backfill",
        include_str!("migrations/0104_search_backfill.sql"),
    ),
    (
        105,
        "read_state",
        include_str!("migrations/0105_read_state.sql"),
    ),
    (
        201,
        "reactions",
        include_str!("migrations/0201_reactions.sql"),
    ),
    (202, "saved", include_str!("migrations/0202_saved.sql")),
    (203, "outbox", include_str!("migrations/0203_outbox.sql")),
    (204, "cards", include_str!("migrations/0204_cards.sql")),
    (205, "prefs", include_str!("migrations/0205_prefs.sql")),
    (206, "drafts", include_str!("migrations/0206_drafts.sql")),
    (
        301,
        "meetings",
        include_str!("migrations/0301_meetings.sql"),
    ),
    (401, "teams", include_str!("migrations/0401_teams.sql")),
    (
        601,
        "announcement_only",
        include_str!("migrations/0601_announcement_only.sql"),
    ),
];

/// The highest version that has SQL.
#[cfg(test)]
pub(super) fn latest_version() -> i64 {
    MIGRATIONS
        .iter()
        .filter(|(_, _, sql)| !sql.trim().is_empty())
        .map(|(v, _, _)| *v)
        .max()
        .unwrap_or(0)
}

impl Store {
    /// Applies every migration that is not recorded yet, in version order.
    pub(super) fn migrate(conn: &mut Connection) -> Result<()> {
        conn.execute_batch("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)")?;
        let mut done = std::collections::HashSet::new();
        {
            let mut stmt = conn.prepare("SELECT version FROM schema_version")?;
            for v in stmt.query_map([], |r| r.get::<_, i64>(0))? {
                done.insert(v?);
            }
        }
        for (version, name, sql) in MIGRATIONS {
            if done.contains(version) || sql.trim().is_empty() {
                continue;
            }
            let tx = conn.transaction()?;
            tx.execute_batch(sql).map_err(|e| {
                tracing::error!("migration {version} {name} failed: {e}");
                e
            })?;
            tx.execute(
                "INSERT INTO schema_version (version) VALUES (?1)",
                [version],
            )?;
            tx.commit()?;
        }
        Ok(())
    }
}
