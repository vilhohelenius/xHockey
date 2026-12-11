// The filterable stat table page shared by Teams, Players and Goalies (ported from xHockey classic).
import { CONFERENCES } from "./divisions.ts";
import type { Env } from "../auth.ts";
import { escapeHtml, render } from "../layout.ts";
import { paceTeamGames, type Row, type Side, type Tab } from "./stats.ts";
import { formatValue, href, matches, parseState, searchNames, seasonLabel, shortName, sortRows, STRENGTHS, VIEWS, WINDOWS, type Spec, type State } from "./table.ts";
import { teamColor } from "./teamColors.ts";

export interface TablePage extends Spec {
  key: "teams" | "players" | "lines" | "goalies";
  title: string;
  nameLabel: string;
  table: string;
  extraTab?: string; // a link after the column tabs, to a view of its own
  teamGames?: boolean; // default minimum GP follows the teams' games
  team: (row: Row) => string;
  nameCell: (row: Row) => string;
  enrich?: (env: Env, rows: Row[]) => Promise<void>; // adds what the name cell shows (nationality)
}

export const logo = (abbrev: string, size: number) => ["light", "dark"].map((v) =>
  `<img class="tl-${v}" src="https://assets.nhle.com/logos/nhl/svg/${abbrev}_${v}.svg" alt="" width="${size}" height="${size}" loading="lazy">`).join("");

/** Full name, swapped for the short one by CSS on narrow screens (screen readers keep the full name). */
export const playerName = (name: string) =>
  `<span class="name-full">${escapeHtml(name)}</span><span class="name-short" aria-hidden="true">${escapeHtml(shortName(name))}</span>`;

/** A unit's players as card links: surnames in a row, on narrow screens "C. McDavid" one under another. */
export function lineNames(row: Row): string {
  const players = row.players ? String(row.players).split("|") : [];
  const surnames = String(row.name).split(" – ");
  if (!players.length) return `<span>${escapeHtml(String(row.name))}</span>`;
  return `<span class="line-names">${players.map((p, i) => {
    const [id, full] = p.split(":");
    return `<a href="/player/${Number(id)}"><span class="name-full">${escapeHtml(surnames[i] ?? full)}</span><span class="name-short" aria-hidden="true">${escapeHtml(shortName(full))}</span></a>`;
  }).join(`<span class="line-sep"> – </span>`)}</span>`;
}

const option = (value: string | number, label: string, selected: boolean) =>
  `<option value="${value}"${selected ? " selected" : ""}>${label}</option>`;

const options = (map: object, current: string) =>
  Object.entries(map).map(([v, l]) => option(v, String(l), v === current)).join("");

function segmented(name: string, map: object, current: string): string {
  return `<fieldset class="toggle-group"><legend class="sr-only">${name}</legend>${Object.entries(map)
    .map(([v, l]) => `<label class="toggle-segment"><input type="radio" name="${name}" value="${v}"${v === current ? " checked" : ""}>${l}</label>`)
    .join("")}</fieldset>`;
}

/** Team checkboxes in one column per division, with buttons that select a whole conference or division. */
function teamList(picked: string[], abbrevs: string[]): string {
  const group = (label: string, teams: string[], css: string) =>
    `<button type="button" class="${css}" data-teams="${teams.join(" ")}">${label}</button>`;
  const conferences = Object.entries(CONFERENCES).map(([name, divisions]) => group(name, Object.values(divisions).flat(), "filter-btn conf-btn"));
  const columns = Object.values(CONFERENCES).flatMap((divisions) => Object.entries(divisions)).map(([name, teams]) => `
    <div class="division">${group(name, teams, "division-btn")}
      ${teams.filter((a) => abbrevs.includes(a)).map((a) => `<label><input type="checkbox" name="team" value="${a}"${picked.includes(a) ? " checked" : ""}>${logo(a, 20)}${a}</label>`).join("")}
    </div>`);
  return `${conferences.join("")}${columns.join("")}`;
}

