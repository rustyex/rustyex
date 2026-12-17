CREATE TABLE me (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    person_id TEXT NOT NULL
);
CREATE TABLE people (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    email TEXT,
    avatar TEXT
);
CREATE TABLE teams (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    created INTEGER NOT NULL
);
CREATE TABLE rooms (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    is_direct INTEGER NOT NULL,
    is_locked INTEGER NOT NULL DEFAULT 0,
    team_id TEXT,
    last_activity INTEGER,
    creator_id TEXT,
    created INTEGER NOT NULL
);
CREATE TABLE messages (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    parent_id TEXT,
    person_id TEXT NOT NULL,
    person_email TEXT,
    text TEXT NOT NULL DEFAULT '',
    html TEXT,
    files TEXT NOT NULL DEFAULT '[]',
    created INTEGER NOT NULL,
    updated INTEGER
);
CREATE INDEX messages_room_created ON messages (room_id, created);
CREATE INDEX messages_parent ON messages (parent_id);
CREATE TABLE room_prefs (
    room_id TEXT PRIMARY KEY,
    pinned INTEGER NOT NULL DEFAULT 0,
    muted INTEGER NOT NULL DEFAULT 0,
    folder TEXT
);
CREATE TABLE read_markers (
    room_id TEXT PRIMARY KEY,
    read_at INTEGER NOT NULL
);
CREATE VIRTUAL TABLE messages_fts USING fts5(text, content='messages', content_rowid='rowid');
CREATE TRIGGER messages_ai AFTER INSERT ON messages BEGIN
    INSERT INTO messages_fts(rowid, text) VALUES (new.rowid, new.text);
END;
CREATE TRIGGER messages_ad AFTER DELETE ON messages BEGIN
    INSERT INTO messages_fts(messages_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
END;
CREATE TRIGGER messages_au AFTER UPDATE ON messages BEGIN
    INSERT INTO messages_fts(messages_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
    INSERT INTO messages_fts(rowid, text) VALUES (new.rowid, new.text);
END;
