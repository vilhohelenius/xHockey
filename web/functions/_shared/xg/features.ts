// Shot rows from one NHL play-by-play, a line-by-line port of Morning Hockey's xg/features.py
// (training and inference must extract identical features; change both together).
const SHOT_EVENTS = new Set(["shot-on-goal", "missed-shot", "goal"]);
const CTX_EVENTS = new Set(["faceoff", "hit", "giveaway", "takeaway", "shot-on-goal", "missed-shot", "blocked-shot", "goal"]);
const GOAL_X = 89;

export const NUMERIC = ["x", "absY", "dist", "angle", "period", "secInPeriod", "gameSec", "shooterSkaters", "defenderSkaters", "shooterGoalie", "emptyNet", "scoreDiff", "isHome", "sinceLast", "distLast", "speedLast", "lastSame", "lastX", "lastAbsY", "rebound", "rush", "sinceLastShotSame", "sinceLastShotOpp"] as const;
export const CATEGORIES = {
  shotType: ["backhand", "bat", "between-legs", "cradle", "deflected", "poke", "slap", "snap", "tip-in", "unknown", "wrap-around", "wrist"],
  lastEvent: ["blocked-shot", "faceoff", "giveaway", "hit", "missed-shot", "shot-on-goal", "takeaway"],
};

export type ShotRow = Record<(typeof NUMERIC)[number], number> & {
  eventId: number; teamId: number; oppId: number; shooterId: number | null; goalieId: number | null; shotType: string; lastEvent: string; y: number; onGoal: number; goal: number;
};

export const sec = (clock: string) => { const [m, s] = clock.split(":"); return Number(m) * 60 + Number(s); };

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

/** Model input in the order of model feature_names (numeric, then the two categories as codes; unseen -> NaN). */
export const vector = (r: ShotRow): number[] => [
  ...NUMERIC.map((k) => r[k]),
  ...(["shotType", "lastEvent"] as const).map((k) => { const i = CATEGORIES[k].indexOf(r[k]); return i < 0 ? NaN : i; }),
];

export function gameShots(d: any): ShotRow[] {
  const homeId = d.homeTeam.id, awayId = d.awayTeam.id;
  const plays = [...d.plays].sort((a: any, b: any) => a.sortOrder - b.sortOrder);
  const rows: ShotRow[] = [];
  const score: Record<number, number> = { [homeId]: 0, [awayId]: 0 };
  let last: { typ: string; team: number; raw: [number, number]; gsec: number; per: number } | null = null;
  const lastShot: Record<number, number> = {};
  // Old seasons lack homeTeamDefendingSide: infer the attacked goal from offensive-zone shots.
  const xs = new Map<string, number[]>();
  for (const p of plays) {
    const det = p.details ?? {};
    if (SHOT_EVENTS.has(p.typeDescKey) && det.zoneCode === "O" && "xCoord" in det && "yCoord" in det) {
      const key = `${p.periodDescriptor.number}|${det.eventOwnerTeamId}`;
      xs.set(key, [...(xs.get(key) ?? []), det.xCoord]);
    }
  }
  const signs = new Map<string, number>();
  for (const [k, v] of xs) if (v.length >= 2) signs.set(k, median(v) >= 0 ? 1 : -1);

  for (const p of plays) {
    const typ: string = p.typeDescKey, per = p.periodDescriptor, det = p.details ?? {};
    if (per.periodType === "SO" || per.number > 4) continue;
    const secIn = sec(p.timeInPeriod), gsec = (per.number - 1) * 1200 + secIn;
    if (CTX_EVENTS.has(typ) && "xCoord" in det && "yCoord" in det && "eventOwnerTeamId" in det) {
      const team: number = det.eventOwnerTeamId, home = team === homeId, opp = home ? awayId : homeId;
      const side = p.homeTeamDefendingSide;
      const flip: number | undefined = side ? ((home && side === "right") || (!home && side === "left") ? -1 : 1) : signs.get(`${per.number}|${team}`);
      if (flip) {
        const x = det.xCoord * flip, y = det.yCoord * flip;
        if (SHOT_EVENTS.has(typ)) {
          const [ag, as, hs, hg] = String(p.situationCode ?? "1551").padStart(4, "0").split("").map(Number);
          const [shooterSk, defSk] = home ? [hs, as] : [as, hs];
          const [shooterG, defG] = home ? [hg, ag] : [ag, hg];
          const dist = Math.hypot(GOAL_X - x, y);
          let ctx = { lastEvent: "none", sinceLast: 99, distLast: 0, speedLast: 0, lastSame: -1, lastX: 0, lastAbsY: 0, rebound: 0, rush: 0 };
          if (last && last.per === per.number) {
            const lx = last.raw[0] * flip, ly = last.raw[1] * flip;
            const dt = Math.max(gsec - last.gsec, 0), dl = Math.hypot(x - lx, y - ly), same = last.team === team ? 1 : 0;
            ctx = { lastEvent: last.typ, sinceLast: dt, distLast: dl, speedLast: dl / Math.max(dt, 1), lastSame: same, lastX: lx, lastAbsY: Math.abs(ly),
              rebound: same && (last.typ === "shot-on-goal" || last.typ === "missed-shot") && dt <= 3 ? 1 : 0, rush: dt <= 4 && lx < 25 ? 1 : 0 };
          }
          rows.push({
            eventId: p.eventId, teamId: team, oppId: opp, shooterId: det.shootingPlayerId || det.scoringPlayerId || null, goalieId: det.goalieInNetId ?? null,
            shotType: det.shotType ?? "unknown", x, absY: Math.abs(y), y, dist,
            angle: x < GOAL_X ? (Math.atan2(Math.abs(y), Math.max(GOAL_X - x, 0.5)) * 180) / Math.PI : 90,
            period: per.number, secInPeriod: secIn, gameSec: gsec, shooterSkaters: shooterSk, defenderSkaters: defSk, shooterGoalie: shooterG,
            emptyNet: defG === 0 ? 1 : 0, scoreDiff: score[team] - score[opp], isHome: home ? 1 : 0,
            sinceLastShotSame: team in lastShot ? gsec - lastShot[team] : 99, sinceLastShotOpp: opp in lastShot ? gsec - lastShot[opp] : 99,
            onGoal: typ !== "missed-shot" ? 1 : 0, goal: typ === "goal" ? 1 : 0, ...ctx,
          });
        }
        if (SHOT_EVENTS.has(typ) || typ === "blocked-shot") lastShot[team] = gsec;
        last = { typ, team, raw: [det.xCoord, det.yCoord], gsec, per: per.number };
      }
    }
    if (typ === "goal") { score[homeId] = det.homeScore ?? score[homeId]; score[awayId] = det.awayScore ?? score[awayId]; }
  }
  return rows;
}
