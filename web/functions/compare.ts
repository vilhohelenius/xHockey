import type { Env } from "./_shared/auth.ts";
import { compareView, MAX, resolve, TYPES, type Item, type Option, type Type } from "./_shared/xh/compare.ts";
import { render } from "./_shared/layout.ts";
import { paceTeamGames, type Row } from "./_shared/xh/stats.ts";
import { TEAM_NAMES } from "./_shared/xh/teamColors.ts";

const parse = (json: unknown): Row => JSON.parse(String(json ?? "{}"));

const page = (request: Request, title: string, body: string) => render(request, { path: "/compare", title,
  content: `<div class="stats-page"><link rel="stylesheet" href="/static/stats.css"><link rel="stylesheet" href="/static/cards.css"><script src="/static/stats.js" defer></script>${body}</div>` });

// The suggestions are the season's ~900 war_rows names, which change once a day, but were read on every view
// (6.3M rows on a crawler's day). An isolate keeps them for 10 minutes; another isolate simply reads them again.
const NAMES_MS = 10 * 60_000;
const names = new Map<number, { at: number; rows: Promise<Row[]> }>();
function seasonPlayers(db: D1Database, season: number): Promise<Row[]> {
  const hit = names.get(season);
  if (hit && Date.now() - hit.at < NAMES_MS) return hit.rows;
  const rows = db.prepare(`SELECT id, name, team, position FROM war_rows WHERE season = ? AND "window" = 'season' ORDER BY name`)
    .bind(season).all<Row>().then((r) => r.results);
  names.set(season, { at: Date.now(), rows });
  rows.catch(() => { if (names.get(season)?.rows === rows) names.delete(season); }); // never keep a failed load
  return rows;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const asked = url.searchParams.get("type") ?? "";
  const type = (Object.hasOwn(TYPES, asked) ? asked : "skaters") as Type;
  const seasons = (await env.XH.prepare(`WITH RECURSIVE s(season) AS (
      SELECT MAX(season) FROM team_rows
      UNION ALL SELECT (SELECT MAX(season) FROM team_rows WHERE season < s.season) FROM s WHERE season IS NOT NULL
    ) SELECT season FROM s WHERE season IS NOT NULL`).all<{ season: number }>()).results.map((r) => r.season);
  if (!seasons.length) return page(request, "Compare", `<p class="empty-note">No data yet.</p>`);
  const wanted = Number(url.searchParams.get("season"));
  const season = seasons.includes(wanted) ? wanted : seasons[0];

  const players = type === "teams" ? [] : await seasonPlayers(env.XH, season);
  const options: Option[] = type === "teams"
    ? Object.entries(TEAM_NAMES).map(([id, name]) => ({ id, name, label: name }))
    : players.filter((p) => (p.position === "G") === (type === "goalies"))
        .map((p) => ({ id: String(p.id), name: String(p.name), label: `${p.name} (${p.team})` }));

  const valid = type === "teams" ? /^[A-Z]{3}$/ : /^\d+$/;
  const ids = [...new Set(url.searchParams.getAll("id").filter((id) => valid.test(id)))].slice(0, MAX);
  const typed = (url.searchParams.get("add") ?? "").trim().slice(0, 60);
  const added = typed ? (type === "teams" ? options.find((o) => o.id === typed)?.id : resolve(typed, options)) : undefined;
  if (added) { // to an address that can be shared and reloaded
    const next = new URLSearchParams([["type", type], ["season", String(season)],
      ...[...new Set([...ids, added])].slice(0, MAX).map((id) => ["id", id])]);
    return Response.redirect(`${url.origin}/compare?${next}`, 302);
  }

  const marks = ids.map(() => "?").join(",");
  const read = async (sql: string) => (ids.length
    ? (await env.XH.prepare(sql).bind(season, ...(type === "teams" ? ids : ids.map(Number))).all<Row>()).results : []);
  let items: Item[];
  if (type === "teams") {
    const rows = await read(`SELECT abbrev, gp, json_extract(data, '$.all') AS stats FROM team_rows
        WHERE season = ? AND "window" = 'season' AND abbrev IN (${marks})`);
    items = ids.filter((id) => Object.hasOwn(TEAM_NAMES, id)).map((id) => {
      const row = rows.find((r) => r.abbrev === id);
      return { id, name: TEAM_NAMES[id], team: id, row: row && { gp: row.gp, ...parse(row.stats) } };
    });
  } else {
    const wars = await read(`SELECT id, name, team, position, gp, json_extract(data, '$.all') AS stats FROM war_rows
        WHERE season = ? AND "window" = 'season' AND id IN (${marks})`);
    const saves = await read(`SELECT id, gp, json_extract(data, '$.all') AS stats FROM ${type === "goalies" ? "goalie_rows" : "skater_rows"}
        WHERE season = ? AND "window" = 'season' AND id IN (${marks})`);
    const played = type === "skaters" ? await paceTeamGames(env.XH, season) : new Map<string, number>();
    // a pick without a row this season has no name here, so it drops out
    items = ids.flatMap((id) => {
      const w = wars.find((r) => String(r.id) === id && (r.position === "G") === (type === "goalies"));
      if (!w) return [];
      const stats = parse(w.stats);
      const g = saves.find((r) => String(r.id) === id);
      const row = type === "goalies"
        ? { ...(g && parse(g.stats)), war: stats.war, gp: w.gp, strength: "all" }
        : { ...(g && parse(g.stats)), ...stats, gp: w.gp, team_gp: played.get(String(w.team)) ?? 0, position: w.position, strength: "all" };
      return [{ id, name: String(w.name), team: String(w.team), row: row as Row }];
    });
  }
  return page(request, "Compare", compareView(type, seasons, season, items, options, typed));
};
