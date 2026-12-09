// The selected country's page: News (last night's players, best of the week) and Table (every player, filterable).
import type { Env } from "./_shared/auth.ts";
import { rosterTables, rosterXh } from "./_shared/cardExtras.ts";
import { countryTitle, readCountry, type Country } from "./_shared/country.ts";
import { addDays, helsinkiToday, shortDate } from "./_shared/dates.ts";
import { englishDigest } from "./_shared/digest.ts";
import { loadGames } from "./_shared/front.ts";
import { nightCard, winner } from "./_shared/frontStats.ts";
import { milestones } from "./_shared/milestones.ts";
import { nationalityFlag } from "./_shared/gamePage.ts";
import { dicts } from "./_shared/i18n.ts";
import { escapeHtml as esc, render } from "./_shared/layout.ts";
import { getCachedBoxScores } from "./_shared/mh/boxScoreCache.ts";
import { latestRound, loadRoundCandidates } from "./_shared/mh/dayGames.ts";
import { buildDigest } from "./_shared/mh/favorites.ts";
import type { GameRow, TeamRosterGoalieRow, TeamRosterSkaterRow } from "./_shared/mh/types.ts";
import { readPrefs } from "./_shared/prefs.ts";
import { countryBox, countryPlayers, countrySection, type GameData } from "./_shared/scores.ts";

const words = {
  en: { news: "News", table: "Table", skaters: "Skaters", goalies: "Goalies", position: "Position", all: "All", team: "Team", allTeams: "All teams", minGp: "Min GP", week: "Best game of the week", night: "Last night", none: "No players from this country in the latest games.", empty: "No players found." },
  fi: { news: "Uutiset", table: "Taulukko", skaters: "Kenttäpelaajat", goalies: "Maalivahdit", position: "Pelipaikka", all: "Kaikki", team: "Joukkue", allTeams: "Kaikki joukkueet", minGp: "Min. otteluita", week: "Viikon paras peli", night: "Viime yö", none: "Tämän maan pelaajia ei ollut viimeisimmissä peleissä.", empty: "Pelaajia ei löytynyt." },
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const w = words[prefs.lang];
  const country = readCountry(request);
  const mh = env.MH;

  // News: the latest round's players, then the week's best game.
  let news = "";
  {
    const round = latestRound(await loadRoundCandidates(mh));
    const { data } = await loadGames(mh, round, { left: 3 });
    const scorers = data.flatMap((d) => countryPlayers(d, country).skaters).filter((p) => p.points > 0)
      .map((p) => ({ lastName: p.name.slice(p.name.lastIndexOf(" ") + 1), goals: p.goals, assists: p.assists }));
    const digest = scorers.length ? (prefs.lang === "fi" ? buildDigest : englishDigest)([], scorers, []) : "";
    const nights = data.flatMap((d) => {
      const pl = countryPlayers(d, country), id = d.game.game_id;
      return [...pl.skaters.map((p) => ({ id: p.player_id, name: p.name, game: id, goalie: false, goals: p.goals, assists: p.assists, win: false })),
        ...pl.goalies.map((p) => ({ id: p.player_id, name: p.name, game: id, goalie: true, goals: 0, assists: 0, win: p.decision === "W" }))];
    });
    const miles = nights.length ? await milestones(nights, prefs.lang) : [];
    const list = miles.length ? `<ul class="country-miles">${miles.map((m) => `<li>${m}</li>`).join("")}</ul>` : "";
    news = (digest ? `<div class="country-digest"><p>${digest}</p>${list}</div>` : "") + countrySection(data, t, country, w.night, 99);
    const card = await weekCard(env, t, prefs.lang, country);
    if (card) news += `<section class="country-week">${card}</section>`;
    if (!round.length) news = `<p class="empty-note">${w.none}</p>`;
  }

  // Table: every player of the country in the league's rosters.
  const skaters = (await mh.prepare("SELECT * FROM team_roster_skaters WHERE nationality = ? ORDER BY points DESC, goals DESC, name").bind(country).all<TeamRosterSkaterRow>()).results;
  const goalies = (await mh.prepare("SELECT * FROM team_roster_goalies WHERE nationality = ? ORDER BY wins DESC, name").bind(country).all<TeamRosterGoalieRow>()).results;
  const extra = await rosterXh(env.XH, [...skaters, ...goalies].map((p) => p.player_id));
  const teams = [...new Set([...skaters, ...goalies].map((p) => p.team_abbrev))].sort();
  const pill = (label: string, attrs: string, on = false) => `<button type="button" aria-pressed="${on}" ${attrs}>${label}</button>`;
  const filters = `<div class="country-filters">
    <div class="seg">${pill(w.skaters, 'data-kind="skaters"', true)}${pill(w.goalies, 'data-kind="goalies"')}</div>
    <div class="seg" data-for="skaters">${pill(w.all, 'data-pos=""', true)}${pill("F", 'data-pos="F"')}${pill("D", 'data-pos="D"')}</div>
    <label>${w.team} <select id="cf-team"><option value="">${w.allTeams}</option>${teams.map((a) => `<option>${esc(a)}</option>`).join("")}</select></label>
    <label>${w.minGp} <select id="cf-gp">${[1, 10, 20].map((n) => `<option>${n}</option>`).join("")}</select></label></div>`;
  const table = skaters.length || goalies.length ? filters + `<div id="country-tables">${rosterTables(country, skaters, goalies, extra.xg, extra.wars, true)}</div>` : `<p class="empty-note">${w.empty}</p>`;

  const body = `<link rel="stylesheet" href="/static/mh.css"><link rel="stylesheet" href="/static/cards.css"><link rel="stylesheet" href="/static/xh.css?v=20261210"><div class="mh" id="country">
<div class="page-header"><h1>${nationalityFlag(country)} ${esc(countryTitle(country, prefs.lang))}</h1></div>
<nav class="seg" id="country-views" style="grid-template-columns:repeat(2,minmax(0,1fr))"><button type="button" aria-pressed="true" data-view="news">${w.news}</button><button type="button" aria-pressed="false" data-view="table">${w.table}</button></nav>
<div data-view-pane="news">${news}</div><div data-view-pane="table" hidden>${table}</div></div>
<script src="/static/roster.js" defer></script><script src="/static/country.js" defer></script>`;
  return render(request, { path: "/country", title: countryTitle(country, prefs.lang), content: body, prefs });
};

