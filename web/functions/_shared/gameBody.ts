// The numbers of a played game (timeline + team stats), shared by the game page and the front page's preloaded cards.
import { color, face, short } from "./frontStats.ts";
import type { Dict, Lang } from "./i18n.ts";
import { escapeHtml as esc } from "./layout.ts";
import { gameScore, type GameScoreCounts } from "./mh/gameScore.ts";
import { img, statBars, statHeader, timeline } from "./gamePage.ts";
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

const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}`;

type Star = { id: number; score: number; name: string; headshot: string; away: boolean; goalie: boolean; tiles: [string, string][]; ga?: number };
export type OnIceXg = { xgf: number; xga: number };

/** Player of the game: the best Game Score of either team (goalies: 0.1 × saves − 0.75 × goals against). */
export function pickStar(box: ParsedBoxScore, counts: Record<string, GameScoreCounts> | null | undefined, gsax: Map<number, number> | undefined): Star | null {
  const picks: Star[] = [];
  const side = (away: boolean, skaters: ParsedBoxScore["awaySkaters"], goalies: ParsedBoxScore["awayGoalies"]) => {
    for (const p of skaters) {
      const c = counts?.[p.player_id];
      if (!c) continue;
      const score = gameScore(c).total;
      picks.push({ id: p.player_id, score, name: p.name, headshot: p.headshot, away, goalie: false, tiles: [["GS", score.toFixed(2)], ["G+A", `${p.goals}+${p.assists}`], ["P", String(p.points)], ["TOI", p.toi], ["PIM", String(p.pim)], ["SOG", String(p.shots)], ["BLK", String(p.blocked_shots)]] });
    }
    for (const p of goalies) {
      if (p.shots_against <= 0) continue;
      const above = gsax?.get(p.player_id);
      const against = p.shots_against - p.saves;
      const score = 0.1 * p.saves - 0.75 * against;
      picks.push({ id: p.player_id, score, name: p.name, headshot: p.headshot, away, goalie: true, tiles: [["GS", score.toFixed(2)], ["SV", String(p.saves)], ["SA", String(p.shots_against)], ["GA", String(against)], ["SV%", p.save_pct.toFixed(3).replace(/^0/, "")], ["xGA", above === undefined ? "–" : (above + against).toFixed(2)], ["GSAx", above === undefined ? "–" : signed(above)], ["TOI", p.toi]] });
    }
  };
  side(true, box.awaySkaters, box.awayGoalies);
  side(false, box.homeSkaters, box.homeGoalies);
  return picks.sort((a, b) => b.score - a.score)[0] ?? null;
}

/** The box itself; a skater's last tile is the on-ice xGF% (all strengths). */
export function starOfGame(game: GameRow, box: ParsedBoxScore, t: Dict, counts: Record<string, GameScoreCounts> | null | undefined, gsax: Map<number, number> | undefined, onice: OnIceXg | undefined): string {
  const best = pickStar(box, counts, gsax);
  if (!best) return "";
  const team = best.away ? game.away_abbrev : game.home_abbrev, logo = best.away ? game.away_logo : game.home_logo;
  const tiles = best.goalie ? best.tiles : [...best.tiles, ["xGF%", onice && onice.xgf + onice.xga > 0 ? `${((100 * onice.xgf) / (onice.xgf + onice.xga)).toFixed(0)}%` : "–"]];
  return `<div class="tp-section star" style="--team:${color(team)}"><p class="tp-section-title">${t.game.star}</p><div class="star-who">${best.headshot ? face(best.headshot, team, 48) : ""}<a href="/player/${best.id}"><b>${esc(short(best.name))}</b></a>${img(logo, "star-logo")}</div><div class="star-tiles">${tiles.map(([l, v], i) => `<div${i ? "" : ' class="star-gs"'}><small>${l}</small><b>${esc(v)}</b></div>`).join("")}</div></div>`;
}

export function detailBody(game: GameRow, box: ParsedBoxScore, xgRow: TeamStatRow[], lang: Lang, t: Dict, country: string, star = ""): string {
  let events = timeline(buildTimeline(box.goals, box.penalties, game.away_abbrev, box.shootout, box.goalieChanges), game.away_abbrev, lang, t, PENALTY_REASONS_FI);
  if (country !== "FIN") events = events.replaceAll('<img src="/static/flags/fi.svg" alt="" class="flag-img" loading="lazy">', "");
  return `<div class="team-detail-body">
<div class="tp-section"><p class="tp-section-title">${t.game.timeline}</p>${events}</div>
${star}<div class="tp-section"><p class="tp-section-title">${t.game.teamStats}</p>${statHeader(game.away_abbrev, game.home_abbrev)}${statBars([...box.teamStats, ...xgRow], lang, game.away_abbrev, game.home_abbrev)}</div>
</div>`;
}
