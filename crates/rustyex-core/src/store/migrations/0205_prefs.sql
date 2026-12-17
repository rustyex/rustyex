-- Notification level per room: all, mentions or off. See S15.
ALTER TABLE room_prefs ADD COLUMN notify TEXT NOT NULL DEFAULT 'all';
-- 1 when the value is known to match Webex. A local write sets it to 0.
ALTER TABLE room_prefs ADD COLUMN synced INTEGER NOT NULL DEFAULT 0;
