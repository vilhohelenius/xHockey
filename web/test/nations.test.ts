import { test } from "node:test";
import assert from "node:assert/strict";
import { applyNations } from "../functions/_shared/mh/nations.ts";

test("career nationality beats the birth country; unknown players keep theirs", async () => {
  const db = { prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ player_id: 1, nation: "FIN" }] }) }) }) } as unknown as D1Database;
  const box = { awaySkaters: [{ player_id: 1, nationality: "USA" }], homeSkaters: [{ player_id: 2, nationality: "SWE" }], awayGoalies: [], homeGoalies: [] } as never as Parameters<typeof applyNations>[1][number];
  await applyNations(db, [box]);
  assert.deepEqual([box.awaySkaters[0].nationality, box.homeSkaters[0].nationality], ["FIN", "SWE"]);
});
