// Favorite team mini cards, content as on Morning Hockey's front page (styles: static/mh.css).
import { localDate, shortDate, timeLabel } from "./dates.ts";
import { img, nationalityFlag } from "./gamePage.ts";
import type { Dict, Lang } from "./i18n.ts";
import { escapeHtml as esc } from "./layout.ts";
import { TEAM_COLORS } from "./mh/teamColors.ts";
import type { GameRow, StandingsRow, TeamRosterSkaterRow } from "./mh/types.ts";

const MH = "https://morning-hockey.pages.dev";

// Logo for each theme (static/xh.css shows one of them).
const logo = (src: string, cls: string) =>
  img(src, `${cls} sc-logo-light`) + img(src.replace("_light.svg", "_dark.svg"), `${cls} sc-logo-dark`);

export function favoriteCard(team: StandingsRow, recent: GameRow | null, next: GameRow | null, top: TeamRosterSkaterRow | null, lang: Lang, t: Dict, tz?: string): string {
  const line = (game: GameRow, played: boolean) => {
    const home = game.home_abbrev === team.abbrev;
    const opponent = home ? game.away_abbrev : game.home_abbrev;
    const mine = home ? game.home_score : game.away_score, theirs = home ? game.away_score : game.home_score;
    return `<div class="fav-team-card-game"><span>${esc(shortDate(localDate(game.start_time_utc, tz), lang))}</span><span>${home ? "vs" : "@"}</span>${logo(home ? game.away_logo : game.home_logo, "fav-team-card-game-logo")}${played ? "" : `<span>${esc(opponent)}</span>`}<span class="fav-row-meta">${played ? `${mine}–${theirs} ${mine > theirs ? "W" : "L"}` : timeLabel(game.start_time_utc, lang, tz)}</span></div>`;
  };
  return `<a class="fav-team-card team-tint" href="/team/${esc(team.abbrev)}" style="--team:${TEAM_COLORS[team.abbrev] ?? "#444444"}">
<div class="fav-team-card-top">${logo(team.logo, "fav-team-card-logo")}<div><span class="fav-team-card-name">${esc(team.name)}</span><span class="fav-row-meta">${esc(t.favorites.place(team.division, team.division_rank))}</span></div></div>
<div class="fav-team-card-schedule">${recent ? line(recent, true) : ""}${next ? line(next, false) : ""}</div>
${top ? `<div class="fav-team-card-scorer">${img(top.headshot, "fav-team-card-photo")}<div class="fav-team-card-scorer-info"><span>${nationalityFlag(top.nationality)} ${esc(top.name)}</span><span class="fav-row-meta">${top.points} p (${top.goals}+${top.assists})</span></div></div>` : ""}</a>`;
}

export async function favoriteCardGrid(db: D1Database, user: string, lang: Lang, t: Dict, tz?: string): Promise<string> {
  const { results: teams } = await db.prepare("SELECT s.* FROM favorite_teams f JOIN standings_rows s ON s.abbrev = f.team_abbrev WHERE f.username = ? ORDER BY s.name").bind(user).all<StandingsRow>();
  if (!teams.length) return "";
  const game = (abbrev: string, finished: number) =>
    db.prepare(`SELECT * FROM games WHERE (away_abbrev = ?1 OR home_abbrev = ?1) AND is_finished = ?2 ORDER BY date ${finished ? "DESC" : "ASC"} LIMIT 1`).bind(abbrev, finished);
  // One round trip for every team (3 statements each) instead of one query per statement.
  const out = await db.batch(teams.flatMap((team) => [
    game(team.abbrev, 1),
    game(team.abbrev, 0),
    db.prepare("SELECT * FROM team_roster_skaters WHERE team_abbrev = ? ORDER BY points DESC, goals DESC LIMIT 1").bind(team.abbrev),
  ]));
  const cards = teams.map((team, i) => favoriteCard(team, (out[i * 3].results[0] as GameRow) ?? null, (out[i * 3 + 1].results[0] as GameRow) ?? null, (out[i * 3 + 2].results[0] as TeamRosterSkaterRow) ?? null, lang, t, tz));
  return `<div class="mh favs"><div class="fav-team-grid">${cards.join("")}</div></div>`;
}

export async function favoriteCards(db: D1Database, user: string, lang: Lang, t: Dict, tz?: string): Promise<string> {
  const grid = await favoriteCardGrid(db, user, lang, t, tz);
  return grid && `<section class="panel fav-panel"><h2>★ ${t.favorites.title}</h2>${grid}</section>`;
}
