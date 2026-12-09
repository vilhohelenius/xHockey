// A signed-in device picks up the account's settings once in a while (a change made on another device shows up here).
import { getSession, type Env } from "./_shared/auth.ts";
import { cookieLine, syncSettings } from "./_shared/settings.ts";
import { readCookie } from "./_shared/prefs.ts";

const EVERY = 6 * 3600;

export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  const response = await next();
  // Pages are cached by the browser (the front page, for instant Back); anything that changes data bumps this version, which cached pages compare.
  if (request.method !== "GET" && request.method !== "HEAD" && request.method !== "OPTIONS") {
    const out = new Response(response.body, response);
    out.headers.append("Set-Cookie", cookieLine("xh_v", Date.now().toString(36)));
    return out;
  }
  if (request.method !== "GET" || !readCookie(request, "xh_session") || readCookie(request, "xh_sync")) return response;
  try {
    const user = (await getSession(request, env))?.username;
    if (!user) return response;
    const out = new Response(response.body, response);
    await syncSettings(env, request, user, out.headers);
    out.headers.append("Set-Cookie", cookieLine("xh_sync", "1", EVERY));
    return out;
  } catch (error) {
    console.error("Settings sync failed:", error);
    return response;
  }
};
