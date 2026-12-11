// Sporting nationality (FIN for US-born Samuel Helenius) from player_career, which the daily sync fills from
// the NHL bios report. Box scores and the player landing payload only know the birth country.
import type { ParsedBoxScore } from "./boxScoreCache.ts";

const known = new Map<number, string>(); // a player's nationality does not change, so an isolate keeps it

export async function nations(db: D1Database, ids: number[]): Promise<Map<number, string>> {
  const unknown = [...new Set(ids)].filter((id) => !known.has(id));
  try {
    for (let i = 0; i < unknown.length; i += 90) {
      const part = unknown.slice(i, i + 90);
      const { results } = await db.prepare(`SELECT player_id, nation FROM player_career WHERE player_id IN (${part.map(() => "?").join(",")})`)
        .bind(...part).all<{ player_id: number; nation: string }>();
      for (const r of results) if (r.nation) known.set(r.player_id, r.nation);
    }
  } catch (error) {
    console.error("Nationality lookup failed:", error);
  }
  return known;
}

const players = (b: ParsedBoxScore) => [...b.awaySkaters, ...b.homeSkaters, ...b.awayGoalies, ...b.homeGoalies];

/** Overwrites the birth countries in the boxes; a player without a career row (debut tonight) keeps theirs. */
export async function applyNations(db: D1Database, boxes: ParsedBoxScore[]): Promise<void> {
  const found = await nations(db, boxes.flatMap((b) => players(b).map((p) => p.player_id)));
  for (const b of boxes) for (const p of players(b)) p.nationality = found.get(p.player_id) ?? p.nationality;
}
