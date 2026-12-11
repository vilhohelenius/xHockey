// Shot map, cumulative xG, on-ice xG and Game Score, ported from Morning Hockey.
import { readable } from "./country.ts";
import { ink, NEUTRAL } from "./mh/teamColors.ts";
import { gsLook, img, nationalityFlag, skaterMeta, playerCell, playerHref, sortTable, type Head } from "./gamePage.ts";
import type { Dict } from "./i18n.ts";
import { escapeHtml as esc } from "./layout.ts";
import { gameScore, type GameScoreCounts } from "./mh/gameScore.ts";
import type { GoalEvent, GoalieGameStat, PlayerGameStat } from "./mh/types.ts";

// [team_id, shooter_id, x, y, period, game_sec, xg, result, skaters, opp_skaters]
export type Shot = [number, number | null, number, number, number, number, number, "g" | "s" | "m", number, number];
export interface OnIce { player_id: number; toi_sec: number; toi_5v5_sec: number; xgf: number; xga: number; xgf_5v5: number; xga_5v5: number }
export interface Side { abbrev: string; color: string; logo: string; skaters: PlayerGameStat[] }

type Mark = (p: { player_id: number }) => string;
export const strengthOf = (skaters: number, opp: number) => (skaters > opp ? "pp" : skaters < opp ? "sh" : skaters === 5 ? "5v5" : "even");

const chip = (value: string, label: string, on: boolean) =>
  `<button type="button" data-value="${value}" aria-pressed="${on}">${label}</button>`;

export function shotMap(shots: Shot[], homeId: number, away: Side, home: Side, t: Dict): string {
  const g = t.game;
  const names = new Map([...away.skaters, ...home.skaters].map((p) => [p.player_id, p.name]));
  const dots = shots.map(([team, shooter, x, y, period, , xg, result, sk, opp]) => {
    const isHome = team === homeId;
    const side = isHome ? home : away;
    // Home attacks right, away left; SVG y grows downwards.
    const title = `${names.get(shooter ?? 0) ?? side.abbrev} · ${period > 3 ? g.overtime : t.scores.period(period)} · xG ${xg.toFixed(2)}${result === "g" ? ` · ${g.goal}` : ""}`;
    return `<circle class="shot shot-${result}" cx="${isHome ? x : -x}" cy="${isHome ? -y : y}" r="${(1 + 5 * Math.sqrt(xg)).toFixed(1)}"${result === "g" ? "" : ` style="fill:${side.color}"`} data-str="${strengthOf(sk, opp)}" data-period="${period}" data-result="${result}" data-player="${shooter ?? ""}"><title>${esc(title)}</title></circle>`;
  }).join("");
  const shooters = new Set(shots.map((s) => s[1]));
  const options = [away, home].flatMap((s) => s.skaters.filter((p) => shooters.has(p.player_id)).map((p) => `<option value="${p.player_id}">${esc(p.name)} (${esc(s.abbrev)})</option>`)).join("");
  const overtime = shots.some((s) => s[4] > 3) ? chip("4", g.overtime, false) : "";
  return `<section class="game-card shotmap"><h2 class="section-title">${g.shotMap}</h2>
<div class="shotmap-chips seg" data-filter="str">${chip("", g.all, true)}${chip("5v5", "5v5", false)}${chip("pp", g.pp, false)}${chip("sh", g.sh, false)}</div>
<div class="shotmap-chips seg" data-filter="period">${chip("", g.fullGame, true)}${[1, 2, 3].map((n) => chip(String(n), t.scores.period(n), false)).join("")}${overtime}</div>
<div class="shotmap-chips seg" data-filter="result" data-multi>${chip("g", g.goals, true)}${chip("s", g.saved, true)}${chip("m", g.missed, true)}<select class="shotmap-player" aria-label="${g.player}"><option value="">${g.allPlayers}</option>${options}</select></div>
<svg class="rink" viewBox="-101 -43.5 202 87" role="img" aria-label="${g.shotMap}">
<rect x="-100" y="-42.5" width="200" height="85" rx="28" class="rink-board"/><path d="M0 -42.5V42.5" class="rink-red"/><path d="M-25 -42.5V42.5M25 -42.5V42.5" class="rink-blue"/><path d="M-89 -36.8V36.8M89 -36.8V36.8" class="rink-red"/><circle r="15" class="rink-line"/><path d="M-89 -4a6 6 0 0 1 0 8M89 -4a6 6 0 0 0 0 8" class="rink-line"/>
<image href="${esc(away.logo)}" x="-23" y="-9" width="18" height="18"/><image href="${esc(home.logo)}" x="5" y="-9" width="18" height="18"/>${dots}</svg>
<p class="page-footnote">${esc(g.shotNote(away.abbrev, home.abbrev))}</p></section>`;
}

