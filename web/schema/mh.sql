-- Tables of the MH database that this app writes. users and sessions are owned by Morning Hockey
-- (listed here for local development); user_prefs is new. Changes must be additive.
CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, password_hash TEXT, created_at TEXT NOT NULL, google_sub TEXT);
CREATE TABLE IF NOT EXISTS sessions (id_hash TEXT PRIMARY KEY, username TEXT, google_sub TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS user_prefs (username TEXT PRIMARY KEY, lang TEXT NOT NULL, theme TEXT NOT NULL, updated_at TEXT NOT NULL);
