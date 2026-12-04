// Rendering for the front page: game cards (also in spoiler mode), country players, next game day.
import type { Country } from "./country.ts";
import { dayLabel, timeLabel } from "./dates.ts";
import type { Dict, Lang } from "./i18n.ts";
import { escapeHtml as esc } from "./layout.ts";
import type { LiveStatus, ParsedBoxScore } from "./mh/boxScoreCache.ts";
import { isGameLive, isStartingSoon } from "./mh/dayGames.ts";
import { jerseyColors } from "./mh/teamColors.ts";
import type { GameRow } from "./mh/types.ts";

const OLD = "https://morning-hockey.pages.dev";

export interface GameData {
  game: GameRow;
  box: ParsedBoxScore | null;
  gsax?: Map<number, number>;
  youtube?: string;
}

export function liveLabel(live: LiveStatus | null, t: Dict["scores"]): string {
  if (!live) return "LIVE";
  if (live.inIntermission) return t.intermission;
  const period = live.periodType === "OT" ? t.ot : live.periodType === "SO" ? t.so : t.period(live.periodNumber);
  return `${period} · ${live.timeElapsed ?? live.timeRemaining}`;
}

const signed = (n: number, digits = 0): string => `${n > 0 ? "+" : ""}${n.toFixed(digits)}`;
const played = (toi: string): boolean => !["", "00:00", "0:00"].includes(toi);

export function countryPlayers({ game, box }: GameData, country: Country) {
  const sides = box
    ? [
        { team: game.away_abbrev, skaters: box.awaySkaters, goalies: box.awayGoalies },
        { team: game.home_abbrev, skaters: box.homeSkaters, goalies: box.homeGoalies },
      ]
    : [];
  return {
    skaters: sides.flatMap((s) => s.skaters.filter((p) => p.nationality === country && played(p.toi)).map((p) => ({ ...p, team: s.team }))),
    goalies: sides.flatMap((s) => s.goalies.filter((p) => p.nationality === country && played(p.toi)).map((p) => ({ ...p, team: s.team }))),
  };
}

export function gameCard(data: GameData, lang: Lang, t: Dict, country: Country, spoiler = false): string {
  const { game, box, gsax } = data;
  const s = t.scores;
  const live = !game.is_finished && isGameLive(game);
  const started = !!game.is_finished || live;
  const { skaters, goalies } = countryPlayers(data, country);
  const line = (name: string, team: string, value: string) =>
    `<p class="stat-line"><span class="flag-dot"></span><strong>${esc(name)}</strong><span class="team-tag">${esc(team)}</span><span class="value">${value}</span></p>`;
  const lines = [
    ...skaters.filter((p) => p.points > 0).sort((a, b) => b.points - a.points).map((p) => line(p.name, p.team, `${p.goals}+${p.assists}`)),
    ...goalies.map((p) => {
      const v = gsax?.get(p.player_id);
      return line(p.name, p.team, `${p.saves}/${p.shots_against}${v === undefined ? "" : ` · ${signed(v, 2)} GSAx`}`);
    }),
  ].join("");
  const stats = lines ? `<div class="finn-stats">${lines}</div>` : "";
  const note = game.is_finished && game.final_type !== "REG" ? (game.final_type === "OT" ? s.ot : s.so) : "";
  const score = spoiler ? "?–?" : started ? `${game.away_score}<span class="dash">–</span>${game.home_score}` : `<span class="score-time">${timeLabel(game.start_time_utc, lang)}</span>`;
  const [ca, ch] = jerseyColors(game.away_abbrev, game.home_abbrev);
  const team = (abbrev: string, logo: string, side: "away" | "home") => {
    const img = `<img src="${esc(logo)}" alt="" class="logo" loading="lazy">`;
    const text = `<span class="abbrev">${esc(abbrev)}</span>`;
    return `<div class="team ${side}">${side === "away" ? img + text : text + img}</div>`;
  };
  const row = `<div class="score-row${note ? " has-note" : ""}"><span class="jc-half jc-away" data-abbr="${esc(game.away_abbrev)}" aria-hidden="true"></span><span class="jc-half jc-home" data-abbr="${esc(game.home_abbrev)}" aria-hidden="true"></span>${team(game.away_abbrev, game.away_logo, "away")}<div class="score">${score}</div>${team(game.home_abbrev, game.home_logo, "home")}${note ? `<span class="score-note">${note}</span>` : ""}</div>`;
  const liveTag = live ? `<p class="live-tag"><span class="live-dot"></span>${esc(liveLabel(box?.live ?? null, s))}</p>` : "";
  const colors = `style="--ca:${ca};--ch:${ch}"`;

  if (spoiler) {
    const id = `seen-${game.game_id}`;
    return `<div class="game-card spoiler-game" ${colors}>
<input type="checkbox" id="${id}" class="seen-toggle">
<div class="spoiler-body" data-score="${game.away_score}–${game.home_score}">${row}${liveTag}${stats}</div>
<button type="button" class="card-line reveal">${s.reveal}</button>
<label class="card-line seen-label" for="${id}"><span class="check-box" aria-hidden="true"></span>${live ? s.markLive : s.markSeen}</label>
${data.youtube ? `<a class="card-line youtube" href="${esc(data.youtube)}" target="_blank" rel="noopener">▶ ${s.highlights}</a>` : ""}
</div>`;
  }
  const soon = !started && isStartingSoon(game) ? `<p class="live-tag soon">${s.soon}</p>` : "";
  return `<a class="game-card" ${colors} href="/games/${game.game_id}">${row}${liveTag}${soon}${stats}</a>`;
}

