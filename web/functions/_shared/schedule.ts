// Schedule: today and the next 7 days, one day at a time (?day=0..7).
import type { Env } from "./auth.ts";
import { addDays, dayBounds, dayLabel, timeLabel, todayIn } from "./dates.ts";
import { dicts } from "./i18n.ts";
import { escapeHtml as esc, render, segmented } from "./layout.ts";
import type { GameRow } from "./mh/types.ts";
import { readPrefs, readTz, spoilerOn } from "./prefs.ts";

export const dayOffset = (value: string | null): number => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 7 ? n : 0;
};

export const schedulePage: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const tz = readTz(request);
  const today = todayIn(tz);
  const offset = dayOffset(new URL(request.url).searchParams.get("day"));
  const date = addDays(today, offset);
  const { results } = await env.MH.prepare("SELECT * FROM games WHERE date >= ? AND date <= ? AND start_time_utc >= ? AND start_time_utc < ? ORDER BY start_time_utc").bind(addDays(date, -2), addDays(date, 2), ...dayBounds(date, tz)).all<GameRow>();
  const hide = spoilerOn(request);
  const short = new Intl.DateTimeFormat(prefs.lang === "fi" ? "fi-FI" : "en-GB", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" });
  const days = segmented(t.nav.games, Array.from({ length: 8 }, (_, i) => ({
    label: short.format(new Date(`${addDays(today, i)}T12:00:00Z`)), on: i === offset, href: `/games?day=${i}`,
  })));
  const team = (abbrev: string, logo: string) => `<img src="${esc(logo)}" alt="" loading="lazy"><b>${esc(abbrev)}</b>`;
  const rows = results.map((g) => `<li><a href="/games/${g.game_id}"><span class="when">${esc(timeLabel(g.start_time_utc, prefs.lang, tz))}</span>
<span class="matchup">${team(g.away_abbrev, g.away_logo)}<span>@</span>${team(g.home_abbrev, g.home_logo)}</span>
<b class="res">${g.is_finished && !hide ? `${g.away_score}–${g.home_score}` : "–"}</b></a></li>`).join("");
  return render(request, {
    path: "/games", prefs, title: t.nav.games,
    content: `<h1>${t.nav.games}</h1><div data-swap>${days}<section class="panel schedule"><h2>${esc(dayLabel(date, prefs.lang))}</h2>${rows ? `<ul>${rows}</ul>` : `<p class="empty">${t.noGames}</p>`}</section></div>`,
  });
};
