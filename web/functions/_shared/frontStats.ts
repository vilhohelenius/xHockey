// Front page: Player of the Day (best single-game Game Score of the latest round, on the xHockey
// classic player card) and Season Stats (classic overview tiles, leader cards, last 10 form table).
import { dayLabel } from "./dates.ts";
import type { Dict, Lang } from "./i18n.ts";
import { escapeHtml as esc } from "./layout.ts";
import { gameScore, type GameScoreCounts } from "./mh/gameScore.ts";
import type { StandingsRow } from "./mh/types.ts";
import type { GameData } from "./scores.ts";
import { pace, paceTeamGames } from "./xh/stats.ts";
import { compactCard, goalieCard, percentileText, role, skaterCard, type Row } from "./xh/skaterCard.ts";
import { TEAM_COLORS, TEAM_NAMES } from "./xh/teamColors.ts";

// Where a stat box leads until the stats pages live here: the pipeline's own link, else the classic list.
const ABOUT: Record<string, string> = { "Best Game Score": "/players?sort=gs", "Goalies above expected": "/goalies?sort=gsax", "Best expected goal share": "/teams", "Trending up": "/teams?window=l10", Points: "/players?sort=points", PDO: "/teams" };
const classic = (title: string, link?: string) => `/stats${link || ABOUT[title] || "/players"}`;
const signed = (n: number, digits = 0) => `${n > 0 ? "+" : ""}${n.toFixed(digits)}`;

export interface Candidate { id: number; game: number; name: string; team: string; headshot: string; score: number; tiles: [string, string][] }

/** Every skater and goalie of the games, best Game Score first. Goalie Game Score: 0.1 × saves − 0.75 × goals against. */
export function candidates(games: GameData[], counts: Map<number, Record<string, GameScoreCounts>>, t: Dict, only?: (nationality: string) => boolean): Candidate[] {
  const f = t.front;
  return games.flatMap(({ game, box, gsax }) => {
    if (!box) return [];
    const side = <T>(away: T[], home: T[]) => [...away.map((p) => ({ ...p, team: game.away_abbrev })), ...home.map((p) => ({ ...p, team: game.home_abbrev }))];
    const who = (p: { player_id: number; name: string; headshot: string; team: string }) => ({ id: p.player_id, game: game.game_id, name: p.name, team: p.team, headshot: p.headshot });
    const skaters = side(box.awaySkaters, box.homeSkaters).flatMap((p) => {
      const c = counts.get(game.game_id)?.[p.player_id];
      if (!c || (only && !only(p.nationality))) return [];
      const score = gameScore(c).total;
      return [{ ...who(p), score, tiles: [[f.gameScore, score.toFixed(2)], ["G+A", `${p.goals}+${p.assists}`], ["+/-", signed(p.plus_minus)], [p.position === "D" ? "BLK" : f.shots, String(p.position === "D" ? p.blocked_shots : p.shots)], ["TOI", p.toi]] as [string, string][] }];
    });
    const goalies = side(box.awayGoalies, box.homeGoalies).filter((p) => p.shots_against > 0 && (!only || only(p.nationality))).map((p) => {
      const score = 0.1 * p.saves - 0.75 * (p.shots_against - p.saves);
      const above = gsax?.get(p.player_id);
      return { ...who(p), score, tiles: [[f.gameScore, score.toFixed(2)], ["SV%", p.save_pct.toFixed(3).replace(/^0/, "")], ["GSAx", above === undefined ? "–" : signed(above, 2)], [f.saves, `${p.saves}/${p.shots_against}`], ["TOI", p.toi]] as [string, string][] };
    });
    return [...skaters, ...goalies];
  }).sort((a, b) => b.score - a.score);
}

export async function gameCounts(mh: D1Database, ids: number[]): Promise<Map<number, Record<string, GameScoreCounts>>> {
  const { results } = await mh.prepare(`SELECT game_id, data FROM game_score_stats WHERE game_id IN (${ids.map(() => "?").join(",")})`)
    .bind(...ids).all<{ game_id: number; data: string }>();
  return new Map(results.map((r) => [r.game_id, JSON.parse(r.data) as Record<string, GameScoreCounts>]));
}

