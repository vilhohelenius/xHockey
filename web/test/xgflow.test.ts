import assert from "node:assert/strict";
import test from "node:test";
import { xgFlow, type Shot } from "../functions/_shared/gameCharts.ts";
import { dicts } from "../functions/_shared/i18n.ts";

test("xG flow goal carries scorer, time and strength", () => {
  const side = (abbrev: string) => ({ abbrev, color: "#002244", logo: "x.svg", skaters: [{ player_id: 9, name: "A. Scorer" }] }) as never;
  const goal: Shot = [1, 9, 50, 0, 2, 1265, 0.3, "g", 5, 4];
  const html = xgFlow([goal], 2, side("AAA"), side("BBB"), null, [], dicts.en);
  assert.match(html, /data-name="A\. Scorer \(AAA\)"/);
  assert.match(html, /data-sub="Period 2 · 1:05 · PP"/);
});
