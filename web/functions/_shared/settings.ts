// Per-account settings that follow the user from device to device: country, accent, spoiler shield and time zone
// (language and theme live in user_prefs). Own table: Morning Hockey already owns a different `user_settings` in the shared database. Cookies stay the fast read path; the database is the copy that travels.
import type { Env } from "./auth.ts";
import { ACCENTS, COUNTRIES } from "./country.ts";
import { readCookie, toPrefs, TIMEZONES } from "./prefs.ts";

const valid: Record<string, (v: string) => boolean> = {
  country: (v) => Object.hasOwn(COUNTRIES, v),
  accent: (v) => (ACCENTS as readonly string[]).includes(v),
  accent_team: (v) => /^[A-Z]{2,4}$/.test(v),
  spoiler: (v) => v === "on" || v === "off",
  tz: (v) => Object.hasOwn(TIMEZONES, v),
};
const KEYS = Object.keys(valid);
export const cookieLine = (name: string, value: string, age = 31536000) => `${name}=${value}; Path=/; Max-Age=${age}; SameSite=Lax; Secure`;

let ready = false;
const table = async (db: D1Database) => {
  if (!ready) await db.prepare("CREATE TABLE IF NOT EXISTS account_settings (username TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
  ready = true;
};

/** Merges changed settings into the account's row. */
export async function saveSettings(db: D1Database, user: string, changes: Record<string, string>): Promise<void> {
  const clean = Object.fromEntries(Object.entries(changes).filter(([k, v]) => valid[k]?.(v)));
  if (!Object.keys(clean).length) return;
  try {
    await table(db);
    await db.prepare("INSERT INTO account_settings (username, data, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(username) DO UPDATE SET data = json_patch(data, ?2), updated_at = ?3")
      .bind(user, JSON.stringify(clean), new Date().toISOString()).run();
  } catch (e) {
    // Cookies already hold the values on this device; a failed account copy must not break the page.
    console.error("saveSettings failed", e);
  }
}

/**
 * Makes this device match the account: the account's values become cookies; settings only this device has
 * (set before the account saved any) are saved to the account. Also restores language and theme.
 */
export async function syncSettings(env: Env, request: Request, user: string, headers: Headers): Promise<void> {
  let stored: Record<string, string> = {};
  try {
    stored = JSON.parse((await env.MH.prepare("SELECT data FROM account_settings WHERE username = ?").bind(user).first<{ data: string }>())?.data ?? "{}");
  } catch {
    // table not created yet
  }
  const local = Object.fromEntries(KEYS.map((k) => [k, readCookie(request, k)?.replace("%2F", "/") ?? ""]).filter(([, v]) => v));
  const merged = { ...local, ...stored };
  if (KEYS.some((k) => k in local && !(k in stored))) await saveSettings(env.MH, user, merged);
  for (const k of KEYS) if (merged[k] && valid[k](merged[k])) headers.append("Set-Cookie", cookieLine(k, merged[k]));
  const prefs = await env.MH.prepare("SELECT lang, theme FROM user_prefs WHERE username = ?").bind(user).first<{ lang: string; theme: string }>();
  if (prefs) for (const [k, v] of Object.entries(toPrefs(prefs.lang, prefs.theme))) headers.append("Set-Cookie", cookieLine(k, v));
}
