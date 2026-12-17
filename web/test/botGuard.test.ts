import { test } from "node:test";
import assert from "node:assert/strict";
import { isCrawler, LIMIT, overLimit, WINDOW_MS } from "../functions/_shared/botGuard.ts";

test("crawlers are refused, browsers, link previews and our own warmers are not", () => {
  for (const ua of ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
    "Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)", "python-requests/2.32", "curl/8.7.1", "Mozilla/5.0 HeadlessChrome/120.0", "Scrapy/2.11"]) {
    assert.equal(isCrawler(ua), true, ua);
  }
  for (const ua of ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36",
    "WhatsApp/2.23.20.0", "TelegramBot (like TwitterBot)", "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)", "box-warmer", ""]) {
    assert.equal(isCrawler(ua), false, ua);
  }
});

test("an IP is limited after LIMIT requests per window, then let in again", () => {
  const t = 1_000_000;
  for (let i = 0; i < LIMIT; i++) assert.equal(overLimit("1.2.3.4", t + i), false);
  assert.equal(overLimit("1.2.3.4", t + LIMIT), true);
  assert.equal(overLimit("5.6.7.8", t + LIMIT), false); // another IP has its own count
  assert.equal(overLimit("1.2.3.4", t + WINDOW_MS), false);
});
