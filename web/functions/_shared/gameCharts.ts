// Shot map, cumulative xG, on-ice xG and Game Score, ported from Morning Hockey.
import type { Dict } from "./i18n.ts";
import { escapeHtml as esc } from "./layout.ts";
import { gameScore, type GameScoreCounts } from "./mh/gameScore.ts";
import type { PlayerGameStat } from "./mh/types.ts";

// [team_id, shooter_id, x, y, period, game_sec, xg, result, skaters, opp_skaters]
export type Shot = [number, number | null, number, number, number, number, number, "g" | "s" | "m", number, number];
export interface OnIce { player_id: number; toi_sec: number; toi_5v5_sec: number; xgf: number; xga: number; xgf_5v5: number; xga_5v5: number }
export interface Side { abbrev: string; color: string; logo: string; skaters: PlayerGameStat[] }

export const strengthOf = (skaters: number, opp: number) => (skaters > opp ? "pp" : skaters < opp ? "sh" : skaters === 5 ? "5v5" : "even");

const chips = (key: string, items: [string, string, boolean][], multi = false) =>
  `<div class="chips" data-filter="${key}"${multi ? " data-multi" : ""}>${items.map(([value, label, on]) =>
    `<button type="button" data-value="${value}" aria-pressed="${on}">${label}</button>`).join("")}</div>`;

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
  const periods: [string, string, boolean][] = [["", g.fullGame, true], ...[1, 2, 3].map((n): [string, string, boolean] => [String(n), t.scores.period(n), false])];
  if (shots.some((s) => s[4] > 3)) periods.push(["4", g.overtime, false]);
  return `<section class="panel shotmap"><h2>${g.shotMap}</h2>
${chips("str", [["", g.all, true], ["5v5", "5v5", false], ["pp", g.pp, false], ["sh", g.sh, false]])}
${chips("period", periods)}
${chips("result", [["g", g.goals, true], ["s", g.saved, true], ["m", g.missed, true]], true)}
<select aria-label="${t.game.player}"><option value="">${g.allPlayers}</option>${options}</select>
<svg class="rink" viewBox="-101 -43.5 202 87" role="img" aria-label="${g.shotMap}">
<rect x="-100" y="-42.5" width="200" height="85" rx="28" class="rink-board"/><path d="M0 -42.5V42.5" class="rink-red"/><path d="M-25 -42.5V42.5M25 -42.5V42.5" class="rink-blue"/><path d="M-89 -36.8V36.8M89 -36.8V36.8" class="rink-red"/><circle r="15" class="rink-line"/><path d="M-89 -4a6 6 0 0 1 0 8M89 -4a6 6 0 0 0 0 8" class="rink-line"/>
<image href="${esc(away.logo)}" x="-23" y="-9" width="18" height="18"/><image href="${esc(home.logo)}" x="5" y="-9" width="18" height="18"/>${dots}</svg>
<p class="note">${esc(g.shotNote(away.abbrev, home.abbrev))}</p></section>`;
}

// `totals` is the stored team xG shown in the team stats; the shot list's own sum
// can differ by 0.01 because each shot is rounded to 3 decimals.
export function xgFlow(shots: Shot[], homeId: number, away: Side, home: Side, totals: [number, number] | null, t: Dict): string {
  const W = 330, H = 140;
  const end = Math.max(3600, ...shots.map((s) => s[5]));
  const ordered = [...shots].sort((a, b) => a[5] - b[5]);
  const sumOf = (isHome: boolean) => ordered.reduce((n, s) => n + ((s[0] === homeId) === isHome ? s[6] : 0), 0);
  const max = Math.max(sumOf(true), sumOf(false), 1);
  const x = (sec: number) => ((sec / end) * W).toFixed(1);
  const y = (xg: number) => (H - 4 - (xg / max) * (H - 10)).toFixed(1);
  const line = (isHome: boolean, color: string) => {
    let sum = 0, path = `M0 ${y(0)}`, goals = "";
    for (const s of ordered) {
      if ((s[0] === homeId) !== isHome) continue;
      sum += s[6];
      path += `H${x(s[5])}V${y(sum)}`;
      if (s[7] === "g") goals += `<circle class="shot-g" cx="${x(s[5])}" cy="${y(sum)}" r="4"><title>${t.game.goal} ${Math.floor(s[5] / 60)}:${String(s[5] % 60).padStart(2, "0")}</title></circle>`;
    }
    return `<path d="${path}H${W}" fill="none" stroke="${color}" stroke-width="2.5"/>${goals}`;
  };
  const breaks = [1200, 2400, ...(end > 3600 ? [3600] : [])].map((s) => `<path d="M${x(s)} 0V${H}" class="flow-grid" stroke-dasharray="3 3"/>`).join("");
  const team = (side: Side, total: number) => `<span style="border-color:${side.color}">${esc(side.abbrev)} <strong>${total.toFixed(2)}</strong></span>`;
  // Labels sized by period length so they stay under their part of the chart.
  const labels = [1, 2, 3, ...(end > 3600 ? [4] : [])].map((n) => `<span style="width:${((100 * (n < 4 ? 1200 : end - 3600)) / end).toFixed(2)}%">${n < 4 ? t.scores.period(n) : t.game.otShort}</span>`).join("");
  return `<section class="panel"><h2>${t.game.xgFlow}</h2>
<div class="flow-totals">${team(away, totals?.[0] ?? sumOf(false))}${team(home, totals?.[1] ?? sumOf(true))}</div>
<svg class="xg-flow" viewBox="0 -4 ${W} ${H + 8}" role="img" aria-label="${t.game.xgFlow}"><path d="M0 ${H}H${W}M0 ${H / 2}H${W}" class="flow-grid"/>${breaks}${line(false, away.color)}${line(true, home.color)}</svg>
<div class="flow-periods">${labels}</div><p class="note">${t.game.flowNote}</p></section>`;
}

