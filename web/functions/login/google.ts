// OAuth step 1: authorization code + PKCE + state, kept in a short-lived HttpOnly cookie.
import { cookie, randomHex, sha256, type Env } from "../_shared/auth.ts";
import { safeNext } from "../_shared/prefs.ts";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.GOOGLE_CLIENT_ID) return new Response(null, { status: 303, headers: { Location: "/login" } });
  const url = new URL(request.url);
  const state = randomHex(16);
  const verifier = randomHex(32);
  const challenge = btoa(String.fromCharCode(...(await sha256(verifier)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${url.origin}/login/callback`,
    response_type: "code",
    scope: "openid",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  const next = encodeURIComponent(safeNext(url.searchParams.get("next")));
  return new Response(null, {
    status: 303,
    headers: { Location: auth.toString(), "Set-Cookie": cookie("xh_oauth", `${state}.${verifier}.${next}`, 600, "/login") },
  });
};
