// Highlight links for the spoiler view. Uses videos Morning Hockey has already resolved (youtube_highlights),
// otherwise a YouTube search for NHL's own title format.
// ponytail: no YouTube API calls here; move MH's resolver over when its sync is merged (phase 5).
import type { GameRow } from "./mh/types.ts";

export function searchUrl(game: GameRow): string {
  const date = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" }).format(new Date(game.start_time_utc));
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${game.away_name} vs. ${game.home_name} | NHL Highlights | ${date}`)}`;
}

export async function highlightLinks(db: D1Database, games: GameRow[]): Promise<Map<number, string>> {
  const links = new Map(games.map((g) => [g.game_id, searchUrl(g)]));
  if (!games.length) return links;
  try {
    const { results } = await db
      .prepare(`SELECT game_id, video_url FROM youtube_highlights WHERE game_id IN (${games.map(() => "?").join(",")}) AND video_url IS NOT NULL`)
      .bind(...games.map((g) => g.game_id))
      .all<{ game_id: number; video_url: string }>();
    for (const r of results) links.set(r.game_id, r.video_url);
  } catch (error) {
    console.error("youtube_highlights lookup failed:", error);
  }
  return links;
}