// v 3: skater tiles are GS, G+A, +/-, SOG (BLK for D), TOI and the season line has WAR percentile. v 2: GS, G, A, PTS, TOI; older snapshots have neither.
interface Winner { game: number; tiles: [string, string][]; rows: Row[]; v?: number; line?: string[][] }

const rate = (value: number) => value.toFixed(3).replace(/^0/, "");

/** Points, Box WAR and xGF% 5v5 (goalies: save %, Box WAR, GSAx, games) of the player's newest season. */
async function seasonLine(xh: D1Database, row: Row, t: Dict): Promise<string[][]> {
  const f = t.front;
  const goalie = row.position === "G";
  const found = await xh.prepare(`SELECT json_extract(data, '$.all') AS a, json_extract(data, '$."5on5"') AS f FROM ${goalie ? "goalie_rows" : "skater_rows"}
      WHERE season = ? AND "window" = 'season' AND id = ?`).bind(row.season, row.id).first<{ a: string | null; f: string | null }>();
  const all = found?.a ? (JSON.parse(found.a) as Record<string, number>) : {};
  const five = found?.f ? (JSON.parse(found.f) as Record<string, number>) : {};
  const gp = Number(row.gp ?? 0);
  if (goalie) {
    const gsax = all.xga === undefined ? "–" : signed(all.xga - (all.gsax_goals ?? 0), 1);
    return [[f.savePct, all.sog ? rate(1 - (all.goals ?? 0) / all.sog) : "–"], ["WAR %", percentileText(row, "war")], ["GSAx", gsax], [f.games, String(gp)]];
  }
  const points = (all.goals ?? 0) + (all.a1 ?? 0) + (all.a2 ?? 0);
  const on = (five.on_xg_for ?? 0) + (five.on_xg_against ?? 0);
  return [["PTS", String(points)], ["WAR %", percentileText(row, "war")], ["xGF% 5v5", on ? `${((100 * five.on_xg_for) / on).toFixed(1)}%` : "–"], [f.pointsPer84, gp ? String(pace(points, gp, (await paceTeamGames(xh, Number(row.season))).get(String(row.team)))) : "–"]];
}

/** The player's newest season row and season line; null when the card data does not know them. */
export async function playerCard(xh: D1Database, id: number, t: Dict): Promise<{ rows: Row[]; line: string[][] } | null> {
  // Each season is a primary key lookup; the recursive part jumps along the key.
  const { results: stored } = await xh.prepare(`WITH RECURSIVE s(season) AS (
      SELECT MAX(season) FROM war_rows
      UNION ALL SELECT (SELECT MAX(season) FROM war_rows WHERE season < s.season) FROM s WHERE season IS NOT NULL
    ) SELECT w.season, id, name, team, headshot, position, gp, json_extract(data, '$.all') AS stats
      FROM s CROSS JOIN war_rows w ON w.season = s.season AND w."window" = 'season' AND w.id = ?
      ORDER BY w.season DESC`).bind(id).all<Row>();
  if (!stored.length) return null;
  const rows = stored.map(({ stats, ...row }) => ({ ...row, ...JSON.parse(String(stats)) }) as Row);
  return { rows: rows.slice(0, 1), line: await seasonLine(xh, rows[0], t).catch(() => []) };
}

export async function winner(xh: D1Database, mh: D1Database, games: GameData[], t: Dict, only?: (nationality: string) => boolean): Promise<Winner | null> {
  const ids = games.filter((d) => d.box).map((d) => d.game.game_id);
  if (!ids.length) return null;
  const counts = await gameCounts(mh, ids);
  // A player the card data does not know yet (debut) is passed over.
  for (const best of candidates(games, counts, t, only).slice(0, 3)) {
    const card = await playerCard(xh, best.id, t);
    if (card) return { v: 3, game: best.game, tiles: best.tiles, ...card };
  }
  return null;
}

