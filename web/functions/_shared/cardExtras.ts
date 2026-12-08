// The Morning Hockey half of the player and team cards: bio, season line, game log, standings, schedule and roster.
// The xHockey half (percentiles, WAR, forecast) is in xh/playerCard.ts and xh/teamCard.ts.
import type { Env } from "./auth.ts";
import { shortDate } from "./dates.ts";
import { escapeHtml as esc } from "./layout.ts";
import type { GameRow, StandingsRow, TeamRosterGoalieRow, TeamRosterSkaterRow } from "./mh/types.ts";
import { spoilerOn } from "./prefs.ts";
import { seasonLabel } from "./xh/table.ts";

const section = (title: string, body: string) => `<section class="stat-card"><h2>${title}</h2>${body}</section>`;
const th = (labels: string[]) => `<tr>${labels.map((l, i) => `<th scope="col"${i ? "" : ' class="left"'}>${l}</th>`).join("")}</tr>`;
const table = (label: string, labels: string[], rows: string) =>
  `<div class="table-wrap" tabindex="0" role="region" aria-label="${label}"><table class="porssi-table card-table cx-table"><thead>${th(labels)}</thead><tbody>${rows}</tbody></table></div>`;
const row = (cells: (string | number)[], cls = "") => `<tr${cls ? ` class="${cls}"` : ""}>${cells.map((c, i) => (i ? `<td>${c}</td>` : `<th scope="row">${c}</th>`)).join("")}</tr>`;
const dash = (v: unknown) => (v === undefined || v === null ? "–" : String(v));
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

// ---------- player ----------
interface Totals { gamesPlayed?: number; goals?: number; assists?: number; points?: number; plusMinus?: number; pim?: number; shots?: number; shootingPctg?: number; avgToi?: string;
  wins?: number; losses?: number; otLosses?: number; goalsAgainstAvg?: number; savePctg?: number; shutouts?: number }
interface Landing {
  firstName?: { default: string }; lastName?: { default: string }; position?: string; shootsCatches?: string; sweaterNumber?: number;
  birthDate?: string; birthCity?: { default: string }; birthStateProvince?: { default: string }; birthCountry?: string;
  heightInInches?: number; weightInPounds?: number; headshot?: string; currentTeamAbbrev?: string; fullTeamName?: { default: string };
  draftDetails?: { year: number; round: number; pickInRound: number; overallPick: number; teamAbbrev: string };
  featuredStats?: { regularSeason?: { subSeason?: Totals } };
  last5Games?: ({ gameId: number; gameDate: string; opponentAbbrev: string; homeRoadFlag: string; toi?: string; decision?: string } & Totals)[];
  seasonTotals?: ({ season: number; leagueAbbrev: string; gameTypeId: number; teamName?: { default: string } } & Totals)[];
}
export interface Bio { name: string; position: string; team: string; headshot: string }

