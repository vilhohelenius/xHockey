import assert from "node:assert/strict";
import test from "node:test";
import { computeGameXg } from "../functions/_shared/xg/live.ts";

const play = (n: number, typ: string, time: string, det: object, situationCode = "1551") => ({
  eventId: n, sortOrder: n, typeDescKey: typ, timeInPeriod: time, situationCode, homeTeamDefendingSide: "right",
  periodDescriptor: { number: 1, periodType: "REG" }, details: { eventOwnerTeamId: 1, ...det },
});
const pbp = {
  id: 1, season: 20262027, gameDate: "2026-12-10", homeTeam: { id: 2 }, awayTeam: { id: 1 },
  rosterSpots: [{ playerId: 90, positionCode: "G" }],
  plays: [
    play(1, "shot-on-goal", "05:00", { xCoord: 80, yCoord: 2, shootingPlayerId: 10, goalieInNetId: 90, shotType: "wrist" }),
    play(2, "shot-on-goal", "06:00", { xCoord: 30, yCoord: 30, shootingPlayerId: 10, goalieInNetId: 90, shotType: "wrist" }),
    play(3, "goal", "07:00", { xCoord: 85, yCoord: 0, scoringPlayerId: 10, assist1PlayerId: 11, goalieInNetId: 90, shotType: "tip-in", homeScore: 0, awayScore: 1 }),
  ],
};
const shifts = [{ typeCode: 517, playerId: 10, teamId: 1, period: 1, startTime: "04:30", endTime: "07:30" }, { typeCode: 517, playerId: 11, teamId: 1, period: 1, startTime: "06:30", endTime: "" }];

test("live xG: slot shots are worth more than point shots, shifts give on-ice numbers and Game Score counts", () => {
  const r = computeGameXg(pbp, shifts);
  assert.equal(r.shots.length, 3);
  assert.ok(r.shots[0][6] > r.shots[1][6]);
  assert.ok(r.shots.every((s) => s[6] > 0 && s[6] < 1));
  assert.ok(Math.abs(r.teamXg[1].xgf - r.shots.reduce((n, s) => n + s[6], 0)) < 0.01);
  const shooter = r.onice.find((o) => o.player_id === 10)!;
  assert.equal(shooter.toi_sec, 180);
  assert.ok(shooter.xgf > 0);
  assert.deepEqual(r.counts!["10"].slice(0, 4), [1, 0, 0, 3]); // goal, no assists, 3 shots on goal incl. the goal
  assert.equal(r.counts!["11"][1], 1); // a1
  assert.equal(r.goalieGsax[0].player_id, 90);
});

test("without shifts the shots still come back", () => {
  const r = computeGameXg(pbp, []);
  assert.equal(r.shots.length, 3);
  assert.equal(r.counts, null);
});
