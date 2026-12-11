// Top bar search: teams and players. Returns an HTML fragment for the dropdown, or a full page without JS.
import { likeName } from "./_shared/finnishNames.ts";
import type { Env } from "./_shared/auth.ts";
import { dictFor, escapeHtml as esc, render } from "./_shared/layout.ts";


export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 40).replace(/[%_]/g, "");
  const t = dictFor(request);
  let hits = "";
  if (q.length >= 2) {
    const like = likeName(q);
    const players = (table: string) => env.MH.prepare(`SELECT player_id, name, team_abbrev FROM ${table} WHERE name LIKE ? ORDER BY games_played DESC LIMIT 6`).bind(like).all<{ player_id: number; name: string; team_abbrev: string }>();
    const [teams, ...found] = await Promise.all([
      env.MH.prepare("SELECT abbrev, name, logo FROM standings_rows WHERE name LIKE ?1 OR abbrev = ?2 LIMIT 4").bind(like, q.toUpperCase()).all<{ abbrev: string; name: string; logo: string }>(),
      // 3+ letters before the roster scan
      ...(q.length >= 3 ? [players("team_roster_skaters"), players("team_roster_goalies")] : []),
    ]);
    hits = teams.results.map((x) => `<a href="/team/${esc(x.abbrev)}"><img src="${esc(x.logo)}" alt="">${esc(x.name)}</a>`).join("") +
      found.flatMap((r) => r.results as { player_id: number; name: string; team_abbrev: string }[])
        .map((p) => `<a href="/player/${p.player_id}">${esc(p.name)}<small>${esc(p.team_abbrev)}</small></a>`).join("");
  }
  const body = `<div class="results-list">${hits || (q.length >= 2 ? `<p>${t.top.noMatch}</p>` : "")}</div>`;
  if (url.searchParams.has("part")) return new Response(body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, max-age=60" } });
  return render(request, { path: "/search", title: t.top.search, content: `<h1>${t.top.search}</h1><form action="/search" role="search" class="search-page"><input type="search" name="q" value="${esc(q)}" placeholder="${t.top.search}" aria-label="${t.top.search}" maxlength="40" autofocus></form><section class="card search-hits">${body}</section>` });
};
