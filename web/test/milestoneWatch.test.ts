import { test } from "node:test";
import assert from "node:assert/strict";
import { nearMarks, nextMark } from "../functions/_shared/milestoneWatch.ts";

test("marks: skater points and games 300, 500, 1000 then every 100; goals and goalies every 100", () => {
  assert.deepEqual([nextMark(80, "p", false), nextMark(280, "gp", false), nextMark(300, "p", false), nextMark(480, "gp", false), nextMark(990, "p", false), nextMark(1050, "p", false)], [300, 300, 500, 500, 1000, 1100]);
  assert.deepEqual([nextMark(180, "g", false), nextMark(395, "w", true), nextMark(40, "gp", true)], [200, 400, 100]);
});

test("listing: within 25 for skater points and games, 10 for goals and goalies, closest first", () => {
  const base = { name: "X", team: "T", position: "C", nation: "FIN", w: null };
  const near = nearMarks([
    { ...base, player_id: 1, goalie: 0, gp: 470, g: 189, p: 980 }, // 20 to 1000 P, 11 to 200 G (out), 30 to 500 GP (out)
    { ...base, player_id: 2, goalie: 0, gp: 1095, g: 50, p: 300 }, // 5 to 1100 GP
    { ...base, player_id: 3, goalie: 1, gp: 389, g: null, p: null, w: 199 }, // 1 to 200 W, 11 to 400 GP (out)
  ]);
  assert.deepEqual(near.map((n) => [n.player_id, n.stat, n.mark]), [[3, "w", 200], [2, "gp", 1100], [1, "p", 1000]]);
});
