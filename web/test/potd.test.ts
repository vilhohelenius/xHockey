import assert from "node:assert/strict";
import { test } from "node:test";
import { candidates } from "../functions/_shared/frontStats.ts";
import { dicts } from "../functions/_shared/i18n.ts";

test("Player of the Day: best Game Score first, goalies by saves and goals against", () => {
  const skater = { player_id: 1, goals: 2, assists: 0, plus_minus: 1, shots: 4, toi: "20:00" };
  const goalie = { player_id: 2, saves: 40, shots_against: 40, save_pct: 1, toi: "60:00" };
  const box = { awaySkaters: [skater], homeSkaters: [], awayGoalies: [], homeGoalies: [goalie] };
  const games = [{ game: { game_id: 9 }, box }] as never;
  const counts = new Map([[9, { 1: [2, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0] }]]) as never;
  const [first, second] = candidates(games, counts, dicts.en);
  assert.equal(first.id, 2);
  assert.equal(first.score, 4);
  assert.equal(second.id, 1);
});
