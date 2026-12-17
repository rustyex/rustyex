CREATE TABLE outbox (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    parent_id TEXT,
    markdown TEXT NOT NULL,
    files TEXT NOT NULL DEFAULT '[]',
    due_at INTEGER,
    state TEXT NOT NULL,
    error TEXT,
    late INTEGER NOT NULL DEFAULT 0,
    created INTEGER NOT NULL
);
CREATE INDEX outbox_order ON outbox (state, due_at, created);