// `totals` is the stored team xG shown in the game stats; the shot list's own sum
// can differ by 0.01 because each shot is rounded to 3 decimals.
export function xgFlow(shots: Shot[], homeId: number, away: Side, home: Side, totals: [number, number] | null, goalList: GoalEvent[], t: Dict, until?: number): string {
  const W = 330, H = 140;
  const end = Math.max(3600, ...shots.map((s) => s[5]));
  const ordered = [...shots].sort((a, b) => a[5] - b[5]);
  const total = (isHome: boolean) => ordered.reduce((n, s) => n + ((s[0] === homeId) === isHome ? s[6] : 0), 0);
  const max = Math.max(total(true), total(false), 1);
  const x = (sec: number) => ((sec / end) * W).toFixed(1);
  const y = (xg: number) => (H - 4 - (xg / max) * (H - 10)).toFixed(1);
  const names = new Map([...away.skaters, ...home.skaters].map((p) => [p.player_id, p.name]));
  // Team colour per theme: lifted or darkened until it stands out from the card.
  const vars = (color: string) => (color === NEUTRAL ? `--l:${NEUTRAL};--d:#B4B4BE` : `--l:${readable(color, "#FFFFFF", 0)};--d:${readable(color, "#19191D", 255)}`);
  // The box score knows the scorer and strength; the shot list only skater counts.
  const info = (s: Shot, side: Side) => {
    const period = s[4], inPeriod = s[5] - (Math.min(period, 4) - 1) * 1200;
    const goal = goalList.find((g) => g.team_abbrev === side.abbrev && Math.abs(((g.period ?? 0) - 1) * 1200 + seconds(g.time_in_period) - s[5]) <= 2);
    const strength = goal ? (goal.strength === "YV" ? t.game.pp : goal.strength === "AV" ? t.game.sh : "") : ({ pp: t.game.pp, sh: t.game.sh } as Record<string, string>)[strengthOf(s[8], s[9])] ?? "";
    const scorer = names.get(s[1] ?? 0) ?? goal?.scorer.replace(/\s*\u{1F1EB}\u{1F1EE}/u, "") ?? side.abbrev;
    return { scorer: `${scorer} (${side.abbrev})`, when: `${period > 3 ? t.game.overtime : t.scores.period(period)} · ${clock(inPeriod)}${strength ? ` · ${strength}` : ""}` };
  };
  const line = (isHome: boolean, side: Side) => {
    let sum = 0, path = `M0 ${y(0)}`, goals = "";
    for (const s of ordered) {
      if ((s[0] === homeId) !== isHome) continue;
      sum += s[6];
      path += `H${x(s[5])}V${y(sum)}`;
      if (s[7] !== "g") continue;
      const { scorer, when } = info(s, side);
      goals += `<g class="flow-goal" tabindex="0" role="button" aria-label="${esc(`${scorer} ${when}`)}" data-x="${x(s[5])}" data-y="${y(sum)}" data-name="${esc(scorer)}" data-sub="${esc(when)}"><circle class="hit" cx="${x(s[5])}" cy="${y(sum)}" r="11"/><circle class="puck-dot" cx="${x(s[5])}" cy="${y(sum)}" r="5.5"/></g>`;
    }
    return { path: `<g style="${vars(side.color)}"><path class="flow-line" d="${path}H${until === undefined ? W : x(until)}"/></g>`, goals: `<g style="${vars(side.color)}">${goals}</g>` };
  };
  const a = line(false, away), h = line(true, home);
  const breaks = [1200, 2400, ...(end > 3600 ? [3600] : [])].map((s) => `<path d="M${x(s)} 0V${H}" class="flow-grid" stroke-dasharray="3 3"/>`).join("");
  const team = (side: Side, isHome: boolean) => `<div class="flow-team${isHome ? " is-home" : ""}" style="border-color:${ink(side.color)}">${img(side.logo)}<span>${esc(side.abbrev)}</span><strong>${(totals ? totals[isHome ? 1 : 0] : total(isHome)).toFixed(2)}</strong></div>`;
  // Labels sized by period length so they stay under their part of the chart.
  const labels = [t.scores.period(1), t.scores.period(2), t.scores.period(3), ...(end > 3600 ? [t.game.overtime] : [])]
    .map((label, i) => `<span style="width:${((100 * (i < 3 ? 1200 : end - 3600)) / end).toFixed(2)}%">${label}</span>`).join("");
  return `<section class="game-card"><h2 class="section-title">${t.game.xgFlow}</h2>
<div class="flow-totals">${team(away, false)}${team(home, true)}</div>
<div class="flow-plot"><svg class="xg-flow" viewBox="0 -4 ${W} ${H + 8}" role="group" aria-label="${t.game.xgFlow}"><path d="M0 ${H}H${W}M0 ${H / 2}H${W}" class="flow-grid"/>${breaks}${a.path}${h.path}${a.goals}${h.goals}</svg></div>
<div class="flow-periods">${labels}</div><p class="page-footnote">${t.game.flowNote}</p></section>`;
}

