import type { Lang } from "./i18n.ts";

const TZ = "Europe/Helsinki";
const LOCALE = { en: "en-GB", fi: "fi-FI" } as const;

// games.date is already the Helsinki calendar date, so format it as UTC noon.
export const dayLabel = (date: string, lang: Lang): string =>
  new Intl.DateTimeFormat(LOCALE[lang], { weekday: "long", day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
export const shortDate = (date: string, lang: Lang): string =>
  new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
export const timeLabel = (iso: string, lang: Lang, tz: string = TZ): string =>
  iso ? new Intl.DateTimeFormat(LOCALE[lang], { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(iso)) : ""; // no game: empty, not a RangeError
/** The calendar date (YYYY-MM-DD) of an instant in a time zone. */
export const localDate = (iso: string | Date, tz: string = TZ): string => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
export const helsinkiToday = (now = new Date()): string => localDate(now);
export const todayIn = (tz: string, now = new Date()): string => localDate(now, tz);
const offsetMs = (t: number, tz: string): number => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(t).map((p) => [p.type, p.value]));
  return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second) - Math.floor(t / 1000) * 1000;
};
/** UTC bounds [from, to) of a calendar date in a time zone (the offset is looked up twice so DST changes land right). */
export function dayBounds(date: string, tz: string): [string, string] {
  const start = (d: string): string => {
    const wall = Date.parse(`${d}T00:00:00Z`);
    return new Date(wall - offsetMs(wall - offsetMs(wall, tz), tz)).toISOString();
  };
  return [start(date), start(addDays(date, 1))];
}
export const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T12:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
