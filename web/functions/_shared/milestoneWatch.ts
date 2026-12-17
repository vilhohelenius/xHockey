// Active players close to a round career number: skater points and games at 100, 500, 1000 and then every 100,
// skater goals, goalie wins and goalie games every 100. Pure, so it can be tested with node.

export type Stat = "p" | "g" | "gp" | "w";
export interface Career { player_id: number; name: string; team: string; position: string; nation: string; goalie: number; gp: number; g: number | null; p: number | null; w: number | null }
export interface Near extends Career { stat: Stat; value: number; mark: number; left: number }

export function nextMark(value: number, stat: Stat, goalie: boolean): number {
  if (!goalie && stat !== "g") for (const mark of [100, 500, 1000]) if (value < mark) return mark;
  return (Math.floor(value / 100) + 1) * 100;
}

/** Listed when this close to the mark. */
export const within = (stat: Stat, goalie: boolean) => (goalie || stat === "g" ? 10 : 25);

/** Closest first (share of the listing distance left), bigger marks first on ties. */
export function nearMarks(rows: Career[]): Near[] {
  const out: Near[] = [];
  for (const r of rows) {
    const goalie = Boolean(r.goalie);
    for (const stat of (goalie ? ["w", "gp"] : ["p", "g", "gp"]) as Stat[]) {
      const value = Number(r[stat] ?? 0);
      const mark = nextMark(value, stat, goalie);
      if (mark - value <= within(stat, goalie)) out.push({ ...r, stat, value, mark, left: mark - value });
    }
  }
  return out.sort((a, b) => a.left / within(a.stat, Boolean(a.goalie)) - b.left / within(b.stat, Boolean(b.goalie)) || b.mark - a.mark);
}
