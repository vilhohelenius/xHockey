// Game page, ported from Morning Hockey: matchup card, timeline, team stats, shot map, xG flow and
// player stats (basic / on-ice xG / Game Score switch client-side). Unplayed games show a preview.
import { getSession, type Env } from "../_shared/auth.ts";
import { readCountry } from "../_shared/country.ts";
import { dayLabel, localDate, timeLabel } from "../_shared/dates.ts";
import { detailBody, pickStar, starOfGame, xgOf } from "../_shared/gameBody.ts";
import { gameScoreTable, onIceTable, shotMap, xgFlow, xgShare, type OnIce, type Shot } from "../_shared/gameCharts.ts";
import { img, playerTables, statBars, statHeader, timeline } from "../_shared/gamePage.ts";
import { dicts } from "../_shared/i18n.ts";
import { escapeHtml as esc, render } from "../_shared/layout.ts";
import { buildTimeline, PENALTY_REASONS_FI } from "../_shared/mh/boxscore.ts";
import { getBoxScore } from "../_shared/mh/boxScoreCache.ts";
import { isGameLive } from "../_shared/mh/dayGames.ts";
import type { GameScoreCounts } from "../_shared/mh/gameScore.ts";
import { liveGameXg } from "../_shared/xg/live.ts";
import { chartColors, jerseyColors } from "../_shared/mh/teamColors.ts";
import { TEAM_IDS } from "../_shared/mh/teamIds.ts";
import type { GameRow, TeamStatRow } from "../_shared/mh/types.ts";
import { readPrefs, readTz, spoilerOn } from "../_shared/prefs.ts";
import { preview, teamPicker } from "../_shared/preview.ts";
import { liveHtml } from "../_shared/scores.ts";
import { highlightLinks } from "../_shared/youtube.ts";

type Row = { player_id: number; v: number };

