// A team's card: the classic xHockey card (profile with ranks, forecast, WAR by player).
import { dictFor, segmented } from "../_shared/layout.ts";
import { flipCard, swappable, heroStar, teamFront, teamSections } from "../_shared/cardExtras.ts";
import { chartPoints, chartSection, chartState } from "../_shared/xh/chart.ts";
import { CONFERENCES } from "../_shared/xh/divisions.ts";
import type { Env } from "../_shared/auth.ts";
import { cardPage } from "../player/[id].ts";
import type { Row } from "../_shared/xh/stats.ts";
import { WAR_KEYS, forecast, playoffShare, statsTable, summary, warSummary, type Opponents } from "../_shared/xh/teamCard.ts";
import { seasonLabel } from "../_shared/xh/table.ts";
import { TEAM_NAMES, teamColor } from "../_shared/xh/teamColors.ts";

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const missing = () => cardPage(request, "/standings", "Team", `<p class="empty-note">${dictFor(request).notFound}</p>`, 404);
  const abbrev = String(params.abbrev).toUpperCase();
  if (!/^[A-Z]{3}$/.test(abbrev)) return missing();
  const q = new URL(request.url).searchParams, chart = chartState(q);
  // ponytail: reads the season's ~900 skater_rows to filter by team; an index if the read quota ever gets close
  const skaters = async (season: number) => chartSection({
    action: `/team/${abbrev}`, hidden: { season: String(season) }, state: chart, season, team: abbrev,
    points: chartPoints((await env.XH.prepare(`SELECT id, name, gp, headshot AS image, json_extract(data, ?) AS stats
        FROM skater_rows WHERE season = ? AND "window" = ? AND team = ?`).bind(`$."${chart.strength}"`, season, chart.games, abbrev).all<Row>()).results, chart, true),
  });
  // chart.js asks for the chart alone, so a filter change costs only its query
  if (q.has("fragment") && /^\d{8}$/.test(q.get("season") ?? "")) {
    return new Response(await skaters(Number(q.get("season"))), { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  const stored = (await env.XH.prepare(`WITH RECURSIVE s(season) AS (
      SELECT MAX(season) FROM team_rows
      UNION ALL SELECT (SELECT MAX(season) FROM team_rows WHERE season < s.season) FROM s WHERE season IS NOT NULL
    ) SELECT t.season, t."window" AS span, gp, json_extract(data, '$.all') AS stats
      FROM s CROSS JOIN team_rows t ON t.season = s.season AND t."window" IN ('season', 'l10') AND t.abbrev = ?
      ORDER BY t.season DESC`).bind(abbrev).all<Row>()).results;
  const rows: Row[] = stored.map(({ stats, ...row }) => ({ ...row, ...JSON.parse(String(stats ?? "{}")) }));
  const seasons = rows.filter((r) => r.span === "season").map((r) => Number(r.season));
  if (!seasons.length) return missing();
  const asked = Number(q.get("season"));
  const selected = seasons.includes(asked) ? asked : seasons[0];
  const find = (span: string) => rows.find((r) => r.season === selected && r.span === span);
  const players = (await env.XH.prepare(`SELECT id, name, position, gp, json_extract(data, '$.all.war') AS war,
        ${["ev_off", "ev_def", "pp_off", "pk_def", "pen", "shoot"].map((k) => `json_extract(data, '$.all.${k}') AS ${k}`).join(", ")}
      FROM war_rows WHERE season = ? AND "window" = 'season' AND team = ?`).bind(selected, abbrev).all<Row>()).results;
  const storedOdds = await env.XH.prepare("SELECT as_of, data FROM playoff_odds WHERE abbrev = ? AND season = ?").bind(abbrev, selected).first<Row>().catch(() => null);
  const odds = storedOdds ? { as_of: storedOdds.as_of, ...JSON.parse(String(storedOdds.data)) } as Row : undefined;
  const against = odds ? await env.XH.prepare("SELECT data FROM playoff_opponents WHERE abbrev = ? AND season = ?").bind(abbrev, selected).first<Row>().catch(() => null) : null;
  const opponents: Opponents = against ? JSON.parse(String(against.data)) : {};
  const season = find("season")!;
  // WAR has no stored ranks, so rank it here from every team's season row (about 32 rows).
  const league = (await env.XH.prepare(`SELECT abbrev, ${WAR_KEYS.map((k) => `json_extract(data, '$.all.${k}') AS ${k}`).join(", ")}
      FROM team_rows WHERE season = ? AND "window" = 'season'`).bind(selected).all<Row>()).results;
  const mates = Object.values(CONFERENCES).flatMap(Object.entries).find(([, teams]) => (teams as string[]).includes(abbrev))?.[1] as string[] | undefined ?? [];
  const warRanks = Object.fromEntries(WAR_KEYS.map((k) => {
    const better = (rows: Row[]) => 1 + rows.filter((r) => Number(r[k]) > Number(league.find((t) => t.abbrev === abbrev)?.[k])).length;
    return [k, [better(league), better(league.filter((t) => mates.includes(String(t.abbrev))))]];
  }));
  const wars = new Map(players.map((p) => [Number(p.id), p]));
  const { top, main } = await teamSections(env, abbrev, selected, season, wars);
  const division = Object.values(CONFERENCES).flatMap(Object.entries).find(([, teams]) => (teams as string[]).includes(abbrev))?.[0] ?? "";
  const nav = `<nav class="season-picker" aria-label="Season">${segmented("Season", seasons.map((x) => ({ label: seasonLabel(x), on: x === selected, href: `?season=${x}#card` })))}<a class="filter-btn compare-link" href="/compare?type=teams&amp;season=${selected}&amp;id=${abbrev}">Compare</a></nav>`;
  const color = teamColor(abbrev);
  return cardPage(request, "/teams", TEAM_NAMES[abbrev] ?? abbrev,
    flipCard(swappable(teamFront(abbrev, season, division, odds ? playoffShare(odds) : null)), swappable(summary(abbrev, selected, season, nav, odds)), color, await heroStar(request, env, "team", abbrev))
      + swappable(top + main + statsTable(season, find("l10"), warRanks) + warSummary(season) + (odds ? forecast(abbrev, odds, opponents) : "") + await skaters(selected)), 200, `--team:${color}`);
};
