// Game report sections, markup as in Morning Hockey (styles: static/mh.css). The cached box score
// (shared with Morning Hockey) holds Finnish labels, so they are translated here at render time.
import type { Dict, Lang } from "./i18n.ts";
import { escapeHtml as esc } from "./layout.ts";
import type { TimelineEvent, TimelinePeriod } from "./mh/boxscore.ts";
import { chartColors, ink, TEAM_COLORS } from "./mh/teamColors.ts";
import type { GoalieGameStat, PlayerGameStat, TeamStatRow } from "./mh/types.ts";

const STAT_EN: Record<string, string> = {
  Maalit: "Goals", Laukaukset: "Shots", Torjuntaprosentti: "Save %", Aloitusprosentti: "Faceoff %",
  "Ylivoima (YV%)": "Power play", "Alivoima (AV%)": "Penalty kill", "Jäähyt (min)": "Penalty minutes", Taklaukset: "Hits",
  "Blokatut laukaukset": "Blocked shots", "Kiekon menetykset": "Giveaways", "Kiekon riistot": "Takeaways",
  "Maalia / ottelu": "Goals / game", "Päästetyt / ottelu": "Goals against / game",
};
export const statLabel = (label: string, lang: Lang): string => (lang === "fi" ? label : (STAT_EN[label] ?? label));

