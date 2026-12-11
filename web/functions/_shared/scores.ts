// Rendering for the front page: game cards (also in spoiler mode), country players, next game day.
import type { Country } from "./country.ts";
import { dayLabel, localDate, timeLabel } from "./dates.ts";
import type { Dict, Lang } from "./i18n.ts";
import { escapeHtml as esc } from "./layout.ts";
import type { LiveStatus, ParsedBoxScore } from "./mh/boxScoreCache.ts";
import { isGameLive, isStartingSoon } from "./mh/dayGames.ts";
import { jerseyColors } from "./mh/teamColors.ts";
import type { GameRow } from "./mh/types.ts";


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

// The live tag's HTML: during an intermission the NHL's countdown ticks in the page (top.js).
export function liveHtml(live: LiveStatus | null, t: Dict["scores"]): string {
  const [m, sec] = (live?.timeRemaining ?? "").split(":").map(Number);
  if (!live?.inIntermission || !(m >= 0) || !(sec >= 0)) return esc(liveLabel(live, t));
  return `${esc(t.intermission)} · <span class="int-clock" data-end="${Date.now() + (m * 60 + sec) * 1000}">${live.timeRemaining}</span>`;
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

export function gameCard(data: GameData, lang: Lang, t: Dict, country: Country, spoiler = false, strip = false, tz?: string): string {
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
  const score = spoiler ? "?–?" : started ? `${game.away_score}<span class="dash">–</span>${game.home_score}` : `<span class="score-time">${timeLabel(game.start_time_utc, lang, tz)}</span>`;
  const [ca, ch] = jerseyColors(game.away_abbrev, game.home_abbrev);
  const team = (abbrev: string, logo: string, side: "away" | "home") => {
    const img = `<img src="${esc(logo)}" alt="" class="logo">`;
    const text = `<span class="abbrev">${esc(abbrev)}</span>`;
    return `<div class="team ${side}">${side === "away" ? img + text : text + img}</div>`;
  };
  const row = `<div class="score-row${note ? " has-note" : ""}"><span class="jc-half jc-away" data-abbr="${esc(game.away_abbrev)}" aria-hidden="true"></span><span class="jc-half jc-home" data-abbr="${esc(game.home_abbrev)}" aria-hidden="true"></span>${team(game.away_abbrev, game.away_logo, "away")}<div class="score"${strip && spoiler && started ? ` data-score="${game.away_score}–${game.home_score}"` : ""}>${score}</div>${team(game.home_abbrev, game.home_logo, "home")}${note ? `<span class="score-note">${note}</span>` : ""}</div>`;
  const colors = `style="--ca:${ca};--ch:${ch}"`;
  // A strip that shows the score opens the report directly, not the spoiler gate.
  if (strip) return `<a class="game-card" ${colors} href="/games/${game.game_id}${started && !spoiler ? "?show=1" : ""}">${row}${live ? '<span class="live-dot strip-live"></span>' : ""}</a>`;
  const liveTag = live ? `<p class="live-tag"><span class="live-dot"></span>${liveHtml(box?.live ?? null, s)}</p>` : "";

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
  return `<a class="game-card" ${colors} href="/games/${game.game_id}">${row}${liveTag}${soon}${stats}<p class="card-hint">${started ? s.showDetails : s.openPreview}</p></a>`;
}

// Morning Hockey's "Yön suomalaiset" table (finnishNight.ts), in the selected country's color.
export function countrySection(games: GameData[], t: Dict, country: Country, title: string, limit = 5): string {
  if (!games.length) return "";
  const s = t.scores;
  const all = games.flatMap((d) => {
    const players = countryPlayers(d, country);
    const context = (team: string) => {
      const g = d.game, away = team === g.away_abbrev;
      const live = !g.is_finished && isGameLive(g);
      const logo = (src: string, abbrev: string, cls: string) => `<img src="${esc(src)}" alt="${esc(abbrev)}" title="${esc(abbrev)}" class="${cls}">`;
      const own = logo(away ? g.away_logo : g.home_logo, team, "own");
      const opp = logo(away ? g.home_logo : g.away_logo, away ? g.home_abbrev : g.away_abbrev, "opp");
      return { team, own, game: `<td class="yf-game"><span class="yf-result">${own}<span><strong>${away ? g.away_score : g.home_score}</strong>–${away ? g.home_score : g.away_score}</span>${opp}</span>${live ? `<span class="yf-live"><span class="live-dot"></span>${esc(liveLabel(d.box?.live ?? null, s))}</span>` : ""}</td>` };
    };
    return [{ skaters: players.skaters.map((p) => ({ ...p, ...context(p.team) })), goalies: players.goalies.map((p) => ({ ...p, ...context(p.team) })) }];
  });
  const skaters = all.flatMap((g) => g.skaters).sort((a, b) => b.points - a.points || b.goals - a.goals || a.name.localeCompare(b.name));
  // The three best nights (same goalie score as Player of the game).
  const worth = (g: { saves: number; shots_against: number }) => 0.1 * g.saves - 0.75 * (g.shots_against - g.saves);
  const goalies = all.flatMap((g) => g.goalies).sort((a, b) => worth(b) - worth(a)).slice(0, 3);
  const name = (p: { player_id: number; name: string; headshot: string; own: string }, position: string) =>
    `<td data-v="${esc(p.name)}"><a class="player" href="/player/${p.player_id}"><img src="${esc(p.headshot)}" alt=""><span>${esc(p.name)}<small>${esc(position)} · ${p.own}</small></span></a></td>`;
  const table = (head: string[], rows: string[]) =>
    rows.length ? `<div class="yf-scroll"><table class="yf"><thead><tr>${head.map((h, i) => (i === head.length - 1 ? `<th>${h}</th>` : `<th><button type="button">${h}</button></th>`)).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>` : "";
  const body =
    table([s.skater, "G", "A", "PTS", "+/-", "TOI", s.game], skaters.slice(0, limit).map((p) => `<tr>${name(p, p.position)}<td>${p.goals}</td><td>${p.assists}</td><td class="pts">${p.points}</td><td>${signed(p.plus_minus)}</td><td>${esc(p.toi)}</td>${p.game}</tr>`)) +
    table([s.goalie, "SV", "SV%", "W/L", "TOI", s.game], goalies.map((p) => `<tr>${name(p, "G")}<td>${p.saves}/${p.shots_against}</td><td class="pts">${p.shots_against ? p.save_pct.toFixed(3) : "–"}</td><td>${p.decision === "W" || p.decision === "L" ? p.decision : p.decision ? "OTL" : "–"}</td><td>${esc(p.toi)}</td>${p.game}</tr>`));
  return countryBox(title, body || `<p class="empty">${s.countryNone}</p>`);
}

export const countryBox = (title: string, body: string): string =>
  `<section class="country-box"><h2 class="country-head">${esc(title)}</h2>${body}</section>`;

export function nextRoundSection(games: GameRow[], title: string, lang: Lang, withDay = false, tz?: string): string {
  const cells = games.map((g) => {
    const [ca, ch] = jerseyColors(g.away_abbrev, g.home_abbrev);
    return `<a class="next-game" style="--ca:${ca};--ch:${ch}" href="/games/${g.game_id}"><span><img src="${esc(g.away_logo)}" alt=""> – <img src="${esc(g.home_logo)}" alt=""></span><span>${esc(g.away_abbrev)} – ${esc(g.home_abbrev)}</span>${withDay ? `<small>${esc(dayLabel(localDate(g.start_time_utc, tz), lang))}</small>` : ""}<b>${timeLabel(g.start_time_utc, lang, tz)}</b></a>`;
  });
  return games.length ? `<section class="panel"><h2>${title}</h2><div class="next-grid">${cells.join("")}</div></section>` : "";
}

// Score strips: full score rows on wide screens, small boxes (logos, score, colours) in the phone top bar.
// Each item sits in a .drum wrapper that static/top.js turns.
export function scoreStrips(current: GameRow[], upcoming: GameRow[], hidden: boolean, lang: Lang, t: Dict, country: Country, tz?: string): { before: string; mini: string } {
  const drum = (html: string) => `<span class="drum">${html}</span>`;
  const small = (game: GameRow, hide: boolean) => {
    const started = !!game.is_finished || isGameLive(game);
    const [ca, ch] = jerseyColors(game.away_abbrev, game.home_abbrev);
    const middle = !started ? timeLabel(game.start_time_utc, lang, tz) : hide ? "?–?" : `${game.away_score}–${game.home_score}`;
    return `<a class="mini-game" style="--ca:${ca};--ch:${ch}" href="/games/${game.game_id}${started && !hide ? "?show=1" : ""}" aria-label="${esc(game.away_abbrev)} – ${esc(game.home_abbrev)}"><img src="${esc(game.away_logo)}" alt=""><b${started ? "" : ' class="soon"'}${started && hide ? ` data-score="${game.away_score}–${game.home_score}"` : ""}>${middle}</b><img src="${esc(game.home_logo)}" alt="">${!game.is_finished && started ? '<span class="live-dot"></span>' : ""}</a>`;
  };
  const row = (cell: (g: GameRow, hide: boolean) => string) => {
    const later = upcoming.length ? drum(`<span class="strip-day">${esc(dayLabel(localDate(upcoming[0].start_time_utc, tz), lang))}</span>`) : "";
    return current.map((g) => drum(cell(g, hidden))).join("") + later + upcoming.map((g) => drum(cell(g, false))).join("");
  };
  if (!current.length && !upcoming.length) return { before: "", mini: "" };
  return {
    before: `<div class="strip" data-swap>${row((g, hide) => gameCard({ game: g, box: null }, lang, t, country, hide, true, tz))}</div>`,
    mini: `<div class="drumbar" data-swap>${row(small)}</div>`,
  };
}
