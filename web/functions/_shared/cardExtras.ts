// The Morning Hockey half of the player and team pages: the flip card's front, season tiles, game log,
// standings, schedule and roster. The xHockey half (percentiles, WAR, forecast) is in xh/playerCard.ts and xh/teamCard.ts.
import { pace } from "./xh/stats.ts";
import { getSession, type Env } from "./auth.ts";
import { shortDate } from "./dates.ts";
import { escapeHtml as esc } from "./layout.ts";
import type { GameRow, StandingsRow, TeamRosterGoalieRow, TeamRosterSkaterRow } from "./mh/types.ts";
import type { Row } from "./xh/stats.ts";
import { TEAM_NAMES, teamColor } from "./xh/teamColors.ts";
import { seasonLabel } from "./xh/table.ts";
import { nationalityFlag } from "./gamePage.ts";

// ---------- small helpers ----------
const num = (r: Row | undefined, k: string) => Number(r?.[k] ?? 0);
const dash = (v: unknown) => (v === undefined || v === null ? "–" : String(v));
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const sv = (v?: number) => (v === undefined ? "–" : v.toFixed(3).replace(/^0/, ""));
const section = (title: string, body: string) => `<section class="stat-card"><h2>${title}</h2>${body}</section>`;
const NAME_TO_ABBREV = Object.fromEntries(Object.entries(TEAM_NAMES).map(([a, n]) => [n, a]));

// Folded and moved clubs (old players' draft team) have no plain <abbrev> file, only their last era's.
const OLD_LOGOS: Record<string, string> = Object.fromEntries(("QUE_19791980-19941995 TSP_19261927 OAK_19671968-19691970 KCS_19741975-19761977 SEN_19171918-19331934 " +
  "ATL_19992000-20102011 SLE_19341935 QBD_19191920 PHX_20032004-20132014 MWN_19171918 QUA_19301931 HAM_19231924-19241925 DCG_19261927-19291930 CLR_19761977-19811982 " +
  "PIR_19291930 HFD_19921993-19961997 NYA_19401941 MNS_19911992-19921993 MMR_19351936-19371938 CLE_19761977-19771978 BRK_19411942 DFL_19301931-19311932 " +
  "CGS_19741975-19761977 AFM_19721973-19791980 TAN_19171918-19181919 WIN_19901991-19951996").split(" ").map((file) => [file.split("_")[0], file]));
export const logoFile = (abbrev: string) => OLD_LOGOS[abbrev] ?? abbrev;

/** A team logo, light and dark variant (the theme CSS shows one). */
export const logo = (abbrev: string, cls = "tl") =>
  abbrev ? `<img class="${cls} tl-light" src="https://assets.nhle.com/logos/nhl/svg/${esc(logoFile(abbrev))}_light.svg" alt="" loading="lazy"><img class="${cls} tl-dark" src="https://assets.nhle.com/logos/nhl/svg/${esc(logoFile(abbrev))}_dark.svg" alt="" loading="lazy">` : "";
const teamLogo = (abbrev: string) => `<a class="tl-link" href="/team/${esc(abbrev)}" title="${esc(abbrev)}">${logo(abbrev)}</a>`;
const teamLink = (abbrev: string) => `<a class="tl-link" href="/team/${esc(abbrev)}">${logo(abbrev)}${esc(abbrev)}</a>`;

/** A player cell: headshot, the name on two lines (first name over surname), then flag, whatever `after` adds (club logo) and the jersey number. */
export const who = (id: number, name: string, headshot: string, nation: string, jersey?: number | string, after = "") => {
  const [first, ...rest] = name.split(" ");
  const text = rest.length ? `<small>${esc(first)}</small><b>${esc(rest.join(" "))}</b>` : `<b>${esc(name)}</b>`;
  const tags = `${nationalityFlag(nation)}${after}${jersey ? `<small class="jersey">${typeof jersey === "number" ? `#${jersey}` : esc(jersey)}</small>` : ""}`;
  return `<span class="who">${headshot ? `<img class="who-img" src="${esc(headshot)}" alt="" loading="lazy" width="32" height="32">` : ""}<a class="who-name" href="/player/${id}">${text}</a>${tags ? `<span class="who-tags">${tags}</span>` : ""}</span>`;
};