export function nightCard(won: Winner, date: string, t: Dict, lang: Lang, after: string, heading?: string): string {
  // Tile labels are stored as shown when saved; relabel by position so the viewer's language applies.
  const { rows } = won;
  const f = t.front;
  const labels = rows[0].position === "G" ? [f.gameScore, "SV%", "GSAx", f.saves, "TOI"] : won.v === 3 ? [f.gameScore, "G+A", "+/-", rows[0].position === "D" ? "BLK" : f.shots, "TOI"] : won.v ? [f.gameScore, "G", "A", "PTS", "TOI"] : [f.gameScore, "G+A", "+/-", f.shots, "TOI"];
  const night = `<h2>${heading ?? `${f.potd} · ${esc(dayLabel(date, lang))}`}</h2><div class="sc-tiles sc-game" data-cols="5">${won.tiles
    .map(([, value], i) => `<div class="sc-tile${i ? "" : " sc-total"}"><span>${labels[i]}</span><b>${esc(value)}</b></div>`).join("")}</div><p class="sc-season">${f.potdSeason(`${String(rows[0].season).slice(0, 4)}-${String(rows[0].season).slice(6)}`)}</p>`;
  // Snapshots from before the trimmed card keep their full card.
  const card = won.v ? compactCard(rows[0], won.line ?? [], night) : rows[0].position === "G" ? goalieCard(rows, rows[0], false, "", night) : skaterCard(rows, rows[0], false, role(rows[0]), "", night);
  return `<div class="potd">${card}${after}</div>`;
}

// potd_cards keeps each night's card as it was while that night was the current one. Missing table = nothing saved.
export async function savedCards(mh: D1Database, keys: number[]): Promise<Map<number, string>> {
  if (!keys.length) return new Map();
  try {
    const { results } = await mh.prepare(`SELECT night_game_id AS id, data FROM potd_cards WHERE night_game_id IN (${keys.map(() => "?").join(",")})`)
      .bind(...keys).all<{ id: number; data: string }>();
    return new Map(results.map((r) => [r.id, r.data]));
  } catch (error) {
    console.error("Saved Player of the Day lookup failed:", error);
    return new Map();
  }
}

/** The front page: computed now, and saved for the archive when it changed. */
export async function playerOfTheDay(xh: D1Database, mh: D1Database, games: GameData[], t: Dict, lang: Lang): Promise<string> {
  try {
    const won = await winner(xh, mh, games, t);
    if (!won) return "";
    try {
      await mh.prepare(`INSERT INTO potd_cards (night_game_id, data, saved_at) VALUES (?, ?, datetime('now'))
          ON CONFLICT(night_game_id) DO UPDATE SET data = excluded.data, saved_at = excluded.saved_at WHERE data <> excluded.data`)
        .bind(games[0].game.game_id, JSON.stringify(won)).run();
    } catch (error) {
      console.error("Saving Player of the Day failed:", error);
    }
    return nightCard(won, games[0].game.date, t, lang, `<a class="potd-all" href="/potd">${t.front.potdAll}</a>`);
  } catch (error) {
    console.error("Player of the Day failed:", error);
    return "";
  }
}

/** The archive: the saved card; a night from before saving began is computed with today's season numbers. */
export async function archiveCard(xh: D1Database, mh: D1Database, night: { date: string; saved?: string; load: () => Promise<GameData[]> }, t: Dict, lang: Lang, only?: (nationality: string) => boolean): Promise<string> {
  try {
    // Saved cards are the whole league's winner; a country has to be computed.
    const won: Winner | null = night.saved && !only ? JSON.parse(night.saved) : await winner(xh, mh, await night.load(), t, only);
    if (!won) return "";
    const note = night.saved && !only ? "" : `<small class="potd-now">${t.front.potdNow}</small>`;
    return nightCard(won, night.date, t, lang, `<a class="potd-all" href="/games/${Number(won.game)}?show=1">${t.front.potdGame}</a>${note}`);
  } catch (error) {
    console.error("Player of the Day card failed:", error);
    return "";
  }
}

