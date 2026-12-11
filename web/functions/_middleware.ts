// A signed-in device picks up the account's settings once in a while (a change made on another device shows up here).
import { finnishNames } from "./_shared/finnishNames.ts";
import { getSession, type Env } from "./_shared/auth.ts";
import { cookieLine, syncSettings } from "./_shared/settings.ts";
import { readCookie } from "./_shared/prefs.ts";

const EVERY = 6 * 3600;

/** Pages and JSON go out with Finnish names spelled right, wherever the data came from. */
async function spelled(response: Response): Promise<Response> {
  if (!response.body || !/text\/html|application\/json/.test(response.headers.get("Content-Type") ?? "")) return response;
  const headers = new Headers(response.headers);
  headers.delete("Content-Length");
  return new Response(finnishNames(await response.text()), { status: response.status, statusText: response.statusText, headers });
}

export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  const response = await spelled(await next());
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