const seconds = (mmss: string) => mmss.split(":").reduce((n, v) => n * 60 + Number(v), 0);
const share = (f: number, a: number) => (f + a > 0 ? (100 * f) / (f + a) : null);
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

export function onIceTable(skaters: PlayerGameStat[], onice: Map<number, OnIce>, t: Dict, mark: Mark = () => ""): string {
  const pct = (v: number | null) => (v === null ? "–" : `${v.toFixed(0)} %`);
  const rows = skaters
    .flatMap((p) => { const o = onice.get(p.player_id); return o ? [{ p, o }] : []; })
    .sort((a, b) => (share(b.o.xgf, b.o.xga) ?? -1) - (share(a.o.xgf, a.o.xga) ?? -1))
    .map(({ p, o }) => {
      const all = share(o.xgf, o.xga), five = share(o.xgf_5v5, o.xga_5v5);
      return `<tr data-name="${esc(p.name)}" data-toi="${o.toi_sec}" data-xf="${o.xgf}" data-xa="${o.xga}" data-xp="${all ?? -1}" data-toi5="${o.toi_5v5_sec}" data-xf5="${o.xgf_5v5}" data-xa5="${o.xga_5v5}" data-xp5="${five ?? -1}">${playerCell(p, skaterMeta(p, mark(p)))}<td>${clock(o.toi_sec)}</td><td>${o.xgf.toFixed(2)}</td><td>${o.xga.toFixed(2)}</td><td class="stat-strong">${pct(all)}</td><td>${clock(o.toi_5v5_sec)}</td><td>${o.xgf_5v5.toFixed(2)}</td><td>${o.xga_5v5.toFixed(2)}</td><td class="stat-strong">${pct(five)}</td></tr>`;
    }).join("");
  const heads: Head[] = [[t.game.player, "name"], ["TOI", "toi"], ["xGF", "xf"], ["xGA", "xa", true], ["xGF%", "xp"], ["TOI 5v5", "toi5"], ["xGF 5v5", "xf5"], ["xGA 5v5", "xa5", true], ["xGF% 5v5", "xp5"]];
  return gsLook(sortTable(heads, rows)) + `<p class="page-footnote">${t.game.onIceNote}</p>`;
}

