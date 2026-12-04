// Pre-game preview of an unplayed game, ported from Morning Hockey. Reads only the two teams' rows
// (no season-wide scans beyond the 32-row team_season_stats used for league ranks).
import { img, logoUrl, nationalityFlag, own, playerCell, playerHref, sortTable, statBars, statHeader, type Head } from "./gamePage.ts";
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

// Last season's regular-season points, only for players tied at the top (cached a day at the edge).
async function prevPoints(skaters: TeamRosterSkaterRow[], date: string): Promise<Map<number, number>> {
  const tied = (list: TeamRosterSkaterRow[], anchor?: TeamRosterSkaterRow) => {
    const same = anchor ? list.filter((p) => p.points === anchor.points && p.goals === anchor.goals) : [];
    return same.length > 1 ? same.map((p) => p.player_id) : [];
  };
  const d = skaters.filter((p) => p.position === "D");
  const ids = [...new Set([...tied(skaters, skaters[0]), ...tied(d, d[0]), ...tied(d, d[1])])];
  const year = Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) >= 8 ? 1 : 2);
  return new Map(await Promise.all(ids.map(async (id): Promise<[number, number]> => {
    try {
      const res = await fetch(`https://api-web.nhle.com/v1/player/${id}/landing`, { cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit);
      const data = (await res.json()) as { seasonTotals?: { season: number; leagueAbbrev: string; gameTypeId: number; points?: number }[] };
      return [id, (data.seasonTotals ?? []).filter((s) => s.season === year * 10001 + 1 && s.leagueAbbrev === "NHL" && s.gameTypeId === 2).reduce((n, s) => n + (s.points ?? 0), 0)];
    } catch {
      return [id, 0];
    }
  })));
}

interface WinProb { home_win_prob: number; ability: number; chances: number; goalie: number; context: number }

function winProbSection(p: WinProb, game: GameRow, lang: Lang, t: Dict): string {
  const home = Math.min(99, Math.max(1, Math.round(p.home_win_prob * 100)));
  const keys = ["ability", "chances", "goalie", "context"] as const;
  const top = keys.reduce<(typeof keys)[number]>((a, b) => (Math.abs(p[b]) > Math.abs(p[a]) ? b : a), "ability");
  const factor = Math.abs(p[top]) >= 0.05 ? ` ${t.game.biggest}: ${t.game.factors[top]}.` : "";
  return `<div class="tp-section"><p class="tp-section-title">${t.game.winProb}</p>
<div class="gd-stat-header"><span class="gd-stat-team wp-team">${img(game.away_logo)}${esc(game.away_abbrev)}</span><span class="gd-stat-team wp-team wp-team-home">${esc(game.home_abbrev)}${img(game.home_logo)}</span></div>
${statBars([{ label: t.game.winProb, away_value: `${100 - home} %`, home_value: `${home} %`, away_pct: 100 - home, home_pct: home }], lang, game.away_abbrev, game.home_abbrev)}
<details class="xg-info"><summary>${t.game.howProb}</summary><p>${t.game.probInfo[0]}</p><p>${t.game.probInfo[1]}${factor}</p></details></div>`;
}

const cell = (label: string, value: string, extra = "") => `<div class="stat-card-cell${extra}"><span class="stat-card-label">${label}</span><span class="stat-card-value">${value}</span></div>`;
const statCard = (p: { player_id: number; name: string; headshot: string; team_abbrev: string }, cells: string) =>
  `<a href="${playerHref(p.player_id)}" class="stat-card goalie-card pw-card"><div class="stat-card-header">${img(p.headshot, "stat-card-headshot")}<span class="stat-card-name">${esc(p.name)}</span>${img(logoUrl(p.team_abbrev), "stat-card-team-logo")}</div><div class="stat-card-grid-cells">${cells}</div></a>`;

const toi = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;
const attrs = (values: Record<string, string | number>) => Object.entries(values).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(" ");
const tds = (values: (string | number)[]) => values.map((v) => `<td>${v}</td>`).join("");

