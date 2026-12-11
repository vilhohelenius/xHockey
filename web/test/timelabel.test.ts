import { test } from "node:test";
import assert from "node:assert/strict";
import { timeLabel } from "../functions/_shared/dates.ts";

test("a missing start time is empty, not a crash (bingo pick without a game)", () => {
  assert.equal(timeLabel("", "fi"), "");
});
