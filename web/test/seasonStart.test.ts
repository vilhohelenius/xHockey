import assert from "node:assert/strict";
import { test } from "node:test";
import { seasonStart } from "../functions/_shared/standings.ts";

test("seasonStart: Aug-Dec belong to the year they start in, Jan-Jul to the previous one", () => {
  assert.equal(seasonStart("2026-12-10"), "2026-08-01");
  assert.equal(seasonStart("2026-08-01"), "2026-08-01");
  assert.equal(seasonStart("2027-04-11"), "2026-08-01");
  assert.equal(seasonStart("2027-07-31"), "2026-08-01");
});
