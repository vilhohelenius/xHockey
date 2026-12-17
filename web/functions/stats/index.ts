// Stats overview: the leaders of each stats page as cards, plus milestone watch, point streaks, compare and career.
// Reads the newest season's stored rows (about 3k rows per view) and the active careers (about 1k).
import type { Env } from "../_shared/auth.ts";
import { dictFor, escapeHtml as esc, render, segmented } from "../_shared/layout.ts";
import { nearMarks, within, type Career, type Stat } from "../_shared/milestoneWatch.ts";
import { formatValue, sortRows } from "../_shared/xh/table.ts";
import { GOALIE_TABS, LINE_TABS, SKATER_TABS, TEAM_TABS, type Column, type Row } from "../_shared/xh/stats.ts";
import { lineNames, logo } from "../_shared/xh/tablePage.ts";

const col = (tab: { columns: (s: "for") => Column[] }, key: string) => tab.columns("for").find((c) => c.key === key)!;
const crest = (abbrev: string) => `<span class="ov-crest">${logo(abbrev, 150)}</span>`;

interface Who { lead: string; name: string; sub: string; small: string }
const player = (r: Row): Who => {
  const a = esc(String(r.team)), link = (text: string) => `<a href="/player/${Number(r.id)}">${esc(text)}</a>`;
  const mug = r.headshot ? `<img class="ov-mug" src="${esc(String(r.headshot))}" alt="" width="84" height="84" loading="lazy">` : "";
  return { lead: mug + crest(a), name: link(String(r.name)), sub: `${a} · ${r.gp} GP`, small: `${logo(a, 22)}${link(String(r.name))}` };
};
const team = (r: Row): Who => {
  const a = esc(String(r.abbrev)), link = `<a href="/team/${a}">${a}</a>`;
  return { lead: crest(a), name: link, sub: `${r.gp} GP`, small: `${logo(a, 22)}${link}` };
};
const line = (r: Row): Who => {
  const a = esc(String(r.team));
  return { lead: crest(a), name: lineNames(r), sub: `${a} · ${r.gp} GP`, small: `${logo(a, 22)}${lineNames(r)}` };
};

/** Leader with a big number, then ranks 2-5 with bars relative to the leader. */
function card(label: string, note: string, rows: Row[], column: Column, href: string, who: (r: Row) => Who): string {
  const top = sortRows(rows, column, "total", "desc").filter((r) => column.value(r, "total") !== null).slice(0, 5);
  if (!top.length) return "";
  const v = (r: Row) => column.value(r, "total")!;
  const f = (r: Row) => formatValue(v(r), column.format, "total") + (column.format === "pct" ? "%" : "");
  const first = who(top[0]), max = Math.abs(v(top[0])) || 1;
  return `<article class="ov-card"><div class="ov-lead"><div class="ov-label">${label}<em>${note}</em></div>${first.lead}
    <div class="ov-who"><strong>${first.name}</strong><small>${first.sub}</small></div><div class="ov-big">${f(top[0])}</div></div>
    <ol>${top.slice(1).map((r, i) => `<li><b>${i + 2}</b>${who(r).small}<span class="ov-v">${f(r)}</span><span class="ov-bar"><i style="width:${Math.max(4, Math.min(100, (100 * Math.abs(v(r))) / max)).toFixed(0)}%"></i></span></li>`).join("")}</ol>
    <a class="ov-go" href="${esc(href)}">Full list →</a></article>`;
}

const section = (cat: string, title: string, href: string, more: string, cards: string[]) =>
  `<section class="ov-cat" style="--c:var(--c-${cat})"><div class="ov-head"><h2>${title}</h2><a href="${href}">${more} →</a></div><div class="ov-row">${cards.join("")}</div></section>`;

const STAT: Record<Stat, string> = { p: "P", g: "G", gp: "GP", w: "W" };

