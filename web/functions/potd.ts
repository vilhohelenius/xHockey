// Archive of Players of the Day: the full cards, twelve nights per numbered page, newest first.
// Nothing extra is stored: winners follow from the saved box scores.
import { helsinkiToday } from "./_shared/dates.ts";
import { seasonStart } from "./_shared/standings.ts";
import type { Env } from "./_shared/auth.ts";
import { loadGames } from "./_shared/front.ts";
import { archiveCard, savedCards } from "./_shared/frontStats.ts";
import { dicts } from "./_shared/i18n.ts";
import { escapeHtml as esc, render, segmented } from "./_shared/layout.ts";
import { clusters, roundDone } from "./_shared/mh/dayGames.ts";
import type { GameRow } from "./_shared/mh/types.ts";
import { closedPeriods, periodRange, topCards, topFor, type Kind } from "./_shared/periodTop.ts";
import { readPrefs } from "./_shared/prefs.ts";

const PER_PAGE = 12;
const COUNTRY_PER_PAGE = 6;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const f = t.front;
  const url = new URL(request.url);
  const page = (content: string) => render(request, { path: "/potd", prefs, title: t.top.best, content: `<link rel="stylesheet" href="/static/mh.css"><link rel="stylesheet" href="/static/xh.css"><script src="/static/card.js" defer></script>${content}` });
  // ?country=FIN narrows the archive to one nationality; its weeks and months are saved apart from the league's.
  const cc = /^[A-Z]{3}$/.test(url.searchParams.get("country") ?? "") ? url.searchParams.get("country")! : "";
  const q = cc ? `country=${cc}` : "";
  const view = url.searchParams.get("view") === "week" ? "week" : url.searchParams.get("view") === "month" ? "month" : "day";
  const switcher = segmented(f.potdPast, (["day", "week", "month"] as const).map((v) => ({ label: v === "day" ? f.dayLabel : v === "week" ? f.weekLabel : f.monthLabel, on: v === view, href: `/potd${v === "day" ? (q ? `?${q}` : "") : `?view=${v}${q ? `&${q}` : ""}`}` })));
  const head = `<h1 class="potd-title">${t.top.best}</h1>${switcher}`;
  const pageOf = (total: number, per: number) => Math.min(Math.max(1, total), Math.max(1, Math.trunc(Number(url.searchParams.get("page"))) || 1));
  const link = (n: number, label: string, current: number) => `<a href="/potd${view === "day" ? "?" : `?view=${view}&`}${q ? `${q}&` : ""}page=${n}"${n === current ? ' aria-current="page"' : ""}>${label}</a>`;

  // ponytail: reads every game of the season (~1300 rows) per view; store the winners if D1 reads ever matter.
  const games = await env.MH.prepare("SELECT * FROM games WHERE date >= ? ORDER BY start_time_utc").bind(seasonStart(helsinkiToday())).all<GameRow>();

  if (view !== "day") {
    // One period per page: a first look computes and saves it, so older ones fill in as they are browsed.
    const kind: Kind = view;
    const closed = closedPeriods(games.results, kind);
    if (!closed.length) return page(`${head}<p class="potd-title">${f.potdNone}</p>`);
    const current = pageOf(closed.length, 1);
    const shown = closed[current - 1];
    const saved = await topFor(env.XH, env.MH, shown, kind, t, cc || undefined);
    const numbers = closed.map((c, i) => link(i + 1, esc(periodRange(c.start, c.end, kind, prefs.lang, "short")), current)).join("");
    const nav = `<nav class="potd-pages" aria-label="${f.potdPages}"><small>${esc(periodRange(saved.start, saved.end, kind, prefs.lang))}</small>${closed.length > 1 ? `<div>${numbers}</div>` : ""}</nav>`;
    return page(`${head}${nav}${saved.picks.length ? `<div class="potd-grid">${topCards(saved, kind, t, prefs.lang)}</div>` : `<p class="potd-title">${f.potdNone}</p>`}`);
  }

  const scored = await env.MH.prepare("SELECT game_id FROM game_score_stats").all<{ game_id: number }>();
  const withData = new Set(scored.results.map((r) => r.game_id));
  const started = games.results.filter((g) => Date.parse(g.start_time_utc) <= Date.now());
  const next = games.results.find((g) => !g.is_finished && Date.parse(g.start_time_utc) > Date.now());
  // A night without Game Score data would crown a goalie by default.
  const nights = clusters(started).filter((r) => roundDone(r, next?.start_time_utc) && r.some((g) => withData.has(g.game_id))).reverse();

  const per = cc ? COUNTRY_PER_PAGE : PER_PAGE;
  const pages = Math.max(1, Math.ceil(nights.length / per));
  const current = pageOf(pages, per);
  const from = (current - 1) * per;
  const shownNights = nights.slice(from, from + per);
  const saved = await savedCards(env.MH, shownNights.map((n) => n[0].game_id));
  const cards: string[] = [];
  // One night at a time: a few dozen parameters per query, and no burst towards the NHL API.
  for (const night of shownNights) {
    const card = await archiveCard(env.XH, env.MH, { date: night[0].date, saved: saved.get(night[0].game_id), load: async () => (await loadGames(env.MH, night)).data }, t, prefs.lang, cc ? (n) => n === cc : undefined);
    if (card) cards.push(card);
  }
  if (!cards.length) return page(`${head}<p class="potd-title">${f.potdNone}</p>`);

  const numbers = Array.from({ length: pages }, (_, i) => link(i + 1, String(i + 1), current)).join("");
  const nav = `<nav class="potd-pages" aria-label="${f.potdPages}"><small>${from + 1}–${Math.min(from + per, nights.length)} / ${nights.length} ${f.potdNights}</small>${pages > 1 ? `<div>${numbers}</div>` : ""}</nav>`;
  return page(`${head}${nav}<div class="potd-grid">${cards.join("")}</div>${pages > 1 ? nav : ""}`);
};
