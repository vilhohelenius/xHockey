import assert from "node:assert/strict";
import { test } from "node:test";
import { dayBounds, localDate } from "../functions/_shared/dates.ts";

test("day bounds follow the zone, also across DST changes", () => {
  assert.deepEqual(dayBounds("2026-12-09", "Europe/Helsinki"), ["2026-12-08T22:00:00.000Z", "2026-12-09T22:00:00.000Z"]);
  assert.deepEqual(dayBounds("2026-12-09", "America/New_York"), ["2026-12-09T05:00:00.000Z", "2026-12-10T05:00:00.000Z"]);
  assert.deepEqual(dayBounds("2026-03-08", "America/New_York"), ["2026-03-08T05:00:00.000Z", "2026-03-09T04:00:00.000Z"]);
  assert.deepEqual(dayBounds("2026-07-01", "Europe/London"), ["2026-06-30T23:00:00.000Z", "2026-07-01T23:00:00.000Z"]);
  assert.equal(localDate("2026-12-10T03:00:00Z", "America/Los_Angeles"), "2026-12-09");
});
