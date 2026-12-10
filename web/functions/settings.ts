import { ACCENTS, COUNTRIES, countryName, readAccent, readCountry, type Country } from "./_shared/country.ts";
import { getSession, type Env } from "./_shared/auth.ts";
import { dicts } from "./_shared/i18n.ts";
import { escapeHtml, render, segmented } from "./_shared/layout.ts";
import { EUROPE_ZONES, LANGS, readPrefs, readTz, setPrefCookies, spoilerOn, THEMES, TIMEZONES, toPrefs, US_ZONES } from "./_shared/prefs.ts";
import { cookieLine, saveSettings } from "./_shared/settings.ts";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const user = (await getSession(request, env))?.username;
  const themeLabel = { system: t.themeSystem, light: t.themeLight, dark: t.themeDark };
  const account = user
    ? `<p>${t.signedInAs} <strong>${escapeHtml(user)}</strong></p><form method="post" action="/login/out"><button class="btn">${t.signOut}</button></form>`
    : `<p><a class="btn" href="/login?next=/settings">${t.signIn}</a></p>`;
  const sent = new URL(request.url).searchParams.get("bug");
  const bug = `<section class="card"><h2>${t.bugTitle}</h2><p>${t.bugHelp}</p>${sent === "sent" ? `<p role="status">${t.bugSent}</p>` : sent === "limit" ? `<p role="alert">${t.bugLimit}</p>` : ""}
<form method="post" action="/bug"><textarea name="message" required maxlength="2000" rows="5" placeholder="${t.bugPlaceholder}" style="width:100%;box-sizing:border-box;font:inherit;padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--card-bg);color:inherit"></textarea><p><button class="btn">${t.bugSend}</button></p></form></section>`;
  return render(request, {
    path: "/settings",
    title: t.settings,
    content: `<h1>${t.settings}</h1>
<form method="post" class="card">
  <h2>${t.language}</h2>
  ${segmented(t.language, LANGS.map((l) => ({ label: l === "en" ? "English" : "Suomi", name: "lang", value: l, on: prefs.lang === l })))}
  <h2>${t.theme}</h2>
  ${segmented(t.theme, THEMES.map((v) => ({ label: themeLabel[v], name: "theme", value: v, on: prefs.theme === v })))}
  <h2>${t.accent}</h2>
  ${segmented(t.accent, ACCENTS.map((v) => ({ label: t.accents[v], name: "accent", value: v, on: readAccent(request) === v })))}
  ${new URL(request.url).searchParams.has("noteam") ? `<p role="alert">${t.accentNoTeam}</p>` : ""}
  <h2>${t.country}</h2>
  ${segmented(t.country, (Object.keys(COUNTRIES) as Country[]).map((v) => ({ label: countryName(v, prefs.lang), name: "country", value: v, on: readCountry(request) === v })))}
  <h2>${t.timezone}</h2>
  ${[EUROPE_ZONES, US_ZONES].map((zones, i) => segmented(`${t.timezone} · ${t.zoneGroups[i]}`, Object.entries(zones).map(([v, label]) => ({ label, name: "tz", value: v, on: readTz(request) === v })))).join("")}
  <h2>${t.spoiler}</h2>
  ${segmented(t.spoiler, ["on", "off"].map((v) => ({ label: v === "on" ? t.on : t.off, name: "spoiler", value: v, on: spoilerOn(request) === (v === "on") })))}
</form>
<section class="card"><h2>${t.account}</h2>${account}</section>${user ? bug : ""}`,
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
  const changes: Record<string, string> = {};
  const keep = (name: string, value: string) => { changes[name] = value; headers.append("Set-Cookie", cookieLine(name, value)); };
  const country = String(form.get("country") ?? "");
  if (Object.hasOwn(COUNTRIES, country)) keep("country", country);
  const tz = String(form.get("tz") ?? "");
  if (Object.hasOwn(TIMEZONES, tz)) keep("tz", tz);
  const accent = ACCENTS.find((v) => v === form.get("accent"));
  if (accent === "team") {
    // The first team the user added to favorites.
    const team = user ? await env.MH.prepare("SELECT team_abbrev FROM favorite_teams WHERE username = ? ORDER BY created_at LIMIT 1").bind(user).first<{ team_abbrev: string }>() : null;
    if (team) { keep("accent", accent); keep("accent_team", team.team_abbrev); }
    else headers.set("Location", "/settings?noteam=1");
  } else if (accent) keep("accent", accent);
  const spoiler = form.get("spoiler");
  if (spoiler === "on" || spoiler === "off") keep("spoiler", spoiler);
  if (user) await saveSettings(env.MH, user, changes);
  return new Response(null, { status: 303, headers });
};
