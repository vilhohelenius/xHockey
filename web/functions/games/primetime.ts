// Prime time: games starting 18:00–00:30 in the chosen time zone, grouped by local day.
// The next 5 days that have such games (with a "top matchup" tag per day) are open; the rest of the season expands below.
import { getSession, type Env } from "../_shared/auth.ts";
import { dicts } from "../_shared/i18n.ts";
import { escapeHtml as esc, render } from "../_shared/layout.ts";
import type { GameRow, StandingsRow } from "../_shared/mh/types.ts";
import { readPrefs, readTz, TIMEZONES, type Timezone } from "../_shared/prefs.ts";

const DAYS = 5;

/** Local calendar date and minutes since midnight of an instant in a time zone. */
export function localParts(iso: string, tz: string): { date: string; minutes: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
export const inPrimeTime = (minutes: number) => minutes >= 18 * 60 || minutes <= 30;

/** Index of the day's best game: highest combined points percentage; -1 without standings for both teams. */
export function topMatchup(games: GameRow[], standings: Map<string, StandingsRow>): number {
  const pct = (a: string) => { const r = standings.get(a); return r && r.games_played ? r.points / (2 * r.games_played) : null; };
  let best = -1, score = -1;
  games.forEach((g, i) => {
    const [a, b] = [pct(g.away_abbrev), pct(g.home_abbrev)];
    if (a !== null && b !== null && a + b > score) { best = i; score = a + b; }
  });
  return best;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const p = t.primetime;
  const tz: Timezone = readTz(request);
  const user = (await getSession(request, env))?.username;
  // Only games still to come; the first DAYS game days are open, the rest of the season sits in a <details> below.
  const [{ results }, standings, favs] = await Promise.all([
    env.MH.prepare("SELECT * FROM games WHERE date >= ? AND is_finished = 0 AND start_time_utc >= ? ORDER BY start_time_utc").bind(new Date(Date.now() - 864e5).toISOString().slice(0, 10), new Date().toISOString()).all<GameRow>(),
    env.MH.prepare("SELECT * FROM standings_rows").all<StandingsRow>(),
    user ? env.MH.prepare("SELECT team_abbrev FROM favorite_teams WHERE username = ?").bind(user).all<{ team_abbrev: string }>() : Promise.resolve(null),
  ]);
  const favorites = new Set(favs?.results.map((r) => r.team_abbrev));
  const byAbbrev = new Map(standings.results.map((r) => [r.abbrev, r]));

  const days = new Map<string, GameRow[]>();
  for (const g of results) {
    const { date, minutes } = localParts(g.start_time_utc, tz);
    if (inPrimeTime(minutes)) (days.get(date) ?? days.set(date, []).get(date)!).push(g);
  }
  const dayFmt = new Intl.DateTimeFormat(prefs.lang === "fi" ? "fi-FI" : "en-GB", { weekday: "long", day: "numeric", month: "numeric", timeZone: "UTC" });
  const timeFmt = new Intl.DateTimeFormat(prefs.lang === "fi" ? "fi-FI" : "en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz });
  const team = (abbrev: string, logo: string) => {
    const r = byAbbrev.get(abbrev);
    const info = r ? `${p.rank(r.division_rank, esc(r.division.slice(0, 3).toUpperCase()))} · ${p.pts(r.points)}` : "";
    return `<span class="pt-team${favorites.has(abbrev) ? " fav" : ""}"><img src="${esc(logo)}" alt="" loading="lazy"><b>${esc(abbrev)}</b>${info ? `<small>${info}</small>` : ""}</span>`;
  };
  const card = ([date, games]: [string, GameRow[]], tag: boolean) => {
    const top = tag ? topMatchup(games, byAbbrev) : -1;
    const rows = games.map((g, i) => `<li${i === top ? ' class="pt-top"' : ""}><a href="/games/${g.game_id}"><span class="when">${timeFmt.format(new Date(g.start_time_utc))}</span><span class="pt-teams">${team(g.away_abbrev, g.away_logo)}${team(g.home_abbrev, g.home_logo)}</span>${i === top ? `<span class="pt-side"><span class="pt-tag">${p.topMatchup}</span></span>` : ""}</a></li>`).join("");
    return `<section class="panel pt-day"><h2>${esc(dayFmt.format(new Date(`${date}T12:00:00Z`)))}<small>${p.games(games.length)}</small></h2><ul>${rows}</ul></section>`;
  };
  const all = [...days];
  const first = all.slice(0, DAYS).map((d) => card(d, true)).join("");
  const rest = all.slice(DAYS).map((d) => card(d, false)).join("");
  return render(request, {
    path: "/games/primetime", prefs, title: p.title,
    content: `<h1>${p.title}</h1><p class="sub">${p.sub(TIMEZONES[tz])}</p>${first ? `<div class="pt-days">${first}</div>` : `<p class="empty">${p.empty}</p>`}${rest ? `<details class="pt-more"><summary class="btn">${p.showAll}</summary><div class="pt-days">${rest}</div></details>` : ""}`,
  });
};
