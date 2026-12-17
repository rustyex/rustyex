-- Announcement mode of a room. Only moderators can post.
ALTER TABLE rooms ADD COLUMN is_announcement_only INTEGER NOT NULL DEFAULT 0;
