-- Attachments of a message as JSON text. Adaptive cards of bots live here (S13).
ALTER TABLE messages ADD COLUMN attachments TEXT;
