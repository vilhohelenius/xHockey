import { clampDayOffset } from "./mh/dayGames.ts";

// ?day= wins; otherwise the remembered date (cookie), as long as it is still within reach of today.
export function dayOffset(param: string | null, remembered: string | undefined | null, today: string): number {
  if (param != null) return clampDayOffset(param);
  const days = (Date.parse(remembered ?? "") - Date.parse(today)) / 86400000;
  return Number.isInteger(days) && clampDayOffset(String(days)) === days ? days : 0;
}
