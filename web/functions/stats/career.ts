// Career totals of every NHL player (table player_career, written by the slow-tier sync).
import { likeName } from "../_shared/finnishNames.ts";
import type { Env } from "../_shared/auth.ts";
import { who } from "../_shared/cardExtras.ts";
import { escapeHtml as esc, render } from "../_shared/layout.ts";
import { logo } from "../_shared/xh/tablePage.ts";
import { teamColor } from "../_shared/xh/teamColors.ts";
import { nearMarks, within, type Career } from "../_shared/milestoneWatch.ts";

type Row = Record<string, number | string | null>;
// key: label, SQL value (also the sort order), decimals
type Column = [key: string, label: string, sql: string, digits?: number];
const COMMON: Column[] = [["gp", "GP", "gp"]];
const SKATER: Column[] = [...COMMON, ["g", "G", "g"], ["a", "A", "a"], ["p", "P", "p"], ["ppg", "PPG", "1.0 * p / NULLIF(gp, 0)", 2]];
const GOALIE: Column[] = [...COMMON, ["w", "W", "w"], ["l", "L", "l"], ["otl", "OTL", "otl"],
  ["svp", "SV%", "1.0 - 1.0 * ga / NULLIF(sa, 0)", 3], ["gaa", "GAA", "3600.0 * ga / NULLIF(toi, 0)", 2], ["so", "SO", "so"]];
const DRAFT: Column[] = [["draft", "Draft", "draft_year"], ["pick", "Pick", "draft_pick"]];
const POSITIONS: Record<string, [label: string, codes: string[]]> = {
  F: ["Forwards", ["C", "L", "R"]], D: ["Defense", ["D"]], C: ["Centers", ["C"]], L: ["Left wings", ["L"]], R: ["Right wings", ["R"]],
};
const PAGE = 50;