function filters(config: TablePage, state: State, seasons: number[], abbrevs: string[], defaultGp: number, names: string[], countries: string[]): string {
  const columns = config.tabs[state.tab].columns(state.side);
  const active = [state.strength !== (config.tabs[state.tab].strength ?? config.strength), state.window !== "season", state.view !== "total", state.season !== seasons[0], state.teams.length > 0, state.draft !== "", state.nation !== "", state.pos !== parseState(new URLSearchParams(), seasons, config).pos, state.q !== "", state.mingp !== null].filter(Boolean).length;
  return `
  <details class="filter-panel">
    <summary class="filter-btn">Filters and sorting${active ? ` (${active})` : ""}</summary>
    <form class="table-filters" method="get">
      <input type="hidden" name="tab" value="${state.tab}">
      <input type="hidden" name="side" value="${state.side}">
      <select name="season" aria-label="Season">${seasons.map((s) => option(s, seasonLabel(s), s === state.season)).join("")}</select>
      ${config.fixed ? `<span class="filter-note">5on5, whole season</span>` : `<select name="strength" aria-label="Strength">${options(STRENGTHS, state.strength)}</select>
      ${segmented("window", WINDOWS, state.window)}`}
      ${segmented("view", VIEWS, state.view)}
      ${config.skaters ? `<select name="pos" aria-label="${config.fixed ? "Unit" : "Position"}">${options(config.positions!, state.pos)}</select>
      <input type="search" name="q" aria-label="Player name" placeholder="Search player" value="${escapeHtml(state.q)}" maxlength="40" list="player-names" autocomplete="off">
      <datalist id="player-names"></datalist>
      <template id="all-names">${names.map((n) => `<option value="${escapeHtml(n)}"></option>`).join("")}</template>` : ""}
      ${config.draft ? `<select name="draft" aria-label="Draft year">${option("", "All draft years", !state.draft)}${option("none", "Undrafted", state.draft === "none")}${Array.from({ length: Math.floor(seasons[0] / 10000) - 1996 }, (_, i) => String(Math.floor(seasons[0] / 10000) - i)).map((y) => option(y, `Draft ${y}`, y === state.draft)).join("")}</select>` : ""}
      ${config.draft ? `<select name="nation" aria-label="Country">${option("", "All countries", !state.nation)}${countries.map((c) => option(c, c, c === state.nation)).join("")}</select>` : ""}
      <details class="multi-select">
        <summary class="filter-btn">Teams${state.teams.length ? ` (${state.teams.length})` : ""}</summary>
        <div class="multi-select-list">
          ${teamList(state.teams, abbrevs)}
          <button type="submit" class="filter-btn active">Apply</button>
        </div>
      </details>
      <label class="min-gp">Min GP <input type="text" inputmode="numeric" name="mingp" size="3" value="${state.mingp ?? ""}" placeholder="${defaultGp || ""}"></label>
      <span class="sort-controls">
        <select name="sort" aria-label="Sort by">${option("name", `Sort: ${config.nameLabel}`, state.sort === "name")}${columns.map((c) => option(c.key, `Sort: ${c.label}`, c.key === state.sort)).join("")}</select>
        <select name="dir" aria-label="Sort direction">${options({ desc: "High to low", asc: "Low to high" }, state.dir)}</select>
      </span>
      <noscript><button type="submit" class="filter-btn active">Apply</button></noscript>
    </form>
  </details>`;
}

