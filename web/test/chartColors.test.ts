import assert from "node:assert/strict";
import test from "node:test";
import { chartColors, NEUTRAL, TEAM_COLORS } from "../functions/_shared/mh/teamColors.ts";

test("alike clubs get a neutral away colour, distinct ones keep theirs", () => {
  assert.deepEqual(chartColors("DET", "NJD"), [NEUTRAL, TEAM_COLORS.NJD]);
  const [a, h] = chartColors("BOS", "TBL");
  assert.equal(a, TEAM_COLORS.BOS);
  assert.equal(h, TEAM_COLORS.TBL);
});
