// Game page: score card, timeline, team stats, player stats and xG charts. One team's players per view (?team=home).
// Unplayed games show a preview instead.
import type { Env } from "../_shared/auth.ts";
import { dayLabel } from "../_shared/dates.ts";
import { gameScoreTable, onIceTable, shotMap, xgFlow, xgShare, type OnIce, type Shot } from "../_shared/gameCharts.ts";
import { playerTables, statBars, timeline } from "../_shared/gamePage.ts";
import { dicts } from "../_shared/i18n.ts";
import { escapeHtml, render, segmented } from "../_shared/layout.ts";
import { buildTimeline, PENALTY_REASONS_FI } from "../_shared/mh/boxscore.ts";
import { getBoxScore } from "../_shared/mh/boxScoreCache.ts";
import { isGameLive } from "../_shared/mh/dayGames.ts";
import { jerseyColors } from "../_shared/mh/teamColors.ts";
import { TEAM_IDS } from "../_shared/mh/teamIds.ts";
import type { GameRow, TeamStatRow } from "../_shared/mh/types.ts";
import { readPrefs } from "../_shared/prefs.ts";
import type { GameScoreCounts } from "../_shared/mh/gameScore.ts";
import { preview } from "../_shared/preview.ts";
import { readCountry } from "../_shared/country.ts";
import { gameCard } from "../_shared/scores.ts";
import { highlightLinks } from "../_shared/youtube.ts";

type Row = { player_id: number; v: number };

