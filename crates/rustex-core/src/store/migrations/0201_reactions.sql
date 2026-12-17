CREATE TABLE reactions (
    message_id TEXT NOT NULL,
    emoji TEXT NOT NULL,
    person_id TEXT NOT NULL,
    created INTEGER NOT NULL,
    PRIMARY KEY (message_id, emoji, person_id)
);
CREATE INDEX reactions_message ON reactions (message_id);

CREATE TABLE seen_by (
    room_id TEXT NOT NULL,
    person_id TEXT NOT NULL,
    last_seen_id TEXT,
    last_seen_at INTEGER,
    PRIMARY KEY (room_id, person_id)
);