/** A stats-page style table: rank column, a name column, then numbers. */
interface TRow { rank: string | number; name: string; team?: string; cells: (string | number)[]; me?: boolean }
const grid = (label: string, head: string[], rows: TRow[], rankHead = "#") =>
  `<div class="table-wrap" tabindex="0" role="region" aria-label="${esc(label)}"><table class="porssi-table cx">
    <thead><tr><th class="col-rank" scope="col">${rankHead}</th>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r) => `<tr${r.me ? ' class="me"' : ""} style="--team:${teamColor(r.team ?? "")}"><td class="col-rank">${r.rank}</td><th scope="row">${r.name}</th>${r.cells.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

/** Big-number tiles in the Morning Hockey period-card style. */
const tiles = (title: string, items: [string, string][], note = "") =>
  section(title, `<div class="pt-grid">${items.map(([k, v]) => `<div class="pt"><span>${k}</span><b>${v}</b></div>`).join("")}</div>${note ? `<p class="card-note">${note}</p>` : ""}`);

// ---------- the flip card ----------
/** Front and back of the combined card. The back (the saveable stats card) is optional. */
/** The favorite star of the card's front (signed-in visitors only); stats.js-style toggling is in top.js. */
export async function heroStar(request: Request, env: Env, kind: "player" | "team", id: string | number, goalie = false): Promise<string> {
  const user = (await getSession(request, env))?.username;
  if (!user) return "";
  const on = await (kind === "team"
    ? env.MH.prepare("SELECT 1 AS x FROM favorite_teams WHERE username = ? AND team_abbrev = ?")
    : env.MH.prepare("SELECT 1 AS x FROM favorite_players WHERE username = ? AND player_id = ?")).bind(user, id).first();
  const url = new URL(request.url);
  return `<form method="post" action="/favorites" class="fav-star hero-star"><input type="hidden" name="${kind}" value="${esc(String(id))}">${goalie ? '<input type="hidden" name="goalie" value="1">' : ""}<input type="hidden" name="next" value="${esc(url.pathname + url.search)}"><button name="action" value="${on ? "remove" : "add"}" aria-pressed="${!!on}" aria-label="Favorite">${on ? "★" : "☆"}</button></form>`;
}

export const flipCard = (front: string, back: string | null, color: string, star = "") =>
  `<div class="hero" style="--team:${color}"><div class="hero-front">${star}${front}${back ? `<button type="button" class="hero-btn" data-flip>Stats card ⟲</button>` : ""}</div>${back ? `<div class="hero-back" hidden>${back}<button type="button" class="hero-btn" data-flip>⟲ Back</button></div>` : ""}</div>`;

/** A block the season picker replaces in place (top.js), so the page does not reload and the card does not turn. */
export const swappable = (html: string) => `<div data-swap style="display:contents">${html}</div>`;

// ---------- player ----------
interface Totals { gamesPlayed?: number; goals?: number; assists?: number; points?: number; plusMinus?: number; pim?: number; shots?: number; shootingPctg?: number; avgToi?: string;
  wins?: number; losses?: number; otLosses?: number; goalsAgainstAvg?: number; savePctg?: number; shutouts?: number; goalsAgainst?: number; shotsAgainst?: number }
export interface Landing {
  firstName?: { default: string }; lastName?: { default: string }; position?: string; shootsCatches?: string; sweaterNumber?: number;
  birthDate?: string; birthCity?: { default: string }; birthStateProvince?: { default: string }; birthCountry?: string; nationalityCode?: string;
  heightInCentimeters?: number; weightInKilograms?: number; headshot?: string; currentTeamAbbrev?: string; fullTeamName?: { default: string };
  draftDetails?: { year: number; round: number; pickInRound: number; overallPick: number; teamAbbrev: string };
  isActive?: boolean;
  featuredStats?: { regularSeason?: { subSeason?: Totals } };
  careerTotals?: { regularSeason?: Totals };
  last5Games?: ({ gameId: number; gameDate: string; opponentAbbrev: string; homeRoadFlag: string; toi?: string; decision?: string } & Totals)[];
  seasonTotals?: ({ season: number; leagueAbbrev: string; gameTypeId: number; teamName?: { default: string } } & Totals)[];
}

export async function fetchLanding(id: number): Promise<Landing | null> {
  try {
    const res = await fetch(`https://api-web.nhle.com/v1/player/${id}/landing`, { cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit);
    return res.ok ? ((await res.json()) as Landing) : null;
  } catch {
    return null;
  }
}

const age = (born: string) => Math.floor((Date.now() - Date.parse(born)) / 31557600000);
const goalieOf = (l: Landing | null, row: Row | null) => (l?.position ?? row?.position) === "G";

export interface SeasonXg { all: Record<string, number>; five: Record<string, number> }
/** Per-season stored values of a player (skater_rows or goalie_rows), by season. */
export async function fetchSeasonXg(xh: D1Database, id: number, goalie: boolean): Promise<Map<number, SeasonXg>> {
  const table = goalie ? "goalie_rows" : "skater_rows";
  // One primary key lookup per season; "WHERE id = ?" alone reads the whole table.
  const found = await xh.prepare(`WITH RECURSIVE s(season) AS (
      SELECT MAX(season) FROM ${table}
      UNION ALL SELECT (SELECT MAX(season) FROM ${table} WHERE season < s.season) FROM s WHERE season IS NOT NULL
    ) SELECT r.season, json_extract(data, '$.all') AS a, json_extract(data, '$."5on5"') AS f
      FROM s CROSS JOIN ${table} r ON r.season = s.season AND r."window" = 'season' AND r.id = ?`)
    .bind(id).all<{ season: number; a: string | null; f: string | null }>().catch(() => null);
  return new Map((found?.results ?? []).map((r) => [r.season, { all: r.a ? JSON.parse(r.a) : {}, five: r.f ? JSON.parse(r.f) : {} }]));
}
const xgfPct = (o: Record<string, number>, f = "on_xg_for", a = "on_xg_against") => (o[f] || o[a] ? `${((100 * (o[f] ?? 0)) / ((o[f] ?? 0) + (o[a] ?? 0))).toFixed(1)}%` : "–");
const gsax = (o: Record<string, number>) => (o.xga === undefined ? "–" : signed(Number((o.xga - (o.gsax_goals ?? 0)).toFixed(1))));

/** The front of a player's card: name, photo, bio and the season in four numbers. */
export function playerFront(l: Landing | null, row: Row | null): string {
  const goalie = goalieOf(l, row);
  const name = l?.firstName ? `${l.firstName.default} ${l.lastName?.default ?? ""}`.trim() : String(row?.name ?? "");
  const team = l?.currentTeamAbbrev ?? String(row?.team ?? "");
  const photo = l?.headshot ?? String(row?.headshot ?? "");
  const place = [l?.birthCity?.default, l?.birthStateProvince?.default].filter(Boolean).join(", ");
  const nation = l?.nationalityCode ?? l?.birthCountry ?? "";
  const bio: [string, string][] = [
    ...(l?.heightInCentimeters ? [["Height", `${l.heightInCentimeters} cm`] as [string, string]] : []),
    ...(l?.weightInKilograms ? [["Weight", `${l.weightInKilograms} kg`] as [string, string]] : []),
    ...(l?.shootsCatches ? [[goalie ? "Catches" : "Shoots", esc(l.shootsCatches)] as [string, string]] : []),
    ...(l?.birthDate ? [["Born", `${l.birthDate.split("-").reverse().join(".")} (${age(l.birthDate)})`] as [string, string]] : []),
    ...(place || nation ? [["From", esc([place, nation].filter(Boolean).join(", "))] as [string, string]] : []),
  ];
  const d = l?.draftDetails;
  const retired = l?.isActive === false;
  const s = retired ? undefined : l?.featuredStats?.regularSeason?.subSeason; // the career tiles below already say it all
  const key: [string, string][] = !s ? [] : goalie
    ? [["GP", dash(s.gamesPlayed)], ["W", dash(s.wins)], ["GAA", s.goalsAgainstAvg?.toFixed(2) ?? "–"], ["SV%", sv(s.savePctg)]]
    : [["GP", dash(s.gamesPlayed)], ["G", dash(s.goals)], ["A", dash(s.assists)], ["P", dash(s.points)]];
  return `<div class="hero-top"><div class="hero-who"><h1>${esc(name)}</h1>
      <p class="hero-meta">${l?.sweaterNumber ? `<span>#${l.sweaterNumber}</span>` : ""}${l?.position ? `<span>${esc(l.position)}</span>` : ""}${nation ? `<span>${nationalityFlag(nation)} ${esc(nation)}</span>` : ""}</p>
      ${team ? `<p class="hero-team"><a href="/team/${esc(team)}">${esc(TEAM_NAMES[team] ?? team)}</a></p>` : ""}</div>
      ${team ? `<span class="hero-bglogo" aria-hidden="true">${logo(team, "hero-logo")}</span>` : ""}</div>
    <div class="hero-mid">${photo ? `<img class="hero-photo" src="${esc(photo)}" alt="" width="140" height="140">` : ""}
      <dl class="hero-bio">${bio.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl></div>
    ${d?.year ? `<p class="hero-draft">${logo(d.teamAbbrev)}Draft ${d.year}${d.round ? ` · R${d.round}` : ""}${d.overallPick ? ` · #${d.overallPick}` : ""}</p>` : ""}
    ${key.length ? `<div class="hero-tiles">${key.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>` : ""}`;
}

/** Everything beside the card: season and career tiles, game log, season history with the advanced columns. */
export function playerSections(l: Landing | null, rows: Row[], xg: Map<number, SeasonXg>, teamGp?: number): string {
  if (!l) return "";
  const goalie = l.position === "G";
  const retired = l.isActive === false;
  const s = retired ? undefined : l.featuredStats?.regularSeason?.subSeason, c = l.careerTotals?.regularSeason;
  const newest = rows[0];
  const per84 = newest && num(newest, "gp") ? ((84 * num(newest, "war")) / num(newest, "gp")).toFixed(2) : "";
  const nowX = newest ? xg.get(num(newest, "season")) : undefined;
  const set = (t: Totals): [string, string][] => goalie
    ? [["GP", dash(t.gamesPlayed)], ["W", dash(t.wins)], ["L", dash(t.losses)], ["OTL", dash(t.otLosses)], ["GAA", t.goalsAgainstAvg?.toFixed(2) ?? "–"], ["SV%", sv(t.savePctg)], ["SO", dash(t.shutouts)]]
    : [["GP", dash(t.gamesPlayed)], ["G", dash(t.goals)], ["A", dash(t.assists)], ["P", dash(t.points)], ["+/-", signed(t.plusMinus ?? 0)], ["PIM", dash(t.pim)], ["SOG", dash(t.shots)], ["S%", t.shootingPctg !== undefined ? (t.shootingPctg * 100).toFixed(1) : "–"]];
  const extra: [string, string][] = !newest ? [] : goalie
    ? [["GSAx", nowX ? gsax(nowX.all) : "–"], ["WAR/84", per84]]
    : [["ixG", nowX?.all.xg !== undefined ? nowX.all.xg.toFixed(1) : "–"], ["xGF% 5v5", nowX ? xgfPct(nowX.five) : "–"], ["WAR/84", per84]];
  const out: string[] = [];
  const now = s ? set(s) : [];
  if (!goalie && s?.gamesPlayed) now.splice(4, 0, ["P/GP", ((s.points ?? 0) / s.gamesPlayed).toFixed(2)], ["Proj. P", String(pace(s.points ?? 0, s.gamesPlayed, teamGp))]); // right after P
  if (s) out.push(tiles(`This season${newest ? ` · ${seasonLabel(num(newest, "season"))}` : ""}`, [...now, ...extra]));
  if (c) out.push(tiles("Career", set(c)));

  if (!retired && l.last5Games?.length) {
    out.push(section("Last 5 games", grid("Last 5 games", goalie ? ["Game", "Dec", "SV%"] : ["Game", "G", "A", "P", "+/-", "SOG", "TOI"],
      l.last5Games.map((g, i) => ({ rank: i + 1, name: `<a href="/games/${g.gameId}?show=1">${shortDate(g.gameDate, "en")}</a> ${g.homeRoadFlag === "H" ? "vs" : "@"} ${teamLink(g.opponentAbbrev)}`, team: g.opponentAbbrev,
        cells: goalie ? [dash(g.decision), g.goalsAgainst === 0 ? (g.shotsAgainst ? "1.000" : "–") : sv(g.savePctg)] : [dash(g.goals), dash(g.assists), dash(g.points), signed(g.plusMinus ?? 0), dash(g.shots), dash(g.toi)] })))));
  }

  const nhl = (l.seasonTotals ?? []).filter((t) => t.leagueAbbrev === "NHL" && t.gameTypeId === 2).reverse();
  if (nhl.length) {
    const seen = new Set<number>(); // the advanced values belong to the season, so only the first row of a season carries them
    const head = goalie ? ["Season", "GP", "W", "L", "GAA", "SV%", "GSAx", "WAR"] : ["Season", "GP", "G", "A", "P", "+/-", "PIM", "TOI/GP", "ixG", "xGF%", "xGF% 5v5", "WAR"];
    const body: TRow[] = nhl.map((t, i) => {
      const first = !seen.has(t.season); seen.add(t.season);
      const x = first ? xg.get(t.season) : undefined;
      const war = first && rows.find((r) => num(r, "season") === t.season);
      const team = NAME_TO_ABBREV[t.teamName?.default ?? ""] ?? "";
      const w = war ? num(war, "war").toFixed(2) : "–";
      return { rank: i + 1, team, name: `${esc(seasonLabel(t.season))} ${team ? teamLink(team) : esc(t.teamName?.default ?? "")}`,
        cells: goalie ? [dash(t.gamesPlayed), dash(t.wins), dash(t.losses), t.goalsAgainstAvg?.toFixed(2) ?? "–", sv(t.savePctg), x ? gsax(x.all) : "–", w]
          : [dash(t.gamesPlayed), dash(t.goals), dash(t.assists), dash(t.points), signed(t.plusMinus ?? 0), dash(t.pim), dash(t.avgToi), x?.all.xg !== undefined ? x.all.xg.toFixed(1) : "–", x ? xgfPct(x.all) : "–", x ? xgfPct(x.five) : "–", w] };
    });
    out.push(section("NHL career", grid("NHL career by season", head, body) + `<p class="card-note">Advanced values (ixG, xGF%, WAR) are shown for the first team of a season and cover the whole season.</p>`));
  }
  return out.join("");
}

// ---------- roster (team page and game preview) ----------
const pctOf = (o: Record<string, number>) => ((o.on_xg_for ?? 0) || (o.on_xg_against ?? 0) ? (100 * (o.on_xg_for ?? 0)) / ((o.on_xg_for ?? 0) + (o.on_xg_against ?? 0)) : null);
const sortable = (label: string, head: [string, boolean?][], rows: string) =>
  `<div class="cx-roster-wrap" data-kind="${label.toLowerCase()}" tabindex="0" role="region" aria-label="${esc(label)}"><table class="cx cx-roster"><thead><tr>${head.map(([h, asc]) => `<th scope="col"${asc ? " data-asc" : ""}><button type="button">${h}</button></th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
const td = (v: number | string | null, text: string | number, strong = false) => `<td data-v="${v ?? -999}">${strong ? `<b>${text}</b>` : text}</td>`;

/** Skater and goalie tables, sortable: sticky name (photo, flag, small jersey number), points from the NHL, ixG / xGF% / WAR from xHockey. */
export function rosterTables(abbrev: string, skaters: TeamRosterSkaterRow[], goalies: TeamRosterGoalieRow[], xg: Map<number, SeasonXg>, wars: Map<number, Row>, byTeam = false): string {
  // byTeam (a country's players): the team abbreviation sits where the jersey number would, and rows carry what the filters read.
  const row = (name: string, id: number, who_: string, cells: string, attrs = "") => `<tr${attrs}><th scope="row" data-v="${esc(name)}">${who_}</th>${cells}</tr>`;
  const war = (id: number) => wars.get(id) ? td(num(wars.get(id), "war"), num(wars.get(id), "war").toFixed(2)) : td(null, "–");
  const sk = sortable("Skaters", [["Skater"], ["Pos"], ["GP"], ["G"], ["A"], ["P"], ["+/-"], ["ixG"], ["xGF%"], ["WAR"]], skaters.map((p) => {
    const x = xg.get(p.player_id);
    return row(p.name, p.player_id, who(p.player_id, p.name, p.headshot, byTeam ? "" : p.nationality, byTeam ? undefined : p.sweater_number, byTeam ? teamLogo(p.team_abbrev) : ""),
      `<td data-v="${esc(p.position)}">${esc(p.position)}</td>${td(p.games_played, p.games_played)}${td(p.goals, p.goals)}${td(p.assists, p.assists)}${td(p.points, p.points, true)}${td(p.plus_minus, signed(p.plus_minus))}`
      + `${x?.all.xg !== undefined ? td(x.all.xg, x.all.xg.toFixed(1)) : td(null, "–")}${x ? td(pctOf(x.all), xgfPct(x.all)) : td(null, "–")}${war(p.player_id)}`, byTeam ? ` data-pos="${esc(p.position)}" data-team="${esc(p.team_abbrev)}" data-gp="${p.games_played}"` : "");
  }).join(""));
  const gl = goalies.length ? sortable("Goalies", [["Goalie"], ["GP"], ["W"], ["L"], ["OTL"], ["GAA", true], ["SV%"], ["WAR"]], goalies.map((g) =>
    row(g.name, g.player_id, who(g.player_id, g.name, g.headshot, byTeam ? "" : g.nationality, byTeam ? undefined : g.sweater_number, byTeam ? teamLogo(g.team_abbrev) : ""),
      `${td(g.games_played, g.games_played)}${td(g.wins, g.wins)}${td(g.losses, g.losses)}${td(g.ot_losses, g.ot_losses)}${td(g.goals_against_average, g.goals_against_average.toFixed(2))}${td(g.save_pct, sv(g.save_pct))}${war(g.player_id)}`, byTeam ? ` data-pos="G" data-team="${esc(g.team_abbrev)}" data-gp="${g.games_played}"` : "")).join("")) : "";
  return sk + gl + `<p class="card-note">Points from the NHL; ixG, xGF% (on-ice, all situations) and WAR from xHockey.</p>`;
}

/** xG and WAR of the given players' current season, by id (primary-key lookups, no table scans). */
export async function rosterXh(xh: D1Database, ids: number[]): Promise<{ xg: Map<number, SeasonXg>; wars: Map<number, Row> }> {
  const out = { xg: new Map<number, SeasonXg>(), wars: new Map<number, Row>() };
  if (!ids.length) return out;
  try {
    const season = (await xh.prepare("SELECT MAX(season) AS s FROM team_rows").first<{ s: number }>())?.s;
    // D1 takes 100 bound values a query
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90);
      const list = part.map(() => "?").join(",");
      const [x, w] = await Promise.all([
        xh.prepare(`SELECT id, json_extract(data, '$.all') AS a FROM skater_rows WHERE season = ? AND "window" = 'season' AND id IN (${list})`).bind(season, ...part).all<{ id: number; a: string | null }>(),
        xh.prepare(`SELECT id, json_extract(data, '$.all.war') AS war FROM war_rows WHERE season = ? AND "window" = 'season' AND id IN (${list})`).bind(season, ...part).all<Row>(),
      ]);
      for (const r of x.results) out.xg.set(r.id, { all: r.a ? JSON.parse(r.a) : {}, five: {} } as SeasonXg);
      for (const r of w.results) out.wars.set(Number(r.id), r);
    }
  } catch (error) {
    console.error("Roster xG lookup failed:", error);
  }
  return out;
}

// ---------- team ----------
export async function teamSections(env: Env, abbrev: string, selected: number, season: Row, wars: Map<number, Row>): Promise<{ top: string; main: string }> {
  const [standings, games, skaters, goalies] = await Promise.all([
    env.MH.prepare("SELECT * FROM standings_rows ORDER BY conference, division, division_rank").all<StandingsRow>().catch(() => null),
    env.MH.prepare("SELECT * FROM games WHERE (home_abbrev = ?1 OR away_abbrev = ?1) ORDER BY date DESC, start_time_utc DESC").bind(abbrev).all<GameRow>().catch(() => null),
    env.MH.prepare("SELECT * FROM team_roster_skaters WHERE team_abbrev = ? ORDER BY points DESC, goals DESC").bind(abbrev).all<TeamRosterSkaterRow>().catch(() => null),
    env.MH.prepare("SELECT * FROM team_roster_goalies WHERE team_abbrev = ? ORDER BY games_played DESC").bind(abbrev).all<TeamRosterGoalieRow>().catch(() => null),
  ]);
  const ids = (skaters?.results ?? []).map((p) => p.player_id);
  const stored = ids.length ? await env.XH.prepare(`SELECT id, json_extract(data, '$.all') AS a, json_extract(data, '$."5on5"') AS f FROM skater_rows WHERE season = ? AND "window" = 'season' AND id IN (${ids.map(() => "?").join(",")})`)
    .bind(selected, ...ids).all<{ id: number; a: string | null; f: string | null }>().catch(() => null) : null;
  const xg = new Map((stored?.results ?? []).map((r) => [r.id, { all: r.a ? JSON.parse(r.a) : {}, five: r.f ? JSON.parse(r.f) : {} } as SeasonXg]));

  // the season in numbers, from the standings
  const mine = standings?.results.find((r) => r.abbrev === abbrev);
  const top = mine ? tiles("Season", [["GP", String(mine.games_played)], ["W", String(mine.wins)], ["L", String(mine.losses)], ["OTL", String(mine.ot_losses)], ["PTS", String(mine.points)],
    ["P%", num(season, "c_ptspct") ? num(season, "c_ptspct").toFixed(1) : "–"], ["+/-", signed(mine.goal_differential)], ["WAR", num(season, "war").toFixed(1)]]) : "";

  const out: string[] = [];
  const pair: string[] = [];
  if (mine) {
    const div = standings!.results.filter((r) => r.division === mine.division).sort((a, b) => a.division_rank - b.division_rank);
    pair.push(section(`Standings · ${esc(mine.division)}`, grid("Division standings", ["Team", "GP", "W", "L", "OTL", "PTS", "+/-"],
      div.map((r) => ({ rank: r.division_rank, name: teamLink(r.abbrev), team: r.abbrev, me: r.abbrev === abbrev, cells: [r.games_played, r.wins, r.losses, r.ot_losses, `<b>${r.points}</b>`, signed(r.goal_differential)] })))));
  }
  const all = games?.results ?? [];
  const line = (g: GameRow): TRow => {
    const home = g.home_abbrev === abbrev, opp = home ? g.away_abbrev : g.home_abbrev;
    const result = !g.is_finished ? "–" : `${(home ? g.home_score > g.away_score : g.away_score > g.home_score) ? "W" : "L"}${g.final_type === "REG" ? "" : ` ${g.final_type}`} ${home ? g.home_score : g.away_score}–${home ? g.away_score : g.home_score}`;
    return { rank: home ? "H" : "A", team: opp, name: teamLink(opp), cells: [`<a href="/games/${g.game_id}${g.is_finished ? "?show=1" : ""}">${shortDate(g.date, "en")}</a>`, result] };
  };
  const played = all.filter((g) => g.is_finished).slice(0, 5), next = all.filter((g) => !g.is_finished).slice(-5).reverse();
  if (played.length || next.length) pair.push(section("Schedule", grid("Recent and upcoming games", ["Opponent", "Date", "Result"], [...next, ...played].map(line), "H/A")));
  if (pair.length) out.push(`<div class="cx-pair">${pair.join("")}</div>`);

  if (skaters?.results.length) out.push(section("Roster", rosterTables(abbrev, skaters.results, goalies?.results ?? [], xg, wars)));
  return { top, main: out.join("") };
}

/** The front of a team's card: logo, name, record and the season's headline numbers. */
export function teamFront(abbrev: string, season: Row, divisionLine: string, playoff: string | null): string {
  const name = TEAM_NAMES[abbrev] ?? abbrev;
  const key: [string, string][] = [["PTS", String(num(season, "pts"))], ["GP", String(num(season, "gp"))],
    ["Points %", num(season, "r_ptspct") ? num(season, "c_ptspct").toFixed(1) : "–"], ...(playoff ? [["Playoffs", playoff] as [string, string]] : []), ["WAR", num(season, "war").toFixed(1)]];
  return `<div class="hero-top"><div class="hero-who"><h1>${esc(name)}</h1><p class="hero-meta"><span>${esc(abbrev)}</span>${divisionLine ? `<span>${esc(divisionLine)}</span>` : ""}</p></div></div>
    <div class="hero-mid hero-teamlogo">${logo(abbrev, "hero-biglogo")}</div>
    <div class="hero-tiles">${key.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>`;
}