function rosters(game: GameRow, skaters: TeamRosterSkaterRow[], goalies: TeamRosterGoalieRow[], gsax: Map<number, number | null>, t: Dict, country: string): string {
  const meta = (p: TeamRosterSkaterRow | TeamRosterGoalieRow, pos?: string) =>
    `#${p.sweater_number} · ${nationalityFlag(p.nationality)}${pos ? ` <span class="pos-tag">${esc(pos)}</span>` : ""}`;
  const section = (side: "away" | "home") => {
    const abbrev = game[`${side}_abbrev`], name = esc(game[`${side}_name`]);
    const mine = skaters.filter((p) => p.team_abbrev === abbrev);
    const showPim = mine.some((p) => p.penalty_minutes !== undefined);
    const rows = mine.map((p, i) => `<tr${own(p.nationality, country)} ${attrs({ rank: i + 1, name: p.name, gp: p.games_played, g: p.goals, a: p.assists, pts: p.points, pm: p.plus_minus, pim: p.penalty_minutes ?? 0, toi: p.avg_toi_seconds })}><td class="col-rank">${i + 1}</td>${
      playerCell(p, meta(p, p.position))}${tds([p.games_played, p.goals, p.assists])}<td class="stat-strong">${p.points}</td>${tds([signed(p.plus_minus), ...(showPim ? [p.penalty_minutes ?? 0] : []), toi(p.avg_toi_seconds)])}</tr>`).join("");
    const keepers = goalies.filter((p) => p.team_abbrev === abbrev);
    const goalieRows = keepers.map((p, i) => {
      const v = gsax.get(p.player_id);
      return `<tr${own(p.nationality, country)} ${attrs({ rank: i + 1, name: p.name, gp: p.games_played, w: p.wins, so: p.shutouts, gaa: p.goals_against_average, svp: p.save_pct, gsax: v ?? -1000 })}><td class="col-rank">${i + 1}</td>${
        playerCell(p, meta(p))}${tds([p.games_played, p.wins, p.shutouts, p.goals_against_average.toFixed(2)])}<td class="stat-strong">${p.save_pct.toFixed(3)}</td>${tds(gsax.size ? [v == null ? "–" : v.toFixed(2)] : [])}</tr>`;
    }).join("");
    const head: Head = [t.game.player, "name"];
    const title = (suffix: string) => `<h2 class="section-title">${img(game[`${side}_logo`], "nav-icon")} ${name} – ${suffix}</h2>`;
    return `<div class="roster-team-section${side === "home" ? " is-hidden" : ""}" data-team="${side}">
<section>${title(t.game.roster)}${sortTable([head, ["GP", "gp"], ["G", "g"], ["A", "a"], ["PTS", "pts"], ["+/-", "pm"], ...(showPim ? [["PIM", "pim"] as Head] : []), ["TOI/GP", "toi"]], rows, true)}</section>
${goalieRows && `<section>${title(t.game.goaliesTitle)}${sortTable([head, ["GP", "gp"], ["W", "w"], ["SO", "so"], ["GAA", "gaa", true], ["SV%", "svp"], ...(gsax.size ? [["GSAx", "gsax"] as Head] : [])], goalieRows, true)}</section>`}</div>`;
  };
  return teamPicker(game) + section("away") + section("home");
}

export const teamPicker = (game: GameRow, both = "") => {
  const button = (team: string, label: string) => `<button type="button" aria-pressed="${team === "away"}" data-team="${team}">${label}</button>`;
  return `<div class="roster-team-picker seg">${button("away", esc(game.away_abbrev))}${button("home", esc(game.home_abbrev))}${both ? button("both", both) : ""}</div>`;
};

