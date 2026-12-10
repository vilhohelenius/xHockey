import assert from "node:assert/strict";
import { test } from "node:test";
import { seasonStart } from "../functions/_shared/standings.ts";

test("seasonStart: the new season counts from 1 Oct; before that the previous season is still read", () => {
  assert.equal(seasonStart("2026-12-10"), "2026-08-01");
  assert.equal(seasonStart("2026-10-01"), "2026-08-01");
  assert.equal(seasonStart("2026-09-30"), "2025-08-01");
  assert.equal(seasonStart("2026-08-15"), "2025-08-01");
  assert.equal(seasonStart("2027-04-11"), "2026-08-01");
  assert.equal(seasonStart("2027-07-31"), "2026-08-01");
});
