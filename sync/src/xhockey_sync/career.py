"""Career totals of every NHL player, regular season and playoffs, for /stats/career."""
from __future__ import annotations

import datetime as dt
import json

from .d1_sync import D1Client
from .nhl_api import NHLClient

COLUMNS = ["player_id", "game_type", "goalie", "name", "position", "nation", "team", "active", "draft_year", "draft_pick",
           "gp", "g", "a", "p", "w", "l", "otl", "so", "ga", "sa", "toi"]
SCHEMA = [
    "CREATE TABLE IF NOT EXISTS player_career (player_id INTEGER NOT NULL, game_type INTEGER NOT NULL, goalie INTEGER NOT NULL, "
    "name TEXT NOT NULL, position TEXT NOT NULL, nation TEXT NOT NULL, team TEXT NOT NULL, active INTEGER NOT NULL, "
    "draft_year INTEGER, draft_pick INTEGER, gp INTEGER NOT NULL, g INTEGER, a INTEGER, p INTEGER, w INTEGER, l INTEGER, "
    "otl INTEGER, so INTEGER, ga INTEGER, sa INTEGER, toi INTEGER, PRIMARY KEY (player_id, game_type))",
    "CREATE INDEX IF NOT EXISTS idx_player_career_points ON player_career (game_type, goalie, p DESC)",
]


def _pages(client: NHLClient, resource: str, cayenne: str) -> list[dict]:
    return client._stats_pages(resource, {"cayenneExp": cayenne, "isAggregate": "true",
                                          "sort": '[{"property":"playerId","direction":"ASC"}]', "limit": -1})


def career_row(bio: dict, game_type: int, team: str | None, summary: dict | None = None) -> list:
    """One table row. Goalies pass their summary row too; `team` is None for inactive players."""
    goalie = "goalieFullName" in bio
    s = summary or bio
    return [bio["playerId"], game_type, int(goalie), bio["goalieFullName" if goalie else "skaterFullName"],
            "G" if goalie else bio.get("positionCode") or "", bio.get("nationalityCode") or "", team or "", int(team is not None),
            bio.get("draftYear"), bio.get("draftOverall"), s.get("gamesPlayed") or 0, s.get("goals"), s.get("assists"), s.get("points"),
            s.get("wins"), s.get("losses"), s.get("otLosses"), s.get("shutouts"), s.get("goalsAgainst"), s.get("shotsAgainst"), s.get("timeOnIce")]


def build_career(client: NHLClient, season_id: int) -> list[list]:
    # Active = played this season or the last one; the newest season's team wins.
    teams: dict[int, str] = {}
    for season in (season_id - 10001, season_id):
        for kind in ("skater", "goalie"):
            params = {"cayenneExp": f"seasonId={season} and gameTypeId=2",
                      "sort": '[{"property":"playerId","direction":"ASC"}]', "limit": -1}
            for p in client._stats_pages(f"{kind}/bios", params):
                teams[p["playerId"]] = p.get("currentTeamAbbrev") or ""
    rows = []
    for game_type in (2, 3):
        cayenne = f"seasonId>=19171918 and seasonId<={season_id} and gameTypeId={game_type}"
        rows += [career_row(b, game_type, teams.get(b["playerId"])) for b in _pages(client, "skater/bios", cayenne)]
        summaries = {s["playerId"]: s for s in _pages(client, "goalie/summary", cayenne)}
        rows += [career_row(b, game_type, teams.get(b["playerId"]), summaries.get(b["playerId"]))
                 for b in _pages(client, "goalie/bios", cayenne)]
    return rows


def write_career(d1: D1Client, rows: list[list]) -> int:
    """Upserts only the rows that differ: most careers never change, and D1 writes are limited."""
    for statement in SCHEMA:
        d1.execute(statement)
    stored = d1.execute(f"SELECT {', '.join(COLUMNS)} FROM player_career")["result"][0]["results"]
    old = {(r["player_id"], r["game_type"]): [r[c] for c in COLUMNS] for r in stored}
    changed = [row for row in rows if old.get((row[0], row[1])) != row]
    values = ", ".join(f"json_extract(value, '$[{i}]')" for i in range(len(COLUMNS)))
    # An in-place update, not INSERT OR REPLACE (a delete plus an insert, with their index writes).
    # `WHERE true` is SQLite's required separator between INSERT ... SELECT and ON CONFLICT.
    update = ", ".join(f"{c} = excluded.{c}" for c in COLUMNS[2:])
    for i in range(0, len(changed), 400):  # one bound param per query, however many rows
        d1.execute(f"INSERT INTO player_career ({', '.join(COLUMNS)}) SELECT {values} FROM json_each(?) WHERE true "
                   f"ON CONFLICT(player_id, game_type) DO UPDATE SET {update}", [json.dumps(changed[i:i + 400])])
    return len(changed)


def sync_career(d1: D1Client, client: NHLClient, season_id: int, force: bool = False) -> int | None:
    """Once a day (about 200 requests). The day turns at 10 UTC, when the night's games are over."""
    day = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=10)).date().isoformat()
    last = d1.execute("SELECT hash FROM sync_state WHERE key = 'career_day'")["result"][0]["results"]
    if not force and last and last[0]["hash"] == day:
        return None
    written = write_career(d1, build_career(client, season_id))
    d1.execute("INSERT OR REPLACE INTO sync_state (key, hash) VALUES ('career_day', ?)", [day])
    return written
