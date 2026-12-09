import assert from "node:assert/strict";
import { test } from "node:test";
import { inPrimeTime, localParts, topMatchup } from "../functions/games/primetime.ts";

test("prime time window is 14:00–00:30 local", () => {
  assert.equal(inPrimeTime(13 * 60 + 59), false);
  assert.equal(inPrimeTime(14 * 60), true);
  assert.equal(inPrimeTime(30), true);
  assert.equal(inPrimeTime(31), false);
});

test("local parts follow the time zone", () => {
  const iso = "2026-12-10T23:30:00Z"; // 01:30 next day in Helsinki, 18:30 in New York
  assert.deepEqual(localParts(iso, "Europe/Helsinki"), { date: "2026-12-11", minutes: 90 });
  assert.deepEqual(localParts(iso, "America/New_York"), { date: "2026-12-10", minutes: 18 * 60 + 30 });
});

test("top matchup is the best combined points percentage", () => {
  const row = (abbrev: string, points: number) => ({ abbrev, points, games_played: 20 }) as never;
  const st = new Map([["A", row("A", 30)], ["B", row("B", 10)], ["C", row("C", 28)], ["D", row("D", 26)]]);
  const game = (away: string, home: string) => ({ away_abbrev: away, home_abbrev: home }) as never;
  assert.equal(topMatchup([game("A", "B"), game("C", "D")], st), 1);
  assert.equal(topMatchup([game("X", "Y")], st), -1);
});
