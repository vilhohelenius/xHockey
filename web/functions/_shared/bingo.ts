// Bingo logic (ported unchanged from Morning Hockey, rendering left out): pure, no I/O.
// Pistemiesbingo: pure logic + rendering. The user's slip (bingo_picks) is a
// list of skaters; this turns it into per-player night stats from the box
// scores the pages already fetch (_shared/boxScoreCache) -- no extra NHL
// calls. Only type imports so scripts/test-bingo.ts can run it under Node's
// TS stripping.
//
// ---- Reset rule ("kierros" = pelipäivä / hockey night) -----------------
// games.date is the Helsinki calendar date of a game's start, which splits
// one North American evening (17:00-22:30 ET = 00:00-05:30 Helsinki, plus
// the odd 19:00-23:59 Helsinki start) over two dates. A slip is therefore
// bound to a *night*, not a date: night(game) = Helsinki date of
// (start - 8 h), so a whole US evening shares one key.
//
//  * When a pick is added, its round_date = night of the earliest game that
//    has NOT started yet at that moment (pickTargetNight). Picks made in
//    the morning after a night thus belong to the next night; picks made
//    mid-evening before the player's game belong to tonight.
//  * currentNight = the latest night that has any started game
//    (currentNight). A pick is
//      - "stale"    when its night was reset: at 14:00 Helsinki time on
//        the day after the night (expiredThrough), same moment for all
//        users, or when a newer night has started (round_date < currentNight)
//      - "active"   when round_date == currentNight   (shown as results)
//      - "upcoming" when round_date  > currentNight   (waiting its night)
//    Stale rows are hidden and deleted the next time the user adds a pick.
//  So last night's results stay visible until 14:00 Finnish time the next
//  day (also in the morning's Tulospiilo), then the slip is empty.

import type { PlayerGameStat } from "./mh/types.ts";

const NIGHT_SHIFT_MS = 8 * 60 * 60 * 1000;

function helsinkiDate(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Helsinki",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export interface BingoGame {
  game_id: number;
  start_time_utc: string;
  away_abbrev: string;
  home_abbrev: string;
  away_logo: string;
  home_logo: string;
  away_score: number;
  home_score: number;
  game_state: string;
  is_finished: number;
}

/** Night key (YYYY-MM-DD, the North-American evening's date) of a game start. */
export function gameNight(startUtcIso: string): string {
  return helsinkiDate(new Date(new Date(startUtcIso).getTime() - NIGHT_SHIFT_MS));
}

export function hasStarted(game: BingoGame, nowMs: number): boolean {
  return !!game.is_finished || (game.game_state !== "FUT" && game.game_state !== "PRE") || new Date(game.start_time_utc).getTime() <= nowMs;
}

/** Latest night with a started game, or null. */
export function currentNight(games: BingoGame[], nowMs: number): string | null {
  let best: string | null = null;
  for (const g of games) {
    if (!hasStarted(g, nowMs)) continue;
    const n = gameNight(g.start_time_utc);
    if (best === null || n > best) best = n;
  }
  return best;
}

/** Night of the earliest game that starts after `atMs`; null if none known. */
export function pickTargetNight(games: BingoGame[], atMs: number): string | null {
  let best: string | null = null;
  for (const g of games) {
    if (new Date(g.start_time_utc).getTime() <= atMs) continue;
    const n = gameNight(g.start_time_utc);
    if (best === null || n < best) best = n;
  }
  return best;
}

/** round_date for a new pick: target night, else (no schedule known) tomorrow's night key. */
export function newPickRoundDate(games: BingoGame[], nowMs: number): string {
  return pickTargetNight(games, nowMs) ?? gameNight(new Date(nowMs + 24 * 60 * 60 * 1000 + NIGHT_SHIFT_MS).toISOString());
}

export type PickPhase = "active" | "upcoming" | "stale";

const RESET_HOUR_HELSINKI = 14;

/** Newest night key whose slip has been reset: night N is cleared for
 *  everyone at 14:00 Helsinki time on the day after (N+1). */
export function expiredThrough(nowMs: number): string {
  const today = helsinkiDate(new Date(nowMs));
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", hour: "2-digit", hourCycle: "h23" }).format(new Date(nowMs)),
  );
  return addDaysKey(today, hour >= RESET_HOUR_HELSINKI ? -1 : -2);
}

export function pickPhase(roundDate: string, current: string | null, nowMs: number): PickPhase {
  if (roundDate <= expiredThrough(nowMs)) return "stale";
  if (current === null) return "upcoming";
  if (roundDate === current) return "active";
  return roundDate > current ? "upcoming" : "stale";
}

function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + days));
  return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}-${String(x.getUTCDate()).padStart(2, "0")}`;
}

/** "3.–4.10." for night key 2026-10-03 (the games run into the 4th Helsinki time). */
export function nightLabel(key: string): string {
  const [, m1, d1] = key.split("-").map(Number);
  const [, m2, d2] = addDaysKey(key, 1).split("-").map(Number);
  return m1 === m2 ? `${d1}.–${d2}.${m2}.` : `${d1}.${m1}.–${d2}.${m2}.`;
}

// ---------------------------------------------------------------- rows

export interface BingoPick {
  player_id: number;
  name: string;
  headshot: string;
  position: string;
  team_abbrev: string;
  team_logo: string;
}

export interface BingoGameData {
  game: BingoGame;
  live: boolean;
  liveText: string;
  awaySkaters: PlayerGameStat[];
  homeSkaters: PlayerGameStat[];
  boxLoaded: boolean;
}

type BingoStatus = "played" | "dnp" | "waiting" | "nogame" | "unknown";

export interface BingoRow {
  pick: BingoPick;
  status: BingoStatus;
  goals: number;
  assists: number;
  points: number;
  data: BingoGameData | null;
  isHome: boolean;
}

function played(toi: string): boolean {
  return toi !== "" && toi !== "00:00" && toi !== "0:00";
}

export function buildBingoRows(picks: BingoPick[], games: BingoGameData[], nowMs: number): BingoRow[] {
  const rows: BingoRow[] = picks.map((pick) => {
    const data = games.find((g) => g.game.away_abbrev === pick.team_abbrev || g.game.home_abbrev === pick.team_abbrev) ?? null;
    const base = { pick, goals: 0, assists: 0, points: 0, data, isHome: data ? data.game.home_abbrev === pick.team_abbrev : false };
    if (!data) return { ...base, status: "nogame" as const };
    if (!hasStarted(data.game, nowMs)) return { ...base, status: "waiting" as const };
    if (!data.boxLoaded) return { ...base, status: "unknown" as const };
    const list = base.isHome ? data.homeSkaters : data.awaySkaters;
    const stat = list.find((s) => s.player_id === pick.player_id);
    if (!stat || !played(stat.toi)) return { ...base, status: "dnp" as const };
    return { ...base, status: "played" as const, goals: stat.goals, assists: stat.assists, points: stat.points };
  });
  const rank = (r: BingoRow) => (r.status === "played" ? 0 : 1);
  rows.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      b.points - a.points ||
      b.goals - a.goals ||
      a.pick.name.localeCompare(b.pick.name, "fi"),
  );
  return rows;
}

