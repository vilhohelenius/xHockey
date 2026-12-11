import { test } from "node:test";
import assert from "node:assert/strict";
import { compareView } from "../functions/_shared/xh/compare.ts";

test("per 60 uses ice time and the star goes to fewer goals against", () => {
  const row = (ga: number) => ({ gp: 2, toi: 7200, strength: "all", goals_for: 6, goals_against: ga });
  const html = compareView("teams", [20262027], 20262027, [{ id: "TOR", name: "A", team: "TOR", row: row(2) }, { id: "MTL", name: "B", team: "MTL", row: row(8) }], []);
  const block = html.split("<h3>GA/60</h3>").at(-1)!.split("</ul>")[0];
  assert.match(block, /cmp-row best"><span class="cmp-name">A</);
  assert.match(block, /1\.00/);
});
