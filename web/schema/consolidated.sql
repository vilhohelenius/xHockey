-- Consolidated schema for the new xhockey_app database (standalone phase C). Generated 2026-12-10 from the live MH and XH databases.
-- Table names are disjoint between the two, so one database can serve both bindings.

-- from MH
CREATE TABLE IF NOT EXISTS account_settings (username TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bingo_picks (username TEXT NOT NULL, player_id INTEGER NOT NULL, round_date TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (username, player_id, round_date));
CREATE TABLE IF NOT EXISTS bingo_saved (username TEXT NOT NULL, player_id INTEGER NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (username, player_id));
CREATE TABLE IF NOT EXISTS bug_reports (     id INTEGER PRIMARY KEY AUTOINCREMENT,     username TEXT NOT NULL,     message TEXT NOT NULL,     user_agent TEXT NOT NULL DEFAULT '',     created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS digest_games (     game_id INTEGER PRIMARY KEY,     digest_date TEXT NOT NULL,     away_abbrev TEXT NOT NULL,     away_name TEXT NOT NULL,     away_logo TEXT NOT NULL,     away_score INTEGER NOT NULL,     home_abbrev TEXT NOT NULL,     home_name TEXT NOT NULL,     home_logo TEXT NOT NULL,     home_score INTEGER NOT NULL,     final_type TEXT NOT NULL,     updated_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS digest_goalies (     id INTEGER PRIMARY KEY AUTOINCREMENT,     game_id INTEGER NOT NULL,     name TEXT NOT NULL,     team_abbrev TEXT NOT NULL,     decision TEXT,     saves INTEGER NOT NULL,     shots_against INTEGER NOT NULL,     save_pct REAL,     toi TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS digest_scorers (     id INTEGER PRIMARY KEY AUTOINCREMENT,     game_id INTEGER NOT NULL,     name TEXT NOT NULL,     team_abbrev TEXT NOT NULL,     goals INTEGER NOT NULL,     assists INTEGER NOT NULL );
CREATE TABLE IF NOT EXISTS digests (     date TEXT PRIMARY KEY,     generated_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS favorite_players (     username TEXT NOT NULL,     player_id INTEGER NOT NULL,     is_goalie INTEGER NOT NULL,     created_at TEXT NOT NULL,     PRIMARY KEY (username, player_id) );
CREATE TABLE IF NOT EXISTS favorite_teams (     username TEXT NOT NULL,     team_abbrev TEXT NOT NULL,     created_at TEXT NOT NULL,     PRIMARY KEY (username, team_abbrev) );
CREATE TABLE IF NOT EXISTS finnish_goalie_stats (     player_id INTEGER PRIMARY KEY,     season_id INTEGER NOT NULL,     name TEXT NOT NULL,     team_abbrev TEXT NOT NULL,     logo TEXT NOT NULL,     headshot TEXT NOT NULL,     games_played INTEGER NOT NULL,     wins INTEGER NOT NULL,     losses INTEGER NOT NULL,     ot_losses INTEGER NOT NULL,     goals_against_average REAL NOT NULL,     save_pct REAL NOT NULL,     shutouts INTEGER NOT NULL,     updated_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS finnish_skater_stats (     player_id INTEGER PRIMARY KEY,     season_id INTEGER NOT NULL,     name TEXT NOT NULL,     team_abbrev TEXT NOT NULL,     logo TEXT NOT NULL,     headshot TEXT NOT NULL,     position TEXT NOT NULL,     games_played INTEGER NOT NULL,     goals INTEGER NOT NULL,     assists INTEGER NOT NULL,     points INTEGER NOT NULL,     updated_at TEXT NOT NULL , penalty_minutes INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS game_box_scores (     game_id INTEGER PRIMARY KEY,     final_type TEXT NOT NULL,     goals_json TEXT NOT NULL,     team_stats_json TEXT NOT NULL,     away_skaters_json TEXT NOT NULL,     home_skaters_json TEXT NOT NULL,     away_goalies_json TEXT NOT NULL,     home_goalies_json TEXT NOT NULL,     cached_at TEXT NOT NULL , live_json TEXT);
CREATE TABLE IF NOT EXISTS game_score_stats (game_id INTEGER PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS game_shot_maps (game_id INTEGER PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS game_win_prob (game_id INTEGER PRIMARY KEY, home_win_prob REAL NOT NULL, computed_at TEXT NOT NULL, model_version TEXT NOT NULL, ability REAL NOT NULL, chances REAL NOT NULL, goalie REAL NOT NULL, context REAL NOT NULL);
CREATE TABLE IF NOT EXISTS games (     game_id INTEGER PRIMARY KEY,     date TEXT NOT NULL,     start_time_utc TEXT NOT NULL,     away_abbrev TEXT NOT NULL,     away_name TEXT NOT NULL,     away_logo TEXT NOT NULL,     away_score INTEGER NOT NULL,     home_abbrev TEXT NOT NULL,     home_name TEXT NOT NULL,     home_logo TEXT NOT NULL,     home_score INTEGER NOT NULL,     game_state TEXT NOT NULL,     is_finished INTEGER NOT NULL,     updated_at TEXT NOT NULL , final_type TEXT NOT NULL DEFAULT 'REG');
CREATE TABLE IF NOT EXISTS goalie_game_xg (     game_id INTEGER NOT NULL,     player_id INTEGER NOT NULL,     opp_team_id INTEGER NOT NULL,     season INTEGER NOT NULL,     game_date TEXT NOT NULL,     shots_against INTEGER NOT NULL,     goals_against INTEGER NOT NULL,     xga REAL NOT NULL,     PRIMARY KEY (game_id, player_id) );
CREATE TABLE IF NOT EXISTS goalie_season_stats (     player_id INTEGER PRIMARY KEY,     season_id INTEGER NOT NULL,     name TEXT NOT NULL,     team_abbrev TEXT NOT NULL,     logo TEXT NOT NULL,     headshot TEXT NOT NULL,     nationality TEXT NOT NULL,     games_played INTEGER NOT NULL,     wins INTEGER NOT NULL,     losses INTEGER NOT NULL,     ot_losses INTEGER NOT NULL,     goals_against_average REAL NOT NULL,     save_pct REAL NOT NULL,     shutouts INTEGER NOT NULL,     updated_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS period_top (key TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS player_landing_cache (     player_id INTEGER PRIMARY KEY,     json TEXT NOT NULL,     fetched_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS point_streaks (player_id INTEGER NOT NULL, kind TEXT NOT NULL, season_id INTEGER NOT NULL, name TEXT NOT NULL, team_abbrev TEXT NOT NULL, games INTEGER NOT NULL, goals INTEGER NOT NULL, assists INTEGER NOT NULL, points INTEGER NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, ongoing INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, kind, start_date));
CREATE TABLE IF NOT EXISTS potd_cards (night_game_id INTEGER PRIMARY KEY, data TEXT NOT NULL, saved_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rookie_season_stats (     player_id INTEGER PRIMARY KEY,     season_id INTEGER NOT NULL,     name TEXT NOT NULL,     team_abbrev TEXT NOT NULL,     logo TEXT NOT NULL,     headshot TEXT NOT NULL,     nationality TEXT NOT NULL,     position TEXT NOT NULL,     games_played INTEGER NOT NULL,     goals INTEGER NOT NULL,     assists INTEGER NOT NULL,     points INTEGER NOT NULL,     updated_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS rookie_status (season_id INTEGER NOT NULL, player_id INTEGER NOT NULL, is_rookie INTEGER NOT NULL, PRIMARY KEY (season_id, player_id));
CREATE TABLE IF NOT EXISTS season_sim (     season INTEGER NOT NULL,     as_of TEXT NOT NULL,     abbrev TEXT NOT NULL,     games_played INTEGER NOT NULL,     points INTEGER NOT NULL,     exp_points REAL NOT NULL,     points_p10 REAL NOT NULL,     points_p90 REAL NOT NULL,     p_playoffs REAL NOT NULL,     p_division REAL NOT NULL,     p_presidents REAL NOT NULL, p_cup REAL, p_round2 REAL, p_conf_final REAL, p_final REAL, power REAL,     PRIMARY KEY (season, as_of, abbrev) );
CREATE TABLE IF NOT EXISTS season_sim_games (
    season INTEGER NOT NULL, as_of TEXT NOT NULL, game_id INTEGER NOT NULL, game_date TEXT NOT NULL,
    start_utc TEXT NOT NULL, home TEXT NOT NULL, away TEXT NOT NULL, abbrev TEXT NOT NULL,
    p_home_win REAL NOT NULL, p_away_win REAL NOT NULL, p_hreg REAL NOT NULL, p_hot REAL NOT NULL,
    p_aot REAL NOT NULL, p_areg REAL NOT NULL, PRIMARY KEY (season, game_id, abbrev));
CREATE TABLE IF NOT EXISTS season_sim_opponents (     season INTEGER NOT NULL, as_of TEXT NOT NULL, abbrev TEXT NOT NULL,     round INTEGER NOT NULL, opponent TEXT NOT NULL, p REAL NOT NULL,     PRIMARY KEY (season, abbrev, round, opponent) );
CREATE TABLE IF NOT EXISTS sessions (id_hash TEXT PRIMARY KEY, username TEXT, google_sub TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS skater_game_log_cache (player_id INTEGER PRIMARY KEY, season_id INTEGER NOT NULL, points_json TEXT NOT NULL, cached_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS skater_game_onice_xg (game_id INTEGER NOT NULL, player_id INTEGER NOT NULL, team_id INTEGER NOT NULL, season INTEGER NOT NULL, game_date TEXT NOT NULL, toi_sec INTEGER NOT NULL, toi_5v5_sec INTEGER NOT NULL, xgf REAL NOT NULL, xga REAL NOT NULL, xgf_5v5 REAL NOT NULL, xga_5v5 REAL NOT NULL, PRIMARY KEY (game_id, player_id));
CREATE TABLE IF NOT EXISTS skater_game_xg (     game_id INTEGER NOT NULL,     player_id INTEGER NOT NULL,     team_id INTEGER NOT NULL,     season INTEGER NOT NULL,     game_date TEXT NOT NULL,     shots INTEGER NOT NULL,              on_goal INTEGER NOT NULL,     goals INTEGER NOT NULL,     xg REAL NOT NULL,     PRIMARY KEY (game_id, player_id) );
CREATE TABLE IF NOT EXISTS skater_point_streaks (     player_id INTEGER NOT NULL, kind TEXT NOT NULL, season_id INTEGER NOT NULL,     name TEXT NOT NULL, team_abbrev TEXT NOT NULL, games INTEGER NOT NULL,     goals INTEGER NOT NULL, assists INTEGER NOT NULL, points INTEGER NOT NULL,     start_date TEXT NOT NULL, end_date TEXT NOT NULL, PRIMARY KEY (player_id, kind) );
CREATE TABLE IF NOT EXISTS skater_season_stats (     player_id INTEGER PRIMARY KEY,     season_id INTEGER NOT NULL,     name TEXT NOT NULL,     team_abbrev TEXT NOT NULL,     logo TEXT NOT NULL,     headshot TEXT NOT NULL,     nationality TEXT NOT NULL,     position TEXT NOT NULL,     games_played INTEGER NOT NULL,     goals INTEGER NOT NULL,     assists INTEGER NOT NULL,     points INTEGER NOT NULL,     updated_at TEXT NOT NULL , shots INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS spoiler_seen (username TEXT NOT NULL, game_id INTEGER NOT NULL, PRIMARY KEY (username, game_id));
CREATE TABLE IF NOT EXISTS standings_rows (     abbrev TEXT PRIMARY KEY,     as_of_date TEXT NOT NULL,     name TEXT NOT NULL,     logo TEXT NOT NULL,     conference TEXT NOT NULL,     division TEXT NOT NULL,     division_rank INTEGER NOT NULL,     wildcard_rank INTEGER NOT NULL,     qualified INTEGER NOT NULL,     games_played INTEGER NOT NULL,     wins INTEGER NOT NULL,     losses INTEGER NOT NULL,     ot_losses INTEGER NOT NULL,     points INTEGER NOT NULL,     goal_differential INTEGER NOT NULL,     updated_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS team_clinch (abbrev TEXT PRIMARY KEY, clinch TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS team_game_wp_inputs (game_id INTEGER NOT NULL, team_id INTEGER NOT NULL, opp_team_id INTEGER NOT NULL, season INTEGER NOT NULL, game_date TEXT NOT NULL, start_time_utc TEXT NOT NULL, is_home INTEGER NOT NULL, gf INTEGER NOT NULL, ga INTEGER NOT NULL, final_type TEXT NOT NULL, sog_f INTEGER NOT NULL, sog_a INTEGER NOT NULL, dz_giveaways INTEGER NOT NULL, PRIMARY KEY (game_id, team_id));
CREATE TABLE IF NOT EXISTS team_game_xg (game_id INTEGER NOT NULL, team_id INTEGER NOT NULL, season INTEGER NOT NULL, game_date TEXT NOT NULL, xgf REAL NOT NULL, xga REAL NOT NULL, xgf_5v5 REAL NOT NULL, xga_5v5 REAL NOT NULL, hd_for INTEGER, hd_against INTEGER, PRIMARY KEY (game_id, team_id));
CREATE TABLE IF NOT EXISTS team_roster_goalies (     player_id INTEGER PRIMARY KEY,     team_abbrev TEXT NOT NULL,     name TEXT NOT NULL,     sweater_number INTEGER NOT NULL,     headshot TEXT NOT NULL,     games_played INTEGER NOT NULL,     wins INTEGER NOT NULL,     losses INTEGER NOT NULL,     ot_losses INTEGER NOT NULL,     goals_against_average REAL NOT NULL,     save_pct REAL NOT NULL,     updated_at TEXT NOT NULL , shutouts INTEGER NOT NULL DEFAULT 0, nationality TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS team_roster_skaters (     player_id INTEGER PRIMARY KEY,     team_abbrev TEXT NOT NULL,     name TEXT NOT NULL,     position TEXT NOT NULL,     sweater_number INTEGER NOT NULL,     headshot TEXT NOT NULL,     games_played INTEGER NOT NULL,     goals INTEGER NOT NULL,     assists INTEGER NOT NULL,     points INTEGER NOT NULL,     plus_minus INTEGER NOT NULL,     avg_toi_seconds REAL NOT NULL,     updated_at TEXT NOT NULL , nationality TEXT NOT NULL DEFAULT '', penalty_minutes INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS team_season_stats (     team_abbrev TEXT PRIMARY KEY,     games_played INTEGER NOT NULL,     goals_for INTEGER NOT NULL,     goals_against INTEGER NOT NULL,     power_play_pct REAL NOT NULL,     penalty_kill_pct REAL NOT NULL,     faceoff_pct REAL NOT NULL,     shots_for_per_game REAL NOT NULL,     shots_against_per_game REAL NOT NULL,     shutouts INTEGER NOT NULL,     updated_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS user_prefs (username TEXT PRIMARY KEY, lang TEXT NOT NULL, theme TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS user_settings (     username TEXT PRIMARY KEY,     theme TEXT NOT NULL,     updated_at TEXT NOT NULL , tulospiilo_mode INTEGER NOT NULL DEFAULT 0, highlights INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, password_hash TEXT, created_at TEXT NOT NULL, google_sub TEXT);
CREATE TABLE IF NOT EXISTS youtube_highlights (   game_id INTEGER PRIMARY KEY,   video_url TEXT,   checked_at TEXT NOT NULL );
CREATE INDEX IF NOT EXISTS idx_bingo_picks_user ON bingo_picks(username);
CREATE INDEX IF NOT EXISTS idx_digest_games_date ON digest_games(digest_date);
CREATE INDEX IF NOT EXISTS idx_digest_goalies_game ON digest_goalies(game_id);
CREATE INDEX IF NOT EXISTS idx_digest_scorers_game ON digest_scorers(game_id);
CREATE INDEX IF NOT EXISTS idx_finnish_goalie_stats_save_pct ON finnish_goalie_stats(save_pct DESC);
CREATE INDEX IF NOT EXISTS idx_finnish_skater_stats_points ON finnish_skater_stats(points DESC);
CREATE INDEX IF NOT EXISTS idx_games_away_abbrev ON games(away_abbrev);
CREATE INDEX IF NOT EXISTS idx_games_date ON games(date);
CREATE INDEX IF NOT EXISTS idx_games_home_abbrev ON games(home_abbrev);
CREATE INDEX IF NOT EXISTS idx_games_state_start ON games(is_finished, start_time_utc);
CREATE INDEX IF NOT EXISTS idx_goalie_game_xg_player ON goalie_game_xg(player_id, season);
CREATE INDEX IF NOT EXISTS idx_goalie_season_stats_save_pct ON goalie_season_stats(save_pct DESC);
CREATE INDEX IF NOT EXISTS idx_onice_team_season ON skater_game_onice_xg (team_id, season);
CREATE INDEX IF NOT EXISTS idx_rookie_season_stats_points ON rookie_season_stats(points DESC);
CREATE INDEX IF NOT EXISTS idx_season_sim_team ON season_sim(abbrev, season);
CREATE INDEX IF NOT EXISTS idx_season_sim_as_of ON season_sim(as_of);
CREATE INDEX IF NOT EXISTS idx_skater_game_onice_xg_player ON skater_game_onice_xg(player_id, season);
CREATE INDEX IF NOT EXISTS idx_skater_game_onice_xg_season ON skater_game_onice_xg(season, player_id);
CREATE INDEX IF NOT EXISTS idx_skater_game_xg_player ON skater_game_xg(player_id, season);
CREATE INDEX IF NOT EXISTS idx_skater_season_stats_points ON skater_season_stats(points DESC);
CREATE INDEX IF NOT EXISTS idx_standings_rows_division ON standings_rows(conference, division, division_rank);
CREATE INDEX IF NOT EXISTS idx_team_game_xg_season ON team_game_xg(season, team_id);
CREATE INDEX IF NOT EXISTS idx_team_game_xg_team ON team_game_xg(team_id, season);
CREATE INDEX IF NOT EXISTS idx_team_roster_goalies_team ON team_roster_goalies(team_abbrev, games_played DESC);
CREATE INDEX IF NOT EXISTS idx_team_roster_skaters_team ON team_roster_skaters(team_abbrev, points DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub);

-- from XH
CREATE TABLE IF NOT EXISTS player_draft (player_id INTEGER PRIMARY KEY, draft_year INTEGER);
CREATE TABLE IF NOT EXISTS goalie_rows (season INTEGER, "window" TEXT, id INTEGER, name TEXT, team TEXT, headshot TEXT, gp INTEGER, data TEXT, PRIMARY KEY (season, "window", id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS highlights (section, card, position, title, description, link, team, player, name, value, detail, headshot, through);
CREATE TABLE IF NOT EXISTS line_rows (season INTEGER, "window" TEXT, id INTEGER, name TEXT, team TEXT, position TEXT, gp INTEGER, data TEXT, PRIMARY KEY (season, "window", id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS playoff_odds (abbrev TEXT PRIMARY KEY, season INTEGER, as_of TEXT, data TEXT) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS playoff_opponents (abbrev TEXT PRIMARY KEY, season INTEGER, data TEXT) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rapm_rows (season INTEGER, "window" TEXT, id INTEGER, name TEXT, team TEXT, position TEXT, gp INTEGER, data TEXT, PRIMARY KEY (season, "window", id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS skater_rows (season INTEGER, "window" TEXT, id INTEGER, name TEXT, team TEXT, headshot TEXT, position TEXT, gp INTEGER, data TEXT, PRIMARY KEY (season, "window", id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS team_rows (season INTEGER, "window" TEXT, id INTEGER, abbrev TEXT, gp INTEGER, data TEXT, PRIMARY KEY (season, "window", id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS war_rows (season INTEGER, "window" TEXT, id INTEGER, name TEXT, team TEXT, headshot TEXT, position TEXT, gp INTEGER, data TEXT, PRIMARY KEY (season, "window", id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS war_season (season INTEGER, "window" TEXT, id INTEGER, gp INTEGER, data TEXT, PRIMARY KEY (season, "window", id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS player_career (player_id INTEGER NOT NULL, game_type INTEGER NOT NULL, goalie INTEGER NOT NULL, name TEXT NOT NULL, position TEXT NOT NULL, nation TEXT NOT NULL, team TEXT NOT NULL, active INTEGER NOT NULL, draft_year INTEGER, draft_pick INTEGER, gp INTEGER NOT NULL, g INTEGER, a INTEGER, p INTEGER, w INTEGER, l INTEGER, otl INTEGER, so INTEGER, ga INTEGER, sa INTEGER, toi INTEGER, PRIMARY KEY (player_id, game_type));
CREATE INDEX IF NOT EXISTS idx_player_career_points ON player_career (game_type, goalie, p DESC);
