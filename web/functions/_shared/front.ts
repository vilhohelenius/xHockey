// Front page: one day's games, country players of the latest round, next game day.
// With the spoiler shield on, only the latest round is shown, scores hidden until marked seen.
import { getSession, type Env } from "./auth.ts";
import { countryTitle, readCountry } from "./country.ts";
import { addDays, dayBounds, dayLabel, localDate, todayIn } from "./dates.ts";
import { escapeHtml, render } from "./layout.ts";
import { getBoxScore, loadBoxScoreRows, missingBoxRetryScript, missingMarker } from "./mh/boxScoreCache.ts";
import { clusters, isGameLive, latestRound, loadRoundCandidates, MAX_DAY_OFFSET, MIN_DAY_OFFSET, roundDone, roundKey, selectDayGames } from "./mh/dayGames.ts";
import type { GameScoreCounts } from "./mh/gameScore.ts";
import type { GameRow } from "./mh/types.ts";
import { dayOffset } from "./dayOffset.ts";
import { readCookie, readPrefs, readTz, spoilerOn } from "./prefs.ts";
import { cachedXg, liveGameXg } from "./xg/live.ts";
import { detailBody, pickStar, starOfGame, xgOf } from "./gameBody.ts";
import { favoriteCards } from "./favoriteCards.ts";
import { gameCounts, playerOfTheDay, seasonStats } from "./frontStats.ts";
import { countryBox, countryPlayers, countrySection, gameCard, nextRoundSection, scoreStrips, type GameData } from "./scores.ts";
import { bestOfPeriods } from "./periodTop.ts";
import { highlightLinks } from "./youtube.ts";
import { dicts } from "./i18n.ts";

// Box scores (cached in D1, shared with Morning Hockey) and goalie GSAx for many games, one query per table.
export async function loadGames(db: D1Database, games: GameRow[], budget?: { left: number }): Promise<{ data: GameData[]; missing: number }> {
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
    const { box, fetchError } = await getBoxScore(db, game, rows, budget);
    if (fetchError || !box) missing++;
    data.push({ game, box, gsax: gsax.get(game.game_id) });
  }
  return { data, missing };
}

// games.date (Helsinki, indexed) is within a day of any local date of any zone: lets the start-time windows use that index.
const near = (date: string): [string, string] => [addDays(date, -2), addDays(date, 2)];

