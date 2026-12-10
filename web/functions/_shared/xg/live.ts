// xG, shot map, on-ice xG and Game Score for a game computed on the spot from NHL play-by-play + shift chart.
// Port of Morning Hockey's xg/{compute,onice,gamescore,shot_map}.py; the analytics sync stores the same numbers
// after the game, this is what the game page uses while it is still being played.
import type { OnIce, Shot } from "../gameCharts.ts";
import type { GameScoreCounts } from "../mh/gameScore.ts";
import { gameShots, sec, vector, type ShotRow } from "./features.ts";
import { goalie, predict, skater } from "./model.ts";

export interface GameXg {
  shots: Shot[];
  teamXg: { team_id: number; xgf: number }[];
  skaterXg: { player_id: number; v: number }[];
  goalieGsax: { player_id: number; v: number }[];
  onice: OnIce[];
  counts: Record<string, GameScoreCounts> | null;
}

const SHIFT = 517, EVEN = "1551", ATTEMPTS = new Set(["goal", "shot-on-goal", "missed-shot", "blocked-shot"]);
type S = ShotRow & { xg: number; xgG: number };

/** Pure part: play-by-play + shift rows in, page numbers out. */
export function computeGameXg(pbp: any, shifts: any[]): GameXg {
  const shots: S[] = gameShots(pbp).map((r) => { const v = vector(r); return { ...r, xg: predict(skater, v), xgG: predict(goalie, v) }; });
  const teams = [pbp.homeTeam.id, pbp.awayTeam.id];
  const xgf = (t: number) => shots.filter((s) => s.teamId === t).reduce((n, s) => n + s.xg, 0);
  const teamXg = teams.map((t) => ({ team_id: t, xgf: xgf(t) }));

  const bySkater = new Map<number, number>();
  for (const s of shots) if (s.shooterId) bySkater.set(s.shooterId, (bySkater.get(s.shooterId) ?? 0) + s.xg);
  const faced = new Map<number, { xga: number; ga: number }>();
  for (const s of shots) {
    if (!s.onGoal || s.emptyNet || !s.goalieId) continue;
    const f = faced.get(s.goalieId) ?? { xga: 0, ga: 0 };
    f.xga += s.xgG; f.ga += s.goal;
    faced.set(s.goalieId, f);
  }

  const shotList: Shot[] = shots.map((s) => [s.teamId, s.shooterId, Math.trunc(s.x), Math.trunc(s.y), s.period, s.gameSec, Math.round(s.xg * 1000) / 1000,
    s.goal ? "g" : s.onGoal ? "s" : "m", s.shooterSkaters, s.defenderSkaters]);

  // Shifts. A shift still running has no end yet: it lasts until the latest event of its period.
  const goalies = new Set<number>(pbp.rosterSpots.filter((r: any) => r.positionCode === "G").map((r: any) => r.playerId));
  const lastSec = new Map<number, number>();
  for (const p of pbp.plays) lastSec.set(p.periodDescriptor.number, Math.max(lastSec.get(p.periodDescriptor.number) ?? 0, sec(p.timeInPeriod)));
  const on: { player: number; team: number; period: number; start: number; end: number }[] = [];
  for (const s of shifts) {
    if (s.typeCode !== SHIFT || goalies.has(s.playerId) || !s.startTime) continue;
    const end = s.endTime ? sec(s.endTime) : lastSec.get(s.period);
    if (end === undefined) continue;
    on.push({ player: s.playerId, team: s.teamId, period: s.period, start: sec(s.startTime), end });
  }
  if (!on.length) return { shots: shotList, teamXg, skaterXg: [...bySkater].map(([player_id, v]) => ({ player_id, v })), goalieGsax: [...faced].map(([player_id, f]) => ({ player_id, v: f.xga - f.ga })), onice: [], counts: null };

  // Seconds on ice per (player, period) as [start, end) -> a shot at t counts for start < t <= end.
  const periods = [...new Set(on.map((s) => s.period))];
  const evenAt = new Map<number, boolean[]>();
  for (const per of periods) {
    const ev = pbp.plays.filter((p: any) => p.periodDescriptor.number === per && p.situationCode).map((p: any) => [sec(p.timeInPeriod), p.sortOrder, p.situationCode]).sort((a: any, b: any) => a[0] - b[0] || a[1] - b[1]);
    const length = Math.max(...on.filter((s) => s.period === per).map((s) => s.end));
    const arr: boolean[] = []; let code = EVEN, i = 0;
    for (let t = 0; t < length; t++) { while (i < ev.length && ev[i][0] <= t) code = ev[i++][2]; arr.push(code === EVEN); }
    evenAt.set(per, arr);
  }
  const stats = new Map<string, OnIce>();
  const key = (p: number, t: number) => `${p}|${t}`;
  const secs = new Map<string, Map<number, Set<number>>>();
  for (const s of on) {
    if (s.end <= s.start) continue;
    const k = key(s.player, s.team);
    const per = secs.get(k) ?? new Map<number, Set<number>>();
    secs.set(k, per);
    const set = per.get(s.period) ?? new Set<number>();
    per.set(s.period, set);
    for (let t = s.start; t < s.end; t++) set.add(t);
  }
  for (const [k, per] of secs) {
    const [player, team] = k.split("|").map(Number);
    let toi = 0, toi5 = 0;
    for (const [period, set] of per) { toi += set.size; for (const t of set) if (evenAt.get(period)?.[t]) toi5++; }
    stats.set(k, { player_id: player, toi_sec: toi, toi_5v5_sec: toi5, xgf: 0, xga: 0, xgf_5v5: 0, xga_5v5: 0 } as OnIce & { team: number });
    (stats.get(k) as any).team = team;
  }
  for (const s of shots) {
    const even = s.shooterSkaters === 5 && s.defenderSkaters === 5 && !s.emptyNet;
    for (const [k, per] of secs) {
      const team = (stats.get(k) as any).team as number;
      if ((team !== s.teamId && team !== s.oppId) || !per.get(s.period)?.has(s.secInPeriod - 1)) continue;
      const row = stats.get(k)!, own = team === s.teamId;
      row[own ? "xgf" : "xga"] += s.xg;
      if (even) row[own ? "xgf_5v5" : "xga_5v5"] += s.xg;
    }
  }

  // Game Score counts (g, a1, a2, sog, blk, pd, pt, fow, fol, cf, ca, gf, ga).
  const counts = new Map<number, number[]>();
  for (const s of on) if (!counts.has(s.player)) counts.set(s.player, Array(13).fill(0));
  const add = (p: number | undefined, i: number) => { const c = p && counts.get(p); if (c) c[i]++; };
  for (const p of pbp.plays) {
    const per = p.periodDescriptor, kind = p.typeDescKey, det = p.details ?? {};
    if (per.periodType === "SO") continue;
    if (kind === "goal") { add(det.scoringPlayerId, 0); add(det.scoringPlayerId, 3); add(det.assist1PlayerId, 1); add(det.assist2PlayerId, 2); }
    else if (kind === "shot-on-goal") add(det.shootingPlayerId, 3);
    else if (kind === "blocked-shot" && det.reason !== "teammate-blocked") add(det.blockingPlayerId, 4);
    else if (kind === "faceoff") { add(det.winningPlayerId, 7); add(det.losingPlayerId, 8); }
    else if (kind === "penalty" && ["MIN", "BEN", "MAJ", "MAT"].includes(det.typeCode)) { add(det.drawnByPlayerId, 5); add(det.committedByPlayerId, 6); }
    if (ATTEMPTS.has(kind) && p.situationCode === EVEN) {
      const t = sec(p.timeInPeriod);
      const seen = new Set<string>();
      for (const s of on) {
        if (s.period !== per.number || !(s.start < t && t <= s.end) || seen.has(key(s.player, s.team))) continue;
        seen.add(key(s.player, s.team));
        const mine = s.team === det.eventOwnerTeamId;
        add(s.player, mine ? 9 : 10);
        if (kind === "goal") add(s.player, mine ? 11 : 12);
      }
    }
  }
  return {
    shots: shotList, teamXg,
    skaterXg: [...bySkater].map(([player_id, v]) => ({ player_id, v })),
    goalieGsax: [...faced].map(([player_id, f]) => ({ player_id, v: f.xga - f.ga })),
    onice: [...stats.values()].map(({ player_id, toi_sec, toi_5v5_sec, xgf, xga, xgf_5v5, xga_5v5 }) => ({ player_id, toi_sec, toi_5v5_sec, xgf, xga, xgf_5v5, xga_5v5 })),
    counts: Object.fromEntries(counts) as unknown as Record<string, GameScoreCounts>,
  };
}

