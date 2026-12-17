-- The Webex device of the live connection, one per user. Reused on the next start.
CREATE TABLE devices (user_id TEXT PRIMARY KEY, url TEXT NOT NULL);
