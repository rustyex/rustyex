-- Directory search. Title and department come from the People API.
ALTER TABLE people ADD COLUMN title TEXT;
ALTER TABLE people ADD COLUMN department TEXT;

CREATE VIRTUAL TABLE people_fts USING fts5(display_name, email, content='people', content_rowid='rowid');

CREATE TRIGGER people_fts_ai AFTER INSERT ON people BEGIN
    INSERT INTO people_fts(rowid, display_name, email) VALUES (new.rowid, new.display_name, new.email);
END;
CREATE TRIGGER people_fts_ad AFTER DELETE ON people BEGIN
    INSERT INTO people_fts(people_fts, rowid, display_name, email) VALUES ('delete', old.rowid, old.display_name, old.email);
END;
CREATE TRIGGER people_fts_au AFTER UPDATE ON people BEGIN
    INSERT INTO people_fts(people_fts, rowid, display_name, email) VALUES ('delete', old.rowid, old.display_name, old.email);
    INSERT INTO people_fts(rowid, display_name, email) VALUES (new.rowid, new.display_name, new.email);
END;

INSERT INTO people_fts(people_fts) VALUES ('rebuild');
