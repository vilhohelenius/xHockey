// Game report sections. The cached box score (shared with Morning Hockey) holds Finnish labels,
// so they are translated here at render time.
import type { Dict, Lang } from "./i18n.ts";
import { escapeHtml as esc } from "./layout.ts";
import type { TimelineEvent, TimelinePeriod } from "./mh/boxscore.ts";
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

// Cached names end in a Finnish flag emoji; show the CSS flag instead.
const name = (text: string): string => esc(text).replace(/\s*\u{1F1EB}\u{1F1EE}/gu, ' <span class="flag-dot"></span>');

export function timeline(periods: TimelinePeriod[], awayAbbrev: string, lang: Lang, t: Dict, reasons: Record<string, string>): string {
  if (!periods.length) return `<p class="empty">${t.game.noEvents}</p>`;
  const side = (team: string) => (team === awayAbbrev ? "away" : "home");
  const row = (team: string, time: string, mark: string, who: string, sub = "") =>
    `<li class="ev ${side(team)}"><span class="ev-time">${esc(time)}</span><span class="ev-mark">${mark}</span><span class="ev-who">${who}${sub ? `<small>${sub}</small>` : ""}</span></li>`;
  const event = (e: TimelineEvent): string => {
    if (e.kind === "goal") {
      const g = e.goal;
      const strength = g.strength ? ` <em>${lang === "fi" ? esc(g.strength) : g.strength === "YV" ? "PP" : "SH"}</em>` : "";
      return row(g.team_abbrev, (g.period ?? 0) >= 100 ? "" : g.time_in_period, `<b>${g.away_score}–${g.home_score}</b>`,
        `<strong>${name(g.scorer_short ?? g.scorer)}</strong>${strength}`, (g.assists_short ?? g.assists).map(name).join(" · "));
    }
    if (e.kind === "goalie") {
      const c = e.change;
      return row(c.team_abbrev, c.approx ? "" : c.time_in_period, `<span title="${t.game.goalieChange}">⇄</span>`, name(c.goalie_in), name(c.goalie_out));
    }
    const p = e.penalty;
    return row(p.team_abbrev, p.time_in_period, `<span class="pim">${p.minutes > 0 ? p.minutes : "RL"}</span>`,
      name(p.player || p.team_abbrev), p.reason ? esc(reasonLabel(p.reason, lang, reasons)) : "");
  };
  return periods
    .map((p) => {
      const attempts = (p.shootout ?? []).map((a) =>
        row(a.team_abbrev, `${a.sequence}.`, a.result === "goal" ? `<b>${a.away_score}–${a.home_score}</b>` : `<span class="miss" title="${a.result === "save" ? t.game.saved : t.game.missed}">✕</span>`, name(a.player)));
      return `<h3 class="band"><span>${esc(periodName(p.label, t))}</span><span>${p.away_goals}–${p.home_goals}</span></h3><ul class="events">${p.events.map(event).join("")}${attempts.join("")}</ul>`;
    })
    .join("");
}

export function statBars(rows: TeamStatRow[], lang: Lang, colors: [string, string]): string {
  return rows
    .map((r) => {
      const bar = r.away_pct === undefined || r.home_pct === undefined ? "" :
        `<div class="bar"><span style="width:${r.away_pct}%;background:${colors[0]}"></span><span style="width:${r.home_pct}%;background:${colors[1]}"></span></div>`;
      return `<div class="stat"><div class="stat-row"><b>${esc(r.away_value)}</b><span>${esc(statLabel(r.label, lang))}</span><b>${esc(r.home_value)}</b></div>${bar}</div>`;
    })
    .join("");
}

const signed = (n: number, digits = 0) => `${n > 0 ? "+" : ""}${n.toFixed(digits)}`;

export function playerTables(skaters: PlayerGameStat[], goalies: GoalieGameStat[], ixg: Map<number, number>, gsax: Map<number, number>, t: Dict, country: string): string {
  const who = (p: { name: string; headshot: string; nationality: string; player_id: number }) =>
    `<td><a class="player" href="https://morning-hockey.pages.dev/pelaajat/${p.player_id}"><img src="${esc(p.headshot)}" alt="" loading="lazy"><span>${esc(p.name)}${p.nationality === country ? ' <span class="flag-dot"></span>' : ""}</span></a></td>`;
  const table = (head: string[], rows: string[]) =>
    `<div class="table-scroll"><table class="players wide-table"><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  const cells = (values: (string | number)[]) => values.map((v) => `<td>${v}</td>`).join("");
  return (
    table([t.game.player, "G", "A", "PTS", "+/-", "SOG", "PIM", "TOI", ...(ixg.size ? ["ixG"] : []), "BLK", "HIT", "GV", "TK", "FO%"],
      [...skaters].sort((a, b) => b.points - a.points || b.goals - a.goals).map((p) =>
        `<tr>${who(p)}${cells([p.goals, p.assists, `<b>${p.points}</b>`, signed(p.plus_minus), p.shots, p.pim, esc(p.toi),
          ...(ixg.size ? [(ixg.get(p.player_id) ?? 0).toFixed(2)] : []), p.blocked_shots, p.hits, p.giveaways, p.takeaways,
          p.faceoff_pct === null ? "–" : `${(p.faceoff_pct * 100).toFixed(0)}`])}</tr>`)) +
    table([t.scores.goalie, "SA", "SV", "GA", "SV%", ...(gsax.size ? ["GSAx"] : []), "TOI"],
      goalies.map((g) => {
        const v = gsax.get(g.player_id);
        return `<tr>${who(g)}${cells([g.shots_against, g.saves, g.shots_against - g.saves, `<b>${g.shots_against ? g.save_pct.toFixed(3) : "–"}</b>`,
          ...(gsax.size ? [v === undefined ? "–" : signed(v, 2)] : []), esc(g.toi)])}</tr>`;
      }))
  );
}
