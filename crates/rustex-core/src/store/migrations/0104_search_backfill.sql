-- Backfill progress, the backfill switch and the file index.
ALTER TABLE sync_state ADD COLUMN backfill_done INTEGER NOT NULL DEFAULT 0;

CREATE TABLE backfill_config (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    enabled INTEGER NOT NULL DEFAULT 1
);
INSERT INTO backfill_config (singleton, enabled) VALUES (1, 1);

-- One row per file URL of a message. The messages triggers keep it current.
-- The name, size and type come later from a HEAD request. checked = 1 means that request ran.
CREATE TABLE files (
    id INTEGER PRIMARY KEY,
    url TEXT NOT NULL UNIQUE,
    message_id TEXT NOT NULL,
    room_id TEXT NOT NULL,
    name TEXT,
    size INTEGER,
    mime TEXT,
    created INTEGER NOT NULL,
    checked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX files_room_created ON files (room_id, created);
CREATE INDEX files_message ON files (message_id);

CREATE VIRTUAL TABLE files_fts USING fts5(name, content='files', content_rowid='id');
CREATE TRIGGER files_ai AFTER INSERT ON files BEGIN
    INSERT INTO files_fts(rowid, name) VALUES (new.id, new.name);
END;
CREATE TRIGGER files_ad AFTER DELETE ON files BEGIN
    INSERT INTO files_fts(files_fts, rowid, name) VALUES ('delete', old.id, old.name);
END;
CREATE TRIGGER files_au AFTER UPDATE OF name ON files BEGIN
    INSERT INTO files_fts(files_fts, rowid, name) VALUES ('delete', old.id, old.name);
    INSERT INTO files_fts(rowid, name) VALUES (new.id, new.name);
END;

CREATE TRIGGER messages_files_ai AFTER INSERT ON messages WHEN new.files != '[]' BEGIN
    INSERT INTO files (url, message_id, room_id, created)
        SELECT DISTINCT j.value, new.id, new.room_id, new.created FROM json_each(new.files) j
        WHERE NOT EXISTS (SELECT 1 FROM files f WHERE f.url = j.value);
END;
CREATE TRIGGER messages_files_au AFTER UPDATE OF files, room_id, created ON messages BEGIN
    DELETE FROM files WHERE message_id = old.id
        AND url NOT IN (SELECT j.value FROM json_each(new.files) j);
    UPDATE files SET room_id = new.room_id, created = new.created WHERE message_id = old.id;
    INSERT INTO files (url, message_id, room_id, created)
        SELECT DISTINCT j.value, new.id, new.room_id, new.created FROM json_each(new.files) j
        WHERE NOT EXISTS (SELECT 1 FROM files f WHERE f.url = j.value);
END;
CREATE TRIGGER messages_files_ad AFTER DELETE ON messages BEGIN
    DELETE FROM files WHERE message_id = old.id;
END;

INSERT OR IGNORE INTO files (url, message_id, room_id, created)
    SELECT j.value, m.id, m.room_id, m.created FROM messages m, json_each(m.files) j WHERE m.files != '[]';
-- OR IGNORE above is safe because this statement is not inside a trigger.
