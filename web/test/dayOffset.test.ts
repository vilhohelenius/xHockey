import assert from "node:assert/strict";
import { test } from "node:test";
import { dayOffset } from "../functions/_shared/dayOffset.ts";

test("remembered day is used only without ?day and within range", () => {
  assert.equal(dayOffset(null, "2026-12-04", "2026-12-05"), -1);
  assert.equal(dayOffset("0", "2026-12-04", "2026-12-05"), 0);
  assert.equal(dayOffset(null, "2026-11-01", "2026-12-05"), 0);
  assert.equal(dayOffset(null, "junk", "2026-12-05"), 0);
  assert.equal(dayOffset(null, undefined, "2026-12-05"), 0);
});
