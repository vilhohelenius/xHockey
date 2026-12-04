// OAuth step 2. The id_token comes straight from Google's token endpoint over TLS, so its
// signature need not be re-verified (per Google's docs); iss and aud are still checked.
import { cookie, createSession, type Env } from "../_shared/auth.ts";
import { dictFor, render } from "../_shared/layout.ts";
import { readCookie, safeNext, setPrefCookies, toPrefs } from "../_shared/prefs.ts";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const [state, verifier, next = ""] = (readCookie(request, "xh_oauth") ?? "").split(".");
  const code = url.searchParams.get("code");
  if (!state || !verifier || !code || state !== url.searchParams.get("state") || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return new Response(null, { status: 303, headers: { Location: "/login" } });
  }
  const fail = () => {
    const t = dictFor(request);
    return render(request, { path: "/login", title: t.signInFailed, status: 502, content: `<h1>${t.signInFailed}</h1>` });
  };

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${url.origin}/login/callback`,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  const idToken = res.ok ? ((await res.json()) as { id_token?: string }).id_token : undefined;
  if (!idToken) return fail();
  const b64 = idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))) as { iss: string; aud: string; sub: string };
  if (claims.aud !== env.GOOGLE_CLIENT_ID || !["https://accounts.google.com", "accounts.google.com"].includes(claims.iss)) return fail();

  const user = await env.MH.prepare("SELECT username FROM users WHERE google_sub = ?").bind(claims.sub).first<{ username: string }>();
  const target = safeNext(decodeURIComponent(next));
  const headers = new Headers({ Location: user ? target : `/login/join?next=${encodeURIComponent(target)}` });
  headers.append("Set-Cookie", await createSession(env, claims.sub, user?.username ?? null));
  headers.append("Set-Cookie", cookie("xh_oauth", "", 0, "/login"));
  if (user) {
    const saved = await env.MH.prepare("SELECT lang, theme FROM user_prefs WHERE username = ?").bind(user.username).first<{ lang: string; theme: string }>();
    if (saved) setPrefCookies(headers, toPrefs(saved.lang, saved.theme));
  }
  return new Response(null, { status: 303, headers });
};
