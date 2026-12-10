// Section placeholders until each one is built, plus privacy. Everything else falls through to static files.
import { glossaryPage } from "./_shared/glossary.ts";
import { methodologyPage } from "./_shared/methodology.ts";
import type { Env } from "./_shared/auth.ts";
import { frontPage } from "./_shared/front.ts";
import { schedulePage } from "./_shared/schedule.ts";
import { standingsPage } from "./_shared/standings.ts";
import { dictFor, render, SECTIONS } from "./_shared/layout.ts";

const OLD_APPS = `<ul class="links"><li><a href="https://morning-hockey.pages.dev">Morning Hockey</a></li><li><a href="https://xhockey.pages.dev">xHockey Classic</a></li></ul>`;

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const path = new URL(context.request.url).pathname;
  if (path === "/") return frontPage(context);
  if (path === "/games") return schedulePage(context);
  if (path === "/standings") return standingsPage(context);
  if (path === "/ennusteet") return Response.redirect(new URL("/forecasts", context.request.url).href, 301);
  if (path === "/teams") return Response.redirect(new URL("/standings", context.request.url).href, 301);
  if (path === "/stats") return Response.redirect(new URL("/stats/players", context.request.url).href, 302);
  const t = dictFor(context.request);
  const section = SECTIONS.find(([, href]) => href === path);
  if (section) {
    const title = t.nav[section[0]];
    return render(context.request, { path, title, content: `<h1>${title}</h1><section class="card"><p>${t.comingSoon}</p>${OLD_APPS}</section>` });
  }
  if (path === "/glossary") return glossaryPage(context);
  if (path === "/methodology") return methodologyPage(context);
  if (path === "/privacy") {
    return render(context.request, {
      path, title: t.privacy,
      content: `<h1>${t.privacy}</h1><section class="card">${t.privacyText.map((p) => `<p>${p}</p>`).join("")}</section>`,
    });
  }
  const asset = await context.next();
  if (asset.status !== 404) return asset;
  return render(context.request, { path, title: t.notFound, status: 404, content: `<h1>${t.notFound}</h1>` });
};
