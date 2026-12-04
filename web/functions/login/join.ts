// A Google account we have not seen: needs the invite code and a username. No INVITE_CODE set = closed.
import { getSession, setSessionUsername, sha256, type Env } from "../_shared/auth.ts";
import type { Dict } from "../_shared/i18n.ts";
import { dictFor, escapeHtml, render } from "../_shared/layout.ts";
import { safeNext } from "../_shared/prefs.ts";

type Ctx = EventContext<Env, any, any>;

function form(request: Request, next: string, error?: keyof Dict & ("badInvite" | "badUsername" | "takenUsername"), status = 200) {
  const t = dictFor(request);
  return render(request, {
    path: "/login",
    title: t.join,
    status,
    content: `<h1>${t.join}</h1>
<form method="post" class="card fields">
  ${error ? `<p role="alert">${t[error]}</p>` : ""}
  <input type="hidden" name="next" value="${escapeHtml(next)}">
  <label>${t.inviteCode}<input name="invite" autocomplete="off" required></label>
  <label>${t.username}<input name="username" minlength="2" maxlength="30" autocomplete="off" required></label>
  <button class="btn">${t.continue}</button>
</form>`,
  });
}

const pending = async ({ request, env }: Ctx) => {
  const session = await getSession(request, env);
  return session && !session.username ? session : null;
};
const toLogin = () => new Response(null, { status: 303, headers: { Location: "/login" } });

export const onRequestGet: PagesFunction<Env> = async (context) => {
  if (!(await pending(context))) return toLogin();
  return form(context.request, safeNext(new URL(context.request.url).searchParams.get("next")));
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const session = await pending(context);
  if (!session) return toLogin();
  const data = await request.formData();
  const next = safeNext(String(data.get("next") ?? ""));
  const username = String(data.get("username") ?? "").trim();
  // Compare digests so timing does not depend on how much of the code matched.
  const given = String(await sha256(String(data.get("invite") ?? "").trim()));
  if (!env.INVITE_CODE || given !== String(await sha256(env.INVITE_CODE))) return form(request, next, "badInvite", 403);
  if (username.length < 2 || username.length > 30) return form(request, next, "badUsername", 400);
  const { meta } = await env.MH.prepare("INSERT OR IGNORE INTO users (username, password_hash, google_sub, created_at) VALUES (?, NULL, ?, ?)")
    .bind(username, session.google_sub, new Date().toISOString())
    .run();
  if (!meta.changes) return form(request, next, "takenUsername", 409);
  await setSessionUsername(request, env, username);
  return new Response(null, { status: 303, headers: { Location: next } });
};