export async function preview(db: D1Database, game: GameRow, lang: Lang, t: Dict, country: string): Promise<string> {
  const teams = [game.away_abbrev, game.home_abbrev] as const;
  const ids = teams.map((a) => TEAM_IDS[a]);
  const [prob, roster, goalies, season, recent, xg] = await Promise.all([
    all<WinProb>(db, "SELECT home_win_prob, ability, chances, goalie, context FROM game_win_prob WHERE game_id = ?", game.game_id),
    all<TeamRosterSkaterRow>(db, "SELECT * FROM team_roster_skaters WHERE team_abbrev IN (?, ?) ORDER BY points DESC, goals DESC, name", ...teams),
    all<TeamRosterGoalieRow>(db, "SELECT * FROM team_roster_goalies WHERE team_abbrev IN (?, ?) ORDER BY save_pct DESC", ...teams),
    all<TeamSeasonStatsRow>(db, "SELECT * FROM team_season_stats"),
    Promise.all(teams.map((a) => all<GameRow>(db, "SELECT * FROM games WHERE is_finished = 1 AND (away_abbrev = ? OR home_abbrev = ?) ORDER BY date DESC, game_id DESC LIMIT 5", a, a))),
    Promise.all(ids.map((id) => all<{ f: number | null; a: number }>(db, "SELECT SUM(xgf) AS f, SUM(xga) AS a FROM team_game_xg WHERE team_id = ? AND season = (SELECT MAX(season) FROM team_game_xg WHERE team_id = ?)", id, id))),
  ]);
  const prev = await prevPoints(roster, game.date);
  const skaters = [...roster].sort((a, b) => b.points - a.points || b.goals - a.goals || (prev.get(b.player_id) ?? 0) - (prev.get(a.player_id) ?? 0));
  const [away, home] = teams.map((a) => watchPlayers(skaters.filter((p) => p.team_abbrev === a)));
  // Presumed starter: most games played, ties by save percentage (query order).
  const starters = teams.flatMap((a) => goalies.filter((g) => g.team_abbrev === a).sort((x, y) => y.games_played - x.games_played).slice(0, 1));
  // Season sums for just the shown players, current season only.
  const sums = async (tbl: string, expr: string, players: number[]) => new Map(!players.length ? [] : (await all<{ player_id: number; v: number | null }>(db,
    `SELECT player_id, ${expr} AS v FROM ${tbl} WHERE player_id IN (${players.map(() => "?").join(",")}) AND season = (SELECT MAX(season) FROM team_game_xg) GROUP BY player_id`, ...players)).map((r) => [r.player_id, r.v]));
  const [xgfPct, gsax] = await Promise.all([
    sums("skater_game_onice_xg", "100 * SUM(xgf) / NULLIF(SUM(xgf) + SUM(xga), 0)", [...away, ...home].map((p) => p.player_id)),
    sums("goalie_game_xg", "SUM(xga) - SUM(goals_against)", goalies.map((g) => g.player_id)),
  ]);

  let sections = prob[0] ? winProbSection(prob[0], game, lang, t) : "";
  const section = (title: string, inner: string) => `<div class="tp-section"><p class="tp-section-title">${title}</p>${inner}</div>`;
  const header = statHeader(game.away_abbrev, game.home_abbrev);
  const watch = (p?: TeamRosterSkaterRow) => {
    if (!p) return `<div class="stat-card pw-card pw-card-empty">–</div>`;
    const pct = xgfPct.get(p.player_id);
    return statCard(p, cell("GP", `${p.games_played}`) + cell("G", `${p.goals}`) + cell("A", `${p.assists}`) + cell("PTS", `${p.points}`, " stat-card-highlight") + cell("+/-", signed(p.plus_minus)) + (pct == null ? "" : cell("xGF%", `${pct.toFixed(1)}%`)));
  };
  if (away.length || home.length) {
    sections += section(t.game.watch, `${header}<div class="pw-grid"><p class="pw-grid-label">${t.game.bestScorer}</p>${watch(away[0])}${watch(home[0])}<p class="pw-grid-label">${t.game.bestD}</p>${watch(away[1])}${watch(home[1])}</div>`);
  }
  if (starters.length) {
    sections += section(t.game.goalies, `<div class="pw-grid">${starters.map((g) => {
      const v = gsax.get(g.player_id);
      return statCard(g, cell("GP", `${g.games_played}`) + cell("W-L-OTL", `${g.wins}-${g.losses}-${g.ot_losses}`, " pw-cell-sm") + cell("GAA", g.goals_against_average.toFixed(2)) + cell("SV%", g.save_pct.toFixed(3), " stat-card-highlight") + cell("SO", `${g.shutouts}`) + (v == null ? "" : cell("GSAx", `${v > 0 ? "+" : ""}${v.toFixed(1)}`)));
    }).join("")}</div><p class="page-footnote">${t.game.goaliesNote}</p>`);
  }
  const stats = teams.map((a) => season.find((r) => r.team_abbrev === a));
  const rows: TeamStatRow[] = stats[0] && stats[1] ? buildPreviewTeamStats(stats[0], stats[1], season) : [];
  const [ax, hx] = xg.map((r) => r[0]);
  if (ax?.f != null && hx?.f != null) {
    const pct = [ax, hx].map((r) => (100 * r.f!) / (r.f! + r.a || 1));
    rows.push({ label: "xGF%", away_value: `${pct[0].toFixed(1)}%`, home_value: `${pct[1].toFixed(1)}%`, away_pct: (100 * pct[0]) / (pct[0] + pct[1] || 1), home_pct: (100 * pct[1]) / (pct[0] + pct[1] || 1) });
  }
  const chips = teams.map((a, i) => {
    const results = computeFormGuide(recent[i], [a], 5)[0].results;
    return `<span class="form-chips${i ? " form-chips-end" : ""}">${results.map((r) => `<span class="form-chip result-${r.toLowerCase()}">${r === "OTL" ? t.game.otShort : t.game.result[r]}</span>`).join("") || "–"}</span>`;
  });
  sections += section(t.game.teamSeason, `${header}<div class="gd-stat-row gd-form-row">${chips[0]}<span class="gd-stat-label">${t.game.lastFive}</span>${chips[1]}</div>${statBars(rows, lang, ...teams)}`);
  return `<section class="team-detail"><div class="team-detail-body">${sections}</div></section>${roster.length ? rosters(game, skaters, goalies, gsax, t, country) : ""}`;
}
