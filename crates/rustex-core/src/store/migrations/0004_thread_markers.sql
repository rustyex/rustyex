-- Read markers per thread. thread_base is the time from which replies of threads
-- without a marker count as unread. It is set when the room marker is created and never moves.
CREATE TABLE thread_markers (parent_id TEXT PRIMARY KEY, read_at INTEGER NOT NULL);
ALTER TABLE read_markers ADD COLUMN thread_base INTEGER;
UPDATE read_markers SET thread_base = read_at;
