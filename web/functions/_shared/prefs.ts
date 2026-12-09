import type { Lang } from "./i18n.ts";

export const LANGS = ["en", "fi"] as const;
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export interface Prefs {
  lang: Lang;
  theme: Theme;
}

export function readCookie(request: Request, name: string): string | null {
  const match = request.headers.get("Cookie")?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? match[1] : null;
}

const pick = <T extends string>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

export function toPrefs(lang: unknown, theme: unknown): Prefs {
  return { lang: pick(LANGS, lang, "en"), theme: pick(THEMES, theme, "system") };
}

export const readPrefs = (request: Request): Prefs => toPrefs(readCookie(request, "lang"), readCookie(request, "theme"));

export function setPrefCookies(headers: Headers, prefs: Prefs): void {
  for (const [name, value] of Object.entries(prefs)) {
    headers.append("Set-Cookie", `${name}=${value}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`);
  }
}

// `next` is attacker-controllable: only ever redirect within this site.
export const safeNext = (value: string | null): string =>
  value && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : "/";

// Spoiler shield is a per-browser cookie, like in Morning Hockey (no schema change).
export const spoilerOn = (request: Request): boolean => readCookie(request, "spoiler") === "on";

// Time zone for the whole app. One zone per distinct clock in Europe and the USA (Dublin follows London, Berlin follows Paris...).
export const EUROPE_ZONES = {
  "Atlantic/Reykjavik": "Reykjavik", "Europe/Lisbon": "Lisbon", "Europe/London": "London / Dublin", "Europe/Paris": "Paris / Berlin / Rome",
  "Europe/Helsinki": "Helsinki / Athens / Kyiv", "Europe/Istanbul": "Istanbul", "Europe/Moscow": "Moscow",
} as const;
export const US_ZONES = {
  "America/New_York": "Eastern", "America/Chicago": "Central", "America/Denver": "Mountain", "America/Phoenix": "Arizona",
  "America/Los_Angeles": "Pacific", "America/Anchorage": "Alaska", "Pacific/Honolulu": "Hawaii",
} as const;
export const TIMEZONES: Record<string, string> = { ...EUROPE_ZONES, ...US_ZONES };
export const DEFAULT_TZ = "Europe/Helsinki";
export type Timezone = string;
export const readTz = (request: Request): Timezone => {
  const v = readCookie(request, "tz")?.replace("%2F", "/") ?? "";
  return Object.hasOwn(TIMEZONES, v) ? v : DEFAULT_TZ;
};
