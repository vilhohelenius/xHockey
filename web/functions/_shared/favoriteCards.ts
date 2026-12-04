// Favorite team mini cards, content as on Morning Hockey's front page (styles: static/mh.css).
import { shortDate, timeLabel } from "./dates.ts";
import { img, nationalityFlag } from "./gamePage.ts";
import type { Dict, Lang } from "./i18n.ts";
import { escapeHtml as esc } from "./layout.ts";
import { TEAM_COLORS } from "./mh/teamColors.ts";
import type { GameRow, StandingsRow, TeamRosterSkaterRow } from "./mh/types.ts";

const MH = "https://morning-hockey.pages.dev";

function hero(abbrev: string): string {
  const dots = "radial-gradient(circle, rgba(0,0,0,0.28) 1.6px, transparent 2.2px)";
  return `background-color:${TEAM_COLORS[abbrev] ?? "#444444"};background-image:${dots},${dots},linear-gradient(rgba(0,0,0,0.38),rgba(0,0,0,0.38));background-size:10px 10px,10px 10px,auto;background-position:0 0,5px 5px,0 0;background-repeat:repeat,repeat,no-repeat`;
}

export function favoriteCard(team: StandingsRow, recent: GameRow | null, next: GameRow | null, top: TeamRosterSkaterRow | null, lang: Lang, t: Dict): string {
  const line = (game: GameRow, played: boolean) => {
    const home = game.home_abbrev === team.abbrev;
    const opponent = home ? game.away_abbrev : game.home_abbrev;
    const mine = home ? game.home_score : game.away_score, theirs = home ? game.away_score : game.home_score;
    return `<div class="fav-team-card-game"><span>${esc(shortDate(game.date, lang))}</span><span>${home ? "vs" : "@"}</span>${img(home ? game.away_logo : game.home_logo, "fav-team-card-game-logo")}${played ? "" : `<span>${esc(opponent)}</span>`}<span class="fav-row-meta">${played ? `${mine}–${theirs} ${mine > theirs ? "W" : "L"}` : timeLabel(game.start_time_utc, lang)}</span></div>`;
  };
  return `<a class="fav-team-card hero-tinted" href="${MH}/joukkueet/${esc(team.abbrev.toLowerCase())}" style="${hero(team.abbrev)}">
<div class="fav-team-card-top">${img(team.logo, "fav-team-card-logo")}<div><span class="fav-team-card-name">${esc(team.name)}</span><span class="fav-row-meta">${esc(t.favorites.place(team.division, team.division_rank))}</span></div></div>
<div class="fav-team-card-schedule">${recent ? line(recent, true) : ""}${next ? line(next, false) : ""}</div>
${top ? `<div class="fav-team-card-scorer">${img(top.headshot, "fav-team-card-photo")}<div class="fav-team-card-scorer-info"><span>${nationalityFlag(top.nationality)} ${esc(top.name)}</span><span class="fav-row-meta">${top.points} p (${top.goals}+${top.assists})</span></div></div>` : ""}</a>`;
}

export async function favoriteCards(db: D1Database, user: string, lang: Lang, t: Dict): Promise<string> {
  const { results: teams } = await db.prepare("SELECT s.* FROM favorite_teams f JOIN standings_rows s ON s.abbrev = f.team_abbrev WHERE f.username = ? ORDER BY s.name").bind(user).all<StandingsRow>();
  if (!teams.length) return "";
  const game = (abbrev: string, finished: number) =>
    db.prepare(`SELECT * FROM games WHERE (away_abbrev = ?1 OR home_abbrev = ?1) AND is_finished = ?2 ORDER BY date ${finished ? "DESC" : "ASC"} LIMIT 1`).bind(abbrev, finished).first<GameRow>();
  const cards = await Promise.all(teams.map(async (team) => {
    const [recent, next, top] = await Promise.all([
      game(team.abbrev, 1),
      game(team.abbrev, 0),
      db.prepare("SELECT * FROM team_roster_skaters WHERE team_abbrev = ? ORDER BY points DESC, goals DESC LIMIT 1").bind(team.abbrev).first<TeamRosterSkaterRow>(),
    ]);
    return favoriteCard(team, recent, next, top, lang, t);
  }));
  return `<section class="panel fav-panel"><h2>★ ${t.favorites.title}</h2><div class="mh favs"><div class="fav-team-grid">${cards.join("")}</div></div></section>`;
}
