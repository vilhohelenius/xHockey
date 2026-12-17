// Sporting nationality (FIN for US-born Samuel Helenius) from player_career, which the daily sync fills from
// the NHL bios report. Box scores and the player landing payload only know the birth country.
import { FINNISH_FLAG } from "./boxscore.ts";
import type { ParsedBoxScore } from "./boxScoreCache.ts";

const known = new Map<number, string>(); // a player's nationality does not change, so an isolate keeps it
// Players looked up without a career row (a debut tonight): asked again only after an hour, not on every view.
const MISS_MS = 3600_000;
const missed = new Map<number, number>();

export async function nations(db: D1Database, ids: number[]): Promise<Map<number, string>> {
  const now = Date.now();
  const unknown = [...new Set(ids)].filter((id) => !known.has(id) && (missed.get(id) ?? 0) < now - MISS_MS);
  try {
    for (let i = 0; i < unknown.length; i += 90) {
      const part = unknown.slice(i, i + 90);
      const { results } = await db.prepare(`SELECT player_id, nation FROM player_career WHERE game_type = 2 AND player_id IN (${part.map(() => "?").join(",")})`) // one row each: every player has a regular-season row
        .bind(...part).all<{ player_id: number; nation: string }>();
      for (const r of results) if (r.nation) known.set(r.player_id, r.nation);
      for (const id of part) if (!known.has(id)) missed.set(id, now);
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
  for (const b of boxes) flagTimeline(b, found);
}

// The match timeline stores the flag inside the name, so a box cached with the birth country is corrected on read.
function flagTimeline(b: ParsedBoxScore, found: Map<number, string>): void {
  const flag = (name: string, id: number | undefined): string => {
    const nation = id === undefined ? undefined : found.get(id);
    if (!nation || !name) return name;
    const bare = name.replace(` ${FINNISH_FLAG}`, "");
    return nation === "FIN" ? `${bare} ${FINNISH_FLAG}` : bare;
  };
  for (const g of b.goals) {
    g.scorer = flag(g.scorer, g.scorer_id);
    if (g.scorer_short) g.scorer_short = flag(g.scorer_short, g.scorer_id);
    g.assists = g.assists.map((a, i) => flag(a, g.assist_ids?.[i]));
    g.assists_short = g.assists_short?.map((a, i) => flag(a, g.assist_ids?.[i]));
  }
  for (const p of [...b.penalties, ...b.shootout]) p.player = flag(p.player, p.player_id);
  for (const c of b.goalieChanges) {
    c.goalie_in = flag(c.goalie_in, c.goalie_in_id);
    c.goalie_out = flag(c.goalie_out, c.goalie_out_id);
  }
}
