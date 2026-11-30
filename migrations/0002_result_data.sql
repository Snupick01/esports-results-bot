-- Keep the match details of each announced result, so the daily recap can group them by event.
ALTER TABLE results ADD COLUMN data TEXT;
