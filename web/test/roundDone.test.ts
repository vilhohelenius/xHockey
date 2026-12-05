import assert from "node:assert/strict";
import test from "node:test";
import { clusters, roundDone } from "../functions/_shared/mh/dayGames.ts";
import type { GameRow } from "../functions/_shared/mh/types.ts";

const game = (start: string, done: number) => ({ start_time_utc: start, is_finished: done }) as GameRow;

test("a round is done only after its last game", () => {
  const first = game("2026-12-05T00:00:00Z", 1);
  assert.equal(roundDone([first], "2026-12-05T01:00:00Z"), false);
  assert.equal(roundDone([game("2026-12-05T00:00:00Z", 0)], undefined), false);
  assert.equal(roundDone([first], "2026-12-05T18:00:00Z"), true);
  assert.equal(roundDone([], undefined), false);
});

test("rounds split at a gap of over six hours", () => {
  const at = (time: string) => game(`2026-12-05T${time}:00Z`, 0);
  assert.deepEqual(clusters([at("00:00"), at("03:00"), at("18:00"), at("20:00")]).map((r) => r.length), [2, 2]);
});
