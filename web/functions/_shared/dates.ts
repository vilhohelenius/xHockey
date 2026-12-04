import type { Lang } from "./i18n.ts";

const TZ = "Europe/Helsinki";
const LOCALE = { en: "en-GB", fi: "fi-FI" } as const;

// games.date is already the Helsinki calendar date, so format it as UTC noon.
export const dayLabel = (date: string, lang: Lang): string =>
  new Intl.DateTimeFormat(LOCALE[lang], { weekday: "long", day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
export const shortDate = (date: string, lang: Lang): string =>
  new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
export const timeLabel = (iso: string, lang: Lang): string =>
  new Intl.DateTimeFormat(LOCALE[lang], { hour: "numeric", minute: "2-digit", timeZone: TZ }).format(new Date(iso));
export const helsinkiToday = (now = new Date()): string => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
export const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T12:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
