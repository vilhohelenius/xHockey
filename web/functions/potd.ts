// Archive of Players of the Day: the full cards, twelve nights per numbered page, newest first.
// Nothing extra is stored: winners follow from the saved box scores.
import type { Env } from "./_shared/auth.ts";
import { loadGames } from "./_shared/front.ts";
import { archiveCard, savedCards } from "./_shared/frontStats.ts";
import { dicts } from "./_shared/i18n.ts";
import { render } from "./_shared/layout.ts";
import { clusters, roundDone } from "./_shared/mh/dayGames.ts";
import type { GameRow } from "./_shared/mh/types.ts";
import { periodTop, topCards, type Kind } from "./_shared/periodTop.ts";
import { readPrefs } from "./_shared/prefs.ts";

const PER_PAGE = 12;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const f = t.front;
  const url = new URL(request.url);
  const page = (content: string) => render(request, { path: "/potd", prefs, title: f.potdPast, content: `<link rel="stylesheet" href="/static/mh.css"><link rel="stylesheet" href="/static/xh.css"><script src="/static/card.js" defer></script><h1 class="potd-title">${f.potdPast}</h1>${content}` });
  // ponytail: reads every game of the season (~1300 rows) per view; store the winners if D1 reads ever matter.
  const [games, scored] = await Promise.all([
    env.MH.prepare("SELECT * FROM games ORDER BY start_time_utc").all<GameRow>(),
    env.MH.prepare("SELECT game_id FROM game_score_stats").all<{ game_id: number }>(),
  ]);
  const withData = new Set(scored.results.map((r) => r.game_id));
  const started = games.results.filter((g) => Date.parse(g.start_time_utc) <= Date.now());
  const next = games.results.find((g) => !g.is_finished && Date.parse(g.start_time_utc) > Date.now());
  // A night without Game Score data would crown a goalie by default.
  const nights = clusters(started).filter((r) => roundDone(r, next?.start_time_utc) && r.some((g) => withData.has(g.game_id))).reverse();

  const tops = await Promise.all((["week", "month"] as Kind[]).map(async (kind) => {
    const saved = await periodTop(env.XH, env.MH, games.results, kind, t).catch((error) => (console.error("Period top three failed:", error), null));
    return saved?.picks.length ? `<div class="potd-grid" data-top="${kind}"${kind === "week" ? "" : " hidden"}>${topCards(saved, kind, t, prefs.lang)}</div>` : "";
  }));
  if (!tops[0]) tops[1] = tops[1].replace(" hidden", "");
  const topBox = tops.some(Boolean) ? `${tops[0] && tops[1] ? `<div class="seg potd-top-seg" role="group">${(["week", "month"] as Kind[]).filter((_, i) => tops[i]).map((k, i) => `<button type="button" data-show="${k}" aria-pressed="${i === 0}">${k === "week" ? f.weekLabel : f.monthLabel}</button>`).join("")}</div>` : ""}${tops.join("")}<script>document.querySelectorAll(".potd-top-seg button").forEach(function(b){b.onclick=function(){document.querySelectorAll(".potd-top-seg button").forEach(function(x){x.setAttribute("aria-pressed",String(x===b))});document.querySelectorAll("[data-top]").forEach(function(g){g.hidden=g.dataset.top!==b.dataset.show})}})</script>` : "";

  const pages = Math.max(1, Math.ceil(nights.length / PER_PAGE));
  const current = Math.min(pages, Math.max(1, Math.trunc(Number(url.searchParams.get("page"))) || 1));
  const from = (current - 1) * PER_PAGE;
  const shownNights = nights.slice(from, from + PER_PAGE);
  const saved = await savedCards(env.MH, shownNights.map((n) => n[0].game_id));
  const cards: string[] = [];
  // One night at a time: a few dozen parameters per query, and no burst towards the NHL API.
  for (const night of shownNights) {
    const card = await archiveCard(env.XH, env.MH, { date: night[0].date, saved: saved.get(night[0].game_id), load: async () => (await loadGames(env.MH, night)).data }, t, prefs.lang);
    if (card) cards.push(card);
  }
  if (!cards.length) return page(`<p class="potd-title">${f.potdNone}</p>`);

  const numbers = Array.from({ length: pages }, (_, i) => `<a href="/potd?page=${i + 1}"${i + 1 === current ? ' aria-current="page"' : ""}>${i + 1}</a>`).join("");
  const nav = `<nav class="potd-pages" aria-label="${f.potdPages}"><small>${from + 1}–${Math.min(from + PER_PAGE, nights.length)} / ${nights.length} ${f.potdNights}</small>${pages > 1 ? `<div>${numbers}</div>` : ""}</nav>`;
  return page(`${topBox}${nav}<div class="potd-grid">${cards.join("")}</div>${pages > 1 ? nav : ""}`);
};
