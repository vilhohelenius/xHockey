// Pre-game preview of an unplayed game. Reads only the two teams' rows (no season-wide scans
// beyond the 32-row team_season_stats used for league ranks).
import { statBars } from "./gamePage.ts";
import type { Dict, Lang } from "./i18n.ts";
import { escapeHtml as esc } from "./layout.ts";
import { buildPreviewTeamStats } from "./mh/boxscore.ts";
import { computeFormGuide } from "./mh/formGuide.ts";
import { TEAM_IDS } from "./mh/teamIds.ts";
import type { GameRow, TeamRosterGoalieRow, TeamRosterSkaterRow, TeamSeasonStatsRow, TeamStatRow } from "./mh/types.ts";

// Missing tables or rows (not synced yet) just hide their block.
async function all<T>(db: D1Database, sql: string, ...binds: unknown[]): Promise<T[]> {
  try {
    return (await db.prepare(sql).bind(...binds).all<T>()).results;
  } catch (error) {
    console.error("Preview lookup failed:", error);
    return [];
  }
}

// Best point scorer and top defenceman (the next one if the scorer is a defenceman).
export function watchPlayers<T extends { position: string }>(skaters: T[]): T[] {
  const best = skaters[0];
  return best ? [best, ...skaters.filter((p) => p.position === "D" && p !== best).slice(0, 1)] : [];
}

type Colors = [string, string];