/** Active players near a round career number, as list items. */
const milestoneItems = (rows: Career[]) => rows.map((r) => {
  const n = r as ReturnType<typeof nearMarks>[number], range = within(n.stat, Boolean(n.goalie));
  return `<li><img class="ov-face" src="https://assets.nhle.com/mugs/nhl/latest/${n.player_id}.png" alt="" width="26" height="26" loading="lazy"><span class="ov-name"><a href="/player/${n.player_id}">${esc(n.name)}</a>${n.team ? logo(esc(n.team), 18) : ""}</span><span class="ov-v">${n.mark} ${STAT[n.stat]}<small>${n.left} to go</small></span><span class="ov-bar"><i style="width:${Math.round((100 * (range - n.left + 1)) / (range + 1))}%"></i></span></li>`;
}).join("");

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const t = dictFor(request);
  const l10 = new URL(request.url).searchParams.get("window") === "l10";
  const window = l10 ? "l10" : "season";
  const season = await env.XH.prepare("SELECT MAX(season) AS s FROM skater_rows").first<number>("s");
  const read = (table: string, strength: string, w = window) => env.XH.prepare(`SELECT *, json_extract(data, '$."${strength}"') AS stats FROM ${table} WHERE season = ? AND "window" = ?`)
    .bind(season, w).all<Row>().then(({ results }) => results.map(({ data, stats, ...r }): Row => ({ ...r, ...JSON.parse(String(stats ?? "{}")), strength })));
  const [skaters, skaters5, goalies, teams, teamsAll, lines, war, teamGames, careers, streaks] = await Promise.all([
    read("skater_rows", "all"), read("skater_rows", "5on5"), read("goalie_rows", "all"), read("team_rows", "5on5"), read("team_rows", "all"), read("line_rows", "5on5", "season"),
    l10 ? Promise.resolve(new Map<unknown, Row>()) : env.XH.prepare(`SELECT id, json_extract(data, '$.all') AS stats FROM war_rows WHERE season = ? AND "window" = 'season'`).bind(season).all<Row>()
      .then(({ results }) => new Map(results.map((r) => [r.id, JSON.parse(String(r.stats)) as Row]))),
    env.XH.prepare(`SELECT MAX(gp) AS gp FROM team_rows WHERE season = ? AND "window" = ?`).bind(season, window).first<number>("gp"),
    env.MH.prepare("SELECT player_id, name, team, position, nation, goalie, gp, g, p, w FROM player_career WHERE active = 1 AND game_type = 2").all<Career>().then((r) => r.results).catch(() => [] as Career[]),
    env.MH.prepare(`SELECT player_id, name, team_abbrev, games, points FROM point_streaks WHERE kind = 'active' AND season_id = (SELECT MAX(season_id) FROM point_streaks) ORDER BY games DESC, points DESC LIMIT 5`)
      .all<Row>().then((r) => r.results).catch(() => [] as Row[]),
  ]);
  // Same default floor as the table pages: a quarter of the most games any team has played.
  const min = Math.round((teamGames ?? 0) / 4);
  const enough = (rows: Row[]) => rows.filter((r) => Number(r.gp) >= min);
  for (const r of skaters) { const own = war.get(r.id); if (own) Object.assign(r, own, { rated: 1 }); }
  if (!l10) for (const r of teamsAll) r.rated = 1;
  const w = l10 ? "&window=l10" : "", only = l10 ? "?window=l10" : "";
  const range = l10 ? "Last 10" : "Season", floor = `${range} · min ${min} GP`;

  const players = section("players", "Players", `/stats/players${only}`, "All players", [
    card("Points", floor, enough(skaters), col(SKATER_TABS.overview, "points"), `/stats/players?sort=points${w}`, player),
    card("Goals", floor, enough(skaters), col(SKATER_TABS.overview, "goals"), `/stats/players?sort=goals${w}`, player),
    l10 ? card("Box WAR", floor, enough(skaters), col(SKATER_TABS.box, "box_war"), "/stats/players?tab=box&window=l10", player)
      : card("WAR", floor, enough(skaters), col(SKATER_TABS.war, "war"), "/stats/players?tab=war", player),
    card("xGF% 5v5", `On ice · min ${min} GP`, enough(skaters5), col(SKATER_TABS.onice, "on_xgf_pct"), `/stats/players?tab=onice&strength=5on5${w}`, player),
  ]);
  const teamCards = section("teams", "Teams", `/stats/teams${only}`, "All teams", [
    card("xGF% 5v5", range, teams, col(TEAM_TABS.overview, "xgf_pct"), `/stats/teams${only}`, team),
    card("GF% − xGF%", `5v5 · ${range}`, teams, col(TEAM_TABS.overview, "gf_gap"), `/stats/teams?sort=gf_gap${w}`, team),
    l10 ? card("Points", range, teamsAll, col(TEAM_TABS.overview, "pts"), "/stats/teams?sort=pts&window=l10", team)
      : card("WAR", range, teamsAll, col(TEAM_TABS.war, "war"), "/stats/teams?tab=war", team),
    card("PDO", `5v5 · ${range}`, teams, col(TEAM_TABS.overview, "pdo"), `/stats/teams?sort=pdo${w}`, team),
  ]);
  const goalieCards = section("goalies", "Goalies", `/stats/goalies${only}`, "All goalies", [
    card("GSAx", floor, enough(goalies), col(GOALIE_TABS.overview, "gsax"), `/stats/goalies${only}`, player),
    card("SV%", floor, enough(goalies), col(GOALIE_TABS.overview, "sv_pct"), `/stats/goalies?sort=sv_pct${w}`, player),
    card("GSAx/100", floor, enough(goalies), col(GOALIE_TABS.overview, "gsax100"), `/stats/goalies?sort=gsax100${w}`, player),
  ]);
  // Lines are stored for the whole season only; the floor is a quarter of the most games a unit has played.
  const lineMin = Math.round(Math.max(0, ...lines.map((r) => Number(r.gp))) / 4);
  const units = (pos: string) => lines.filter((r) => r.position === pos && Number(r.gp) >= lineMin);
  const lineCards = section("lines", "Lines", "/stats/lines", "All lines", [
    card("Forward lines", `xGF% 5v5 · Season · min ${lineMin} GP`, units("F"), col(LINE_TABS.overview, "xgf_pct"), `/stats/lines?pos=F&mingp=${lineMin}`, line),
    card("Defense pairs", `xGF% 5v5 · Season · min ${lineMin} GP`, units("D"), col(LINE_TABS.overview, "xgf_pct"), `/stats/lines?pos=D&mingp=${lineMin}`, line),
    card("Most xGF", "Forward lines · 5v5 · Season", units("F"), col(LINE_TABS.overview, "xg_for"), "/stats/lines?pos=F&sort=xg_for", line),
  ]);

  const near = nearMarks(careers).slice(0, 6);
  const watch = `<article class="ov-card" style="--c:var(--c-more)"><div class="ov-label ov-pad">Milestone watch<em>Active players</em></div>${near.length ? `<ol class="ov-ms">${milestoneItems(near)}</ol>` : `<p class="ov-pad">Nobody is close right now.</p>`}
    <a class="ov-go" href="/stats/career?view=watch">All milestones →</a></article>`;
  const streakCard = `<article class="ov-card" style="--c:var(--c-players)"><div class="ov-label ov-pad">Point streaks<em>Running</em></div>${streaks.length ? `<ol class="ov-ms">${streaks.map((s) =>
    `<li>${logo(esc(String(s.team_abbrev)), 22)}<a href="/player/${Number(s.player_id)}">${esc(String(s.name))}</a><span class="ov-v">${s.games} GP<small>${s.points} P</small></span></li>`).join("")}</ol>` : `<p class="ov-pad">No running streaks.</p>`}
    <a class="ov-go" href="/stats/streaks">All streaks →</a></article>`;
  const mini = (cat: string, href: string, label: string, title: string, text: string) =>
    `<a class="ov-card ov-mini" style="--c:var(--c-${cat})" href="${href}"><div class="ov-label">${label}</div><h3>${title}</h3><p>${text}</p><span class="ov-go">Open →</span></a>`;

  return render(request, { path: "/stats", title: t.nav.stats, content: `<link rel="stylesheet" href="/static/stats.css"><div class="ov">
    <div class="ov-hero"><h1>${t.nav.stats}</h1>${segmented("Games", [{ label: "Season", on: !l10, href: "/stats" }, { label: "Last 10", on: l10, href: "/stats?window=l10" }])}</div>
    <form class="ov-search" action="/search" role="search"><input type="search" name="q" placeholder="${esc(t.top.search)}" aria-label="${esc(t.top.search)}" maxlength="40"></form>
    ${players}${teamCards}${goalieCards}${lineCards}
    ${section("more", "More", "/stats/career", "Career stats", [watch, streakCard,
      mini("teams", "/compare", "Compare", "Side by side", "Up to four players, goalies or teams in one table, per game and per 60."),
      mini("goalies", "/stats/career", "Career", "Whole careers", "Career totals of every NHL player, regular season and playoffs.")])}
    <p class="ov-note">${l10 ? "Each team's last 10 games. " : ""}Lines and WAR cover the whole season.</p>
  </div>` });
};
