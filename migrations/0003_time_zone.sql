-- Each chat picks its own time zone; the daily recap goes out at 09:00 in that zone.
ALTER TABLE chats ADD COLUMN tz TEXT NOT NULL DEFAULT 'Europe/Prague';
ALTER TABLE chats ADD COLUMN last_recap TEXT;   -- local date (YYYY-MM-DD) of the last recap sent
