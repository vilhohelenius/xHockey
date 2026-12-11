// A player's card: the classic xHockey card (percentiles, WAR by season, goalie shot stopping).
import { dictFor } from "../_shared/layout.ts";
import type { Env } from "../_shared/auth.ts";
import { fetchLanding, fetchSeasonXg, flipCard, heroStar, playerFront, playerSections, swappable } from "../_shared/cardExtras.ts";
import { nations } from "../_shared/mh/nations.ts";
import { teamColor } from "../_shared/xh/teamColors.ts";
import { render } from "../_shared/layout.ts";
import { playerCard } from "../_shared/xh/playerCard.ts";
import { paceTeamGames, type Row } from "../_shared/xh/stats.ts";

export const cardPage = (request: Request, path: string, title: string, content: string, status = 200, style = "") =>
{
  const res = render(request, { path, title, content: `<link rel="stylesheet" href="/static/mh.css"><link rel="stylesheet" href="/static/xh.css"><link rel="stylesheet" href="/static/stats.css"><link rel="stylesheet" href="/static/cards.css"><script src="/static/chart.js" defer></script><script src="/static/roster.js" defer></script><script src="/static/card.js" defer></script><div class="team-card" style="${style}">${content}</div>` });
  return status === 200 ? res : new Response(res.body, { status, headers: res.headers });
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const missing = () => cardPage(request, "/stats", "Player", `<p class="empty-note">${dictFor(request).notFound}</p>`, 404);
  const id = String(params.id);
  if (!/^\d+$/.test(id)) return missing();
  const [landing, stored] = await Promise.all([fetchLanding(Number(id)), env.XH.prepare(`WITH RECURSIVE s(season) AS (
      SELECT MAX(season) FROM war_rows
      UNION ALL SELECT (SELECT MAX(season) FROM war_rows WHERE season < s.season) FROM s WHERE season IS NOT NULL
    ) SELECT w.season, id, name, team, headshot, position, gp, json_extract(data, '$.all') AS stats
      FROM s CROSS JOIN war_rows w ON w.season = s.season AND w."window" = 'season' AND w.id = ?
      ORDER BY w.season DESC`).bind(Number(id)).all<Row>().then((r) => r.results)]);
  const nation = (await nations(env.MH, [Number(id)])).get(Number(id));
  if (landing && nation) landing.nationalityCode = nation;
  if (!stored.length) {
    if (!landing?.position) return missing();
    const color = teamColor(landing.currentTeamAbbrev ?? "");
    return cardPage(request, "/stats", `${landing.firstName?.default ?? ""} ${landing.lastName?.default ?? ""}`,
      flipCard(playerFront(landing, null), null, color, await heroStar(request, env, "player", id, landing.position === "G")) + playerSections(landing, [], await fetchSeasonXg(env.XH, Number(id), landing.position === "G")), 200, `--team:${color}`);
  }
  const rows: Row[] = stored.map(({ stats, ...row }) => ({ ...row, ...JSON.parse(String(stats)) }));
  const asked = Number(new URL(request.url).searchParams.get("season"));
  const found = rows.find((r) => r.season === asked);
  const row = found ?? rows[0];
  const goalie = row.position === "G"
    ? await env.XH.prepare(`SELECT gp, json_extract(data, '$.all') AS stats FROM goalie_rows WHERE season = ? AND "window" = 'season' AND id = ?`)
        .bind(row.season, Number(id)).first<Row>().catch(() => null)
    : null;
  const { card, rest } = playerCard(rows, found ? Number(row.season) : 0, goalie ? { gp: goalie.gp, ...JSON.parse(String(goalie.stats)) } : undefined);
  const xg = await fetchSeasonXg(env.XH, Number(id), row.position === "G");
  const color = teamColor(landing?.currentTeamAbbrev ?? String(row.team));
  const teamGp = (await paceTeamGames(env.XH, Number(rows[0].season))).get(landing?.currentTeamAbbrev ?? String(rows[0].team));
  return cardPage(request, "/stats", String(row.name), flipCard(playerFront(landing, row), swappable(card), color, await heroStar(request, env, "player", id, row.position === "G")) + playerSections(landing, rows, xg, teamGp) + swappable(rest), 200, `--team:${color}`);
};
