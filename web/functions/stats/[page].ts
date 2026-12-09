// Advanced stat tables from xHockey classic: players, goalies, teams, lines.
import { getSession, type Env } from "../_shared/auth.ts";
import { dictFor, escapeHtml, render } from "../_shared/layout.ts";
import { GOALIES, LINES, SKATERS, TEAMS } from "../_shared/xh/table.ts";
import { chartPage, oddsPage, viewTabs } from "../_shared/xh/teamViews.ts";
import { who } from "../_shared/cardExtras.ts";
import { lineNames, logo, playerName, tablePage } from "../_shared/xh/tablePage.ts";

const crest = (abbrev: string) => `<span title="${abbrev}">${logo(abbrev, 26)}<span class="sr-only">${abbrev}</span></span>`;
// Favorite star: shown to signed-in users, toggled in place by stats.js (plain form post without it).
const star = (row: Record<string, number | string>, goalie: boolean, favs: Set<number> | null, next: string) => {
  if (!favs) return "";
  const on = favs.has(Number(row.id));
  return `<form method="post" action="/favorites" class="fav-star"><input type="hidden" name="player" value="${Number(row.id)}">${goalie ? `<input type="hidden" name="goalie" value="1">` : ""}<input type="hidden" name="next" value="${escapeHtml(next)}"><button name="action" value="${on ? "remove" : "add"}" aria-pressed="${on}" aria-label="Favorite">${on ? "★" : "☆"}</button></form>`;
};
const person = (goalie: boolean, favs: Set<number> | null, next: string) => (row: Record<string, number | string>) =>
  `<span class="team-cell">${star(row, goalie, favs, next)}${who(Number(row.id), String(row.name), String(row.headshot ?? ""), String(row.nation ?? ""), undefined, `${crest(escapeHtml(String(row.team)))}<small class="jersey">${escapeHtml(String(row.position))}</small>`)}</span>`;

/** Nationality by player id from the rosters (D1 takes 100 bound values a query). */
const nations = (roster: string) => async (env: Env, rows: Record<string, number | string>[]) => {
  const ids = [...new Set(rows.map((r) => Number(r.id)))];
  const parts: number[][] = [];
  for (let i = 0; i < ids.length; i += 80) parts.push(ids.slice(i, i + 80));
  const found = new Map<number, string>();
  await Promise.all(parts.map(async (part) => {
    try {
      const { results } = await env.MH.prepare(`SELECT player_id AS id, nationality AS n FROM ${roster} WHERE player_id IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ id: number; n: string }>();
      for (const r of results) found.set(r.id, r.n);
    } catch (error) {
      console.error("Nationality lookup failed:", error);
    }
  }));
  for (const r of rows) r.nation = found.get(Number(r.id)) ?? "";
};

const pages = (favs: Set<number> | null, next: string): Record<string, PagesFunction<Env>> => ({
  players: tablePage({ ...SKATERS, key: "players", title: "Players", nameLabel: "Player", table: "skater_rows", teamGames: true, team: (r) => String(r.team), nameCell: person(false, favs, next), enrich: nations("team_roster_skaters") }),
  goalies: tablePage({ ...GOALIES, key: "goalies", title: "Goalies", nameLabel: "Goalie", table: "goalie_rows", teamGames: true, team: (r) => String(r.team), nameCell: person(true, favs, next), enrich: nations("team_roster_goalies") }),
  lines: tablePage({ ...LINES, key: "lines", title: "Lines", nameLabel: "Players", table: "line_rows", team: (r) => String(r.team), nameCell: (r) => `<span class="team-cell">${crest(escapeHtml(String(r.team)))}${lineNames(r)}</span>` }),
  teams: tablePage({ ...TEAMS, extraTab: viewTabs(), key: "teams", title: "Teams", nameLabel: "Team", table: "team_rows", team: (r) => String(r.abbrev),
    nameCell: (r) => { const a = escapeHtml(String(r.abbrev)); return `<span class="team-cell">${logo(a, 26)}<a href="/team/${a}">${a}</a></span>`; } }),
});

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const url = new URL(request.url);
  const kind = String(context.params.page);
  if (kind === "players" || kind === "goalies") {
    const user = (await getSession(request, env))?.username;
    const favs = user ? new Set((await env.MH.prepare("SELECT player_id FROM favorite_players WHERE username = ?").bind(user).all<{ player_id: number }>()).results.map((r) => r.player_id)) : null;
    return pages(favs, url.pathname + url.search)[kind](context);
  }
  if (kind === "teams") {
    const tab = url.searchParams.get("tab");
    if (tab === "odds") return oddsPage(request, env);
    if (tab === "chart") return chartPage(request, env);
  }
  const page = pages(null, "")[kind];
  if (page) return page(context);
  const t = dictFor(context.request);
  return render(context.request, { path: new URL(context.request.url).pathname, title: t.notFound, status: 404, content: `<h1>${t.notFound}</h1>` });
};
