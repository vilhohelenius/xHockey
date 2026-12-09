// Prime time: games starting 18:00–00:30 in the chosen time zone, grouped by local day.
// Default: the next 5 days that have such games, with a "top matchup" tag per day; ?all=1 = the whole season.
import { getSession, type Env } from "../_shared/auth.ts";
import { dicts } from "../_shared/i18n.ts";
import { escapeHtml as esc, render } from "../_shared/layout.ts";
import type { GameRow, StandingsRow } from "../_shared/mh/types.ts";
import { readPrefs, readTz, spoilerOn, TIMEZONES, type Timezone } from "../_shared/prefs.ts";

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
  const all = new URL(request.url).searchParams.get("all") === "1";
  const hide = spoilerOn(request);
  const user = (await getSession(request, env))?.username;
  const today = localParts(new Date().toISOString(), tz).date;
  const now = Date.now();
  // ponytail: "all" reads the whole season's games (~1300 rows) on a button press; fine at this size.
  const query = all
    ? env.MH.prepare("SELECT * FROM games ORDER BY start_time_utc").all<GameRow>()
    : env.MH.prepare("SELECT * FROM games WHERE start_time_utc >= ? AND start_time_utc < ? ORDER BY start_time_utc").bind(new Date(now - 36e5 * 36).toISOString(), new Date(now + 36e5 * 24 * 21).toISOString()).all<GameRow>();
  const [{ results }, standings, favs] = await Promise.all([
    query,
    all ? Promise.resolve(null) : env.MH.prepare("SELECT * FROM standings_rows").all<StandingsRow>(),
    user ? env.MH.prepare("SELECT team_abbrev FROM favorite_teams WHERE username = ?").bind(user).all<{ team_abbrev: string }>() : Promise.resolve(null),
  ]);
  const favorites = new Set(favs?.results.map((r) => r.team_abbrev));
  const byAbbrev = new Map(standings?.results.map((r) => [r.abbrev, r]));

  const days = new Map<string, GameRow[]>();
  for (const g of results) {
    const { date, minutes } = localParts(g.start_time_utc, tz);
    if (!inPrimeTime(minutes) || (!all && date < today)) continue;
    (days.get(date) ?? days.set(date, []).get(date)!).push(g);
  }
  const shown = [...days].slice(0, all ? undefined : DAYS);
  const dayFmt = new Intl.DateTimeFormat(prefs.lang === "fi" ? "fi-FI" : "en-GB", { weekday: "long", day: "numeric", month: "numeric", timeZone: "UTC" });
  const timeFmt = new Intl.DateTimeFormat(prefs.lang === "fi" ? "fi-FI" : "en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz });
  const team = (abbrev: string, logo: string) => {
    const r = byAbbrev.get(abbrev);
    const info = r ? `${p.rank(r.division_rank, esc(r.division.slice(0, 3).toUpperCase()))} · ${p.pts(r.points)}` : "";
    return `<span class="pt-team${favorites.has(abbrev) ? " fav" : ""}"><img src="${esc(logo)}" alt="" loading="lazy"><b>${esc(abbrev)}</b>${info ? `<small>${info}</small>` : ""}</span>`;
  };
  const cards = shown.map(([date, games]) => {
    const top = all ? -1 : topMatchup(games, byAbbrev);
    const rows = games.map((g, i) => `<li${i === top ? ' class="pt-top"' : ""}><a href="/games/${g.game_id}"><span class="when">${timeFmt.format(new Date(g.start_time_utc))}</span><span class="pt-teams">${team(g.away_abbrev, g.away_logo)}${team(g.home_abbrev, g.home_logo)}</span><span class="pt-side">${i === top ? `<span class="pt-tag">${p.topMatchup}</span>` : ""}<span class="pt-res">${g.is_finished && !hide ? `${g.away_score}–${g.home_score}` : "–"}</span></span></a></li>`).join("");
    return `<section class="panel pt-day"><h2>${esc(dayFmt.format(new Date(`${date}T12:00:00Z`)))}<small>${p.games(games.length)}</small></h2><ul>${rows}</ul></section>`;
  }).join("");
  return render(request, {
    path: "/games/primetime", prefs, title: p.title,
    content: `<h1>${p.title}</h1><p class="sub">${p.sub(TIMEZONES[tz])}</p>${cards ? `<div class="pt-days">${cards}</div>` : `<p class="empty">${p.empty}</p>`}<p class="pt-more"><a class="btn" href="/games/primetime${all ? "" : "?all=1"}">${all ? p.showNext : p.showAll}</a></p>`,
  });
};
