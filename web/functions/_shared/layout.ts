import { htmlStyle } from "./country.ts";
import { ASSET_VERSION } from "./assetVersion.ts";
import { dicts, type Dict } from "./i18n.ts";
import { readPrefs, type Prefs } from "./prefs.ts";

export const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const SECTIONS = [
  ["scores", "/"],
  ["games", "/games"],
  ["standings", "/standings"],
  ["stats", "/stats"],
  ["nation", "/country"],
  ["forecasts", "/forecasts"],
] as const;

// One selector style for the whole app. Equal columns that wrap, never a scroll container
// (Morning Hockey's overflow-x tab rows could also be dragged vertically).
// Items are links (view pickers) or submit buttons (settings).
export function segmented(label: string, items: { label: string; on: boolean; href?: string; name?: string; value?: string }[]): string {
  return `<div class="seg" role="group" aria-label="${escapeHtml(label)}">${items
    .map((i) => {
      const text = escapeHtml(i.label);
      return i.href
        ? `<a href="${escapeHtml(i.href)}"${i.on ? ' aria-current="true"' : ""}>${text}</a>`
        : `<button name="${i.name}" value="${i.value}" aria-pressed="${i.on}">${text}</button>`;
    })
    .join("")}</div>`;
}

// xHockey mark: hexagon around crossed sticks and a puck.
const MARK = `<span class="wordmark"><b>x</b>HOCKEY</span>`;

export interface Page {
  title: string;
  content: string;
  path: string;
  status?: number;
  prefs?: Prefs;
  headers?: Headers;
  before?: string; // full-width block between the top bar and the content
  mini?: string; // phone: small score boxes in the middle of the top bar
}

export const dictFor = (request: Request): Dict => dicts[readPrefs(request).lang];

export function render(request: Request, page: Page): Response {
  const { lang, theme } = page.prefs ?? readPrefs(request);
  const t = dicts[lang];
  const link = ([label, href]: string[]) => `<a href="${href}"${href === page.path ? ' aria-current="page"' : ""}>${label}</a>`;
  // A section is active on its own page and on everything beneath it (and on its sub-menu pages).
  const inSection = (href: string, subs: string[][] = []) => (href === "/" ? page.path === "/" : page.path === href || page.path.startsWith(`${href}/`)) || subs.some(([, h]) => h === page.path);
  const sub: Record<string, string[][]> = {
    games: [[t.top.schedule, "/games"], [t.top.best, "/potd"], [t.top.primetime, "/games/primetime"], [t.top.bingo, "/games/bingo"], [t.top.archive, "/games/archive"]],
    stats: [[t.top.overview, "/stats"], [t.top.advPlayers, "/stats/players"], [t.top.advGoalies, "/stats/goalies"], [t.top.career, "/stats/career"], [t.top.advTeams, "/stats/teams"], [t.top.lines, "/stats/lines"], [t.streaks.title, "/stats/streaks"], [t.top.compare, "/compare"]],
  };
  const nav = SECTIONS.map(([key, href]) => sub[key]
    ? `<div class="group"><a href="${href}"${inSection(href, sub[key]) ? ' aria-current="page"' : ""}>${t.nav[key]} ▾</a><div>${sub[key].map(link).join("")}</div></div>`
    : `<a href="${href}"${inSection(href) ? ' aria-current="page"' : ""}>${t.nav[key]}</a>`).join("");
  const own = [[`★ ${t.favorites.title}`, "/favorites"], [t.settings, "/settings"]].map(link).join("");
  const icon = (name: string) => `<svg class="ic" aria-hidden="true"><use href="/static/icons.svg#i-${name}"></use></svg>`;
  const ICONS = { scores: "home", games: "calendar", standings: "standings", stats: "trend", nation: "target", teams: "jersey", forecasts: "trophy" };
  const sideLink = (label: string, href: string, name: string) => `<a href="${href}"${inSection(href) ? ' aria-current="page"' : ""}>${icon(name)}${label}</a>`;
  // Sidebar for narrow screens, as in Morning Hockey; groups are native <details>.
  const side = [
    ...SECTIONS.map(([key, href]) => sub[key]
      ? `<details${inSection(href, sub[key]) ? " open" : ""}><summary>${icon(ICONS[key])}${t.nav[key]}</summary>${sub[key].map(link).join("")}</details>`
      : sideLink(t.nav[key], href, ICONS[key])),
    sideLink(t.favorites.title, "/favorites", "star"), sideLink(t.settings, "/settings", "settings"),
  ].join("");
  const html = `<!doctype html>
<html lang="${lang}"${theme === "system" ? "" : ` data-theme="${theme}"`} style="${escapeHtml(htmlStyle(request))}">
<head>
<meta charset="utf-8">
<meta name="color-scheme" content="light dark">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${escapeHtml(t.description)}">
<title>${escapeHtml(page.title)} · xHockey</title>
<style>html{background:#F2F2F4}@media(prefers-color-scheme:dark){html:not([data-theme="light"]){background:#0D0D0F}}html[data-theme="dark"]{background:#0D0D0F}</style>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Teko:wght@500;600;700&family=Instrument+Sans:wght@400;500;600&display=swap">
<link rel="preload" as="image" href="https://assets.nhle.com/logos/nhl/svg/TBL_dark.svg"><link rel="preload" as="image" href="https://assets.nhle.com/logos/nhl/svg/TOR_dark.svg"><link rel="preload" as="image" href="https://assets.nhle.com/logos/nhl/svg/NSH_dark.svg">
<link rel="stylesheet" href="/static/style.css">
<link rel="icon" type="image/svg+xml" href="/static/favicon.svg">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="xHockey">
</head>
<body>
<header class="top">
  <button type="button" class="icon-top menu-btn" aria-label="${t.menu}">${icon("menu")}</button>
  <a class="brand" href="/" aria-label="xHockey">${MARK}</a>
  ${page.mini ?? ""}
  <nav class="wide">${nav}</nav>
  <div class="tools">
    <button type="button" class="icon-top find-btn" aria-label="${t.top.search}" aria-expanded="false"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.8-4.8"/></svg></button>
    <form class="find" action="/search" role="search"><input type="search" name="q" placeholder="${t.top.search}" aria-label="${t.top.search}" autocomplete="off" maxlength="40"><div class="results" hidden></div></form>
    <nav class="quick">${own}</nav>
  </div>
</header>
<dialog id="sidebar" tabindex="-1" autofocus aria-label="${t.menu}"><div class="side-head"><a class="brand" href="/" aria-label="xHockey">${MARK}</a><button type="button" class="icon-top side-close" aria-label="${t.scores.close}">${icon("close")}</button></div><nav>${side}</nav></dialog>
<script src="/static/top.js" defer></script>
${page.before ?? ""}
<main>
${page.content}
</main>
<footer>${t.disclaimer} · <a href="/glossary">${t.glossary}</a> · <a href="/methodology">${t.methodology}</a> · <a href="/privacy">${t.privacy}</a></footer>
</body>
</html>
`;
  const headers = new Headers(page.headers);
  headers.set("content-type", "text/html; charset=utf-8");
  if (!headers.has("cache-control")) headers.set("cache-control", "private, no-store");
  return new Response(html.replace(/(\/static\/[\w.-]+\.(?:css|js))(?:\?v=\w+)?(?=")/g, `$1?v=${ASSET_VERSION}`), { status: page.status ?? 200, headers });
}
