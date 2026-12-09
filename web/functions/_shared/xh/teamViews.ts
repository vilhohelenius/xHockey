// Teams page tabs that are not a column group: the playoff odds and the for-against chart.
import type { Env } from "../auth.ts";
import { render } from "../layout.ts";
import { chartPoints, chartSection, chartState } from "./chart.ts";
import { oddsView } from "./oddsPage.ts";
import type { Row } from "./stats.ts";
import { TEAMS } from "./table.ts";

const VIEWS: Record<string, string> = { odds: "Playoff odds", chart: "Chart" };
export const viewTabs = (active = "") => Object.entries(VIEWS).map(([tab, label]) =>
  `<a class="standings-tab${tab === active ? ` active" aria-current="page` : ""}" href="/stats/teams?tab=${tab}">${label}</a>`).join("");
const ownTabs = (active: string) => `<nav class="standings-tab-picker" aria-label="Column groups">${Object.keys(TEAMS.tabs)
  .map((tab) => `<a class="standings-tab" href="/stats/teams${tab === "overview" ? "" : `?tab=${tab}`}">${TEAMS.tabs[tab].label}</a>`).join("")}${viewTabs(active)}</nav>`;
const shell = (request: Request, title: string, body: string) => render(request, { path: "/stats/teams", title,
  content: `<div class="stats-page"><link rel="stylesheet" href="/static/xh.css?v=20261209"><link rel="stylesheet" href="/static/stats.css"><link rel="stylesheet" href="/static/cards.css"><script src="/static/chart.js" defer></script>
    <div class="page-header"><h1>Teams</h1></div>${body}</div>` });

/** The stored Morning Hockey forecast for every team, with that season's standings. */
export async function oddsPage(request: Request, env: Env): Promise<Response> {
  const stored = await env.XH.prepare("SELECT abbrev, season, as_of, data FROM playoff_odds WHERE season = (SELECT MAX(season) FROM playoff_odds)")
    .all<Row>().then((r) => r.results).catch(() => []);
  const standings = stored.length ? (await env.XH.prepare(`SELECT abbrev, gp, json_extract(data, '$.all.pts') AS pts FROM team_rows WHERE season = ? AND "window" = 'season'`)
    .bind(stored[0].season).all<Row>()).results : [];
  const odds = new Map(stored.map(({ data, ...row }) => [String(row.abbrev), { ...row, ...JSON.parse(String(data)) } as Row]));
  return shell(request, "Playoff odds", `${ownTabs("odds")}
    ${odds.size ? oddsView(odds, new Map(standings.map((r) => [String(r.abbrev), r]))) : `<p class="empty-note">No forecast yet.</p>`}`);
}

/** One season's 32 rows. `fragment` answers chart.js with the section alone. */
export async function chartPage(request: Request, env: Env): Promise<Response> {
  const q = new URL(request.url).searchParams, state = chartState(q);
  const seasons = (await env.XH.prepare(`WITH RECURSIVE s(season) AS (
      SELECT MAX(season) FROM team_rows UNION ALL SELECT (SELECT MAX(season) FROM team_rows WHERE season < s.season) FROM s WHERE season IS NOT NULL
    ) SELECT season FROM s WHERE season IS NOT NULL`).all<Row>()).results.map((r) => Number(r.season));
  const season = seasons.includes(Number(q.get("season"))) ? Number(q.get("season")) : seasons[0];
  const rows = (await env.XH.prepare(`SELECT abbrev AS id, abbrev AS name, gp, json_extract(data, ?) AS stats FROM team_rows WHERE season = ? AND "window" = ?`)
    .bind(`$."${state.strength}"`, season, state.games).all<Row>()).results;
  const section = chartSection({ action: "/stats/teams", hidden: { tab: "chart" }, state, points: chartPoints(rows, state, false), season, seasons });
  if (q.has("fragment")) return new Response(section, { headers: { "content-type": "text/html; charset=utf-8" } });
  return shell(request, "Team chart", `${ownTabs("chart")}${section}`);
}