// Seconds played in the current period of a running game.
const elapsedSec = (live: { timeElapsed?: string; timeRemaining: string }) => {
  const [m, sec] = (live.timeElapsed ?? "").split(":").map(Number);
  if (live.timeElapsed) return m * 60 + sec;
  const [rm, rs] = live.timeRemaining.split(":").map(Number);
  return 1200 - (rm * 60 + rs);
};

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
  const country = readCountry(request);
  const id = Number(params.id);
  const game = Number.isInteger(id) ? await db.prepare("SELECT * FROM games WHERE game_id = ?").bind(id).first<GameRow>() : null;
  const path = `/games/${params.id}`;
  if (!game) return render(request, { path, title: t.notFound, status: 404, content: `<h1>${t.notFound}</h1>`, prefs });

  const live = !game.is_finished && isGameLive(game);
  const started = !!game.is_finished || live;
  // Spoiler shield: no score or report until asked for.
  // A game already marked seen on the front page (or revealed here before) stays open for a signed-in user.
  const shown = new URL(request.url).searchParams.get("show") === "1";
  let hidden = started && spoilerOn(request) && !shown;
  if (started && spoilerOn(request)) {
    const user = (await getSession(request, env))?.username;
    if (user) {
      if (shown) await db.prepare("INSERT OR IGNORE INTO spoiler_seen (username, game_id) VALUES (?, ?)").bind(user, id).run().catch(() => null);
      else if (await db.prepare("SELECT 1 FROM spoiler_seen WHERE username = ? AND game_id = ?").bind(user, id).first().catch(() => null)) hidden = false;
    }
  }
  const { box, fetchError } = started && !hidden ? await getBoxScore(db, game) : { box: null, fetchError: false };
  const links = game.is_finished ? await highlightLinks(db, [game]) : new Map<number, string>();
  const [ca, ch] = jerseyColors(game.away_abbrev, game.home_abbrev);

  let body = "";
  if (hidden) {
    body = `<p class="empty-note"><a class="btn" href="${path}?show=1">${t.game.showScore}</a></p>`;
  } else if (!started) {
    body = await preview(db, env.XH, game, prefs.lang, t, country);
  } else if (!box || fetchError) {
    body = `<p class="empty-note">${t.game.unavailable}</p>`;
  } else {
    let [teamXg, ixg, gsax, onIceRows, shotRows, scoreRows] = await Promise.all([
      rows<{ team_id: number; xgf: number }>(db, "SELECT team_id, xgf FROM team_game_xg WHERE game_id = ?", id),
      rows<Row>(db, "SELECT player_id, xg AS v FROM skater_game_xg WHERE game_id = ?", id),
      rows<Row>(db, "SELECT player_id, xga - goals_against AS v FROM goalie_game_xg WHERE game_id = ?", id),
      rows<OnIce>(db, "SELECT player_id, toi_sec, toi_5v5_sec, xgf, xga, xgf_5v5, xga_5v5 FROM skater_game_onice_xg WHERE game_id = ?", id),
      rows<{ data: string }>(db, "SELECT data FROM game_shot_maps WHERE game_id = ?", id),
      rows<{ data: string }>(db, "SELECT data FROM game_score_stats WHERE game_id = ?", id),
    ]);
    // Until the analytics sync has stored the game (always, while it is being played) the numbers come from the NHL feeds directly.
    let fresh: Awaited<ReturnType<typeof liveGameXg>> = null;
    if (!shotRows[0]) {
      fresh = await liveGameXg(id);
      if (fresh) { teamXg = fresh.teamXg; ixg = fresh.skaterXg; gsax = fresh.goalieGsax; onIceRows = fresh.onice as unknown as OnIce[]; }
    }
    const { totals, row: xgRow } = xgOf(game, teamXg);
    const map = (list: Row[]) => new Map(list.map((r) => [r.player_id, r.v]));
    const shots: Shot[] = shotRows[0] ? JSON.parse(shotRows[0].data) : fresh?.shots ?? [];
    const counts: Record<string, GameScoreCounts> | null = scoreRows[0] ? JSON.parse(scoreRows[0].data) : fresh?.counts ?? null;
    const onice = new Map(onIceRows.map((r) => [r.player_id, r]));
    const sideOf = (s: "away" | "home", color: string) => ({ abbrev: game[`${s}_abbrev`], color, logo: game[`${s}_logo`], skaters: box[`${s}Skaters`] });
    const [cca, cch] = chartColors(game.away_abbrev, game.home_abbrev);
    const away = sideOf("away", cca), home = sideOf("home", cch);
    const homeId = TEAM_IDS[game.home_abbrev];

    // "Both" merges the two rosters into one table, with the team logo beside each name.
    type Team = "away" | "home" | "both";
    const skatersOf = (s: Team) => (s === "both" ? [...box.awaySkaters, ...box.homeSkaters] : box[`${s}Skaters`]);
    const goaliesOf = (s: Team) => (s === "both" ? [...box.awayGoalies, ...box.homeGoalies] : box[`${s}Goalies`]);
    const awayIds = new Set([...box.awaySkaters, ...box.awayGoalies].map((p) => p.player_id));
    const markOf = (s: Team) => (s === "both" ? (p: { player_id: number }) => ` ${img(awayIds.has(p.player_id) ? game.away_logo : game.home_logo, "table-team-logo")}` : undefined);
    const views = [
      { key: "own", label: t.game.statsView, html: (s: Team) => playerTables(skatersOf(s), goaliesOf(s), map(ixg), map(gsax), t, country, markOf(s)) },
      ...(onice.size ? [{ key: "onice", label: t.game.onIce, html: (s: Team) => onIceTable(skatersOf(s), onice, t, markOf(s)) }] : []),
      ...(counts ? [{ key: "gs", label: "Game Score", html: (s: Team) => gameScoreTable(skatersOf(s), counts, t, markOf(s)) }] : []),
    ];
    const picker = views.length > 1
      ? `<div class="player-view-picker seg">${views.map((v, i) => `<button type="button" aria-pressed="${!i}" data-pview="${v.key}">${v.label}</button>`).join("")}</div>`
      : "";
    const players = (["away", "home", "both"] as const).map((s) => `<div class="roster-team-section${s === "away" ? "" : " is-hidden"}" data-team="${s}"><section>
<h3 class="section-title">${s === "both" ? `${img(game.away_logo, "nav-icon")}${esc(game.away_abbrev)} – ${esc(game.home_abbrev)}${img(game.home_logo, "nav-icon")}` : `${img(game[`${s}_logo`], "nav-icon")}${esc(game[`${s}_name`])}`}</h3>
${views.map((v, i) => `<div class="player-view-section${i ? " is-hidden" : ""}" data-pview="${v.key}">${v.html(s)}</div>`).join("")}</section></div>`).join("");

    body = `<section class="team-detail game-report">${detailBody(game, box, xgRow, prefs.lang, t, country, starOfGame(game, box, t, counts, map(gsax), onice.get(pickStar(box, counts, map(gsax))?.id ?? 0)))}</section>
${shots.length ? `<div class="game-duo">${shotMap(shots, homeId, away, home, t)}${xgFlow(shots, homeId, away, home, totals, box.goals, t, game.is_finished || !box.live ? undefined : Math.max(Math.max(0, ...shots.map((x) => x[5])), (Math.min(box.live.periodNumber, 4) - 1) * 1200 + (box.live.inIntermission ? 1200 : elapsedSec(box.live))))}</div>` : ""}
<h2 class="section-title">${t.game.players}</h2>
${teamPicker(game, t.game.both)}${picker}${players}
${onice.size ? xgShare(away, home, onice, t) : ""}`;
  }

  const note = !hidden && game.is_finished && game.final_type !== "REG" ? (game.final_type === "OT" ? t.scores.ot : t.scores.so) : "";
  const score = hidden ? "?–?" : started
    ? `<span>${game.away_score}</span><span class="dash">–</span><span>${game.home_score}</span>`
    : `<span class="score-time">${timeLabel(game.start_time_utc, prefs.lang, readTz(request))}</span>`;
  const team = (s: "away" | "home") => {
    const logo = img(game[`${s}_logo`], "logo"), name = `<span class="abbrev">${esc(game[`${s}_abbrev`])}</span>`;
    // Team pages are not built yet; link to Morning Hockey's.
    return `<a class="team ${s}" href="/team/${esc(game[`${s}_abbrev`])}">${s === "away" ? logo + name : name + logo}</a>`;
  };
  const youtube = hidden ? undefined : links.get(id);
  const content = `<link rel="stylesheet" href="/static/mh.css"><link rel="stylesheet" href="/static/cards.css"><div class="mh" id="game"${live && !hidden ? " data-live" : ""}>
<div class="game-head"><a class="back-link" href="/">← ${t.game.back}</a><span>${esc(dayLabel(localDate(game.start_time_utc, readTz(request)), prefs.lang))}</span></div>
<section class="game-card jersey-card" style="--ca:${ca};--ch:${ch}">
<div class="score-row${note ? " has-note" : ""}"><span class="jc-half jc-away" data-abbr="${esc(game.away_abbrev)}" aria-hidden="true"></span><span class="jc-half jc-home" data-abbr="${esc(game.home_abbrev)}" aria-hidden="true"></span>${team("away")}<div class="score">${score}</div>${team("home")}${note ? `<span class="score-note">${note}</span>` : ""}</div>
${hidden ? "" : game.is_finished ? `<p class="mt-final-label">${t.game.final}</p>` : live ? `<p class="live-tag"><span class="live-dot"></span>${liveHtml(box?.live ?? null, t.scores)}</p>` : ""}
${youtube ? `<a class="game-card-youtube" href="${esc(youtube)}" target="_blank" rel="noopener">▶ ${t.game.highlights}</a>` : ""}
</section>
${body}</div><script src="/static/game.js" defer></script><script src="/static/roster.js" defer></script>`;
  return render(request, { path: "/games", prefs, title: `${game.away_abbrev} – ${game.home_abbrev}`, content });
};
