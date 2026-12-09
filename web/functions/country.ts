// The selected country's page: News (last night's players, best of the week) and Table (every player, filterable).
import type { Env } from "./_shared/auth.ts";
import { rosterTables, rosterXh } from "./_shared/cardExtras.ts";
import { countryTitle, readCountry } from "./_shared/country.ts";
import { addDays, helsinkiToday } from "./_shared/dates.ts";
import { englishDigest } from "./_shared/digest.ts";
import { loadGames } from "./_shared/front.ts";
import { nightCard, winner } from "./_shared/frontStats.ts";
import { nationalityFlag } from "./_shared/gamePage.ts";
import { dicts } from "./_shared/i18n.ts";
import { escapeHtml as esc, render } from "./_shared/layout.ts";
import { getCachedBoxScores } from "./_shared/mh/boxScoreCache.ts";
import { latestRound, loadRoundCandidates } from "./_shared/mh/dayGames.ts";
import { buildDigest } from "./_shared/mh/favorites.ts";
import type { GameRow, TeamRosterGoalieRow, TeamRosterSkaterRow } from "./_shared/mh/types.ts";
import { readPrefs, spoilerOn } from "./_shared/prefs.ts";
import { countryBox, countryPlayers, countrySection, type GameData } from "./_shared/scores.ts";

const words = {
  en: { news: "News", table: "Table", skaters: "Skaters", goalies: "Goalies", position: "Position", all: "All", team: "Team", allTeams: "All teams", minGp: "Min GP", week: "Best game of the week", night: "Last night", shield: "The spoiler shield is on, so last night's games are hidden.", show: "Show anyway", none: "No players from this country in the latest games.", empty: "No players found." },
  fi: { news: "Uutiset", table: "Taulukko", skaters: "Kenttäpelaajat", goalies: "Maalivahdit", position: "Pelipaikka", all: "Kaikki", team: "Joukkue", allTeams: "Kaikki joukkueet", minGp: "Min. otteluita", week: "Viikon paras peli", night: "Viime yö", shield: "Tulospiilo on päällä, joten viime yön ottelut on piilotettu.", show: "Näytä silti", none: "Tämän maan pelaajia ei ollut viimeisimmissä peleissä.", empty: "Pelaajia ei löytynyt." },
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const w = words[prefs.lang];
  const country = readCountry(request);
  const mh = env.MH;

  // News: the latest round's players, then the week's best game.
  const hidden = spoilerOn(request) && url.searchParams.get("spoiler") !== "off";
  let news = "";
  if (hidden) news = `<p class="empty-note">${w.shield} <a class="btn" href="/country?spoiler=off">${w.show}</a></p>`;
  else {
    const round = latestRound(await loadRoundCandidates(mh));
    const { data } = await loadGames(mh, round, { left: 3 });
    const scorers = data.flatMap((d) => countryPlayers(d, country).skaters).filter((p) => p.points > 0)
      .map((p) => ({ lastName: p.name.slice(p.name.lastIndexOf(" ") + 1), goals: p.goals, assists: p.assists }));
    const digest = scorers.length ? (prefs.lang === "fi" ? buildDigest : englishDigest)([], scorers, []) : "";
    news = (digest ? `<p class="country-digest">${digest}</p>` : "") + countrySection(data, t, country, w.night);
    const card = await weekCard(env, t, prefs.lang, country);
    if (card) news += `<section class="country-week">${card}</section>`;
    if (!round.length) news = `<p class="empty-note">${w.none}</p>`;
  }

  // Table: every player of the country in the league's rosters.
  const skaters = (await mh.prepare("SELECT * FROM team_roster_skaters WHERE nationality = ? ORDER BY points DESC, goals DESC, name").bind(country).all<TeamRosterSkaterRow>()).results;
  const goalies = (await mh.prepare("SELECT * FROM team_roster_goalies WHERE nationality = ? ORDER BY wins DESC, name").bind(country).all<TeamRosterGoalieRow>()).results;
  const extra = await rosterXh(env.XH, [...skaters, ...goalies].map((p) => p.player_id));
  const teams = [...new Set([...skaters, ...goalies].map((p) => p.team_abbrev))].sort();
  const pill = (label: string, attrs: string, on = false) => `<button type="button" class="filter-btn${on ? " active" : ""}" ${attrs}>${label}</button>`;
  const filters = `<div class="country-filters">
    <span class="pills">${pill(w.skaters, 'data-kind="skaters"', true)}${pill(w.goalies, 'data-kind="goalies"')}</span>
    <span class="pills" data-for="skaters"><span class="card-note">${w.position}</span>${pill(w.all, 'data-pos=""', true)}${pill("F", 'data-pos="F"')}${pill("D", 'data-pos="D"')}</span>
    <label class="card-note">${w.team} <select id="cf-team"><option value="">${w.allTeams}</option>${teams.map((a) => `<option>${esc(a)}</option>`).join("")}</select></label>
    <label class="card-note">${w.minGp} <select id="cf-gp">${[1, 10, 20].map((n) => `<option>${n}</option>`).join("")}</select></label></div>`;
  const table = skaters.length || goalies.length ? filters + `<div id="country-tables">${rosterTables(country, skaters, goalies, extra.xg, extra.wars, true)}</div>` : `<p class="empty-note">${w.empty}</p>`;

  const body = `<link rel="stylesheet" href="/static/mh.css"><link rel="stylesheet" href="/static/cards.css"><div class="mh" id="country">
<div class="page-header"><h1>${nationalityFlag(country)} ${esc(countryTitle(country, prefs.lang))}</h1></div>
<nav class="season-picker" id="country-views"><button type="button" class="filter-btn active" data-view="news">${w.news}</button><button type="button" class="filter-btn" data-view="table">${w.table}</button></nav>
<div data-view-pane="news">${news}</div><div data-view-pane="table" hidden>${table}</div></div>
<script src="/static/roster.js" defer></script><script src="/static/country.js" defer></script>`;
  return render(request, { path: "/country", title: countryTitle(country, prefs.lang), content: body, prefs });
};

/** The best single game of the last seven days by a player of the country, as a trimmed card. Cached box scores only. */
async function weekCard(env: Env, t: (typeof dicts)["en"], lang: "en" | "fi", country: string): Promise<string> {
  try {
    const today = helsinkiToday();
    const { results } = await env.MH.prepare("SELECT * FROM games WHERE is_finished = 1 AND date >= ? AND date <= ? ORDER BY start_time_utc LIMIT 95")
      .bind(addDays(today, -7), today).all<GameRow>();
    if (!results.length) return "";
    const ids = results.map((g) => g.game_id);
    const boxes = await getCachedBoxScores(env.MH, ids);
    const games: GameData[] = results.map((game) => ({ game, box: boxes.get(game.game_id) ?? null }));
    const won = await winner(env.XH, env.MH, games, t, (nation) => nation === country);
    return won ? nightCard(won, today, t, lang, "", words[lang].week) : "";
  } catch (error) {
    console.error("Best of the week failed:", error);
    return "";
  }
}
