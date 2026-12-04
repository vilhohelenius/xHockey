import { htmlStyle } from "./country.ts";
import { dicts, type Dict } from "./i18n.ts";
import { readPrefs, type Prefs } from "./prefs.ts";

export const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const SECTIONS = [
  ["scores", "/"],
  ["games", "/games"],
  ["standings", "/standings"],
  ["stats", "/stats"],
  ["teams", "/teams"],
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
const MARK = `<svg class="mark" viewBox="0 0 200 230" aria-hidden="true"><polygon points="100,5 195,60 195,170 100,225 5,170 5,60" stroke-width="9"/><polygon points="100,24 179,70 179,160 100,206 21,160 21,70" stroke-width="3"/><g transform="translate(20 27) scale(1.45)"><path d="M28 24L47.8 51.4M62.1 71.1L70 82H86M82 24L40 82H24" stroke-width="9"/><ellipse class="puck" cx="55" cy="92" rx="11" ry="5.5"/></g></svg>`;

export interface Page {
  title: string;
  content: string;
  path: string;
  status?: number;
  prefs?: Prefs;
  headers?: Headers;
  before?: string; // full-width block between the top bar and the content
}

// Subpages not built here yet point at the old apps.
const MH = "https://morning-hockey.pages.dev";

export const dictFor = (request: Request): Dict => dicts[readPrefs(request).lang];

export function render(request: Request, page: Page): Response {
  const { lang, theme } = page.prefs ?? readPrefs(request);
  const t = dicts[lang];
  const link = ([label, href]: string[]) => `<a href="${href}"${href === page.path ? ' aria-current="page"' : ""}>${label}</a>`;
  const sub: Record<string, string[][]> = {
    games: [[t.top.schedule, "/games"], [t.top.primetime, `${MH}/primetime`], [t.top.bingo, `${MH}/bingo`], [t.top.archive, `${MH}/arkisto`]],
    stats: [[t.top.overview, "https://xhockey.pages.dev/"], [t.top.points, `${MH}/pisteporssi`], [t.top.goalies, `${MH}/maalivahtiporssi`], [t.top.countries, `${MH}/suomiporssi`], [t.top.expected, `${MH}/odotetut`], [t.top.analytics, `${MH}/analytiikka`]],
  };
  const nav = SECTIONS.map(([key, href]) => sub[key]
    ? `<div class="group"><a href="${href}"${href === page.path ? ' aria-current="page"' : ""}>${t.nav[key]} ▾</a><div>${sub[key].map(link).join("")}</div></div>`
    : link([t.nav[key], href])).join("");
  const own = [[`★ ${t.favorites.title}`, "/favorites"], [t.settings, "/settings"]].map(link).join("");
  const flat = [...SECTIONS.map(([key, href]) => [t.nav[key], href]), [t.favorites.title, "/favorites"], [t.settings, "/settings"]].map(link).join("");
  const html = `<!doctype html>
<html lang="${lang}"${theme === "system" ? "" : ` data-theme="${theme}"`} style="${escapeHtml(htmlStyle(request))}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title)} · xHockey</title>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Teko:wght@500;600;700&family=Instrument+Sans:wght@400;500;600&display=swap">
<link rel="stylesheet" href="/static/style.css">
<link rel="icon" type="image/svg+xml" href="/static/favicon.svg">
</head>
<body>
<header class="top">
  <a class="brand" href="/" aria-label="xHockey">${MARK}</a>
  <nav class="wide">${nav}</nav>
  <div class="tools">
    <form class="find" action="/search" role="search"><input type="search" name="q" placeholder="${t.top.search}" aria-label="${t.top.search}" autocomplete="off" maxlength="40"><div class="results" hidden></div></form>
    <nav class="quick">${own}</nav>
    <button type="button" class="mode" aria-label="${t.top.mode}">◐</button>
    <details class="menu"><summary>${t.menu}</summary><nav>${flat}</nav></details>
  </div>
</header>
<script src="/static/top.js" defer></script>
${page.before ?? ""}
<main>
${page.content}
</main>
<footer>${t.disclaimer} · <a href="/privacy">${t.privacy}</a></footer>
</body>
</html>
`;
  const headers = new Headers(page.headers);
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "private, no-store");
  return new Response(html, { status: page.status ?? 200, headers });
}
