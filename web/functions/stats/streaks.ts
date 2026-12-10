// Points streaks: running streaks (>= 5 games) and every streak of the season of >= 8 games.
// Rows come from MH's sync_streaks (table point_streaks); a player can have several "best" streaks.
import type { Env } from "../_shared/auth.ts";
import { shortDate } from "../_shared/dates.ts";
import { dicts } from "../_shared/i18n.ts";
import { escapeHtml as esc, render, segmented } from "../_shared/layout.ts";
import { readPrefs } from "../_shared/prefs.ts";
import { logo } from "../_shared/xh/tablePage.ts";

interface Row { player_id: number; name: string; team_abbrev: string; headshot: string | null; games: number; goals: number; assists: number; points: number; start_date: string; end_date: string; ongoing: number }

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang].streaks;
  const best = new URL(request.url).searchParams.get("view") === "best";
  const { results } = await env.MH.prepare(
    `SELECT p.player_id, p.name, p.team_abbrev, s.headshot, p.games, p.goals, p.assists, p.points, p.start_date, p.end_date, p.ongoing
     FROM point_streaks p LEFT JOIN skater_season_stats s ON s.player_id = p.player_id
     WHERE p.kind = ? AND p.season_id = (SELECT MAX(season_id) FROM point_streaks)
     ORDER BY p.games DESC, p.points DESC, p.name`,
  ).bind(best ? "best" : "active").all<Row>().catch(() => ({ results: [] as Row[] }));
  const rows = results.map((r, i) => `<tr><td>${i + 1}</td><td><a class="ps-p" href="/player/${r.player_id}">${r.headshot ? `<img class="h" src="${esc(r.headshot)}" alt="" loading="lazy" width="36" height="36">` : `<span class="h"></span>`}<span><b>${esc(r.name)}</b><small>${logo(r.team_abbrev, 16)}${esc(r.team_abbrev)}</small></span></a></td><td class="ps-s">${best && r.ongoing ? `<span class="live" title="${t.still}"></span>` : ""}<span class="ps-n">${r.games}</span></td><td>${r.goals}</td><td>${r.assists}</td><td>${r.points}</td><td class="ps-r">${shortDate(r.start_date, prefs.lang)} – ${shortDate(r.end_date, prefs.lang)}</td></tr>`).join("");
  return render(request, {
    path: "/stats/streaks", prefs, title: t.title,
    content: `<link rel="stylesheet" href="/static/mh.css"><link rel="stylesheet" href="/static/xh.css?v=20261210c"><h1>${t.title}</h1><p class="sub">${t.sub}</p>
${segmented(t.title, [{ label: t.ongoing, on: !best, href: "/stats/streaks" }, { label: t.best, on: best, href: "/stats/streaks?view=best" }])}
<p class="sub">${t.note(5, 8)}</p>
<section class="panel ps-card">${rows ? `<table class="ps-t"><thead><tr><th>#</th><th>${t.player}</th><th>${t.streak}</th><th>G</th><th>A</th><th>P</th><th>${t.dates}</th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="empty">${t.none}</p>`}</section>`,
  });
};
