import os, sqlite3

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  avatar TEXT DEFAULT '',
  status TEXT DEFAULT '',
  school TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  zone_id INTEGER NOT NULL DEFAULT 1,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS friends (
  user_id INTEGER NOT NULL, friend_id INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);
CREATE TABLE IF NOT EXISTS actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  zone_id INTEGER NOT NULL,
  mode TEXT NOT NULL,
  km REAL NOT NULL DEFAULT 0,
  co2e_avoided_kg REAL NOT NULL,
  car_free INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'tap',
  day TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_actions_user_day ON actions(user_id, day);
CREATE INDEX IF NOT EXISTS ix_actions_zone_day ON actions(zone_id, day);
CREATE TABLE IF NOT EXISTS badges (
  user_id INTEGER NOT NULL, badge TEXT NOT NULL, unlocked_at TEXT NOT NULL,
  PRIMARY KEY (user_id, badge)
);
"""


def connect(path):
    con = sqlite3.connect(path)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def init(path):
    con = connect(path)
    con.executescript(SCHEMA)
    con.commit()
    con.close()
