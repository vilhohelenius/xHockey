-- Tables of the MH database that this app writes. users and sessions are owned by Morning Hockey
-- (listed here for local development); user_prefs is new. Changes must be additive.
CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, password_hash TEXT, created_at TEXT NOT NULL, google_sub TEXT);
CREATE TABLE IF NOT EXISTS sessions (id_hash TEXT PRIMARY KEY, username TEXT, google_sub TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS user_prefs (username TEXT PRIMARY KEY, lang TEXT NOT NULL, theme TEXT NOT NULL, updated_at TEXT NOT NULL);

-- Read/written by favorites; owned by Morning Hockey (listed for local development).
CREATE TABLE IF NOT EXISTS team_roster_skaters (
    player_id INTEGER PRIMARY KEY,
    team_abbrev TEXT NOT NULL,
    name TEXT NOT NULL,
    position TEXT NOT NULL,
    sweater_number INTEGER NOT NULL,
    headshot TEXT NOT NULL,
    games_played INTEGER NOT NULL,
    goals INTEGER NOT NULL,
    assists INTEGER NOT NULL,
    points INTEGER NOT NULL,
    plus_minus INTEGER NOT NULL,
    avg_toi_seconds REAL NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS team_roster_goalies (
    player_id INTEGER PRIMARY KEY,
    team_abbrev TEXT NOT NULL,
    name TEXT NOT NULL,
    sweater_number INTEGER NOT NULL,
    headshot TEXT NOT NULL,
    games_played INTEGER NOT NULL,
    wins INTEGER NOT NULL,
    losses INTEGER NOT NULL,
    ot_losses INTEGER NOT NULL,
    goals_against_average REAL NOT NULL,
    save_pct REAL NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS team_season_stats (
    team_abbrev TEXT PRIMARY KEY,
    games_played INTEGER NOT NULL,
    goals_for INTEGER NOT NULL,
    goals_against INTEGER NOT NULL,
    power_play_pct REAL NOT NULL,
    penalty_kill_pct REAL NOT NULL,
    faceoff_pct REAL NOT NULL,
    shots_for_per_game REAL NOT NULL,
    shots_against_per_game REAL NOT NULL,
    shutouts INTEGER NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS favorite_teams (
    email TEXT NOT NULL,
    team_abbrev TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (email, team_abbrev)
);
CREATE TABLE IF NOT EXISTS favorite_players (
    email TEXT NOT NULL,
    player_id INTEGER NOT NULL,
    is_goalie INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (email, player_id)
);

-- Player of the Day card as it was on its night (new in xHockey).
CREATE TABLE IF NOT EXISTS potd_cards (night_game_id INTEGER PRIMARY KEY, data TEXT NOT NULL, saved_at TEXT NOT NULL);

-- Games whose result a signed-in user has marked seen behind the spoiler shield (new in xHockey).
CREATE TABLE IF NOT EXISTS spoiler_seen (username TEXT NOT NULL, game_id INTEGER NOT NULL, PRIMARY KEY (username, game_id));

-- Bingo slip (shared with Morning Hockey, already in production) and saved picks (new in xHockey, created on first save).
CREATE TABLE IF NOT EXISTS bingo_picks (username TEXT NOT NULL, player_id INTEGER NOT NULL, round_date TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (username, player_id, round_date));
CREATE TABLE IF NOT EXISTS bingo_saved (username TEXT NOT NULL, player_id INTEGER NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (username, player_id));

-- Bug reports from Settings (shared with Morning Hockey, already in production).
CREATE TABLE IF NOT EXISTS bug_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, message TEXT NOT NULL, user_agent TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);

-- Per-account settings that follow the user between devices (country, accent, spoiler, time zone). Not `user_settings`: that name is Morning Hockey's.
CREATE TABLE IF NOT EXISTS account_settings (username TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL);

-- "Next/open games" queries (is_finished = 0 AND start_time_utc > ? ORDER BY start_time_utc, the box-score warmer) scanned the whole games table
-- (~1,700 rows per call, ~3M reads/day). With this index they are index seeks. Needs running once on production by hand.
CREATE INDEX IF NOT EXISTS idx_games_state_start ON games(is_finished, start_time_utc);
