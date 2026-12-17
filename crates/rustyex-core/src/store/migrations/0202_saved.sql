-- Saved messages (S10). kind is 'flag', 'reminder' or 'later'.
-- A reminder is due when fired_at is set. The app sets it when due_at has passed.
-- missed is 1 when the app was closed at the due time.
CREATE TABLE saved (
    message_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    due_at INTEGER,
    created INTEGER NOT NULL,
    remote_id TEXT,
    room_id TEXT NOT NULL DEFAULT '',
    fired_at INTEGER,
    missed INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (message_id, kind)
);
CREATE INDEX saved_pending ON saved (due_at) WHERE kind = 'reminder' AND fired_at IS NULL;
