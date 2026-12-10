import assert from "node:assert/strict";
import { test } from "node:test";
import { currentNight, expiredThrough, newPickRoundDate, pickPhase, type BingoGame } from "../functions/_shared/bingo.ts";

const game = (id: number, start: string, finished = 0): BingoGame => ({ game_id: id, start_time_utc: start, away_abbrev: "A", home_abbrev: "B", away_logo: "", home_logo: "", away_score: 0, home_score: 0, game_state: finished ? "OFF" : "FUT", is_finished: finished });
// Night of 10 Dec (games 00:00–04:00 Helsinki on the 11th) and the next night.
const last = game(1, "2026-12-10T00:00:00Z", 1); // night 2026-12-09
const tonight = game(2, "2026-12-11T00:30:00Z"); // night 2026-12-10
const games = [last, tonight];
const at = (iso: string) => Date.parse(iso);

test("slip cleared in the morning and refilled is not wiped at 14:00 the same day", () => {
  const morning = at("2026-12-10T08:00:00Z"); // 10:00 Helsinki
  const round = newPickRoundDate(games, morning);
  assert.equal(round, "2026-12-10"); // tonight's night, not last night's
  const current = currentNight(games, at("2026-12-10T12:30:00Z")); // 14:30 Helsinki, tonight not started
  assert.notEqual(pickPhase(round, current, at("2026-12-10T12:30:00Z")), "stale");
  assert.equal(pickPhase(round, "2026-12-10", at("2026-12-11T01:00:00Z")), "active"); // during the games
  assert.notEqual(pickPhase(round, "2026-12-10", at("2026-12-11T11:00:00Z")), "stale"); // 13:00 next day
  assert.equal(pickPhase(round, "2026-12-10", at("2026-12-11T12:30:00Z")), "stale"); // 14:30 next day
});

test("last night's slip clears at 14:00 Helsinki the day after", () => {
  assert.equal(expiredThrough(at("2026-12-10T10:59:00Z")), "2026-12-08"); // 12:59: night 9th still shown
  assert.equal(expiredThrough(at("2026-12-10T12:00:00Z")), "2026-12-09"); // 14:00: night 9th cleared
});
