// Crawler protection. *.pages.dev is not our zone, so WAF and rate-limiting rules, Bot Fight Mode and the Workers
// rate-limiting binding are all unavailable. What is left: robots.txt, refusing crawler user agents, and a per-IP
// request counter in each isolate.
// ponytail: per isolate, so a crawler spread over many isolates or colos gets more; a KV or Durable Object counter if that happens.

// Link previews (a link shared in a chat) stay allowed.
const PREVIEW = /whatsapp|telegrambot|slackbot|discordbot|twitterbot|linkedinbot|facebookexternalhit|skypeuripreview/i;
const CRAWLER = /bot[/;]|\+https?:|crawl|spider|slurp|scrap|headless|python|curl|wget|go-http|java\/|okhttp|axios|node-fetch|libwww|httpclient|semrush|ahrefs|bytespider|gptbot|ccbot|petalbot|mj12|dataforseo|bingpreview/i;

export const isCrawler = (userAgent: string): boolean => !PREVIEW.test(userAgent) && CRAWLER.test(userAgent);

export const WINDOW_MS = 5 * 60_000;
export const LIMIT = 100; // page and data requests per IP per 5 minutes: a person browsing fast with live games open stays well under
const seen = new Map<string, { start: number; count: number }>();

/** Counts one request from this IP; true once it is over the limit for the current window. */
export function overLimit(ip: string, now: number): boolean {
  if (seen.size > 5000) for (const [key, s] of seen) if (now - s.start >= WINDOW_MS) seen.delete(key);
  const s = seen.get(ip);
  if (!s || now - s.start >= WINDOW_MS) {
    seen.set(ip, { start: now, count: 1 });
    return false;
  }
  return ++s.count > LIMIT;
}
