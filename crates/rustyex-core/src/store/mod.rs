//! SQLite cache. One file in the app data dir. Uses FTS5 for search.
//!
//! Times are stored as integer milliseconds since the Unix epoch.
//!
//! One file per area. Each file adds methods to `Store`. The SQL of the schema is in
//! `migrations/NNNN_name.sql`. The list of migrations is in `migrate.rs`.

use crate::error::{Error, Result};
use crate::view::*;
use chrono::{DateTime, Utc};
use rusqlite::{Connection, OptionalExtension, Row, params};
use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use webex_api::{Message, Person, Room, RoomType, Team};

mod drafts;
mod files;
mod meetings;
mod messages;
mod migrate;
mod outbox;
mod people;
mod prefs;
mod reactions;
mod read;
pub mod repair;
mod rooms;
mod saved;
mod search;
mod sync_state;
mod teams;
#[cfg(test)]
mod testutil;

pub use messages::plain_preview;
pub use outbox::*;
pub use saved::SavedView;

/// SQL condition on the alias `m`: the message mentions me or everybody.
pub(super) const MENTIONS_ME: &str = "EXISTS (SELECT 1 FROM json_each(m.mentioned_people) j \
    WHERE j.value = 'all' OR j.value = (SELECT person_id FROM me))";

pub(super) fn ms(t: DateTime<Utc>) -> i64 {
    t.timestamp_millis()
}

pub(super) fn from_ms(v: i64) -> DateTime<Utc> {
    DateTime::from_timestamp_millis(v).unwrap_or_default()
}

pub struct Store {
    conn: Mutex<Connection>,
}

impl Store {
    /// Opens or creates the database and runs migrations.
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        Self::init(Connection::open(path)?)
    }

    /// In memory database for tests.
    pub fn open_in_memory() -> Result<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(mut conn: Connection) -> Result<Self> {
        conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")?;
        Self::migrate(&mut conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    fn lock(&self) -> MutexGuard<'_, Connection> {
        self.conn.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Current schema version.
    pub fn schema_version(&self) -> Result<i64> {
        let conn = self.lock();
        conn.query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_version",
            [],
            |r| r.get(0),
        )
        .map_err(Error::from)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_run_once() {
        let s = Store::open_in_memory().unwrap();
        assert_eq!(s.schema_version().unwrap(), migrate::latest_version());
        let mut conn = s.lock();
        Store::migrate(&mut conn).unwrap();
        drop(conn);
        assert_eq!(s.schema_version().unwrap(), migrate::latest_version());
    }
}