export async function preview(db: D1Database, game: GameRow, lang: Lang, t: Dict, colors: Colors): Promise<string> {
  const teams = [game.away_abbrev, game.home_abbrev] as const;
  const ids = teams.map((a) => TEAM_IDS[a]);
  const [prob, skaters, goalies, season, recent, xg] = await Promise.all([
    all<{ home_win_prob: number }>(db, "SELECT home_win_prob FROM game_win_prob WHERE game_id = ?", game.game_id),
    all<TeamRosterSkaterRow>(db, "SELECT * FROM team_roster_skaters WHERE team_abbrev IN (?, ?) ORDER BY points DESC, goals DESC, name", ...teams),
    all<TeamRosterGoalieRow>(db, "SELECT * FROM team_roster_goalies WHERE team_abbrev IN (?, ?) ORDER BY games_played DESC, save_pct DESC", ...teams),
    all<TeamSeasonStatsRow>(db, "SELECT * FROM team_season_stats"),
    Promise.all(teams.map((a) => all<GameRow>(db, "SELECT * FROM games WHERE is_finished = 1 AND (away_abbrev = ? OR home_abbrev = ?) ORDER BY date DESC, game_id DESC LIMIT 5", a, a))),
    Promise.all(ids.map((id) => all<{ f: number | null; a: number }>(db, "SELECT SUM(xgf) AS f, SUM(xga) AS a FROM team_game_xg WHERE team_id = ? AND season = (SELECT MAX(season) FROM team_game_xg WHERE team_id = ?)", id, id))),
  ]);
  let html = "";

  if (prob[0]) {
    const home = Math.min(99, Math.max(1, Math.round(prob[0].home_win_prob * 100)));
    html += `<section class="panel"><h2>${t.game.winProb}</h2>${statBars([{ label: t.game.winProb, away_value: `${100 - home}%`, home_value: `${home}%`, away_pct: 100 - home, home_pct: home }], lang, colors)}<p class="note">${t.game.winProbNote}</p></section>`;
  }

  const card = (p: { player_id: number; name: string; headshot: string; team_abbrev: string }, values: [string, string][]) =>
    `<a class="watch" href="https://morning-hockey.pages.dev/pelaajat/${p.player_id}"><img src="${esc(p.headshot)}" alt="" loading="lazy"><b>${esc(p.name)} <small>${esc(p.team_abbrev)}</small></b><span>${values.map(([k, v]) => `<span><small>${k}</small>${esc(v)}</span>`).join("")}</span></a>`;
  const watched = teams.map((a) => watchPlayers(skaters.filter((p) => p.team_abbrev === a)));
  const starters = teams.flatMap((a) => goalies.find((g) => g.team_abbrev === a) ?? []);
  // Same order as the headings: both teams' best scorers, then both defencemen.
  const players = [0, 1].flatMap((i) => watched.flatMap((list) => list[i] ?? []));
  // Season sums for just the shown players, current season only.
  const sums = async (tbl: string, expr: string, ids: number[]) => new Map(!ids.length ? [] : (await all<{ player_id: number; v: number | null }>(db,
    `SELECT player_id, ${expr} AS v FROM ${tbl} WHERE player_id IN (${ids.map(() => "?").join(",")}) AND season = (SELECT MAX(season) FROM team_game_xg) GROUP BY player_id`, ...ids)).map((r) => [r.player_id, r.v]));
  const [xgfPct, gsax] = await Promise.all([
    sums("skater_game_onice_xg", "100 * SUM(xgf) / NULLIF(SUM(xgf) + SUM(xga), 0)", players.map((p) => p.player_id)),
    sums("goalie_game_xg", "SUM(xga) - SUM(goals_against)", starters.map((g) => g.player_id)),
  ]);
  if (players.length) {
    html += `<section class="panel"><h2>${t.game.watch}</h2><div class="watch-grid">${players.map((p) =>
      card(p, [["GP", `${p.games_played}`], ["G", `${p.goals}`], ["A", `${p.assists}`], ["PTS", `${p.points}`], ["+/-", `${p.plus_minus > 0 ? "+" : ""}${p.plus_minus}`], ...(xgfPct.get(p.player_id) != null ? [["xGF%", xgfPct.get(p.player_id)!.toFixed(1)] as [string, string]] : [])])).join("")}</div></section>`;
  }
  if (starters.length) {
    html += `<section class="panel"><h2>${t.game.goalies}</h2><div class="watch-grid">${starters.map((g) =>
      card(g, [["GP", `${g.games_played}`], ["W-L-OT", `${g.wins}-${g.losses}-${g.ot_losses}`], ["GAA", g.goals_against_average.toFixed(2)], ["SV%", g.save_pct.toFixed(3)], ["SO", `${g.shutouts}`], ...(gsax.get(g.player_id) != null ? [["GSAx", gsax.get(g.player_id)!.toFixed(2)] as [string, string]] : [])])).join("")}</div><p class="note">${t.game.goaliesNote}</p></section>`;
  }

  const stats = teams.map((a) => season.find((r) => r.team_abbrev === a));
  const rows: TeamStatRow[] = stats[0] && stats[1] ? buildPreviewTeamStats(stats[0], stats[1], season) : [];
  const [ax, hx] = xg.map((r) => r[0]);
  if (ax?.f != null && hx?.f != null) {
    const pct = [ax, hx].map((r) => (100 * r.f!) / (r.f! + r.a || 1));
    rows.push({ label: "xGF%", away_value: `${pct[0].toFixed(1)}%`, home_value: `${pct[1].toFixed(1)}%`, away_pct: (100 * pct[0]) / (pct[0] + pct[1] || 1), home_pct: (100 * pct[1]) / (pct[0] + pct[1] || 1) });
  }
  const form = teams.map((a, i) => {
    const results = computeFormGuide(recent[i], [a], 5)[0].results;
    return `<span class="form">${results.map((r) => `<i class="form-${r.toLowerCase()}">${r === "OTL" ? t.game.otShort : t.game.result[r]}</i>`).join("") || "–"}</span>`;
  });
  const ranks = (r: TeamStatRow) => (r.away_rank || r.home_rank ? `<div class="stat-row ranks"><span>${r.away_rank ?? "–"}.</span><span></span><span>${r.home_rank ?? "–"}.</span></div>` : "");
  html += `<section class="panel"><h2>${t.game.season}</h2><div class="stat-row heads"><b>${esc(teams[0])}</b><span></span><b>${esc(teams[1])}</b></div>
<div class="form-row">${form[0]}<small>${t.game.lastFive}</small>${form[1]}</div>${rows.map((r) => statBars([r], lang, colors) + ranks(r)).join("")}</section>`;
  return `<div class="game-cols">${html}</div>`;
}