export function countrySection(games: GameData[], t: Dict, country: Country, title: string): string {
  if (!games.length) return "";
  const s = t.scores;
  const all = games.map((g) => ({ ...countryPlayers(g, country), game: g.game }));
  const skaters = all.flatMap((g) => g.skaters).sort((a, b) => b.points - a.points || b.goals - a.goals || a.name.localeCompare(b.name));
  const goalies = all.flatMap((g) => g.goalies).sort((a, b) => a.name.localeCompare(b.name));
  const name = (p: { player_id: number; name: string; headshot: string; team: string }) =>
    `<td><a class="player" href="${OLD}/pelaajat/${p.player_id}"><img src="${esc(p.headshot)}" alt="" loading="lazy"><span>${esc(p.name)} <small>${esc(p.team)}</small></span></a></td>`;
  const table = (head: string[], rows: string[]) =>
    rows.length ? `<table class="players"><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>` : "";
  const body =
    table([s.skater, "G", "A", "PTS", "TOI"], skaters.slice(0, 5).map((p) => `<tr>${name(p)}<td>${p.goals}</td><td>${p.assists}</td><td><b>${p.points}</b></td><td>${esc(p.toi)}</td></tr>`)) +
    table([s.goalie, "SV", "SV%", "TOI"], goalies.slice(0, 5).map((p) => `<tr>${name(p)}<td>${p.saves}/${p.shots_against}</td><td><b>${p.shots_against ? p.save_pct.toFixed(3) : "–"}</b></td><td>${esc(p.toi)}</td></tr>`));
  return `<section class="panel"><h2 class="country-head">${esc(title)}</h2>${body || `<p class="empty">${s.countryNone}</p>`}</section>`;
}

export function nextRoundSection(games: GameRow[], title: string, lang: Lang, withDay = false): string {
  const cells = games.map((g) => {
    const [ca, ch] = jerseyColors(g.away_abbrev, g.home_abbrev);
    return `<a class="next-game" style="--ca:${ca};--ch:${ch}" href="/games/${g.game_id}"><span><img src="${esc(g.away_logo)}" alt="" loading="lazy"> – <img src="${esc(g.home_logo)}" alt="" loading="lazy"></span><span>${esc(g.away_abbrev)} – ${esc(g.home_abbrev)}</span>${withDay ? `<small>${esc(dayLabel(g.date, lang))}</small>` : ""}<b>${timeLabel(g.start_time_utc, lang)}</b></a>`;
  });
  return games.length ? `<section class="panel"><h2>${title}</h2><div class="next-grid">${cells.join("")}</div></section>` : "";
}
