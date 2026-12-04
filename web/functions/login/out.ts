import { endSession, type Env } from "../_shared/auth.ts";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) =>
  new Response(null, { status: 303, headers: { Location: "/settings", "Set-Cookie": await endSession(request, env) } });
