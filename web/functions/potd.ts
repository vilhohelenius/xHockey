// Archive of Players of the Day, two weeks per page, newest first.
import type { Env } from "./_shared/auth.ts";
import { addDays, dayLabel, helsinkiToday } from "./_shared/dates.ts";
import { pastBest } from "./_shared/frontStats.ts";
import { dicts } from "./_shared/i18n.ts";
import { escapeHtml as esc, render } from "./_shared/layout.ts";
import { getCachedBoxScores } from "./_shared/mh/boxScoreCache.ts";
import { clusters, roundDone } from "./_shared/mh/dayGames.ts";
import type { GameRow } from "./_shared/mh/types.ts";
import { readPrefs, spoilerOn } from "./_shared/prefs.ts";

const DAYS = 14;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const f = t.front;
  const url = new URL(request.url);
  const page = (content: string) => render(request, { path: "/potd", prefs, title: f.potdPast, content: `<link rel="stylesheet" href="/static/xh.css"><h1>${f.potdPast}</h1>${content}` });
  // Spoiler shield: results only when asked for.
  if (spoilerOn(request) && url.searchParams.get("show") !== "1") return page(`<p><a class="btn" href="/potd?show=1">${t.game.showScore}</a></p>`);

  const today = helsinkiToday();
  const asked = url.searchParams.get("before") ?? "";
  const before = /^\d{4}-\d\d-\d\d$/.test(asked) && !Number.isNaN(Date.parse(asked)) && asked <= today ? asked : addDays(today, 1);
  // ponytail: a night crossing the page edge is judged in two halves; widen the query and trim if it ever shows.
  const { results } = await env.MH.prepare("SELECT * FROM games WHERE date >= ? AND date < ? ORDER BY start_time_utc")
    .bind(addDays(before, -DAYS), before).all<GameRow>();
  const started = results.filter((g) => Date.parse(g.start_time_utc) <= Date.now());
  const next = results.find((g) => !g.is_finished && Date.parse(g.start_time_utc) > Date.now());
  const rounds = clusters(started).filter((r) => roundDone(r, next?.start_time_utc));
  // D1 allows 100 bound parameters per query.
  const ids = rounds.flat().map((g) => g.game_id);
  const boxes = new Map((await Promise.all(Array.from({ length: Math.ceil(ids.length / 90) }, (_, i) => getCachedBoxScores(env.MH, ids.slice(i * 90, i * 90 + 90))))).flatMap((m) => [...m]));
  const nights = rounds.map((r) => r.map((game) => ({ game, box: boxes.get(game.game_id) ?? null })));
  const best = (await Promise.all(Array.from({ length: Math.ceil(nights.length / 5) }, (_, i) => pastBest(env.MH, nights.slice(i * 5, i * 5 + 5), t)))).reverse().flat();

  const show = url.searchParams.get("show") === "1" ? "&show=1" : "";
  const rows = best.map(({ date, best: p }) => `<li><a href="/games/${p.game}?show=1"><small>${esc(dayLabel(date, prefs.lang))}</small><img src="${esc(p.headshot)}" alt="" width="48" height="48" loading="lazy"><b>${esc(p.name)}<small>${esc(p.team)}</small></b><span class="potd-tiles">${p.tiles.map(([label, value]) => `<span><small>${label}</small>${esc(value)}</span>`).join("")}</span></a></li>`).join("");
  const nav = `<p class="potd-nav">${before <= today ? `<a class="btn" href="/potd?before=${addDays(before, DAYS)}${show}">${f.potdNewer}</a>` : "<span></span>"}<a class="btn" href="/potd?before=${addDays(before, -DAYS)}${show}">${f.potdOlder}</a></p>`;
  return page(`${rows ? `<ul class="potd-list">${rows}</ul>` : `<p>${f.potdNone}</p>`}${nav}`);
};
