// Standings: ?view=&venue=&group= (and &win= for the form guide). Every choice is a link, no client JS.
import type { Env } from "./auth.ts";
import { addDays, dayLabel, helsinkiToday } from "./dates.ts";
import { dicts } from "./i18n.ts";
import { escapeHtml as esc, render, segmented } from "./layout.ts";
import { computeFormGuide } from "./mh/formGuide.ts";
import { buildWildCardView, formatPointsPct, sortStandings } from "./mh/standingsViews.ts";
import type { GameRow, StandingsRow } from "./mh/types.ts";
import { readPrefs } from "./prefs.ts";

const VIEWS = ["wildcard", "division", "conference", "league", "form"] as const;
const VENUES = ["all", "home", "away"] as const;
const WINDOWS = ["10", "5"] as const;
const SCOPES = ["league", "conference", "division"] as const;

const pick = <T extends string>(options: readonly T[], value: string | null, fallback: T = options[0]): T =>
  options.includes(value as T) ? (value as T) : fallback;

type Result = Pick<GameRow, "away_abbrev" | "home_abbrev" | "away_score" | "home_score" | "final_type">;

// Home/away tables from finished games; standings_rows only has overall numbers.
export function venueRows(rows: StandingsRow[], games: Result[], venue: "home" | "away"): StandingsRow[] {
  const by = new Map(rows.map((r) => [r.abbrev, { ...r, games_played: 0, wins: 0, losses: 0, ot_losses: 0, points: 0, goal_differential: 0, qualified: 0 }]));
  for (const g of games) {
    const r = by.get(venue === "home" ? g.home_abbrev : g.away_abbrev);
    if (!r) continue;
    const diff = (g.home_score - g.away_score) * (venue === "home" ? 1 : -1);
    r.games_played++;
    r.goal_differential += diff;
    if (diff > 0) { r.wins++; r.points += 2; }
    else if (g.final_type !== "REG") { r.ot_losses++; r.points += 1; }
    else r.losses++;
  }
  return [...by.values()];
}

