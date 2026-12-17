-- Mentioned people and groups of each message. Old rows have no mentions until they are fetched again.
ALTER TABLE messages ADD COLUMN mentioned_people TEXT NOT NULL DEFAULT '[]';