function table(config: TablePage, rows: Row[], state: State, seasons: number[]): string {
  const columns = config.tabs[state.tab].columns(state.side);
  const header = (key: string, label: string, help?: string) => {
    const sorted = state.sort === key;
    const first = key === "name" ? "asc" : "desc";
    const dir = sorted ? (state.dir === "asc" ? "desc" : "asc") : first;
    const info = help
      ? `<button type="button" class="info-btn" popovertarget="help-${key}" aria-label="About ${label}">ⓘ</button><div id="help-${key}" class="help-pop" popover><b>${label}</b><p>${help}</p></div>`
      : "";
    return `<th scope="col"${sorted ? ` class="sort-${state.dir}" aria-sort="${state.dir}ending"` : ""}${help ? ` title="${escapeHtml(help)}"` : ""}><a href="${href(state, { sort: key, dir }, seasons)}">${label}</a>${info}</th>`;
  };
  const body = rows.map((row, i) => `<tr id="r${i + 1}" style="--team:${teamColor(config.team(row))}"><td class="col-rank">${i + 1}</td>
      <th scope="row">${config.nameCell(row)}</th>
      ${columns.map((c) => `<td${c.key === state.sort ? ' class="stat-strong"' : ""}>${formatValue(c.value(row, state.view), c.format, state.view)}</td>`).join("")}</tr>`);
  return `<div class="table-wrap" tabindex="0" role="region" aria-label="${config.title} statistics">
    <table class="porssi-table">
      <thead><tr><th class="col-rank" scope="col">#</th>${header("name", config.nameLabel)}${columns.map((c) => header(c.key, c.label, c.help)).join("")}</tr></thead>
      <tbody>${body.join("")}</tbody>
    </table>
  </div>`;
}