// Penalty reasons are cached in Finnish; English comes from reversing MH's NHL-key table.
export function reasonLabel(reason: string, lang: Lang, table: Record<string, string>): string {
  if (lang === "fi") return reason;
  if (reason === "Rangaistuslaukaus") return "Penalty shot";
  const key = Object.keys(table).find((k) => table[k] === reason);
  const words = (key ?? reason).replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function periodName(label: string, t: Dict): string {
  if (label === "Jatkoaika") return t.game.overtime;
  if (label === "Voittolaukaukset") return t.game.shootout;
  const n = parseInt(label, 10);
  return n ? t.scores.period(n) : label;
}

export const playerHref = (id: number): string => `/player/${id}`;

const FLAGS: Record<string, string> = {
  FIN: "fi", SWE: "se", CAN: "ca", USA: "us", CZE: "cz", SVK: "sk", SUI: "ch", GER: "de", AUT: "at", DEN: "dk", NOR: "no", LAT: "lv", LVA: "lv", RUS: "ru", SLO: "si", FRA: "fr",
  GBR: "gb", DNK: "dk", CHE: "ch", DEU: "de", SVN: "si", LTU: "lt", EST: "ee", ROU: "ro", SRB: "rs", HRV: "hr", ISR: "il", CHN: "cn", BRA: "br", BHS: "bs", JAM: "jm", NGA: "ng", ARG: "ar", AUS: "au", BLR: "by", UKR: "ua", POL: "pl", ITA: "it", JPN: "jp", KAZ: "kz", HUN: "hu", KOR: "kr", NLD: "nl", BEL: "be", ESP: "es", IRL: "ie", NZL: "nz",
};
const flagImg = (iso: string) => `<img src="/static/flags/${iso}.svg" alt="" class="flag-img" loading="lazy">`;
export const nationalityFlag = (code: string): string => (FLAGS[code] ? flagImg(FLAGS[code]) : "");
export const logoUrl = (abbrev: string) => `https://assets.nhle.com/logos/nhl/svg/${abbrev}_light.svg`;
export const img = (src: string, cls = "") => `<img src="${esc(src)}" alt=""${cls ? ` class="${cls}"` : ""} loading="lazy">`;

// Cached names may end in a Finnish flag emoji; show the SVG flag instead.
const nameHtml = (text: string, id?: number): string => {
  const html = esc(text).replace(/\u{1F1EB}\u{1F1EE}/gu, flagImg("fi"));
  return id ? `<a class="mt-link" href="${playerHref(id)}">${html}</a>` : html;
};

const MISS_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>`;
const SWAP_ICON = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z"/></svg>`;

export function timeline(periods: TimelinePeriod[], awayAbbrev: string, lang: Lang, t: Dict, reasons: Record<string, string>): string {
  if (!periods.length) return `<p class="tp-empty">${t.game.noEvents}</p>`;
  const pill = (team: string, away: number, home: number) =>
    `<span class="mt-pill"><img class="mt-logo" src="${esc(logoUrl(team))}" alt="${esc(team)}" loading="lazy"><span class="mt-pill-score">${away} - ${home}</span></span>`;
  const row = (team: string, kind: string, inner: string) =>
    `<div class="mt-event mt-${team === awayAbbrev ? "away" : "home"} mt-${kind}"><div class="mt-main">${inner}</div></div>`;
  const time = (value: string) => `<span class="mt-time">${esc(value)}</span>`;
  const event = (e: TimelineEvent): string => {
    if (e.kind === "goal") {
      const g = e.goal;
      const strength = g.strength ? `<span class="mt-strength mt-strength-tag">${lang === "fi" ? esc(g.strength) : g.strength === "YV" ? "PP" : g.strength === "AV" ? "SH" : esc(g.strength)}</span>` : "";
      const assists = g.assists_short ?? g.assists;
      return row(g.team_abbrev, "goal", `${(g.period ?? 0) >= 100 ? "" : time(g.time_in_period)}${pill(g.team_abbrev, g.away_score, g.home_score)}<div class="mt-col"><span class="mt-who"><strong>${nameHtml(g.scorer_short ?? g.scorer, g.scorer_id)}</strong>${strength}</span>${assists.length ? `<p class="mt-assists">${assists.map((a, i) => nameHtml(a, g.assist_ids?.[i])).join(" · ")}</p>` : ""}</div>`);
    }
    if (e.kind === "goalie") {
      const c = e.change;
      return row(c.team_abbrev, "goalie", `${time(c.approx ? "" : c.time_in_period)}<span class="mt-badge mt-swap" title="${t.game.goalieChange}" aria-label="${t.game.goalieChange}">${SWAP_ICON}</span><span class="mt-who"><strong>${nameHtml(c.goalie_in, c.goalie_in_id)}</strong><span class="mt-reason">${nameHtml(c.goalie_out, c.goalie_out_id)}</span></span>`);
    }
    const p = e.penalty;
    return row(p.team_abbrev, "penalty", `${time(p.time_in_period)}<span class="mt-badge">${p.minutes > 0 ? p.minutes : "RL"}</span><span class="mt-who"><strong>${nameHtml(p.player || p.team_abbrev, p.player ? p.player_id : undefined)}</strong>${p.reason ? `<span class="mt-reason">(${esc(reasonLabel(p.reason, lang, reasons))})</span>` : ""}</span>`);
  };
  return `<div class="mt">${periods.map((p) => {
    const attempts = (p.shootout ?? []).map((a) => {
      const label = a.result === "save" ? t.game.saved : t.game.missed;
      return row(a.team_abbrev, `so mt-so-${a.result}`, `${time(`${a.sequence}.`)}${a.result === "goal" ? pill(a.team_abbrev, a.away_score, a.home_score) : `<span class="mt-so-miss" title="${label}" aria-label="${label}">${MISS_ICON}</span>`}<span class="mt-who"><strong>${nameHtml(a.player, a.player_id)}</strong></span>`);
    });
    return `<div class="mt-band"><span>${esc(periodName(p.label, t))}</span><span class="mt-band-score">${p.away_goals} - ${p.home_goals}</span></div>${p.events.map(event).join("")}${attempts.join("")}`;
  }).join("")}</div>`;
}

// Left out of the front page panel, as in Morning Hockey.
const EXTRA = ["Torjuntaprosentti", "Aloitusprosentti", "Taklaukset", "Blokatut laukaukset", "Kiekon menetykset", "Kiekon riistot"];

// Team-colored share-of-total bar with a diagonal seam; league ranks under it in the preview.
export function statBars(rows: TeamStatRow[], lang: Lang, away: string, home: string): string {
  const [a, h] = chartColors(away, home);
  const awayColor = TEAM_COLORS[away] ? ink(a) : "var(--accent)";
  const homeColor = TEAM_COLORS[home] ? ink(h) : "color-mix(in srgb, var(--accent) 45%, transparent)";
  return rows.map((r) => `<div class="gd-stat-block${EXTRA.includes(r.label) ? " gd-extra" : ""}"><div class="gd-stat-row"><span class="gd-stat-value">${esc(r.away_value)}</span><span class="gd-stat-label">${esc(statLabel(r.label, lang))}</span><span class="gd-stat-value">${esc(r.home_value)}</span></div>${
    r.away_pct !== undefined && r.home_pct !== undefined ? `<div class="pts-bar"><span class="pts-bar-away" style="width: ${r.away_pct}%; background: ${awayColor}"></span><span class="pts-bar-home" style="width: ${r.home_pct}%; background: ${homeColor}"></span></div>` : ""}${
    r.away_rank || r.home_rank ? `<div class="pts-ranks"><span>${r.away_rank ? `${r.away_rank}.` : "–"}</span><span>${r.home_rank ? `${r.home_rank}.` : "–"}</span></div>` : ""}</div>`).join("");
}

export const statHeader = (away: string, home: string) => `<div class="gd-stat-header"><span class="gd-stat-team">${esc(away)}</span><span class="gd-stat-team">${esc(home)}</span></div>`;

// A sortable table (static/game.js). Header: [label, sort key, ascending first?].
export type Head = [label: string, key: string, asc?: boolean];
export const sortTable = (heads: Head[], rows: string, rank = false) =>
  `<div class="stats-table-wrap"><table class="stats-table${rank ? "" : " no-rank"}"><thead><tr>${rank ? '<th class="col-rank">#</th>' : ""}${heads
    .map(([label, key, asc]) => `<th data-sort="${key}"${key === "name" ? ' data-type="text" data-first-dir="asc"' : asc ? ' data-first-dir="asc"' : ""}>${label}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;

// Player tables share the Game Score table look: no rank column, sticky player column, compact on phones.
export const gsLook = (html: string) => html.replace('class="stats-table ', 'class="stats-table gs-table ');

export const skaterMeta = (p: { nationality: string; position: string }, mark = "") => `${nationalityFlag(p.nationality)} · <span class="pos-tag">${esc(p.position)}</span>${mark}`;

export const playerCell = (p: { player_id: number; name: string; headshot: string }, meta = "", mark = "") =>
  `<td><a href="${playerHref(p.player_id)}" class="player-cell"><img src="${esc(p.headshot)}" alt="" loading="lazy"><span class="player-name"><span class="player-name-line">${esc(p.name)}${mark}</span>${meta ? `<span class="player-meta">${meta}</span>` : ""}</span></a></td>`;

// Selected country's rows are tinted: the flag under the name already marks the nationality.
export const own = (nationality: string, country: string) => (nationality === country ? ' class="country-row"' : "");

const signed = (n: number, digits = 0) => `${n > 0 ? "+" : ""}${n.toFixed(digits)}`;
const seconds = (toi: string) => {
  const [m, s] = toi.split(":").map(Number);
  return (m || 0) * 60 + (s || 0);
};
const data = (values: Record<string, string | number>) => Object.entries(values).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(" ");
const cells = (values: (string | number)[]) => values.map((v) => `<td>${v}</td>`).join("");
const strong = (v: string | number) => `<td class="stat-strong">${v}</td>`;

// The NHL reports 0 for players who took no faceoffs; only centres are shown with a 0 %.
const foPct = (p: PlayerGameStat) => (p.faceoff_pct === 0 && p.position !== "C" ? null : p.faceoff_pct);

export function playerTables(skaters: PlayerGameStat[], goalies: GoalieGameStat[], ixg: Map<number, number>, gsax: Map<number, number>, t: Dict, country: string, mark: (p: { player_id: number }) => string = () => ""): string {
  const withX = ixg.size > 0;
  const skaterRows = [...skaters].sort((a, b) => b.points - a.points || b.goals - a.goals).map((p, i) =>
    `<tr${own(p.nationality, country)} ${data({ rank: i + 1, name: p.name, g: p.goals, a: p.assists, pts: p.points, pm: p.plus_minus, sog: p.shots, pim: p.pim, toi: seconds(p.toi), ixg: ixg.get(p.player_id) ?? 0, blk: p.blocked_shots, hit: p.hits, gv: p.giveaways, tk: p.takeaways, fo: foPct(p) ?? -1 })}>${
      playerCell(p, skaterMeta(p, mark(p)))}${cells([p.goals, p.assists])}${strong(p.points)}${
      cells([signed(p.plus_minus), p.shots, p.pim, esc(p.toi), ...(withX ? [(ixg.get(p.player_id) ?? 0).toFixed(2)] : []), p.blocked_shots, p.hits, p.giveaways, p.takeaways, foPct(p) === null ? "–" : `${(foPct(p)! * 100).toFixed(0)} %`])}</tr>`).join("");
  const goalieRows = goalies.map((g, i) => {
    const v = gsax.get(g.player_id);
    return `<tr${own(g.nationality, country)} ${data({ rank: i + 1, name: g.name, sa: g.shots_against, sv: g.saves, ga: g.shots_against - g.saves, svp: g.save_pct, gsax: v ?? 0, toi: seconds(g.toi) })}>${
      playerCell(g, nationalityFlag(g.nationality) + mark(g))}${cells([g.shots_against, g.saves, g.shots_against - g.saves])}${strong(g.shots_against ? g.save_pct.toFixed(3) : "–")}${
      cells([...(gsax.size ? [v === undefined ? "–" : signed(v, 2)] : []), esc(g.toi)])}</tr>`;
  }).join("");
  const player: Head = [t.game.player, "name"];
  return gsLook(sortTable([player, ["G", "g"], ["A", "a"], ["PTS", "pts"], ["+/-", "pm"], ["SOG", "sog"], ["PIM", "pim"], ["TOI", "toi"], ...(withX ? [["ixG", "ixg"] as Head] : []), ["BLK", "blk"], ["HIT", "hit"], ["GV", "gv"], ["TK", "tk"], ["FO%", "fo"]], skaterRows))
    + (goalies.length ? gsLook(sortTable([[t.scores.goalie, "name"], ["SA", "sa"], ["SV", "sv"], ["GA", "ga", true], ["SV%", "svp"], ...(gsax.size ? [["GSAx", "gsax"] as Head] : []), ["TOI", "toi"]], goalieRows)) : "");
}
