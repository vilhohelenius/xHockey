import { getSession, type Env } from "./_shared/auth.ts";
import { dicts } from "./_shared/i18n.ts";
import { escapeHtml, render, segmented } from "./_shared/layout.ts";
import { LANGS, readPrefs, setPrefCookies, THEMES, toPrefs } from "./_shared/prefs.ts";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const user = (await getSession(request, env))?.username;
  const themeLabel = { system: t.themeSystem, light: t.themeLight, dark: t.themeDark };
  const account = user
    ? `<p>${t.signedInAs} <strong>${escapeHtml(user)}</strong></p><form method="post" action="/login/out"><button class="btn">${t.signOut}</button></form>`
    : `<p><a class="btn" href="/login?next=/settings">${t.signIn}</a></p>`;
  return render(request, {
    path: "/settings",
    title: t.settings,
    content: `<h1>${t.settings}</h1>
<form method="post" class="card">
  <h2>${t.language}</h2>
  ${segmented(t.language, LANGS.map((l) => ({ label: l === "en" ? "English" : "Suomi", name: "lang", value: l, on: prefs.lang === l })))}
  <h2>${t.theme}</h2>
  ${segmented(t.theme, THEMES.map((v) => ({ label: themeLabel[v], name: "theme", value: v, on: prefs.theme === v })))}
</form>
<section class="card"><h2>${t.account}</h2>${account}</section>`,
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const form = await request.formData();
  const old = readPrefs(request);
  const prefs = toPrefs(form.get("lang") ?? old.lang, form.get("theme") ?? old.theme);
  const user = (await getSession(request, env))?.username;
  if (user && (prefs.lang !== old.lang || prefs.theme !== old.theme)) {
    await env.MH.prepare("INSERT OR REPLACE INTO user_prefs (username, lang, theme, updated_at) VALUES (?, ?, ?, ?)")
      .bind(user, prefs.lang, prefs.theme, new Date().toISOString())
      .run();
  }
  const headers = new Headers({ Location: "/settings" });
  setPrefCookies(headers, prefs);
  return new Response(null, { status: 303, headers });
};
