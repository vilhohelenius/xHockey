// Front page: one day's games, country players of the latest round, next game day.
// With the spoiler shield on, only the latest round is shown, scores hidden until marked seen.
import { getSession, type Env } from "./auth.ts";
import { countryTitle, readCountry } from "./country.ts";
import { addDays, dayLabel, helsinkiToday } from "./dates.ts";
import { escapeHtml, render } from "./layout.ts";
import { getBoxScore, loadBoxScoreRows, missingBoxRetryScript } from "./mh/boxScoreCache.ts";
import { clampDayOffset, isGameLive, latestRound, loadRoundCandidates, MAX_DAY_OFFSET, MIN_DAY_OFFSET, roundKey, selectDayGames } from "./mh/dayGames.ts";
import type { GameRow } from "./mh/types.ts";
import { readCookie, readPrefs, spoilerOn } from "./prefs.ts";
import { playerOfTheDay, seasonStats } from "./frontStats.ts";
import { countryBox, countryPlayers, countrySection, gameCard, nextRoundSection, type GameData } from "./scores.ts";
import { highlightLinks } from "./youtube.ts";
import { dicts } from "./i18n.ts";

// Box scores (cached in D1, shared with Morning Hockey) and goalie GSAx for many games, one query per table.
export async function loadGames(db: D1Database, games: GameRow[]): Promise<{ data: GameData[]; missing: number }> {
  const started = games.filter((g) => g.is_finished || isGameLive(g));
  const ids = started.map((g) => g.game_id);
  const rows = await loadBoxScoreRows(db, ids);
  const gsax = new Map<number, Map<number, number>>();
  if (ids.length) {
    try {
      const { results } = await db
        .prepare(`SELECT game_id, player_id, xga - goals_against AS v FROM goalie_game_xg WHERE game_id IN (${ids.map(() => "?").join(",")})`)
        .bind(...ids)
        .all<{ game_id: number; player_id: number; v: number }>();
      for (const r of results) gsax.set(r.game_id, (gsax.get(r.game_id) ?? new Map()).set(r.player_id, r.v));
    } catch (error) {
      console.error("Goalie GSAx lookup failed:", error);
    }
  }
  let missing = 0;
  const data: GameData[] = [];
  // One at a time: a burst of parallel fetches gets the NHL API to answer 429.
  for (const game of games) {
    if (!started.includes(game)) {
      data.push({ game, box: null });
      continue;
    }
    const { box, fetchError } = await getBoxScore(db, game, rows);
    if (fetchError || !box) missing++;
    data.push({ game, box, gsax: gsax.get(game.game_id) });
  }
  return { data, missing };
}

