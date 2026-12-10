import assert from "node:assert/strict";
import { test } from "node:test";
import { seasonOf } from "../functions/games/archive.ts";

test("seasons start in August", () => {
  assert.equal(seasonOf("2026-10-07"), 2026);
  assert.equal(seasonOf("2027-04-30"), 2026);
  assert.equal(seasonOf("2027-07-31"), 2026);
  assert.equal(seasonOf("2027-08-01"), 2027);
});
