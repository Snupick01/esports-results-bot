-- Chats that use the bot and what each one wants.
CREATE TABLE IF NOT EXISTS chats (
  chat_id    INTEGER PRIMARY KEY,
  games      TEXT    NOT NULL,            -- comma-separated game keys, e.g. 'cs2,dota2,lol'
  include_a  INTEGER NOT NULL DEFAULT 0,  -- 1 = also A-tier tournaments
  digest     INTEGER NOT NULL DEFAULT 1,  -- 1 = daily recap at 09:00 Prague
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Every top-tier result the bot has announced (one row per match, so nothing is sent twice).
CREATE TABLE IF NOT EXISTS results (
  match_id  INTEGER PRIMARY KEY,
  game      TEXT    NOT NULL,
  tier      TEXT    NOT NULL,
  line      TEXT    NOT NULL,             -- the formatted result line, reused by the daily recap
  ended_at  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS results_by_time ON results (ended_at);
