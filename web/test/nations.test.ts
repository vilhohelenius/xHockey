import { test } from "node:test";
import assert from "node:assert/strict";
import { applyNations } from "../functions/_shared/mh/nations.ts";

test("career nationality beats the birth country; unknown players keep theirs", async () => {
  const db = { prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ player_id: 1, nation: "FIN" }] }) }) }) } as unknown as D1Database;
  const box = { awaySkaters: [{ player_id: 1, nationality: "USA" }], homeSkaters: [{ player_id: 2, nationality: "SWE" }], awayGoalies: [], homeGoalies: [], goals: [{ scorer: "Oliver Kapanen", assists: ["B 🇫🇮"], scorer_id: 1, assist_ids: [2] }], penalties: [{ player: "O. Kapanen", player_id: 1 }], shootout: [], goalieChanges: [] } as never as Parameters<typeof applyNations>[1][number];
  await applyNations(db, [box]);
  assert.deepEqual([box.awaySkaters[0].nationality, box.homeSkaters[0].nationality], ["FIN", "SWE"]);
  // the timeline was cached without the flag; player 2 has no career row, so theirs is left alone
  assert.deepEqual([box.goals[0].scorer, box.goals[0].assists[0], box.penalties[0].player], ["Oliver Kapanen 🇫🇮", "B 🇫🇮", "O. Kapanen 🇫🇮"]);
});
