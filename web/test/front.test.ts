import assert from "node:assert/strict";
import { test } from "node:test";
import { dicts } from "../functions/_shared/i18n.ts";
import { strengthOf } from "../functions/_shared/gameCharts.ts";
import { watchPlayers } from "../functions/_shared/preview.ts";
import { dayOffset } from "../functions/_shared/schedule.ts";
import { venueRows } from "../functions/_shared/standings.ts";
import { englishDigest } from "../functions/_shared/digest.ts";
import { contrast, readable } from "../functions/_shared/country.ts";
import { periodName, reasonLabel, statLabel } from "../functions/_shared/gamePage.ts";
import { PENALTY_REASONS_FI } from "../functions/_shared/mh/boxscore.ts";
import { latestRound, selectDayGames } from "../functions/_shared/mh/dayGames.ts";
import type { GameRow } from "../functions/_shared/mh/types.ts";
import { gameCard } from "../functions/_shared/scores.ts";

const game = (id: number, start: string, over: Partial<GameRow> = {}): GameRow =>
  ({ game_id: id, date: start.slice(0, 10), start_time_utc: start, away_abbrev: "BOS", home_abbrev: "TOR", away_logo: "a.svg", home_logo: "h.svg", away_score: 7, home_score: 6, game_state: "OFF", is_finished: 1, final_type: "OT", ...over }) as GameRow;

test("spoiler card shows no score or overtime note before reveal", () => {
  const html = gameCard({ game: game(1, "2026-12-03T00:00:00Z"), box: null }, "en", dicts.en, "FIN", true);
  assert.match(html, /class="score">\?–\?</);
  assert.match(html, /data-score="7–6"/);
});

test("a running game is carried over to today, and rounds split on a 6 h gap", () => {
  const now = Date.parse("2026-12-03T00:30:00Z");
  const running = game(2, "2026-12-02T23:00:00Z", { is_finished: 0, game_state: "LIVE" });
  assert.equal(selectDayGames([running], "2026-12-03", true, now).length, 1);
  assert.deepEqual(latestRound([game(1, "2026-12-02T15:00:00Z"), running], now).map((g) => g.game_id), [2]);
});

test("cached Finnish labels are translated for English", () => {
  assert.equal(reasonLabel("Korkea maila", "en", PENALTY_REASONS_FI), "High sticking");
  assert.equal(periodName("2. erä", dicts.en), "Period 2");
  assert.equal(statLabel("Maalit", "en"), "Goals");
});

test("shot strength follows the skater counts", () => {
  assert.deepEqual([strengthOf(5, 4), strengthOf(4, 5), strengthOf(5, 5), strengthOf(4, 4)], ["pp", "sh", "5v5", "even"]);
});

test("players to watch never repeats the best scorer", () => {
  const list = [{ id: 1, position: "D" }, { id: 2, position: "C" }, { id: 3, position: "D" }];
  assert.deepEqual(watchPlayers(list).map((p) => p.id), [1, 3]);
});

test("schedule day stays inside the 8-day window", () => {
  assert.deepEqual([null, "3", "7", "8", "-1", "x"].map(dayOffset), [0, 3, 7, 0, 0, 0]);
});

test("home table counts only home games, OT loss gets a point", () => {
  const rows = [{ abbrev: "A" }, { abbrev: "B" }] as any;
  const games = [
    { home_abbrev: "A", away_abbrev: "B", home_score: 2, away_score: 3, final_type: "OT" },
    { home_abbrev: "B", away_abbrev: "A", home_score: 1, away_score: 4, final_type: "REG" },
  ];
  const [a] = venueRows(rows, games, "home");
  assert.deepEqual([a.games_played, a.points, a.ot_losses, a.goal_differential], [1, 1, 1, -1]);
});

test("english digest sentences", () => {
  assert.equal(englishDigest([{ nickname: "Panthers", goalsFor: 4, goalsAgainst: 2, finalType: "REG" }], [{ lastName: "Barkov", goals: 1, assists: 2 }], []), "Panthers won 4–2. Barkov had 1 goal and 2 assists.");
});

test("team accent stays readable in both themes", () => {
  for (const color of ["#002654", "#FFB81C", "#000000", "#FFFFFF"]) {
    assert.ok(contrast(readable(color, "#F2F2F4", 0), "#F2F2F4") >= 4.5);
    assert.ok(contrast(readable(color, "#19191D", 255), "#19191D") >= 4.5);
  }
});
