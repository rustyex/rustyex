-- Per room state of the cache check against the server.
CREATE TABLE sync_state (room_id TEXT PRIMARY KEY, reconciled_at INTEGER, oldest_cached INTEGER);
