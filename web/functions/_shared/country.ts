// The "selected country" and accent colour settings. Per-browser cookies, like the spoiler shield.
// Saved to the account too (account_settings, see settings.ts), so they follow the user between devices.
import type { Lang } from "./i18n.ts";
import { TEAM_COLORS } from "./mh/teamColors.ts";
import { readCookie } from "./prefs.ts";

const cross = (field: string, line: string) => `linear-gradient(${line} 0 0) 30% 0/18% 100% no-repeat,linear-gradient(${line} 0 0) 0 50%/100% 27% no-repeat,${field}`;
const bands = (dir: string, a: string, b: string, c: string) => `linear-gradient(${dir},${a} 33%,${b} 33% 67%,${c} 67%)`;

// nationality codes as the NHL API gives them
export const COUNTRIES = {
  FIN: { iso: "FI", color: "#003580", flag: cross("#fff", "#003580"), en: "Finnish", fi: "suomalaiset" },
  SWE: { iso: "SE", color: "#006AA7", flag: cross("#006AA7", "#FECC02"), en: "Swedish", fi: "ruotsalaiset" },
  CAN: { iso: "CA", color: "#D80621", flag: bands("90deg", "#D80621", "#fff", "#D80621"), en: "Canadian", fi: "kanadalaiset" },
  USA: { iso: "US", color: "#3C3B6E", flag: "linear-gradient(#3C3B6E 0 0) 0 0/45% 55% no-repeat,repeating-linear-gradient(#B22234 0 2px,#fff 2px 4px)", en: "American", fi: "yhdysvaltalaiset" },
  CZE: { iso: "CZ", color: "#11457E", flag: "linear-gradient(32deg,transparent 50%,#11457E 50%) 0 0/50% 50% no-repeat,linear-gradient(148deg,transparent 50%,#11457E 50%) 0 100%/50% 50% no-repeat,linear-gradient(#fff 50%,#D7141A 50%)", en: "Czech", fi: "tšekit" },
  SUI: { iso: "CH", color: "#D52B1E", flag: "linear-gradient(#fff 0 0) 50% 50%/20% 70% no-repeat,linear-gradient(#fff 0 0) 50% 50%/48% 28% no-repeat,#D52B1E", en: "Swiss", fi: "sveitsiläiset" },
  GER: { iso: "DE", color: "#DD0000", flag: bands("180deg", "#000", "#DD0000", "#FFCE00"), en: "German", fi: "saksalaiset" },
  SVK: { iso: "SK", color: "#0B4EA2", flag: bands("180deg", "#fff", "#0B4EA2", "#EE1C25"), en: "Slovak", fi: "slovakialaiset" },
  LVA: { iso: "LV", color: "#9E3039", flag: "linear-gradient(#9E3039 40%,#fff 40% 60%,#9E3039 60%)", en: "Latvian", fi: "latvialaiset" },
} as const;
export type Country = keyof typeof COUNTRIES;
export const ACCENTS = ["default", "team", "country"] as const;
export type Accent = (typeof ACCENTS)[number];

const isCountry = (v: string | null): v is Country => !!v && Object.hasOwn(COUNTRIES, v);
export const readCountry = (request: Request): Country => {
  const v = readCookie(request, "country");
  return isCountry(v) ? v : "FIN";
};
export const readAccent = (request: Request): Accent => {
  const v = readCookie(request, "accent");
  return ACCENTS.includes(v as Accent) ? (v as Accent) : "default";
};
export const countryName = (code: Country, lang: Lang): string => new Intl.DisplayNames([lang], { type: "region" }).of(COUNTRIES[code].iso)!;
export const countryTitle = (code: Country, lang: Lang): string => (lang === "fi" ? `Yön ${COUNTRIES[code].fi}` : `${COUNTRIES[code].en} players`);

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(channels(a)), luminance(channels(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
// Mix the colour towards black or white until it is readable on the given background.
export function readable(color: string, background: string, towards: 0 | 255): string {
  let rgb = channels(color);
  const hex = () => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
  while (contrast(hex(), background) < 4.5) rgb = rgb.map((v) => v + (towards - v) * 0.1);
  return hex();
}

// Custom properties for <html style>.
export function htmlStyle(request: Request): string {
  const country = COUNTRIES[readCountry(request)];
  const accent = readAccent(request);
  const team = readCookie(request, "accent_team") ?? "";
  const color = accent === "country" ? country.color : accent === "team" && Object.hasOwn(TEAM_COLORS, team) ? TEAM_COLORS[team] : "";
  return `--flag-color:${country.color};--flag:${country.flag}${color ? `;--accent-l:${readable(color, "#F2F2F4", 0)};--accent-d:${readable(color, "#19191D", 255)}` : ""}`;
}