interface Highlight { link: string; title: string; team: string; name: string; value: string; detail: string; player: number; headshot: string }
interface Leader { full: string; short: string; team: string; face?: string; href: string; value: string }

export const color = (team: string) => TEAM_COLORS[team] ?? "var(--accent)";
const logo = (team: string, size: number) => ["light", "dark"].map((theme) =>
  `<img class="sc-logo-${theme}" src="https://assets.nhle.com/logos/nhl/svg/${esc(team)}_${theme}.svg" alt="" width="${size}" height="${size}" loading="lazy">`).join("");
export const face = (src: string, team: string, size: number) =>
  `<img class="face ov-face" style="--team:${color(team)}" src="${esc(src)}" alt="" width="${size}" height="${size}" loading="lazy">`;
export const short = (name: string) => name.replace(/^(\S)\S+ /, "$1. ");
const person = (id: number, name: string, team: string, headshot: string, value: string): Leader =>
  ({ full: name, short: short(name), team, face: headshot, href: `/player/${Number(id)}`, value });
const club = (team: string, value: string): Leader =>
  ({ full: TEAM_NAMES[team] ?? team, short: team, team, href: `/team/${team}`, value });

function leaderCard([title, unit]: string[], rows: Leader[], href: string): string {
  return `<section class="x-card"><h2><a href="${href}">${title}</a></h2><ol>${rows.map((r, i) => {
    const image = r.face ? face(r.face, r.team, i ? 28 : 64) : logo(r.team, i ? 28 : 64);
    const open = `<li${i ? "" : ' class="lead"'} style="--team:${color(r.team)}"><a href="${r.href}">`;
    return i
      ? `${open}<em>${i + 1}</em>${image}<span>${esc(r.short)}</span><b>${r.value}</b></a></li>`
      : `${open}${image}<span>${esc(r.full)}</span><b>${r.value}</b><small>${unit}</small></a></li>`;
  }).join("")}</ol></section>`;
}

// The three xHockey queries below only change when the daily pipeline runs, but ran on every front page view (~1M reads/day).
// Keep their results in the isolate for a few minutes; a restart or another isolate simply refetches.
const MEMO_MS = 5 * 60_000;
let memo: { at: number; value: Promise<unknown> } | undefined;
function xhFront<T>(load: () => Promise<T>): Promise<T> {
  if (!memo || Date.now() - memo.at > MEMO_MS) {
    const value = load();
    memo = { at: Date.now(), value };
    value.catch(() => { if (memo?.value === value) memo = undefined; }); // never keep a failed load
  }
  return memo.value as Promise<T>;
}

