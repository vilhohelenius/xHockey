// Remembers, per account, which games were marked seen behind the spoiler shield (any device).
import { getSession, type Env } from "./_shared/auth.ts";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = (await getSession(request, env))?.username;
  if (!user) return new Response(null, { status: 401 });
  const body = await request.json<{ ids?: unknown }>().catch(() => null);
  const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 50) : [];
  if (!ids.length) return new Response(null, { status: 400 });
  await env.MH.batch(ids.map((id) => env.MH.prepare("INSERT OR IGNORE INTO spoiler_seen (username, game_id) VALUES (?, ?)").bind(user, id)));
  return new Response(null, { status: 204 });
};
