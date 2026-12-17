-- Cache of scheduled meetings. See S17.
-- Times are milliseconds since the Unix epoch. `notified` is 1 once the join reminder fired.
CREATE TABLE meetings (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  start INTEGER NOT NULL,
  "end" INTEGER NOT NULL,
  web_link TEXT,
  sip TEXT,
  room_id TEXT,
  notified INTEGER NOT NULL DEFAULT 0,
  series_id TEXT,
  host TEXT,
  meeting_number TEXT,
  timezone TEXT,
  recurrence TEXT,
  agenda TEXT
);
CREATE INDEX meetings_start ON meetings(start);