export const frontPage: PagesFunction<Env> = async ({ request, env }) => {
  const db = env.MH;
  const url = new URL(request.url);
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const s = t.scores;
  const country = readCountry(request);
  const title = countryTitle(country, prefs.lang);
  const word = `<h1 class="word" aria-label="xHockey"><span><b>x</b>HOCKEY</span></h1>`;
  // Score rows only, under the top bar (wide screens).
  // The next game day follows, after its date.
  const strip = (games: GameRow[], hidden = false) => {
    const cell = (game: GameRow, hide = false) => gameCard({ game, box: null }, prefs.lang, t, country, hide, true);
    const later = nextGames.filter((g) => !games.some((x) => x.game_id === g.game_id));
    const html = games.map((g) => cell(g, hidden)).join("") + (later.length ? `<span class="strip-day">${escapeHtml(dayLabel(later[0].date, prefs.lang))}</span>${later.map((g) => cell(g)).join("")}` : "");
    return html && `<div class="strip">${html}</div>`;
  };
  const script = `<link rel="stylesheet" href="/static/mh.css"><link rel="stylesheet" href="/static/xh.css"><script src="/static/front.js" defer></script><script src="/static/card.js" defer></script>`;
  const page = (content: string, before: string) => render(request, { path: "/", title: t.nav.scores, content: word + content + script, before, prefs });

  const today = helsinkiToday();
  const next = await db.prepare("SELECT date FROM games WHERE is_finished = 0 AND date > ? ORDER BY date LIMIT 1").bind(today).first<{ date: string }>();
  const nextGames = next ? (await db.prepare("SELECT * FROM games WHERE date = ? ORDER BY start_time_utc").bind(next.date).all<GameRow>()).results : [];
  const panelLabels = `data-full="${s.fullStats}" data-close="${s.close}"`;
  const refresh = `<button type="button" class="arrow refresh" aria-label="${s.refresh}" title="${s.refresh}"><svg aria-hidden="true"><use href="/static/icons.svg#i-refresh"></use></svg></button>`;

  if (spoilerOn(request) && url.searchParams.get("spoiler") !== "off") {
    const candidates = await loadRoundCandidates(db);
    // games.is_finished lags the real state; getBoxScore heals it, so refresh running games first.
    for (const g of candidates.filter((g) => !g.is_finished && isGameLive(g))) await getBoxScore(db, g);
    const round = latestRound(candidates);
    const key = roundKey(round);
    // The bypass cookie holds the key of a round already revealed in full.
    if (key && decodeURIComponent(readCookie(request, "spoiler_seen") ?? "") !== key) {
      const { data, missing } = await loadGames(db, round);
      const links = await highlightLinks(db, round.filter((g) => g.is_finished));
      for (const d of data) d.youtube = links.get(d.game.game_id);
      return page(`<div id="spoiler" data-round="${escapeHtml(key)}" ${panelLabels}>
<div class="day-nav"><h2>${s.latestResults}<small>${escapeHtml(dayLabel(round[0].date, prefs.lang))} · ${s.games(round.length)}</small></h2>${refresh}</div>
<p class="bulk"><button type="button" class="btn" id="check-all">${s.checkAll}</button></p>
<div class="game-list">${data.map((d) => gameCard(d, prefs.lang, t, country, true)).join("")}</div>
<p class="bulk"><a class="btn" href="/?spoiler=off">${s.exitSpoiler}</a></p>
<dialog id="leave"><p>${s.exitConfirm}</p><form method="dialog"><button class="btn" value="stay">${s.stay}</button> <button class="btn" value="leave">${s.leave}</button></form></dialog>
</div>${missingBoxRetryScript(missing)}`, strip(round, true));
    }
  }

  const offset = clampDayOffset(url.searchParams.get("day"));
  const date = addDays(today, offset);
  // Today also carries over games still running from yesterday.
  const { results } = await db
    .prepare("SELECT * FROM games WHERE date = ? OR (date = ? AND is_finished = 0) ORDER BY start_time_utc")
    .bind(date, addDays(date, -1))
    .all<GameRow>();
  const day = await loadGames(db, selectDayGames(results, date, offset === 0));

  // After the day's games, so freshly fetched box scores are already cached.
  const round = await loadGames(db, latestRound(await loadRoundCandidates(db)));
  const running = round.data.filter((d) => !d.game.is_finished);
  const nobodyYet = round.data.every((d) => !countryPlayers(d, country).skaters.length && !countryPlayers(d, country).goalies.length);

  // Next game of each favorite team.
  const user = (await getSession(request, env))?.username;
  const favNext = user
    ? (await db.prepare(
        `SELECT g.* FROM favorite_teams f JOIN games g ON g.game_id =
           (SELECT game_id FROM games WHERE is_finished = 0 AND date >= ? AND (away_abbrev = f.team_abbrev OR home_abbrev = f.team_abbrev) ORDER BY start_time_utc LIMIT 1)
         WHERE f.username = ? GROUP BY g.game_id ORDER BY g.start_time_utc`,
      ).bind(today, user).all<GameRow>()).results
    : [];

  const live = day.data.filter((d) => offset === 0 && !d.game.is_finished && isGameLive(d.game));
  const rest = day.data.filter((d) => !live.includes(d));
  const list = (games: GameData[]) => (games.length ? `<div class="game-list">${games.map((d) => gameCard(d, prefs.lang, t, country)).join("")}</div>` : "");
  const arrow = (to: number, label: string, sign: string) =>
    to < MIN_DAY_OFFSET || to > MAX_DAY_OFFSET ? `<span class="arrow" aria-hidden="true">${sign}</span>` : `<a class="arrow" href="/?day=${to}${url.searchParams.get("spoiler") === "off" ? "&spoiler=off" : ""}" aria-label="${label}">${sign}</a>`;
  const heading = offset === 0 ? s.today : offset === 1 ? s.tomorrow : offset === -1 ? s.yesterday : dayLabel(date, prefs.lang);
  const sub = Math.abs(offset) <= 1 ? `${dayLabel(date, prefs.lang)} · ${s.games(day.data.length)}` : s.games(day.data.length);

  let stripGames = day.data.map((d) => d.game);
  if (!stripGames.length) stripGames = (await db.prepare("SELECT * FROM games WHERE date = ? ORDER BY start_time_utc").bind(addDays(today, -1)).all<GameRow>()).results;
  // The spoiler shield's "show normal page" keeps scores here too.
  const [potd, stats] = await Promise.all([playerOfTheDay(env.XH, db, round.data, t), seasonStats(env.XH, db, t)]);

  return page(`<div class="day-nav">${arrow(offset - 1, s.prevDay, "‹")}<h2>${escapeHtml(heading)}<small>${escapeHtml(sub)}</small></h2>${arrow(offset + 1, s.nextDay, "›")}${refresh}</div>
<div id="day" ${panelLabels} data-live="${day.data.some((d) => !d.game.is_finished && isGameLive(d.game)) ? 1 : 0}">
${day.data.length ? "" : `<p class="empty">${s.none}</p>`}
${live.length ? `<h3 class="live-title">${s.live}</h3>${list(live)}` : ""}${list(rest)}
</div>
<div class="below">
<div class="left">${nobodyYet && running.length ? countryBox(title, `<p class="empty">${s.countryPlaying} ${escapeHtml(running.flatMap((d) => [...(d.box?.awaySkaters ?? []), ...(d.box?.homeSkaters ?? [])]).filter((p) => p.nationality === country).map((p) => p.name).join(", ") || "–")}</p>`) : countrySection(round.data, t, country, title)}${potd}</div>
${stats}
${nextRoundSection(nextGames, s.nextRound, prefs.lang)}
${nextRoundSection(favNext, t.favorites.title, prefs.lang, true)}
</div>${missingBoxRetryScript(day.missing + round.missing)}`, strip(stripGames));
};