export const frontPage: PagesFunction<Env> = async ({ request, env }) => {
  const db = env.MH;
  const url = new URL(request.url);
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const s = t.scores;
  const country = readCountry(request);
  const title = countryTitle(country, prefs.lang);
  const word = `<h1 class="word" aria-label="xHockey"><span><b>x</b>HOCKEY</span></h1>`;
  const script = `<link rel="stylesheet" href="/static/mh.css"><link rel="stylesheet" href="/static/xh.css?v=20261210b"><script src="/static/front.js?v=20261210c" defer></script><script src="/static/card.js" defer></script>`;
  const page = (content: string, top: { before: string; mini: string }, headers?: Headers) => render(request, { path: "/", title: t.nav.scores, content: word + content + script, ...top, prefs, headers });

  const tz = readTz(request);
  const today = todayIn(tz);
  const budget = { left: 5 };
  // The top bar follows game rounds, not the viewed day or the calendar: the latest started round, then the next one.
  const candidates = await loadRoundCandidates(db);
  // games.is_finished lags the real state; getBoxScore heals it, so refresh running games first.
  for (const g of candidates.filter((g) => !g.is_finished && isGameLive(g))) await getBoxScore(db, g, undefined, budget);
  const current = latestRound(candidates);
  const last = current.at(-1)?.start_time_utc ?? new Date().toISOString();
  const after = (await db.prepare("SELECT * FROM games WHERE date >= ? AND start_time_utc > ? AND is_finished = 0 ORDER BY start_time_utc LIMIT 40").bind(addDays(today, -3), last).all<GameRow>()).results;
  // The running night stays whole (started and not yet started); the round after it follows under its own day.
  const rounds = clusters([...current.slice(-1), ...after]);
  const tonight = current.length ? (rounds.shift() ?? []).slice(1) : [];
  const upcoming = rounds[0] ?? [];
  const strip = (hidden: boolean) => scoreStrips([...current, ...tonight], upcoming, hidden, prefs.lang, t, country, tz);

  // "Next round" = the games of the first local day after today that has any.
  const next = await db.prepare("SELECT start_time_utc FROM games WHERE date >= ? AND is_finished = 0 AND start_time_utc >= ? ORDER BY start_time_utc LIMIT 1").bind(today, dayBounds(addDays(today, 1), tz)[0]).first<{ start_time_utc: string }>();
  const nextGames = next ? (await db.prepare("SELECT * FROM games WHERE date >= ? AND date <= ? AND start_time_utc >= ? AND start_time_utc < ? ORDER BY start_time_utc").bind(...near(localDate(next.start_time_utc, tz)), ...dayBounds(localDate(next.start_time_utc, tz), tz)).all<GameRow>()).results : [];
  const panelLabels = `data-full="${s.fullStats}" data-close="${s.close}"`;
  const refresh = `<button type="button" class="arrow refresh" aria-label="${s.refresh}" title="${s.refresh}"><svg aria-hidden="true"><use href="/static/icons.svg#i-refresh"></use></svg></button>`;

  if (spoilerOn(request) && url.searchParams.get("spoiler") !== "off") {
    const round = current;
    const key = roundKey(round);
    // The bypass cookie holds the key of a round already revealed in full.
    // Signed in: what was marked seen on any device is in the account.
    const user = (await getSession(request, env))?.username ?? null;
    const seen = new Set<number>();
    if (user && round.length) {
      const { results } = await db.prepare(`SELECT game_id FROM spoiler_seen WHERE username = ? AND game_id IN (${round.map(() => "?").join(",")})`)
        .bind(user, ...round.map((g) => g.game_id)).all<{ game_id: number }>().catch(() => ({ results: [] as { game_id: number }[] }));
      for (const r of results) seen.add(r.game_id);
    }
    const allSeen = round.length > 0 && round.every((g) => seen.has(g.game_id));
    if (key && !allSeen && decodeURIComponent(readCookie(request, "spoiler_seen") ?? "") !== key) {
      const { data, missing } = await loadGames(db, round, budget);
      const links = await highlightLinks(db, round.filter((g) => g.is_finished));
      for (const d of data) d.youtube = links.get(d.game.game_id);
      return page(`<div id="spoiler" data-swap data-round="${escapeHtml(key)}" data-user="${user ? 1 : 0}" data-seen="${[...seen].join(",")}" ${panelLabels}>
<div class="day-nav"><h2>${s.latestResults}<small>${escapeHtml(dayLabel(localDate(round[0].start_time_utc, tz), prefs.lang))} · ${s.games(round.length)}</small></h2>${refresh}</div>
<p class="bulk"><button type="button" class="btn" id="check-all">${s.checkAll}</button></p>
<div class="game-list">${data.map((d) => gameCard(d, prefs.lang, t, country, true, false, tz)).join("")}</div>
<p class="bulk"><a class="btn" href="/?spoiler=off">${s.exitSpoiler}</a></p>
<dialog id="leave"><p>${s.exitConfirm}</p><form method="dialog"><button class="btn" value="stay">${s.stay}</button> <button class="btn" value="leave">${s.leave}</button></form></dialog>
${missingMarker(missing)}</div>${missingBoxRetryScript(missing)}`, strip(true));
    }
  }

  const offset = dayOffset(url.searchParams.get("day"), null, today);
  // As in Morning Hockey: every day of the window is in the page, so the arrows need no fetch.
  const offsets = Array.from({ length: MAX_DAY_OFFSET - MIN_DAY_OFFSET + 1 }, (_, i) => MIN_DAY_OFFSET + i);
  const { results } = await db
    .prepare("SELECT * FROM games WHERE date >= ? AND date <= ? AND start_time_utc >= ? AND start_time_utc < ? ORDER BY start_time_utc")
    .bind(addDays(today, MIN_DAY_OFFSET - 2), addDays(today, MAX_DAY_OFFSET + 2), dayBounds(addDays(today, MIN_DAY_OFFSET), tz)[0], dayBounds(addDays(today, MAX_DAY_OFFSET), tz)[1])
    .all<GameRow>();
  const days: { o: number; date: string; data: GameData[] }[] = [];
  let dayMissing = 0;
  for (const o of offsets) {
    const date = addDays(today, o);
    const loaded = await loadGames(db, selectDayGames(results, date, o === 0, Date.now(), tz), budget);
    dayMissing += loaded.missing;
    days.push({ o, date, data: loaded.data });
  }
  const dayData = days.flatMap((d) => d.data);

  // After the day's games, so freshly fetched box scores are already cached.
  const round = await loadGames(db, current, budget);
  const running = round.data.filter((d) => !d.game.is_finished);
  const nobodyYet = round.data.every((d) => !countryPlayers(d, country).skaters.length && !countryPlayers(d, country).goalies.length);

  const user = (await getSession(request, env))?.username;
  const favorites = user ? await favoriteCards(db, user, prefs.lang, t, tz) : "";

  const list = (games: GameData[]) => (games.length ? `<div class="game-list">${games.map((d) => gameCard(d, prefs.lang, t, country, false, false, tz)).join("")}</div>` : "");
  const keep = url.searchParams.get("spoiler") === "off" ? "&spoiler=off" : "";
  const arrow = (step: number) => `<a class="arrow" href="/?day=${offset + step}${keep}" data-step="${step}" aria-label="${step < 0 ? s.prevDay : s.nextDay}"${offset + step < MIN_DAY_OFFSET || offset + step > MAX_DAY_OFFSET ? ' aria-disabled="true"' : ""}>${step < 0 ? "‹" : "›"}</a>`;
  const titleOf = (o: number, date: string) => (o === 0 ? s.today : o === 1 ? s.tomorrow : o === -1 ? s.yesterday : dayLabel(date, prefs.lang));
  const subOf = (o: number, date: string, n: number) => (Math.abs(o) <= 1 ? `${dayLabel(date, prefs.lang)} · ${s.games(n)}` : s.games(n));
  const panels = days.map(({ o, date, data }) => {
    const live = data.filter((d) => o === 0 && !d.game.is_finished && isGameLive(d.game));
    const rest = data.filter((d) => !live.includes(d));
    return `<div class="day-panel" data-offset="${o}" data-date="${date}" data-title="${escapeHtml(titleOf(o, date))}" data-sub="${escapeHtml(subOf(o, date, data.length))}"${o === offset ? "" : " hidden"}>
${data.length ? "" : `<p class="empty">${s.none}</p>`}
${live.length ? `<h3 class="live-title">${s.live}</h3>${list(live)}` : ""}${list(rest)}
</div>`;
  }).join("");
  const shown = days.find((d) => d.o === offset)!;

  // Every played or running game's panel numbers ride along (inert <template>s), so a tap opens at once.
  const played = dayData.filter((d) => d.box);
  const xgRows: { game_id: number; team_id: number; xgf: number }[] = [];
  for (let i = 0; i < played.length; i += 40) {
    const ids = played.slice(i, i + 40).map((d) => d.game.game_id);
    try {
      xgRows.push(...(await db.prepare(`SELECT game_id, team_id, xgf FROM team_game_xg WHERE game_id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all<{ game_id: number; team_id: number; xgf: number }>()).results);
    } catch (error) {
      console.error("Team xG lookup failed:", error);
    }
  }
  const counts = new Map<number, Record<string, GameScoreCounts>>();
  for (let i = 0; i < played.length; i += 40) {
    try {
      for (const [id, c] of await gameCounts(db, played.slice(i, i + 40).map((d) => d.game.game_id))) counts.set(id, c);
    } catch (error) {
      console.error("Game Score counts lookup failed:", error);
    }
  }
  // Games the analytics sync has not stored yet (every running game): numbers straight from the NHL feeds.
  const fresh = new Map<number, NonNullable<Awaited<ReturnType<typeof liveGameXg>>>>();
  // Fresh copies are free; only a few games per request hit the NHL (the Workers subrequest cap), the rest show their last copy and get their turn on the next refresh.
  const pending = played.filter((d) => !counts.has(d.game.game_id));
  const looked = await Promise.all(pending.map(async (d) => ({ d, hit: await cachedXg(d.game.game_id) })));
  const toFetch = new Set(looked.filter((l) => !l.hit?.fresh).sort((a, b) => Number(!!a.hit) - Number(!!b.hit)).slice(0, 8).map((l) => l.d));
  await Promise.all(looked.map(async ({ d, hit }) => {
    const x = toFetch.has(d) ? await liveGameXg(d.game.game_id) : hit?.x;
    if (!x) return;
    fresh.set(d.game.game_id, x);
    xgRows.push(...x.teamXg.map((r) => ({ game_id: d.game.game_id, ...r })));
    if (x.counts) counts.set(d.game.game_id, x.counts);
    d.gsax = new Map(x.goalieGsax.map((r) => [r.player_id, r.v]));
  }));
  // The stars' on-ice xG: two id lists per chunk (a superset of the pairs, filtered below).
  const onIce = new Map<string, { xgf: number; xga: number }>();
  const stars = played.map((d) => ({ g: d.game.game_id, p: pickStar(d.box!, counts.get(d.game.game_id), d.gsax) })).filter((x) => x.p && !x.p.goalie);
  for (let i = 0; i < stars.length; i += 40) {
    const part = stars.slice(i, i + 40);
    try {
      const { results } = await db.prepare(`SELECT game_id, player_id, xgf, xga FROM skater_game_onice_xg WHERE game_id IN (${part.map(() => "?").join(",")}) AND player_id IN (${part.map(() => "?").join(",")})`)
        .bind(...part.map((x) => x.g), ...part.map((x) => x.p!.id)).all<{ game_id: number; player_id: number; xgf: number; xga: number }>();
      for (const r of results) onIce.set(`${r.game_id}|${r.player_id}`, r);
      for (const x of part) for (const o of fresh.get(x.g)?.onice ?? []) if (o.player_id === x.p!.id) onIce.set(`${x.g}|${o.player_id}`, o);
    } catch (error) {
      console.error("Star on-ice xG lookup failed:", error);
    }
  }
  const links = await highlightLinks(db, played.filter((d) => d.game.is_finished).map((d) => d.game));
  const details = played.map((d) => {
    const video = d.game.is_finished && links.get(d.game.game_id);
    return `<template id="d-${d.game.game_id}">${detailBody(d.game, d.box!, xgOf(d.game, xgRows.filter((r) => r.game_id === d.game.game_id)).row, prefs.lang, t, country, starOfGame(d.game, d.box!, t, counts.get(d.game.game_id), d.gsax, onIce.get(`${d.game.game_id}|${pickStar(d.box!, counts.get(d.game.game_id), d.gsax)?.id}`)))}${video ? `<a class="game-card-youtube" href="${escapeHtml(video)}" target="_blank" rel="noopener">▶ ${t.game.highlights}</a>` : ""}</template>`;
  }).join("");

  // The spoiler shield's "show normal page" keeps scores here too.
  // Player of the Day changes when a night is over; until then (and until its numbers sync) the previous one stays.
  const night = async () => {
    const own = roundDone(current, after[0]?.start_time_utc) && !round.missing ? await playerOfTheDay(env.XH, db, round.data, t, prefs.lang) : "";
    if (own || !current.length) return own;
    const earlier = latestRound(candidates.filter((g) => g.start_time_utc < current[0].start_time_utc));
    const before = await loadGames(db, earlier, budget);
    return before.missing ? "" : playerOfTheDay(env.XH, db, before.data, t, prefs.lang);
  };
  const [potd, stats, best] = await Promise.all([night(), seasonStats(env.XH, db, t), bestOfPeriods(env.XH, db, t, prefs.lang)]);
  // static/front.js refreshes while something is live, and from the next puck drop on.
  const anyLive = [...dayData, ...round.data].some((d) => !d.game.is_finished && isGameLive(d.game));
  const nextStart = [...dayData.map((d) => d.game), ...after].filter((g) => !g.is_finished && !isGameLive(g)).map((g) => g.start_time_utc).sort()[0] ?? "";

  // Cached by the browser (Vary: Cookie), so Back shows the page at once: 60 s while something is live, otherwise up to 30 min,
  // never past the next puck drop or midnight; a page with missing box scores is not kept.
  const toMidnight = (Date.parse(dayBounds(addDays(today, 1), tz)[0]) - Date.now()) / 1000;
  const toNext = (Date.parse(nextStart) - Date.now()) / 1000;
  const ttl = Math.max(15, dayMissing + round.missing ? 0 : Math.floor(anyLive ? 60 : Math.min(1800, toMidnight, Number.isNaN(toNext) ? 1800 : toNext)));
  const cache = new Headers({ "cache-control": `private, max-age=${ttl}`, vary: "Cookie" });
  return page(`<div data-swap><div class="day-nav">${arrow(-1)}<h2>${escapeHtml(titleOf(offset, shown.date))}<small>${escapeHtml(subOf(offset, shown.date, shown.data.length))}</small></h2>${arrow(1)}${refresh}</div>
<div id="day" data-day="${offset ? shown.date : ""}" data-base="${offset}" ${panelLabels} data-live="${anyLive ? 1 : 0}" data-next="${nextStart}" data-rendered="${Date.now()}" data-ttl="${ttl}" data-ver="${readCookie(request, "xh_v") ?? ""}">
${panels}${details}
</div></div>
<div class="below" data-swap>
<div class="left">${nobodyYet && running.length ? countryBox(title, `<p class="empty">${s.countryPlaying} ${escapeHtml(running.flatMap((d) => [...(d.box?.awaySkaters ?? []), ...(d.box?.homeSkaters ?? [])]).filter((p) => p.nationality === country).map((p) => p.name).join(", ") || "–")}</p>`) : countrySection(round.data, t, country, title)}<a class="country-more" href="/country">${s.countryAll} →</a>${potd}</div>
${favorites}
${stats}
${best}
${nextRoundSection(nextGames, s.nextRound, prefs.lang, false, tz)}
${missingMarker(dayMissing + round.missing)}</div>${missingBoxRetryScript(dayMissing + round.missing)}`, strip(false), cache);
};