export function xgShare(away: Side, home: Side, onice: Map<number, OnIce>, t: Dict): string {
  const dots = (side: Side, left: number, five: boolean) => {
    const list = side.skaters.flatMap((p) => {
      const o = onice.get(p.player_id);
      const v = o ? (five ? share(o.xgf_5v5, o.xga_5v5) : share(o.xgf, o.xga)) : null;
      return v === null ? [] : [{ p, v }];
    }).sort((a, b) => b.v - a.v);
    return list.map(({ p, v }, i) => {
      // Neighbours in value are spread apart horizontally so headshots overlap less.
      const x = left + (((i * 7) % list.length) + 0.5) * (50 / list.length);
      const title = `${p.name} · ${v.toFixed(0)} %`;
      return `<a class="xgshare-dot" href="${playerHref(p.player_id)}" data-name="${esc(title)}" aria-label="${esc(title)}" style="left:${x.toFixed(1)}%;top:${(100 - v).toFixed(1)}%;border-color:${ink(side.color)}">${img(p.headshot)}</a>`;
    }).join("");
  };
  const axis = (cls: string) => [0, 50, 100].map((top) => `<span class="xgshare-y${cls}" style="top:${top}%">${100 - top} %</span>`).join("");
  const plot = (five: boolean) => `<div class="xgshare-section${five ? "" : " is-hidden"}" data-strength="${five ? "5v5" : "all"}"><div class="xgshare-plot" data-link="${t.game.playerPage}">${axis("")}${axis(" is-right")}${dots(away, 0, five)}${dots(home, 50, five)}</div></div>`;
  return `<section class="game-card"><h2 class="section-title">${t.game.xgShare}</h2>
<div class="xgshare-picker seg"><button type="button" aria-pressed="true" data-strength="5v5">5v5</button><button type="button" aria-pressed="false" data-strength="all">${t.game.all}</button></div>
${plot(true)}${plot(false)}<p class="page-footnote">${t.game.tapPlayer}</p><div class="xgshare-teams"><span>${esc(away.abbrev)}</span><span>${esc(home.abbrev)}</span></div></section>`;
}

const heat = (v: number) => {
  const mix = Math.round(Math.min(Math.abs(v) / 2, 0.8) * 100);
  return `<td style="background:color-mix(in srgb, ${v < 0 ? "#E07A32" : "#4678DC"} ${mix}%, transparent)">${v.toFixed(2)}</td>`;
};

// Goalies have no skater components, so their Game Score gets a table of its own.
function goalieScoreTable(goalies: GoalieGameStat[], t: Dict, mark: (p: GoalieGameStat) => string): string {
  const rows = goalies.filter((g) => g.shots_against > 0)
    .map((g) => ({ g, ga: g.shots_against - g.saves, gs: 0.1 * g.saves - 0.75 * (g.shots_against - g.saves) }))
    .sort((a, b) => b.gs - a.gs)
    .map(({ g, ga, gs }) => `<tr data-name="${esc(g.name)}" data-gs="${gs}" data-sv="${g.saves}" data-ga="${ga}" data-svp="${g.save_pct}">${playerCell(g, nationalityFlag(g.nationality) + mark(g))}${heat(gs)}<td>${g.saves}</td><td>${ga}</td><td>${g.save_pct.toFixed(3)}</td></tr>`)
    .join("");
  return rows ? sortTable([[t.scores.goalie, "name"], ["GS", "gs"], ["SV", "sv"], ["GA", "ga"], ["SV%", "svp"]], rows).replace('class="stats-table ', 'class="stats-table gs-table ') : "";
}

export function gameScoreTable(skaters: PlayerGameStat[], goalies: GoalieGameStat[], counts: Record<string, GameScoreCounts> | null, t: Dict, mark: (p: { player_id: number }) => string = () => ""): string {
  if (!counts) return "";
  const rows = skaters
    .flatMap((p) => (counts[p.player_id] ? [{ p, g: gameScore(counts[p.player_id]) }] : []))
    .sort((a, b) => b.g.total - a.g.total)
    .map(({ p, g }) => `<tr data-name="${esc(p.name)}" data-sc="${g.scoring}" data-sh="${g.shooting}" data-on="${g.onIce}" data-fo="${g.faceoffs}" data-di="${g.discipline}" data-gs="${g.total}">${playerCell(p, skaterMeta(p, mark(p)))}${heat(g.total)}${heat(g.scoring)}${heat(g.shooting)}${heat(g.onIce)}${heat(g.faceoffs)}${heat(g.discipline)}</tr>`)
    .join("");
  const [sc, sh, on, fo, di] = t.game.gsHead.map((long, i) => `<span class="long">${long}</span><span class="short">${t.game.gsShort[i]}</span>`);
  return sortTable([[t.game.player, "name"], ["GS", "gs"], [sc, "sc"], [sh, "sh"], [on, "on"], [fo, "fo"], [di, "di"]], rows).replace('class="stats-table ', 'class="stats-table gs-table ') + goalieScoreTable(goalies, t, mark) + `<p class="page-footnote">${t.game.gsNote}</p>`;
}