const share = (f: number, a: number) => (f + a > 0 ? (100 * f) / (f + a) : null);
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
const who = (p: PlayerGameStat) =>
  `<td><a class="player" href="https://morning-hockey.pages.dev/pelaajat/${p.player_id}"><img src="${esc(p.headshot)}" alt="" loading="lazy"><span>${esc(p.name)}</span></a></td>`;
const table = (head: string[], rows: string) =>
  `<div class="table-scroll"><table class="players wide-table"><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;

export function onIceTable(skaters: PlayerGameStat[], onice: Map<number, OnIce>, t: Dict): string {
  const pct = (v: number | null) => (v === null ? "–" : `${v.toFixed(0)}%`);
  const rows = skaters.flatMap((p) => { const o = onice.get(p.player_id); return o ? [{ p, o }] : []; })
    .sort((a, b) => (share(b.o.xgf, b.o.xga) ?? -1) - (share(a.o.xgf, a.o.xga) ?? -1))
    .map(({ p, o }) => `<tr>${who(p)}<td>${clock(o.toi_sec)}</td><td>${o.xgf.toFixed(2)}</td><td>${o.xga.toFixed(2)}</td><td><b>${pct(share(o.xgf, o.xga))}</b></td><td>${clock(o.toi_5v5_sec)}</td><td>${o.xgf_5v5.toFixed(2)}</td><td>${o.xga_5v5.toFixed(2)}</td><td><b>${pct(share(o.xgf_5v5, o.xga_5v5))}</b></td></tr>`)
    .join("");
  return rows && `<h3>${t.game.onIce}</h3>${table([t.game.player, "TOI", "xGF", "xGA", "xGF%", "TOI 5v5", "xGF 5v5", "xGA 5v5", "xGF% 5v5"], rows)}`;
}

const heat = (v: number) =>
  `<td style="background:color-mix(in srgb, ${v < 0 ? "#E07A32" : "#4678DC"} ${Math.round(Math.min(Math.abs(v) / 2, 0.8) * 100)}%, transparent)">${v.toFixed(2)}</td>`;

export function gameScoreTable(skaters: PlayerGameStat[], counts: Record<string, GameScoreCounts> | null, t: Dict): string {
  if (!counts) return "";
  const rows = skaters.flatMap((p) => (counts[p.player_id] ? [{ p, g: gameScore(counts[p.player_id]) }] : []))
    .sort((a, b) => b.g.total - a.g.total)
    .map(({ p, g }) => `<tr>${who(p)}${heat(g.scoring)}${heat(g.shooting)}${heat(g.onIce)}${heat(g.faceoffs)}${heat(g.discipline)}${heat(g.total)}</tr>`)
    .join("");
  return rows && `<h3>Game Score</h3>${table([t.game.player, ...t.game.gsHead, "GS"], rows)}<p class="note">${t.game.gsNote}</p>`;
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
      const title = esc(`${p.name} · ${v.toFixed(0)}%`);
      return `<button type="button" class="xgshare-dot" title="${title}" aria-label="${title}" style="left:${x.toFixed(1)}%;top:${(100 - v).toFixed(1)}%;border-color:${side.color}"><img src="${esc(p.headshot)}" alt="" loading="lazy"></button>`;
    }).join("");
  };
  const plot = (five: boolean) => `<div class="xgshare-plot" data-strength="${five ? "5v5" : "all"}"${five ? "" : " hidden"}><span class="y" style="top:0">100%</span><span class="y" style="top:50%">50%</span><span class="y" style="top:100%">0%</span>${dots(away, 0, five)}${dots(home, 50, five)}</div>`;
  return `<section class="panel xgshare"><h2>${t.game.xgShare}</h2>${chips("strength", [["5v5", "5v5", true], ["all", t.game.all, false]])}
${plot(true)}${plot(false)}<div class="xgshare-teams"><span>${esc(away.abbrev)}</span><span>${esc(home.abbrev)}</span></div><p class="note picked">${t.game.tapPlayer}</p></section>`;
}