export async function seasonStats(xh: D1Database, mh: D1Database, t: Dict): Promise<string> {
  const f = t.front;
  try {
    const [[highlights, war, teams], standings] = await Promise.all([
      xhFront(() => Promise.all([
      xh.prepare(`SELECT * FROM highlights WHERE title IN ('Best Game Score', 'Goalies above expected', 'Best expected goal share', 'Trending up', 'Trending down', 'Points', 'PDO') ORDER BY title, position`).all<Highlight>(),
      xh.prepare(`SELECT id, name, team, headshot, json_extract(data, '$.all.box_war') AS v FROM skater_rows
          WHERE season = (SELECT MAX(season) FROM skater_rows) AND "window" = 'season' ORDER BY v DESC LIMIT 5`).all<{ id: number; name: string; team: string; headshot: string; v: number | null }>(),
      xh.prepare(`SELECT abbrev, json_extract(data, '$.all.goals_for') AS goals, json_extract(data, '$.all.xg_for') AS xg FROM team_rows
          WHERE season = (SELECT MAX(season) FROM team_rows) AND "window" = 'season'`).all<{ abbrev: string; goals: number | null; xg: number | null }>(),
      ])),
      mh.prepare("SELECT * FROM standings_rows ORDER BY points DESC, games_played, goal_differential DESC LIMIT 5").all<StandingsRow>(),
    ]);
    const list = (title: string) => highlights.results.filter((r) => r.title === title);
    if (!highlights.results.length) return "";

    const finishing = teams.results.map((r) => ({ abbrev: r.abbrev, diff: (r.goals ?? 0) - (r.xg ?? 0) }))
      .sort((a, b) => b.diff - a.diff);
    const tile = (href: string, team: string, [label, note]: string[], who: string, image: string, value: string) =>
      `<a class="ov-tile" href="${href}" style="--team:${color(team)}"><small>${label}</small><span class="ov-who">${image}<b>${esc(who)}</b></span><strong>${value}</strong><small>${note}</small></a>`;
    const tiles = ["Best Game Score", "Goalies above expected", "Best expected goal share"].flatMap((title, i) =>
      list(title).slice(0, 1).map((r) => tile(classic(r.title, r.link), r.team, f.tiles[i], r.player ? r.name : TEAM_NAMES[r.team] ?? r.team,
        r.headshot ? face(r.headshot, r.team, 44) : logo(r.team, 44), esc(r.value))))
      .concat(finishing.slice(0, 1).map((r) => tile("/stats/teams?strength=all&amp;tab=shooting&amp;sort=gax", r.abbrev, f.tiles[3],
        TEAM_NAMES[r.abbrev] ?? r.abbrev, logo(r.abbrev, 44), signed(r.diff, 1)))).join("");

    const points = list("Points").slice(0, 5).map((r) => {
      const [, goals, assists] = /(\d+) G, (\d+) A/.exec(r.detail) ?? [];
      return person(r.player, r.name, r.team, r.headshot, `${goals ? `<small>${goals}+${assists}=</small>` : ""}${esc(r.value)}`);
    });
    const cards = [
      leaderCard(f.points, points, classic("Points", list("Points")[0]?.link)),
      leaderCard(f.war, war.results.filter((r) => r.v !== null).map((r) => person(r.id, r.name, r.team, r.headshot, r.v!.toFixed(2))), `/stats/players?tab=box`),
      leaderCard(f.teamPoints, standings.results.map((r) => club(r.abbrev, `<small>${r.wins}-${r.losses}-${r.ot_losses}</small>${r.points}`)), "/standings"),
      leaderCard(f.pdo, list("PDO").slice(0, 5).map((r) => club(r.team, esc(r.value))), classic("PDO", list("PDO")[0]?.link)),
    ].join("");

    // The pipeline's detail line is "xGF% 44.4 in last 10, 50.4 season"; there are no rows before game 11.
    const rows = (title: string, items: Highlight[]) => `<tbody><tr><th colspan="4">${title}</th></tr>${items.map((r) => {
      const [, recent = "–", season = "–"] = /([\d.]+) in last 10, ([\d.]+) season/.exec(r.detail) ?? [];
      return `<tr><td><a href="/team/${esc(r.team)}">${logo(r.team, 22)}${esc(TEAM_NAMES[r.team] ?? r.team)}</a></td><td>${recent}%</td><td>${season}%</td><td><b>${esc(r.value)}</b></td></tr>`;
    }).join("")}</tbody>`;
    const up = list("Trending up"), down = list("Trending down");
    const table = up.length || down.length ? `<section class="ov-card"><h2>${f.form}</h2><p class="card-note">${f.formNote}</p><table class="ov-table"><thead><tr>${f.formHead.map((h) => `<th>${h}</th>`).join("")}</tr></thead>${rows(f.hot, up.slice(0, 5))}${rows(f.cold, down.slice(0, 5))}</table><a class="ov-more" href="${classic("Trending up", up[0]?.link)}">${f.fullList}</a></section>` : "";

    return `<section class="x-stats"><h2 class="x-heading">${f.seasonStats}</h2><div class="x-tiles">${tiles}</div><div class="x-pair">${cards}</div>${table}</section>`;
  } catch (error) {
    console.error("Season stats failed:", error);
    return "";
  }
}
