// Players of the Week and of the Month: the three best average Game Scores of the latest finished
// week (Monday–Sunday) or month, counting North American game days. A period closes when all its
// games are finished and the next open game belongs to a later period. Saved once in period_top.
import { addDays, helsinkiToday, shortDate } from "./dates.ts";
import type { Dict, Lang } from "./i18n.ts";
import { escapeHtml as esc } from "./layout.ts";
import { gameScore, type GameScoreCounts } from "./mh/gameScore.ts";
import { getCachedBoxScores } from "./mh/boxScoreCache.ts";
import type { GameRow } from "./mh/types.ts";
import { color, face, gameCounts, playerCard } from "./frontStats.ts";
import { compactCard, type Row } from "./xh/skaterCard.ts";

export type Kind = "week" | "month";
const MIN_GAMES: Record<Kind, number> = { week: 2, month: 5 };
const CHUNK = 80; // D1 allows 100 bound parameters per query

/** The game's day in North America: start time minus 10 h (Helsinki dates would push Sunday night into Monday). */
const gameDay = (g: GameRow) => new Date(Date.parse(g.start_time_utc) - 10 * 36e5).toISOString().slice(0, 10);

export function period(day: string, kind: Kind): { start: string; end: string } {
  if (kind === "week") {
    const start = addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
    return { start, end: addDays(start, 6) };
  }
  const [y, m] = day.split("-").map(Number);
  return { start: `${day.slice(0, 8)}01`, end: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}

/** Every period whose games are all finished, newest first, with those games. */
export function closedPeriods(games: GameRow[], kind: Kind): { start: string; end: string; games: GameRow[] }[] {
  const open = games.filter((g) => !g.is_finished).map(gameDay).sort()[0] ?? "9999";
  const byStart = new Map<string, { start: string; end: string; games: GameRow[] }>();
  for (const g of games) {
    const p = period(gameDay(g), kind);
    (byStart.get(p.start) ?? byStart.set(p.start, { ...p, games: [] }).get(p.start)!).games.push(g);
  }
  return [...byStart.values()].sort((a, b) => b.start.localeCompare(a.start)).filter((p) => p.end < open && p.games.every((g) => g.is_finished));
}

/** The newest closed period; null before the first one closes. */
export const latestClosed = (games: GameRow[], kind: Kind) => closedPeriods(games, kind)[0] ?? null;

/** "30/11–06/12" for a week, "November" for a month. */
export function periodRange(start: string, end: string, kind: Kind, lang: Lang, month: "long" | "short" = "long"): string {
  return kind === "week" ? `${shortDate(start, lang)}–${shortDate(end, lang)}` : new Intl.DateTimeFormat(lang === "fi" ? "fi-FI" : "en-GB", { month, timeZone: "UTC" }).format(new Date(`${start}T12:00:00Z`));
}

interface Pick { tiles: string[]; rows: Row[]; line: string[][]; goalie: boolean; defense: boolean }
export interface Saved { start: string; end: string; picks: Pick[] }

const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
const secs = (toi: string) => toi.split(":").reduce((n, v) => n * 60 + Number(v), 0);
const signed = (n: number, digits = 0) => `${n > 0 ? "+" : ""}${n.toFixed(digits)}`;

interface Total { id: number; goalie: boolean; defense: boolean; n: number; gs: number; goals: number; assists: number; pm: number; shots: number; blocks: number; toi: number; saves: number; against: number; gsax: number }

async function compute(xh: D1Database, mh: D1Database, games: GameRow[], kind: Kind, t: Dict, country?: string): Promise<Pick[]> {
  const totals = new Map<number, Total>();
  for (let i = 0; i < games.length; i += CHUNK) {
    const chunk = games.slice(i, i + CHUNK);
    const ids = chunk.map((g) => g.game_id);
    const [boxes, counts, xg] = await Promise.all([
      getCachedBoxScores(mh, ids),
      gameCounts(mh, ids),
      mh.prepare(`SELECT game_id, player_id, xga - goals_against AS v FROM goalie_game_xg WHERE game_id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all<{ game_id: number; player_id: number; v: number }>()
        .then((r) => r.results).catch(() => []),
    ]);
    const above = new Map(xg.map((r) => [`${r.game_id}|${r.player_id}`, r.v]));
    for (const { game_id } of chunk) {
      const box = boxes.get(game_id);
      if (!box) continue;
      const entry = (id: number, goalie: boolean, defense: boolean): Total => totals.get(id) ?? totals.set(id, { id, goalie, defense, n: 0, gs: 0, goals: 0, assists: 0, pm: 0, shots: 0, blocks: 0, toi: 0, saves: 0, against: 0, gsax: 0 }).get(id)!;
      for (const p of [...box.awaySkaters, ...box.homeSkaters]) {
        if (country && p.nationality !== country) continue;
        const c = (counts.get(game_id) as Record<string, GameScoreCounts> | undefined)?.[p.player_id];
        if (!c || !secs(p.toi)) continue;
        const e = entry(p.player_id, false, p.position === "D");
        e.n++; e.gs += gameScore(c).total; e.goals += p.goals; e.assists += p.assists; e.pm += p.plus_minus; e.shots += p.shots; e.blocks += p.blocked_shots; e.toi += secs(p.toi);
      }
      for (const p of [...box.awayGoalies, ...box.homeGoalies]) {
        if (p.shots_against <= 0 || (country && p.nationality !== country)) continue;
        const e = entry(p.player_id, true, false);
        e.n++; e.gs += 0.1 * p.saves - 0.75 * (p.shots_against - p.saves); e.saves += p.saves; e.against += p.shots_against; e.toi += secs(p.toi); e.gsax += above.get(`${game_id}|${p.player_id}`) ?? 0;
      }
    }
  }
  const ranked = [...totals.values()].filter((e) => e.n >= MIN_GAMES[kind]).sort((a, b) => b.gs / b.n - a.gs / a.n);
  const picks: Pick[] = [];
  // A player the card data does not know yet (debut) is passed over.
  for (const e of ranked.slice(0, 8)) {
    const card = await playerCard(xh, e.id, t);
    if (!card) continue;
    const avg = (e.gs / e.n).toFixed(2);
    const tiles = e.goalie
      ? [avg, (e.saves / e.against).toFixed(3).replace(/^0/, ""), signed(e.gsax, 2), `${e.saves}/${e.against}`, mmss(e.toi / e.n), String(e.n)]
      : [avg, `${e.goals}+${e.assists}`, signed(e.pm), String(e.defense ? e.blocks : e.shots), mmss(e.toi / e.n), String(e.n)];
    picks.push({ tiles, goalie: e.goalie, defense: e.defense, ...card });
    if (picks.length === 3) break;
  }
  return picks;
}

/** The saved top three of the latest closed period (computed and saved on the first view after it closes). */
export const periodTop = async (xh: D1Database, mh: D1Database, games: GameRow[], kind: Kind, t: Dict, country?: string): Promise<Saved | null> => {
  const closed = latestClosed(games, kind);
  return closed ? topFor(xh, mh, closed, kind, t, country) : null;
};

/** One closed period's top three: saved when first asked for, read from period_top after that. */
export async function topFor(xh: D1Database, mh: D1Database, closed: { start: string; end: string; games: GameRow[] }, kind: Kind, t: Dict, country?: string): Promise<Saved> {
  const key = `${country ? `${country}-` : ""}${kind}:${closed.start}`;
  try {
    const row = await mh.prepare("SELECT data FROM period_top WHERE key = ?").bind(key).first<{ data: string }>();
    if (row) return JSON.parse(row.data) as Saved;
  } catch {
    // table not created yet
  }
  const saved: Saved = { start: closed.start, end: closed.end, picks: await compute(xh, mh, closed.games, kind, t, country) };
  try {
    await mh.prepare("CREATE TABLE IF NOT EXISTS period_top (key TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at TEXT NOT NULL)").run();
    await mh.prepare("INSERT OR IGNORE INTO period_top (key, data, saved_at) VALUES (?, ?, datetime('now'))").bind(key, JSON.stringify(saved)).run();
  } catch (error) {
    console.error("Saving the period top three failed:", error);
  }
  return saved;
}

export function topCards(saved: Saved, kind: Kind, t: Dict, lang: Lang, numbered = true): string {
  const f = t.front;
  const range = periodRange(saved.start, saved.end, kind, lang);
  return saved.picks.map((p, i) => {
    const labels = p.goalie ? [f.gameScoreAvg, "SV%", "GSAx", f.saves, f.toiAvg, f.games] : [f.gameScoreAvg, "G+A", "+/-", p.defense ? "BLK" : f.shots, f.toiAvg, f.games];
    const night = `<h2>${numbered ? `${i + 1} · ` : ""}${kind === "week" ? f.potw : f.potm} · ${esc(range)}</h2><div class="sc-tiles sc-game" data-cols="6">${p.tiles
      .map((value, j) => `<div class="sc-tile${j ? "" : " sc-total"}"><span>${labels[j]}</span><b>${esc(value)}</b></div>`).join("")}</div><p class="sc-season">${f.potdSeason(`${String(p.rows[0].season).slice(0, 4)}-${String(p.rows[0].season).slice(6)}`)}</p>`;
    return `<div class="potd">${compactCard(p.rows[0], p.line, night)}</div>`;
  }).join("");
}

/** The saved top three of the newest closed period; the games are only read once the next period may have closed. */
export async function newest(xh: D1Database, mh: D1Database, kind: Kind, t: Dict, country?: string): Promise<Saved | null> {
  const prefix = country ? `${country}-${kind}` : kind;
  let saved: Saved | null = null;
  try {
    const row = await mh.prepare("SELECT data FROM period_top WHERE key LIKE ? ORDER BY key DESC LIMIT 1").bind(`${prefix}:%`).first<{ data: string }>();
    saved = row ? (JSON.parse(row.data) as Saved) : null;
  } catch {
    // table not created yet
  }
  const today = new Date(Date.now() - 10 * 36e5).toISOString().slice(0, 10);
  if (saved && period(addDays(saved.end, 1), kind).end >= today) return saved;
  // ponytail: reads the season's games (~1300 rows) while a period may just have closed; fine for a few views a day.
  const { results } = await mh.prepare("SELECT * FROM games ORDER BY start_time_utc").all<GameRow>();
  return (await periodTop(xh, mh, results, kind, t, country)) ?? saved;
}

/** Front page bottom: the best of the latest week and month as two small cards side by side. */
export async function bestOfPeriods(xh: D1Database, mh: D1Database, t: Dict, lang: Lang): Promise<string> {
  const f = t.front;
  try {
    const cards = (await Promise.all((["week", "month"] as Kind[]).map(async (kind) => {
      const saved = await newest(xh, mh, kind, t);
      const p = saved?.picks[0];
      if (!saved || !p) return "";
      const row = p.rows[0];
      const [ga, goals, assists] = [p.tiles[1], ...p.tiles[1].split("+").map(Number)];
      const cells: [string, string][] = [[p.tiles[0], f.gameScoreShort], p.goalie ? [p.tiles[1], "SV%"] : [`${ga}=${goals + assists}`, "G+A=P"], [p.tiles[5], f.gamesShort]];
      const team = String(row.team);
      return `<a class="ov-tile" href="/potd?view=${kind}" style="--team:${color(team)}"><small>${kind === "week" ? f.potw : f.potm}<br>${esc(periodRange(saved.start, saved.end, kind, lang))}</small><span class="ov-who">${row.headshot ? face(String(row.headshot), team, 44) : ""}<b>${esc(String(row.name))}</b></span><span class="x-best-stats">${cells.map(([v, l]) => `<span><b>${esc(v)}</b><small>${esc(l)}</small></span>`).join("")}</span></a>`;
    }))).filter(Boolean);
    return cards.length ? `<section class="x-stats x-best"><div class="x-tiles">${cards.join("")}</div></section>` : "";
  } catch (error) {
    console.error("Best of the week and month failed:", error);
    return "";
  }
}
