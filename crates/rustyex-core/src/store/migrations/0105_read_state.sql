-- Read state that comes from the Webex server (S01).
-- last_seen_id is the newest message that the server or rustyex marked as seen.
-- source is 'local' when rustyex set the marker and 'server' when the bridge read it.
ALTER TABLE read_markers ADD COLUMN last_seen_id TEXT;
ALTER TABLE read_markers ADD COLUMN source TEXT NOT NULL DEFAULT 'local';
