import assert from "node:assert/strict";
import { test } from "node:test";
import { latestClosed } from "../functions/_shared/periodTop.ts";
import type { GameRow } from "../functions/_shared/mh/types.ts";

const g = (id: number, utc: string, done: number) => ({ game_id: id, start_time_utc: utc, is_finished: done }) as GameRow;

test("a week closes when its Sunday night games finish and the next open game is later", () => {
  // Sunday 6 Dec 2026 evening ET = Monday 7 Dec 02:00 Helsinki, still the Sunday round
  const sunday = g(2, "2026-12-07T00:30:00Z", 1);
  const earlier = g(1, "2026-12-02T00:30:00Z", 1);
  const monday = g(3, "2026-12-08T00:30:00Z", 0);
  assert.equal(latestClosed([earlier, sunday, monday], "week")?.end, "2026-12-06");
  assert.equal(latestClosed([earlier, g(2, "2026-12-07T00:30:00Z", 0), monday], "week"), null);
});

test("a month closes once the next month's games are the open ones", () => {
  const closed = latestClosed([g(1, "2026-11-30T01:00:00Z", 1), g(2, "2026-12-02T01:00:00Z", 0)], "month");
  assert.equal(closed?.start, "2026-11-01");
  assert.equal(closed?.end, "2026-11-30");
});
