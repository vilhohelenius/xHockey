// Career milestones for the players of a night: firsts (goal, assist, game) and round numbers (100th goal, point, game; 50th win).
// Career totals come from the NHL landing page, trusted only when its latest game is the one being checked (it has caught up).
import { escapeHtml as esc } from "./layout.ts";
import { fetchLanding } from "./cardExtras.ts";
import type { Lang } from "./i18n.ts";

export interface Night { id: number; name: string; game: number; goalie: boolean; goals: number; assists: number; win: boolean }

const last = (name: string) => name.slice(name.lastIndexOf(" ") + 1);
const crossed = (after: number, delta: number, step: number) => (Math.floor(after / step) > Math.floor((after - delta) / step) ? Math.floor(after / step) * step : 0);

export async function milestones(players: Night[], lang: Lang): Promise<string[]> {
  const fi = lang === "fi";
  const out: string[] = [];
  const landings = await Promise.all(players.map((p) => fetchLanding(p.id)));
  players.forEach((p, i) => {
    const l = landings[i], c = l?.careerTotals?.regularSeason;
    // Regular season games only (game id 2025 02 xxxx), and only once the page includes this game.
    if (!c || String(p.game).slice(4, 6) !== "02" || l?.last5Games?.[0]?.gameId !== p.game) return;
    const n = esc(last(p.name)), gp = c.gamesPlayed ?? 0, items: string[] = [];
    const nth = (v: number) => (fi ? `${v}.` : `${v}th`);
    if (gp === 1) items.push(fi ? `pelasi NHL-debyyttinsä` : `made an NHL debut`);
    else if (gp && gp % 100 === 0) items.push(fi ? `pelasi ${nth(gp)} NHL-ottelunsa` : `played the ${nth(gp)} NHL game`);
    if (p.goalie) {
      const w = p.win ? crossed(c.wins ?? 0, 1, 50) : 0;
      if (w) items.push(fi ? `voitti ${nth(w)} NHL-ottelunsa` : `won the ${nth(w)} NHL game`);
    } else {
      const g = c.goals ?? 0, a = c.assists ?? 0, pts = c.points ?? 0;
      if (p.goals && g === p.goals) items.push(fi ? `teki uransa ensimmäisen NHL-maalin` : `scored a first career NHL goal`);
      else if (p.goals && crossed(g, p.goals, 100)) items.push(fi ? `teki uransa ${nth(crossed(g, p.goals, 100))} NHL-maalin` : `scored the ${nth(crossed(g, p.goals, 100))} NHL goal`);
      if (p.assists && a === p.assists) items.push(fi ? `kirjasi uransa ensimmäisen NHL-syötön` : `recorded a first career NHL assist`);
      const d = p.goals + p.assists, pc = d ? crossed(pts, d, 100) : 0;
      if (pc) items.push(fi ? `rikkoi ${nth(pc)} NHL-pisteen rajan` : `reached ${pc} NHL points`);
    }
    for (const it of items) out.push(`${n} ${it}`);
  });
  return out;
}