export const tablePage = (config: TablePage): PagesFunction<Env> => async ({ request, env }) => {
  const { key, title, tabs } = config;
  // Jumps along the primary key, one row read per season; SELECT DISTINCT would read the whole table.
  const seasons = (await env.XH.prepare(`WITH RECURSIVE s(season) AS (
      SELECT MAX(season) FROM ${config.table}
      UNION ALL SELECT (SELECT MAX(season) FROM ${config.table} WHERE season < s.season) FROM s WHERE season IS NOT NULL
    ) SELECT season FROM s WHERE season IS NOT NULL`).all<{ season: number }>()).results.map((r) => r.season);
  const heading = `<div class="page-header"><h1>${title}</h1></div>`;
  if (!seasons.length) return render(request, { path: `/stats/${key}`, title, content: `<div class="stats-page">${heading}<p class="empty-note">No data yet.</p></div>` });

  const state = parseState(new URL(request.url).searchParams, seasons, config);
  // One stored row holds every strength as JSON; zero values are left out.
  // Standings points are stored with all strengths but belong beside every strength.
  const points = config.key === "teams" ? `, json_extract(data, '$.all.pts') AS pts` : "";
  const stored = (await env.XH.prepare(`SELECT *${points}, json_extract(data, '$."' || ?3 || '"') AS stats FROM ${config.table} WHERE season = ?1 AND "window" = ?2`)
    .bind(state.season, state.window, state.strength).all<Row>()).results;
  const all: Row[] = stored.map(({ data, stats, ...row }) => ({ ...row, ...JSON.parse(String(stats ?? "{}")), strength: state.strength }));
  await config.enrich?.(env, all);
  if (key === "players" && state.window === "season") {
    const played = await paceTeamGames(env.XH, state.season);
    for (const row of all) row.team_gp = played.get(config.team(row)) ?? 0;
  }
  // WAR: team values are already in team_rows; players and goalies get theirs from war_rows.
  const { extra, note } = tabs[state.tab] as Tab;
  if (state.tab === "war" && state.window === "season" && state.strength === "all") {
    const values = extra
      ? new Map((await env.XH.prepare(`SELECT id, json_extract(data, '$.all') AS stats FROM ${extra} WHERE season = ? AND "window" = 'season'`)
          .bind(state.season).all<Row>()).results.map((r) => [r.id, JSON.parse(String(r.stats))]))
      : null;
    for (const row of all) {
      const own = values ? values.get(row.id) : "war_f" in row ? {} : undefined;
      if (own) Object.assign(row, own, { rated: 1 });
    }
  }
  // Default minimum: a quarter of the most games any team has played in this window.
  const teamGames = config.teamGames
    ? await env.XH.prepare(`SELECT MAX(gp) AS gp FROM team_rows WHERE season = ? AND "window" = ?`).bind(state.season, state.window).first<number>("gp")
    : 0;
  const defaultGp = Math.round((teamGames ?? 0) / 4);
  const mingp = state.mingp ?? defaultGp;
  const abbrevs = [...new Set(all.map(config.team))].sort();
  const columns = tabs[state.tab].columns(state.side);
  // Read only when the filter is on; draft_year is NULL for undrafted players.
  const drafted = state.draft ? new Map((await env.MH.prepare("SELECT player_id, draft_year FROM player_draft").all<{ player_id: number; draft_year: number | null }>())
    .results.map((r) => [r.player_id, r.draft_year])) : null;
  const inDraft = (r: Row) => !drafted || (drafted.has(Number(r.id)) && String(drafted.get(Number(r.id)) ?? "none") === state.draft);
  const picked = all.filter((r) => inDraft(r) && (!state.nation || r.nation === state.nation) && (!state.teams.length || state.teams.includes(config.team(r))) && Number(r.gp) >= mingp && (!config.skaters || matches(r, state)));
  const rows = sortRows(picked, columns.find((c) => c.key === state.sort), state.view, state.dir);

  // Only the top rows are drawn (the sort has already been applied); "Show more" asks for 50 further ones.
  const PAGE = 50;
  const shown = Math.max(PAGE, Math.min(rows.length, Math.floor(Number(new URL(request.url).searchParams.get("n")) / PAGE) * PAGE || PAGE));
  const links = Object.keys(tabs).map((tab) => {
    const sortChange = parseState(new URLSearchParams({ tab, side: state.side }), seasons, config);
    // a tab with its own strength is opened in it, and leaving it returns to the page's default
    const own = (tabs[tab] as Tab).strength;
    const strength = own ?? ((tabs[state.tab] as Tab).strength ? config.strength : state.strength);
    const window = own && !(tabs[tab] as Tab).anyWindow ? "season" : state.window;
    return `<a${tab === state.tab ? ' aria-current="true"' : ""} href="${href(state, { tab, strength, window, sort: sortChange.sort, dir: "desc" }, seasons)}">${tabs[tab].label}</a>`;
  }).join("") + (config.extraTab ?? "");
  const sides = tabs[state.tab].sided
    ? `<div class="seg">${(["for", "against"] as Side[]).map((side) =>
        `<a${side === state.side ? ' aria-current="true"' : ""} href="${href(state, { side, sort: state.sort.replace(/_(for|against)$/, `_${side}`) }, seasons)}">${side === "for" ? "For" : "Against"}</a>`).join("")}</div>`
    : "";

  return render(request, { path: `/stats/${key}`, title, content: `<div class="stats-page"><link rel="stylesheet" href="/static/stats.css"><script src="/static/stats.js" defer></script>
    ${heading}
    ${filters(config, state, seasons, abbrevs, defaultGp, config.skaters ? [...new Set(all.flatMap(searchNames))].sort() : [], [...new Set(all.map((r) => String(r.nation ?? "")).filter(Boolean))].sort())}
    <div class="table-meta"><span>${rows.length} rows${mingp ? ` · min ${mingp} GP` : ""}</span><a href="${state.tab === "overview" ? `/stats/${key}` : `/stats/${key}?tab=${state.tab}`}">Clear filters</a></div>
    ${Object.keys(tabs).length > 1 ? `<nav class="seg" aria-label="Column groups">${links}</nav>` : ""}
    ${sides}
    ${note ? `<p class="subtitle">${note} <a href="/methodology">How it is calculated</a></p>` : ""}
    ${rows.length ? table(config, rows.slice(0, shown), state, seasons) : `<p class="empty-note">No ${key} match these filters.</p>`}
    ${rows.length > shown ? `<p class="more"><a class="filter-btn" href="${href(state, {}, seasons)}${href(state, {}, seasons) === "?" ? "" : "&amp;"}n=${shown + PAGE}#r${shown + 1}">Show ${Math.min(PAGE, rows.length - shown)} more <small>(${shown} of ${rows.length})</small></a></p>` : ""}
  </div>` });
};
