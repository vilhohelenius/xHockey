import sqlite3

from xhockey_sync.career import COLUMNS, career_row, write_career


class SqliteD1:
    def __init__(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row

    def execute(self, sql, params=None):
        return {"result": [{"results": [dict(r) for r in self.db.execute(sql, params or [])]}]}


def test_only_changed_rows_are_written():
    skater = career_row({"playerId": 1, "skaterFullName": "A B", "positionCode": "C", "gamesPlayed": 3, "points": 4}, 2, "EDM")
    goalie = career_row({"playerId": 2, "goalieFullName": "C D", "gamesPlayed": 5}, 2, None, {"gamesPlayed": 5, "wins": 3})
    d1 = SqliteD1()
    assert len(skater) == len(COLUMNS)
    assert write_career(d1, [skater, goalie]) == 2
    assert write_career(d1, [skater, goalie]) == 0
    skater[COLUMNS.index("p")] = 5
    assert write_career(d1, [skater, goalie]) == 1
    rows = d1.execute("SELECT p, w, active, goalie FROM player_career ORDER BY player_id")["result"][0]["results"]
    assert rows == [{"p": 5, "w": None, "active": 1, "goalie": 0}, {"p": None, "w": 3, "active": 0, "goalie": 1}]
