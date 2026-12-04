import type { Env } from "../_shared/auth.ts";
import { dictFor, escapeHtml, render } from "../_shared/layout.ts";
import { safeNext } from "../_shared/prefs.ts";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const t = dictFor(request);
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  const body = env.GOOGLE_CLIENT_ID
    ? `<p><a class="btn" href="/login/google?next=${escapeHtml(encodeURIComponent(next))}">${t.signInGoogle}</a></p>`
    : `<p>${t.signInUnavailable}</p>`;
  return render(request, { path: "/login", title: t.signIn, content: `<h1>${t.signIn}</h1><section class="card">${body}</section>` });
};