// xG tables are written by the analytics sync; a missing table or row just hides the numbers.
async function rows<T>(db: D1Database, sql: string, gameId: number): Promise<T[]> {
  try {
    return (await db.prepare(sql).bind(gameId).all<T>()).results;
  } catch (error) {
    console.error("xG lookup failed:", error);
    return [];
  }
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const db = env.MH;
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const id = Number(params.id);
  const game = Number.isInteger(id) ? await db.prepare("SELECT * FROM games WHERE game_id = ?").bind(id).first<GameRow>() : null;
  const path = `/games/${params.id}`;
  if (!game) return render(request, { path, title: t.notFound, status: 404, content: `<h1>${t.notFound}</h1>`, prefs });

  const started = !!game.is_finished || isGameLive(game);
  const { box, fetchError } = started ? await getBoxScore(db, game) : { box: null, fetchError: false };
  const links = game.is_finished ? await highlightLinks(db, [game]) : new Map<number, string>();
  const colors = jerseyColors(game.away_abbrev, game.home_abbrev);

  let body = "";
  if (!started) {
    body = await preview(db, game, prefs.lang, t, colors);
  } else if (!box || fetchError) {
    body = `<p class="empty">${t.game.unavailable}</p>`;
  } else {
    const [teamXg, ixg, gsax, onIceRows, shotRows, scoreRows] = await Promise.all([
      rows<{ team_id: number; xgf: number }>(db, "SELECT team_id, xgf FROM team_game_xg WHERE game_id = ?", id),
      rows<Row>(db, "SELECT player_id, xg AS v FROM skater_game_xg WHERE game_id = ?", id),
      rows<Row>(db, "SELECT player_id, xga - goals_against AS v FROM goalie_game_xg WHERE game_id = ?", id),
      rows<OnIce>(db, "SELECT player_id, toi_sec, toi_5v5_sec, xgf, xga, xgf_5v5, xga_5v5 FROM skater_game_onice_xg WHERE game_id = ?", id),
      rows<{ data: string }>(db, "SELECT data FROM game_shot_maps WHERE game_id = ?", id),
      rows<{ data: string }>(db, "SELECT data FROM game_score_stats WHERE game_id = ?", id),
    ]);
    const away = teamXg.find((r) => r.team_id === TEAM_IDS[game.away_abbrev])?.xgf;
    const home = teamXg.find((r) => r.team_id === TEAM_IDS[game.home_abbrev])?.xgf;
    const xgRow: TeamStatRow[] = away === undefined || home === undefined || away + home <= 0 ? [] :
      [{ label: "xG", away_value: away.toFixed(2), home_value: home.toFixed(2), away_pct: (100 * away) / (away + home), home_pct: (100 * home) / (away + home) }];
    const side = new URL(request.url).searchParams.get("team") === "home" ? "home" : "away";
    const map = (list: Row[]) => new Map(list.map((r) => [r.player_id, r.v]));
    const periods = buildTimeline(box.goals, box.penalties, game.away_abbrev, box.shootout, box.goalieChanges);
    const teams = segmented(t.game.team, (["away", "home"] as const).map((s) => ({ label: game[`${s}_abbrev`], on: s === side, href: `${path}?team=${s}#players` })));
    const shots: Shot[] = shotRows[0] ? JSON.parse(shotRows[0].data) : [];
    const counts: Record<string, GameScoreCounts> | null = scoreRows[0] ? JSON.parse(scoreRows[0].data) : null;
    const onice = new Map(onIceRows.map((r) => [r.player_id, r]));
    const sideOf = (s: "away" | "home", color: string) => ({ abbrev: game[`${s}_abbrev`], color, logo: game[`${s}_logo`], skaters: box[`${s}Skaters`] });
    const a = sideOf("away", colors[0]), h = sideOf("home", colors[1]);
    const homeId = TEAM_IDS[game.home_abbrev];
    const totals: [number, number] | null = xgRow.length ? [away!, home!] : null;
    const charts = (shots.length ? shotMap(shots, homeId, a, h, t) + xgFlow(shots, homeId, a, h, totals, t) : "") + (onice.size ? xgShare(a, h, onice, t) : "");
    body = `<div class="game-cols">
<section class="panel"><h2>${t.game.timeline}</h2>${timeline(periods, game.away_abbrev, prefs.lang, t, PENALTY_REASONS_FI).replaceAll(readCountry(request) === "FIN" ? "\0" : ' <span class="flag-dot"></span>', "")}</section>
<section class="panel"><h2>${t.game.teamStats}</h2><div class="stat-row heads"><b>${escapeHtml(game.away_abbrev)}</b><span></span><b>${escapeHtml(game.home_abbrev)}</b></div>${statBars([...box.teamStats, ...xgRow], prefs.lang, colors)}</section>
</div>
<section class="panel" id="players"><h2>${t.game.players}</h2>${teams}${playerTables(box[`${side}Skaters`], box[`${side}Goalies`], map(ixg), map(gsax), t, readCountry(request))}${onIceTable(box[`${side}Skaters`], onice, t)}${gameScoreTable(box[`${side}Skaters`], counts, t)}</section>
${charts && `<div class="game-cols">${charts}</div>`}<script src="/static/charts.js" defer></script>`;
  }

  // The front page card, without its link or country lines.
  const card = gameCard({ game, box: box && { ...box, awaySkaters: [], homeSkaters: [], awayGoalies: [], homeGoalies: [] } }, prefs.lang, t, readCountry(request))
    .replace(/^<a class="game-card"([^>]*?) href="[^"]*">/, '<div class="game-card"$1>').replace(/<\/a>$/, "</div>");
  const youtube = links.get(id);
  const live = game.is_finished ? "" : isGameLive(game) ? ' data-live="1"' : "";
  return render(request, {
    path: "/", prefs,
    title: `${game.away_abbrev} – ${game.home_abbrev}`,
    content: `<div id="day"${live} class="game-head"><a href="/">← ${t.game.back}</a>
<p class="empty">${escapeHtml(dayLabel(game.date, prefs.lang))}${game.is_finished ? ` · ${t.game.final}` : ""}</p>${card}
${youtube ? `<p class="bulk"><a class="btn" href="${escapeHtml(youtube)}" target="_blank" rel="noopener">▶ ${t.game.highlights}</a></p>` : ""}</div>
${body}<script src="/static/front.js" defer></script>`,
  });
};
