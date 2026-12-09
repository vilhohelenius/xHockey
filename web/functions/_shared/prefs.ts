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

// Time zone for Prime time (a per-browser cookie like the country). Other pages still show Finnish time.
export const TIMEZONES = { "Europe/Helsinki": "Helsinki", "Europe/Berlin": "Central Europe", "Europe/London": "London", "America/New_York": "New York", "America/Los_Angeles": "Los Angeles" } as const;
export type Timezone = keyof typeof TIMEZONES;
export const readTz = (request: Request): Timezone => {
  const v = readCookie(request, "tz")?.replace("%2F", "/") ?? "";
  return Object.hasOwn(TIMEZONES, v) ? (v as Timezone) : "Europe/Helsinki";
};