export async function fetchLanding(id: number): Promise<Landing | null> {
  try {
    const res = await fetch(`https://api-web.nhle.com/v1/player/${id}/landing`, { cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit);
    return res.ok ? ((await res.json()) as Landing) : null;
  } catch {
    return null;
  }
}

const age = (born: string) => Math.floor((Date.now() - Date.parse(born)) / 31557600000);
const height = (inches: number) => `${Math.floor(inches / 12)}'${inches % 12}" (${Math.round(inches * 2.54)} cm)`;

export function playerExtras(l: Landing, request: Request): string {
  const goalie = l.position === "G";
  const hide = spoilerOn(request);
  const bio = [
    l.birthDate && ["Born", `${l.birthDate} (${age(l.birthDate)})`],
    l.birthCountry && ["From", esc([l.birthCity?.default, l.birthStateProvince?.default, l.birthCountry].filter(Boolean).join(", "))],
    l.heightInInches && ["Size", `${height(l.heightInInches)} · ${l.weightInPounds ?? "–"} lb`],
    l.shootsCatches && [goalie ? "Catches" : "Shoots", l.shootsCatches],
    l.draftDetails && ["Draft", `${l.draftDetails.year} · #${l.draftDetails.overallPick} by ${esc(l.draftDetails.teamAbbrev)}`],
  ].filter(Boolean) as string[][];
  const season = l.featuredStats?.regularSeason?.subSeason;
  const cells: [string, string][] = !season ? [] : goalie
    ? [["GP", dash(season.gamesPlayed)], ["W", dash(season.wins)], ["L", dash(season.losses)], ["OTL", dash(season.otLosses)], ["GAA", season.goalsAgainstAvg?.toFixed(2) ?? "–"], ["SV%", season.savePctg?.toFixed(3).slice(1) ?? "–"], ["SO", dash(season.shutouts)]]
    : [["GP", dash(season.gamesPlayed)], ["G", dash(season.goals)], ["A", dash(season.assists)], ["P", dash(season.points)], ["+/-", signed(season.plusMinus ?? 0)], ["PIM", dash(season.pim)], ["SOG", dash(season.shots)], ["S%", season.shootingPctg !== undefined ? (season.shootingPctg * 100).toFixed(1) : "–"]];
  const nhl = (l.seasonTotals ?? []).filter((s) => s.leagueAbbrev === "NHL" && s.gameTypeId === 2).reverse();
  const career = (key: keyof Totals) => nhl.reduce((n, s) => n + Number(s[key] ?? 0), 0);
  const history = nhl.length ? section("NHL career", table("NHL career by season", goalie ? ["Season", "Team", "GP", "W", "L", "GAA", "SV%"] : ["Season", "Team", "GP", "G", "A", "P", "+/-", "PIM"],
    nhl.map((s) => row([seasonLabel(s.season), esc(s.teamName?.default ?? ""), dash(s.gamesPlayed), ...(goalie
      ? [dash(s.wins), dash(s.losses), s.goalsAgainstAvg?.toFixed(2) ?? "–", s.savePctg?.toFixed(3).slice(1) ?? "–"]
      : [dash(s.goals), dash(s.assists), dash(s.points), signed(s.plusMinus ?? 0), dash(s.pim)])])).join("")
    + (goalie ? "" : row(["Career", "", career("gamesPlayed"), career("goals"), career("assists"), career("points"), signed(career("plusMinus")), career("pim")], "total")))) : "";
  const games = l.last5Games?.length ? section("Last 5 games", hide
    ? `<p class="card-note">Hidden by the spoiler shield.</p>`
    : table("Last 5 games", goalie ? ["Date", "Opp", "Dec", "SV%"] : ["Date", "Opp", "G", "A", "P", "+/-", "SOG", "TOI"],
      l.last5Games.map((g) => row([`<a href="/games/${g.gameId}?show=1">${shortDate(g.gameDate, "en")}</a>`, `${g.homeRoadFlag === "H" ? "vs" : "@"} <a href="/team/${esc(g.opponentAbbrev)}">${esc(g.opponentAbbrev)}</a>`,
        ...(goalie ? [dash(g.decision), g.savePctg?.toFixed(3).slice(1) ?? "–"] : [dash(g.goals), dash(g.assists), dash(g.points), signed(g.plusMinus ?? 0), dash(g.shots), dash(g.toi)])])).join(""))) : "";
  return `${cells.length || bio.length ? section("Season so far", `${cells.length ? `<dl class="card-values">${cells.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>` : ""}${bio.length ? `<dl class="card-bio">${bio.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>` : ""}`) : ""}${games}${history}`;
}

/** The header for a player who has no xHockey rows yet (a rookie or a player out of the model). */
export function plainHeader(id: number, l: Landing): string {
  const name = `${l.firstName?.default ?? ""} ${l.lastName?.default ?? ""}`.trim();
  return `<article class="sc"><header class="sc-head">${l.headshot ? `<img class="sc-mug" src="${esc(l.headshot)}" alt="" width="96" height="96">` : ""}
    <div class="sc-who"><h1>${esc(name)}</h1><p>${esc(l.position ?? "")}${l.sweaterNumber ? ` · #${l.sweaterNumber}` : ""}</p>${l.currentTeamAbbrev ? `<p><a href="/team/${esc(l.currentTeamAbbrev)}">${esc(l.fullTeamName?.default ?? l.currentTeamAbbrev)}</a></p>` : ""}</div></header>
    <p class="sc-note">No advanced statistics for this player yet.</p></article>`;
}

// ---------- team ----------
export async function teamExtras(env: Env, request: Request, abbrev: string): Promise<string> {
  const hide = spoilerOn(request);
  const [standings, games, skaters, goalies] = await Promise.all([
    env.MH.prepare("SELECT * FROM standings_rows ORDER BY conference, division, division_rank").all<StandingsRow>().catch(() => null),
    env.MH.prepare("SELECT * FROM games WHERE (home_abbrev = ?1 OR away_abbrev = ?1) ORDER BY date DESC, start_time_utc DESC").bind(abbrev).all<GameRow>().catch(() => null),
    env.MH.prepare("SELECT * FROM team_roster_skaters WHERE team_abbrev = ? ORDER BY points DESC, goals DESC").bind(abbrev).all<TeamRosterSkaterRow>().catch(() => null),
    env.MH.prepare("SELECT * FROM team_roster_goalies WHERE team_abbrev = ? ORDER BY games_played DESC").bind(abbrev).all<TeamRosterGoalieRow>().catch(() => null),
  ]);
  const out: string[] = [];
  const mine = standings?.results.find((r) => r.abbrev === abbrev);
  if (mine) {
    const div = standings!.results.filter((r) => r.division === mine.division).sort((a, b) => a.division_rank - b.division_rank);
    out.push(section(`Standings · ${esc(mine.division)}`, table("Division standings", ["Team", "GP", "W", "L", "OTL", "PTS", "+/-"],
      div.map((r) => row([`<a href="/team/${esc(r.abbrev)}">${r.division_rank}. ${esc(r.abbrev)}</a>`, r.games_played, r.wins, r.losses, r.ot_losses, `<b>${r.points}</b>`, signed(r.goal_differential)], r.abbrev === abbrev ? "me" : "")).join(""))));
  }
  const all = games?.results ?? [];
  const link = (g: GameRow) => {
    const home = g.home_abbrev === abbrev, opp = home ? g.away_abbrev : g.home_abbrev;
    const result = !g.is_finished ? "" : hide ? "?–?" : `${(home ? g.home_score > g.away_score : g.away_score > g.home_score) ? "W" : "L"}${g.final_type === "REG" ? "" : ` ${g.final_type}`} ${g.away_score}–${g.home_score}`;
    return row([`<a href="/games/${g.game_id}${g.is_finished && !hide ? "?show=1" : ""}">${shortDate(g.date, "en")}</a>`, `${home ? "vs" : "@"} <a href="/team/${esc(opp)}">${esc(opp)}</a>`, result || "–"]);
  };
  const played = all.filter((g) => g.is_finished).slice(0, 5), next = all.filter((g) => !g.is_finished).slice(-5).reverse();
  if (played.length || next.length) out.push(section("Schedule", table("Recent and upcoming games", ["Date", "Opponent", "Result"], next.map(link).join("") + played.map(link).join(""))));
  if (skaters?.results.length) {
    const sk = table("Skaters", ["Skater", "Pos", "GP", "G", "A", "P", "+/-"], skaters.results.map((p) =>
      row([`<a href="/player/${p.player_id}">${esc(p.name)}</a>`, esc(p.position), p.games_played, p.goals, p.assists, `<b>${p.points}</b>`, signed(p.plus_minus)])).join(""));
    const gl = goalies?.results.length ? table("Goalies", ["Goalie", "GP", "W", "L", "OTL", "GAA", "SV%"], goalies.results.map((g) =>
      row([`<a href="/player/${g.player_id}">${esc(g.name)}</a>`, g.games_played, g.wins, g.losses, g.ot_losses, g.goals_against_average.toFixed(2), g.save_pct.toFixed(3).slice(1)])).join("")) : "";
    out.push(section("Roster", sk + gl));
  }
  return out.join("");
}