const option = (value: string, label: string, current: string) => `<option value="${value}"${value === current ? " selected" : ""}>${label}</option>`;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const q = new URL(request.url).searchParams;
  const tabs = (watch: boolean) => `<nav class="seg"><a${watch ? "" : ' aria-current="true"'} href="/stats/career">Totals</a><a${watch ? ' aria-current="true"' : ""} href="/stats/career?view=watch">Milestone watch</a></nav>`;
  if (q.get("view") === "watch") {
    const careers = (await env.MH.prepare("SELECT player_id, name, team, position, nation, goalie, gp, g, p, w FROM player_career WHERE active = 1 AND game_type = 2").all<Career>()
      .catch(() => ({ results: [] as Career[] }))).results;
    const near = nearMarks(careers);
    const LABEL = { p: "points", g: "goals", gp: "games", w: "wins" };
    const body = near.map((n, i) => {
      const team = esc(n.team), range = within(n.stat, Boolean(n.goalie)), pct = Math.round((100 * (range - n.left + 1)) / (range + 1));
      return `<tr style="--team:${teamColor(n.team)}"><td class="col-rank">${i + 1}</td><th scope="row"><span class="team-cell">${who(n.player_id, n.name, `https://assets.nhle.com/mugs/nhl/latest/${n.player_id}.png`, n.nation, undefined,
        `${team ? `<span title="${team}">${logo(team, 26)}<span class="sr-only">${team}</span></span>` : ""}<small class="jersey">${esc(n.position)}</small>`)}</span></th>
        <td class="stat-strong">${n.mark} <small>${LABEL[n.stat]}</small></td><td class="ms-now">${n.value}</td><td>${n.left}</td><td class="ms-cell"><span class="ms-bar"><i style="width:${pct}%"></i></span></td></tr>`;
    }).join("");
    return render(request, { path: "/stats/career", title: "Milestone watch", content: `<div class="stats-page"><link rel="stylesheet" href="/static/stats.css"><script src="/static/stats.js" defer></script>
      <div class="page-header"><h1>Career</h1></div>${tabs(true)}
      <p class="subtitle">Active players close to a round regular season number: points and games at 100, 500, 1000 and every 100 after (listed within 25); goals, goalie wins and goalie games every 100 (within 10). Closest first.</p>
      ${body ? `<div class="table-wrap" tabindex="0" role="region" aria-label="Milestone watch"><table class="porssi-table ms-table">
        <thead><tr><th class="col-rank" scope="col">#</th><th scope="col">Player</th><th scope="col">Milestone</th><th scope="col" class="ms-now">Now</th><th scope="col">To go</th><th scope="col" class="ms-cell"><span class="sr-only">Progress</span></th></tr></thead>
        <tbody>${body}</tbody></table></div>` : `<p class="empty-note">Nobody is close right now.</p>`}</div>` });
  }
  const goalie = q.get("type") === "goalies";
  const playoffs = q.get("games") === "playoffs";
  const columns = [...(goalie ? GOALIE : SKATER), ...DRAFT];
  const sort = columns.find((c) => c[0] === q.get("sort")) ?? columns.find((c) => c[0] === (goalie ? "w" : "p"))!;
  const dir = q.get("dir") === "asc" ? "asc" : "desc";
  const active = q.get("active") === "1";
  const draft = /^(none|\d{4})$/.test(q.get("draft") ?? "") ? q.get("draft")! : "";
  const pos = !goalie && q.get("pos")! in POSITIONS ? q.get("pos")! : "";
  const nation = /^[A-Z]{3}$/.test(q.get("nation") ?? "") ? q.get("nation")! : "";
  const name = (q.get("q") ?? "").trim().slice(0, 40);
  // Rate columns need a floor, or one-game careers lead them.
  const rate = Boolean(sort[3]);
  const mingp = /^\d{1,4}$/.test(q.get("mingp") ?? "") ? Number(q.get("mingp")) : null;
  const floor = mingp ?? (rate ? (playoffs ? 20 : goalie ? 50 : 100) : 0);
  const shown = Math.min(1000, Math.max(PAGE, Math.floor(Number(q.get("n")) / PAGE) * PAGE || PAGE));

  const where = ["game_type = ?", "goalie = ?"];
  const bind: (string | number)[] = [playoffs ? 3 : 2, goalie ? 1 : 0];
  const add = (sql: string, ...values: (string | number)[]) => { where.push(sql); bind.push(...values); };
  if (active) add("active = 1");
  if (draft === "none") add("draft_year IS NULL");
  else if (draft) add("draft_year = ?", Number(draft));
  if (pos) add(`position IN (${POSITIONS[pos][1].map(() => "?").join(",")})`, ...POSITIONS[pos][1]);
  if (nation) add("nation = ?", nation);
  if (name) add("name LIKE ?", likeName(name));
  if (floor) add("gp >= ?", floor);

  // ponytail: sorts other than points read every matching row (~8k); add indexes if D1 reads grow.
  const rows = (await env.MH.prepare(`SELECT *, ${columns.map((c) => `${c[2]} AS "v_${c[0]}"`).join(", ")} FROM player_career
      WHERE ${where.join(" AND ")} ORDER BY ${sort[2]} ${dir.toUpperCase()} NULLS LAST, gp DESC LIMIT ${shown + 1}`)
    .bind(...bind).all<Row>().catch((error) => { console.error("Career table:", error); return { results: [] as Row[] }; })).results;

  const link = (change: Record<string, string>) => {
    const next = new URLSearchParams(q);
    next.delete("n");
    for (const [k, v] of Object.entries(change)) v ? next.set(k, v) : next.delete(k);
    return `?${esc(next.toString())}`;
  };
  const header = ([key, label]: Column) => {
    const on = sort[0] === key;
    return `<th scope="col"${on ? ` class="sort-${dir}" aria-sort="${dir}ending"` : ""}><a href="${link({ sort: key, dir: on && dir === "desc" ? "asc" : "" })}">${label}</a></th>`;
  };
  const cell = ([key, , , digits]: Column, row: Row) => {
    const v = row[`v_${key}`];
    return `<td${key === sort[0] ? ' class="stat-strong"' : ""}>${v === null ? "–" : digits ? Number(v).toFixed(digits) : v}</td>`;
  };
  const person = (r: Row) => {
    const team = esc(String(r.team));
    return `<span class="team-cell">${who(Number(r.player_id), String(r.name), `https://assets.nhle.com/mugs/nhl/latest/${Number(r.player_id)}.png`, String(r.nation), undefined,
      `${team ? `<span title="${team}">${logo(team, 26)}<span class="sr-only">${team}</span></span>` : ""}<small class="jersey">${esc(String(r.position))}</small>`)}</span>`;
  };
  const body = rows.slice(0, shown).map((r, i) => `<tr id="r${i + 1}" style="--team:${teamColor(String(r.team))}"><td class="col-rank">${i + 1}</td><th scope="row">${person(r)}</th>${columns.map((c) => cell(c, r)).join("")}</tr>`).join("");

  const nations = ["CAN", "USA", "SWE", "FIN", "CZE", "RUS", "SVK", "CHE", "DEU", "LVA", "DNK", "AUT", "NOR"];
  const year = new Date().getUTCFullYear();
  const years = Array.from({ length: year - 1962 }, (_, i) => String(year - i));
  const seg = (items: [string, boolean, string][]) => `<nav class="seg">${items.map(([label, on, href]) => `<a${on ? ' aria-current="true"' : ""} href="${href}">${label}</a>`).join("")}</nav>`;
  const filtered = [active, draft, pos, nation, name, mingp !== null].filter(Boolean).length;

  return render(request, { path: "/stats/career", title: "Career", content: `<div class="stats-page"><link rel="stylesheet" href="/static/stats.css"><script src="/static/stats.js" defer></script>
    <div class="page-header"><h1>Career</h1></div>${tabs(false)}
    ${seg([["Skaters", !goalie, link({ type: "", sort: "", dir: "", pos: "" })], ["Goalies", goalie, link({ type: "goalies", sort: "", dir: "", pos: "" })]])}
    ${seg([["Regular season", !playoffs, link({ games: "" })], ["Playoffs", playoffs, link({ games: "playoffs" })]])}
    <details class="filter-panel">
      <summary class="filter-btn">Filters${filtered ? ` (${filtered})` : ""}</summary>
      <form class="table-filters" method="get">
        ${[["type", goalie ? "goalies" : ""], ["games", playoffs ? "playoffs" : ""], ["sort", sort[0]], ["dir", dir]].map(([k, v]) => (v ? `<input type="hidden" name="${k}" value="${v}">` : "")).join("")}
        <select name="active" aria-label="Players">${option("", "All players", active ? "1" : "")}${option("1", "Active players", active ? "1" : "")}</select>
        <select name="draft" aria-label="Draft year">${option("", "All draft years", draft)}${option("none", "Undrafted", draft)}${years.map((y) => option(y, `Draft ${y}`, draft)).join("")}</select>
        ${goalie ? "" : `<select name="pos" aria-label="Position">${option("", "All positions", pos)}${Object.entries(POSITIONS).map(([k, [label]]) => option(k, label, pos)).join("")}</select>`}
        <select name="nation" aria-label="Nationality">${option("", "All countries", nation)}${nations.map((n) => option(n, n, nation)).join("")}</select>
        <input type="search" name="q" aria-label="Player name" placeholder="Search player" value="${esc(name)}" maxlength="40">
        <label class="min-gp">Min GP <input type="text" inputmode="numeric" name="mingp" size="4" value="${mingp ?? ""}" placeholder="${floor || ""}"></label>
        <noscript><button type="submit" class="filter-btn active">Apply</button></noscript>
      </form>
    </details>
    <div class="table-meta"><span>${playoffs ? "Playoffs" : "Regular season"}, whole career${floor ? ` · min ${floor} GP` : ""}</span><a href="/stats/career${goalie ? "?type=goalies" : ""}">Clear filters</a></div>
    ${body ? `<div class="table-wrap" tabindex="0" role="region" aria-label="Career statistics"><table class="porssi-table">
      <thead><tr><th class="col-rank" scope="col">#</th><th scope="col">Player</th>${columns.map(header).join("")}</tr></thead><tbody>${body}</tbody></table></div>` : `<p class="empty-note">No players match these filters.</p>`}
    ${rows.length > shown && shown < 1000 ? `<p class="more"><a class="filter-btn" href="${link({ n: String(shown + PAGE) })}#r${shown + 1}">Show ${PAGE} more</a></p>` : ""}
  </div>` });
};