const CACHE_SECONDS = 15;
const key = (id: number, kind: string) => new Request(`https://xhockey.internal/live-xg/${kind}/${id}`);
const edge = () => (globalThis as any).caches?.default as Cache | undefined;

/** The cached result: `fresh` within 15 s, otherwise the last stored copy (kept 10 min) or null. */
export async function cachedXg(gameId: number): Promise<{ x: GameXg; fresh: boolean } | null> {
  const cache = edge();
  const hit = await cache?.match(key(gameId, "fresh"));
  if (hit) return { x: await hit.json(), fresh: true };
  const old = await cache?.match(key(gameId, "stale"));
  return old ? { x: await old.json(), fresh: false } : null;
}

/** Fetches both feeds (cached 15 s per game at the edge, so many viewers cost one fetch) and computes. Null when the feeds are unavailable. */
export async function liveGameXg(gameId: number): Promise<GameXg | null> {
  const hit = await cachedXg(gameId);
  if (hit?.fresh) return hit.x;
  try {
    const [pbpRes, shiftRes] = await Promise.all([
      fetch(`https://api-web.nhle.com/v1/gamecenter/${gameId}/play-by-play`),
      fetch(`https://api.nhle.com/stats/rest/en/shiftcharts?cayenneExp=gameId=${gameId}`),
    ]);
    if (!pbpRes.ok) return hit?.x ?? null;
    const shifts = shiftRes.ok ? ((await shiftRes.json()) as any).data ?? [] : [];
    const result = computeGameXg(await pbpRes.json(), shifts);
    const body = JSON.stringify(result);
    const cache = edge();
    await Promise.all([
      cache?.put(key(gameId, "fresh"), new Response(body, { headers: { "Cache-Control": `max-age=${CACHE_SECONDS}` } })),
      cache?.put(key(gameId, "stale"), new Response(body, { headers: { "Cache-Control": "max-age=600" } })),
    ]);
    return result;
  } catch (error) {
    console.error("live xG failed:", error);
    return hit?.x ?? null;
  }
}
