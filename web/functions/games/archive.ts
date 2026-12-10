// Archive: every finished game of a season, by day (month calendar) or by team.
// The season picker only shows once games from more than one season are stored.
import type { Env } from "../_shared/auth.ts";
import { addDays, localDate, todayIn } from "../_shared/dates.ts";
import { dicts } from "../_shared/i18n.ts";
import { escapeHtml as esc, render, segmented } from "../_shared/layout.ts";
import type { GameRow } from "../_shared/mh/types.ts";
import { readPrefs, readTz } from "../_shared/prefs.ts";

type G = Pick<GameRow, "game_id" | "start_time_utc" | "away_abbrev" | "home_abbrev" | "away_logo" | "home_logo" | "away_score" | "home_score" | "final_type">;
const COLS = "game_id, start_time_utc, away_abbrev, home_abbrev, away_logo, home_logo, away_score, home_score, final_type";

/** Season id ("2026" = 2026–27) of a calendar date: seasons start in August. */
export const seasonOf = (date: string): number => Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 8 ? 1 : 0);
const seasonStart = (s: number) => `${s}-08-01`;
const seasonEnd = (s: number) => `${s + 1}-07-31`;
const tag = (g: Pick<G, "final_type">) => (g.final_type === "OT" || g.final_type === "SO" ? g.final_type : "");

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const a = t.archive;
  const tz = readTz(request);
  const url = new URL(request.url);
  const param = (k: string, re: RegExp) => { const v = url.searchParams.get(k) ?? ""; return re.test(v) ? v : ""; };
  const today = todayIn(tz);
  const page = (content: string) => render(request, { path: "/games/archive", prefs, title: a.title, content: `<link rel="stylesheet" href="/static/mh.css"><link rel="stylesheet" href="/static/xh.css?v=20261210b"><h1>${a.title}</h1><p class="sub">${a.sub}</p>${content}` });

  // Seasons that have finished games, newest first (derived from dates; the table has no season column).
  const span = await env.MH.prepare("SELECT MIN(date) AS first, MAX(date) AS last FROM games WHERE is_finished = 1").first<{ first: string | null; last: string | null }>();
  if (!span?.first || !span.last) return page(`<p class="empty">${a.none}</p>`);
  const seasons: number[] = [];
  for (let s = seasonOf(span.last); s >= seasonOf(span.first); s--) seasons.push(s);
  const requested = Number(param("season", /^\d{4}$/));
  const season = seasons.includes(requested) ? requested : seasons[0];
  const q = (extra: Record<string, string>) => `/games/archive?${new URLSearchParams({ ...(season === seasons[0] ? {} : { season: String(season) }), ...extra })}`;
  const seasonLabel = (s: number) => `${s}–${String(s + 1).slice(2)}`;
  const picker = seasons.length > 1 ? segmented(a.season, seasons.map((s) => ({ label: seasonLabel(s), on: s === season, href: `/games/archive?${new URLSearchParams({ ...(s === seasons[0] ? {} : { season: String(s) }), view: url.searchParams.get("view") === "team" ? "team" : "day" })}` }))) : "";
  const view = url.searchParams.get("view") === "team" ? "team" : "day";
  const modes = segmented(a.title, [{ label: a.byDay, on: view === "day", href: q({}) }, { label: a.byTeam, on: view === "team", href: q({ view: "team" }) }]);
  const head = `${picker}${modes}`;
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(prefs.lang === "fi" ? "fi-FI" : "en-GB", { timeZone: "UTC", ...o }).format(new Date(`${d}T12:00:00Z`));
  const logoImg = (src: string) => `<img src="${esc(src)}" alt="" loading="lazy">`;

  if (view === "team") {
    const teams = (await env.MH.prepare("SELECT abbrev, name FROM standings_rows ORDER BY name").all<{ abbrev: string; name: string }>()).results;
    const team = teams.find((x) => x.abbrev === param("team", /^[A-Z]{3}$/))?.abbrev ?? teams[0]?.abbrev ?? "";
    const { results } = await env.MH.prepare(`SELECT ${COLS} FROM games WHERE is_finished = 1 AND date >= ? AND date <= ? AND (away_abbrev = ? OR home_abbrev = ?) ORDER BY start_time_utc DESC`).bind(addDays(seasonStart(season), -1), addDays(seasonEnd(season), 1), team, team).all<G>();
    let w = 0, l = 0, o = 0, gf = 0, ga = 0;
    const rows = results.map((g) => {
      const home = g.home_abbrev === team;
      const f = home ? g.home_score : g.away_score, c = home ? g.away_score : g.home_score;
      gf += f; ga += c;
      const r = f > c ? "W" : tag(g) ? "O" : "L";
      r === "W" ? w++ : r === "L" ? l++ : o++;
      const opp = home ? g.away_abbrev : g.home_abbrev;
      return `<li><a href="/games/${g.game_id}?show=1"><span class="when">${fmt(localDate(g.start_time_utc, tz), { day: "numeric", month: "numeric" })}</span><span class="ar-m"><span>${logoImg(home ? g.away_logo : g.home_logo)}<b>${home ? "vs" : "@"} ${esc(opp)}</b></span></span><span class="ar-ot">${tag(g)}</span><span class="ar-sc"><span>${f}–${c}</span></span><span class="ar-wl ${r}">${r === "O" ? "OT" : r}</span></a></li>`;
    });
    const logo = results[0] ? (results[0].home_abbrev === team ? results[0].home_logo : results[0].away_logo) : "";
    const options = teams.map((x) => `<option value="${esc(x.abbrev)}"${x.abbrev === team ? " selected" : ""}>${esc(x.name)}</option>`).join("");
    return page(`${head}<section class="panel ar-card"><form method="get" action="/games/archive"><input type="hidden" name="view" value="team">${season === seasons[0] ? "" : `<input type="hidden" name="season" value="${season}">`}<div class="ar-pick">${logo ? logoImg(logo) : ""}<select class="ar-sel" name="team" aria-label="${a.team}" onchange="this.form.submit()">${options}</select></div><noscript><button class="btn">${a.find}</button></noscript></form>
<div class="ar-sum"><div><b>${w}-${l}-${o}</b><span>${a.record}</span></div><div><b>${gf}</b><span>${a.gf}</span></div><div><b>${ga}</b><span>${a.ga}</span></div></div>
${rows.length ? `<ul class="ar-list ar-team">${rows.join("")}</ul>` : `<p class="empty">${a.none}</p>`}</section>`);
  }

  // Day view: the chosen month's games, grouped by local date.
  const lastMonth = span.last.slice(0, 7);
  const firstMonth = span.first.slice(0, 7);
  const wanted = param("month", /^\d{4}-\d{2}$/) || (param("date", /^\d{4}-\d{2}-\d{2}$/) || "").slice(0, 7) || (season === seasons[0] ? (today.slice(0, 7) <= lastMonth ? today.slice(0, 7) : lastMonth) : seasonEnd(season).slice(0, 7));
  const month = wanted < firstMonth ? firstMonth : wanted > lastMonth ? lastMonth : wanted;
  const { results } = await env.MH.prepare(`SELECT ${COLS} FROM games WHERE is_finished = 1 AND date >= ? AND date <= ? ORDER BY start_time_utc`).bind(addDays(`${month}-01`, -1), addDays(`${month}-31`, 1)).all<G>();
  const byDay = new Map<string, G[]>();
  for (const g of results) { const d = localDate(g.start_time_utc, tz); if (d.startsWith(month)) (byDay.get(d) ?? byDay.set(d, []).get(d)!).push(g); }
  const dates = [...byDay.keys()].sort();
  const asked = param("date", /^\d{4}-\d{2}-\d{2}$/);
  const sel = byDay.has(asked) ? asked : dates[dates.length - 1] ?? "";
  const shift = (m: string, n: number) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
  const nav = (m: string, label: string, sym: string, on: boolean) => on ? `<a class="ar-nav" href="${q({ month: m })}" aria-label="${label}">${sym}</a>` : `<span class="ar-nav off" aria-hidden="true">${sym}</span>`;
  const dow = Array.from({ length: 7 }, (_, i) => `<div class="dow">${fmt(`2024-01-0${i + 1}`, { weekday: "narrow" })}</div>`).join("");
  const first = new Date(`${month}-01T12:00:00Z`);
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = Array.from({ length: days }, (_, i) => {
    const d = `${month}-${String(i + 1).padStart(2, "0")}`;
    const n = byDay.get(d)?.length;
    return n ? `<a class="has${d === sel ? " on" : ""}" href="${q({ month, date: d })}">${i + 1}<small>${n}</small></a>` : `<span class="no">${i + 1}</span>`;
  });
  const list = (byDay.get(sel) ?? []).map((g) => {
    const away = g.away_score > g.home_score;
    return `<li><a href="/games/${g.game_id}?show=1"><span class="when">${esc(new Intl.DateTimeFormat(prefs.lang === "fi" ? "fi-FI" : "en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(g.start_time_utc)))}</span><span class="ar-m"><span class="${away ? "w" : ""}">${logoImg(g.away_logo)}<b>${esc(g.away_abbrev)}</b></span><span class="${away ? "" : "w"}">${logoImg(g.home_logo)}<b>${esc(g.home_abbrev)}</b></span></span><span class="ar-ot">${tag(g)}</span><span class="ar-sc"><span class="${away ? "w" : ""}">${g.away_score}</span><span class="${away ? "" : "w"}">${g.home_score}</span></span></a></li>`;
  }).join("");
  return page(`${head}<div class="ar-grid"><section class="panel ar-card"><div class="ar-head">${nav(shift(month, -1), a.prev, "‹", month > firstMonth)}<b>${esc(fmt(`${month}-01`, { month: "long", year: "numeric" }))}</b>${nav(shift(month, 1), a.next, "›", month < lastMonth)}</div><div class="ar-cal">${dow}${'<span></span>'.repeat((first.getUTCDay() + 6) % 7)}${cells.join("")}</div></section>
<section class="panel ar-card">${sel ? `<h2 class="ar-day">${esc(fmt(sel, { weekday: "long", day: "numeric", month: "long" }))} · ${a.games(byDay.get(sel)!.length)}</h2><ul class="ar-list">${list}</ul>` : `<p class="empty">${a.none}</p>`}</section></div>`);
};