export const standingsPage: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const s = t.standings;
  const query = new URL(request.url).searchParams;
  const view = pick(VIEWS, query.get("view"), "division");
  const venue = view === "wildcard" || view === "form" ? "all" : pick(VENUES, query.get("venue"));
  const win = pick(WINDOWS, query.get("win"));
  const scope = pick(SCOPES, query.get("scope"));
  const { results: rows } = await env.MH.prepare("SELECT * FROM standings_rows ORDER BY conference, division, division_rank").all<StandingsRow>();

  const conferences = [...new Set(rows.map((r) => r.conference))];
  const divisions = [...new Set(rows.map((r) => r.division))];
  const groupKind = view === "form" ? scope : view === "wildcard" ? "conference" : view;
  const groups = groupKind === "division" ? divisions : groupKind === "conference" ? conferences : [];
  const group = groups.includes(query.get("group") ?? "") ? query.get("group")! : "";
  const shown = (name: string) => !group || group === name;

  const href = (change: Record<string, string>) => {
    const next = new URLSearchParams({ view, venue, win, scope, group, ...change });
    for (const [key, value] of [...next]) if (!value || value === "all") next.delete(key);
    return `/standings?${next}`;
  };
  const picker = <T extends string>(label: string, key: string, options: readonly T[], current: string, text: (o: T) => string, reset: Record<string, string> = {}) =>
    segmented(label, options.map((o) => ({ label: text(o), on: o === current, href: href({ [key]: o, ...reset }) })));

  const team = (r: StandingsRow) => `<img src="${esc(r.logo)}" alt="" loading="lazy">`;
  const link = (r: StandingsRow) => `<a class="team-link" href="/team/${esc(r.abbrev)}">${team(r)}<abbr title="${esc(r.name)}">${esc(r.abbrev)}</abbr></a>`;
  const row = (r: StandingsRow, rank: string, cut = false) => `<tr${cut ? ' class="cut"' : ""}>
<th scope="row"><span class="rank">${rank}</span>${link(r)}${r.qualified ? `<i class="in" title="${s.inPlayoffs}"></i>` : ""}</th>
<td>${r.games_played}</td><td>${r.wins}</td><td>${r.losses}</td><td>${r.ot_losses}</td><td class="pts">${r.points}</td><td>${formatPointsPct(r.points, r.games_played)}</td><td>${r.goal_differential > 0 ? "+" : ""}${r.goal_differential}</td></tr>`;
  const table = (title: string, body: string) => `<section class="panel table-scroll"><table class="standings"><thead><tr><th>${esc(title)}</th>${s.columns.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></section>`;
  const ranked = (title: string, list: StandingsRow[]) => table(title, list.map((r, i) => row(r, String(i + 1))).join(""));

  let body: string;
  if (view === "form") {
    // ponytail: 60 days covers any team's last 10 games; widen if a long break leaves rows short.
    const { results: games } = await env.MH.prepare("SELECT * FROM games WHERE is_finished = 1 AND date >= ?").bind(addDays(helsinkiToday(), -60)).all<GameRow>();
    const entries = computeFormGuide(games, rows.map((r) => r.abbrev), Number(win));
    const byAbbrev = new Map(rows.map((r) => [r.abbrev, r]));
    const key = (r: StandingsRow) => (scope === "division" ? r.division : scope === "conference" ? r.conference : "");
    body = (scope === "league" ? [""] : groups.filter(shown)).map((name) => {
      const list = entries.filter((e) => byAbbrev.has(e.abbrev) && (!name || key(byAbbrev.get(e.abbrev)!) === name));
      return `<section class="panel form-list"><h2>${esc(name || s.league)}</h2><ol>${list.map((e, i) => {
        const r = byAbbrev.get(e.abbrev)!;
        return `<li><span class="rank">${i + 1}</span>${link(r)}<span class="record">${e.wins}-${e.losses}-${e.otLosses}</span><b>${e.points}<small>/${e.maxPoints}</small></b>
<span class="chips-form">${e.results.map((x) => `<span class="r-${x}">${s.result[x]}</span>`).join("")}</span></li>`;
      }).join("")}</ol></section>`;
    }).join("");
  } else if (view === "wildcard") {
    body = buildWildCardView(rows).filter((c) => shown(c.conference)).map((c) => `<div><h2>${esc(c.conference)}</h2>${c.leaders.map((l) => ranked(l.division, l.rows)).join("")}${table(s.wildcard, c.race.map((r, i) => row(r, `WC${r.wildcard_rank}`, i === 1)).join(""))}</div>`).join("");
  } else {
    let data = rows;
    if (venue !== "all") {
      // ponytail: reads every finished game, only on the home/away views; precompute in sync if D1 reads grow.
      const { results: games } = await env.MH.prepare("SELECT away_abbrev, home_abbrev, away_score, home_score, final_type FROM games WHERE is_finished = 1 AND date >= ?").bind(seasonStart(helsinkiToday())).all<Result>();
      data = venueRows(rows, games, venue);
    }
    const order = (list: StandingsRow[]) => (view === "division" && venue === "all" ? [...list].sort((a, b) => a.division_rank - b.division_rank) : sortStandings(list));
    if (view === "league") body = ranked(s.league, sortStandings(data));
    else if (view === "conference") body = conferences.filter(shown).map((c) => ranked(c, order(data.filter((r) => r.conference === c)))).join("");
    else body = conferences.map((c) => {
      const tables = divisions.filter(shown).map((d) => data.filter((r) => r.conference === c && r.division === d)).filter((l) => l.length).map((l) => ranked(l[0].division, order(l))).join("");
      return tables ? `<div><h2>${esc(c)}</h2>${tables}</div>` : "";
    }).join("");
  }

  const controls = [
    picker(t.nav.standings, "view", VIEWS, view, (v) => s.views[v], { group: "" }),
    view === "form" ? picker(s.window, "win", WINDOWS, win, (w) => s.games(Number(w))) + picker(s.scope, "scope", SCOPES, scope, (x) => s.views[x], { group: "" }) : "",
    view !== "wildcard" && view !== "form" ? picker(s.venue, "venue", VENUES, venue, (v) => s.venues[v]) : "",
    groups.length ? segmented(s.scope, ["", ...groups].map((g) => ({ label: g || s.venues.all, on: g === group, href: href({ group: g }) }))) : "",
  ].join("");
  const asOf = rows[0]?.as_of_date;
  const single = view === "league" || (view === "form" && (scope === "league" || group)) || (view === "conference" && group);
  return render(request, {
    path: "/standings", prefs, title: t.nav.standings,
    content: `<h1>${t.nav.standings}</h1>${asOf ? `<p class="sub">${s.asOf} ${esc(dayLabel(asOf, prefs.lang))}</p>` : ""}<div data-swap><div class="controls">${controls}</div>
${rows.length ? `<div class="standings-grid${single ? " single" : ""}">${body}</div>${view === "form" ? "" : `<p class="sub"><i class="in"></i> ${s.inPlayoffs}</p>`}` : `<p class="empty">${s.none}</p>`}</div>`,
  });
};

// Lower bound for "this season's games". The new season counts from 1 Oct (opening night is in October), so until then the
// views that still show last season (standings rows, POTD archive, favorites) keep reading last season's games.
export const seasonStart = (today: string): string => `${Number(today.slice(5, 7)) >= 10 ? today.slice(0, 4) : Number(today.slice(0, 4)) - 1}-08-01`;
