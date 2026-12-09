// The numbers of a played game (timeline + team stats), shared by the game page and the front page's preloaded cards.
import type { Dict, Lang } from "./i18n.ts";
import { statBars, statHeader, timeline } from "./gamePage.ts";
import { buildTimeline, PENALTY_REASONS_FI } from "./mh/boxscore.ts";
import type { ParsedBoxScore } from "./mh/boxScoreCache.ts";
import { TEAM_IDS } from "./mh/teamIds.ts";
import type { GameRow, TeamStatRow } from "./mh/types.ts";

/** Team xG totals (away, home) and their stat row; both empty when the game has no xG yet. */
export function xgOf(game: GameRow, teamXg: { team_id: number; xgf: number }[]): { totals: [number, number] | null; row: TeamStatRow[] } {
  const away = teamXg.find((r) => r.team_id === TEAM_IDS[game.away_abbrev])?.xgf;
  const home = teamXg.find((r) => r.team_id === TEAM_IDS[game.home_abbrev])?.xgf;
  const totals: [number, number] | null = away === undefined || home === undefined || away + home <= 0 ? null : [away, home];
  const row: TeamStatRow[] = totals
    ? [{ label: "xG", away_value: totals[0].toFixed(2), home_value: totals[1].toFixed(2), away_pct: (100 * totals[0]) / (totals[0] + totals[1]), home_pct: (100 * totals[1]) / (totals[0] + totals[1]) }]
    : [];
  return { totals, row };
}

export function detailBody(game: GameRow, box: ParsedBoxScore, xgRow: TeamStatRow[], lang: Lang, t: Dict, country: string): string {
  let events = timeline(buildTimeline(box.goals, box.penalties, game.away_abbrev, box.shootout, box.goalieChanges), game.away_abbrev, lang, t, PENALTY_REASONS_FI);
  if (country !== "FIN") events = events.replaceAll('<img src="/static/flags/fi.svg" alt="" class="flag-img" loading="lazy">', "");
  return `<div class="team-detail-body">
<div class="tp-section"><p class="tp-section-title">${t.game.timeline}</p>${events}</div>
<div class="tp-section"><p class="tp-section-title">${t.game.teamStats}</p>${statHeader(game.away_abbrev, game.home_abbrev)}${statBars([...box.teamStats, ...xgRow], lang, game.away_abbrev, game.home_abbrev)}</div>
</div>`;
}
