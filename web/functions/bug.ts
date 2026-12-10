// Bug report from Settings: stored in D1 (bug_reports, shared with Morning Hockey), read in the D1 Console:
// SELECT created_at, username, message FROM bug_reports ORDER BY id DESC;
import { getSession, type Env } from "./_shared/auth.ts";

const MAX_LENGTH = 2000;
const PER_DAY = 5;

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = (await getSession(request, env))?.username;
  if (!user) return new Response("Sign in first.", { status: 401 });
  const message = String((await request.formData()).get("message") ?? "").trim().slice(0, MAX_LENGTH);
  if (!message) return new Response(null, { status: 303, headers: { Location: "/settings" } });
  const since = new Date(Date.now() - 864e5).toISOString();
  const recent = await env.MH.prepare("SELECT COUNT(*) AS n FROM bug_reports WHERE username = ? AND created_at > ?").bind(user, since).first<{ n: number }>();
  if ((recent?.n ?? 0) >= PER_DAY) return new Response(null, { status: 303, headers: { Location: "/settings?bug=limit" } });
  await env.MH.prepare("INSERT INTO bug_reports (username, message, user_agent, created_at) VALUES (?, ?, ?, ?)")
    .bind(user, message, (request.headers.get("user-agent") ?? "").slice(0, 300), new Date().toISOString()).run();
  return new Response(null, { status: 303, headers: { Location: "/settings?bug=sent" } });
};