/** The best single game of the last seven days by a player of the country, as a trimmed card. Cached box scores only. */
async function weekCard(env: Env, t: (typeof dicts)["en"], lang: "en" | "fi", country: Country): Promise<string> {
  try {
    const today = helsinkiToday();
    const { results } = await env.MH.prepare("SELECT * FROM games WHERE is_finished = 1 AND date >= ? AND date <= ? ORDER BY start_time_utc LIMIT 95")
      .bind(addDays(today, -7), today).all<GameRow>();
    if (!results.length) return "";
    const ids = results.map((g) => g.game_id);
    const boxes = await getCachedBoxScores(env.MH, ids);
    const games: GameData[] = results.map((game) => ({ game, box: boxes.get(game.game_id) ?? null }));
    const won = await winner(env.XH, env.MH, games, t, (nation) => nation === country);
    const g = results.find((r) => r.game_id === won?.game);
    const link = g ? `<a class="potd-all" href="/games/${g.game_id}?show=1">${esc(g.away_abbrev)} @ ${esc(g.home_abbrev)} · ${esc(shortDate(g.date, lang))} →</a>` : "";
    return won ? nightCard(won, today, t, lang, link, `${countryTitle(country, lang)} · ${words[lang].week}`) : "";
  } catch (error) {
    console.error("Best of the week failed:", error);
    return "";
  }
}
