import assert from "node:assert/strict";
import { test } from "node:test";
import { render, segmented } from "../functions/_shared/layout.ts";
import { safeNext, toPrefs } from "../functions/_shared/prefs.ts";

const request = (cookie: string) => new Request("https://x.test/", { headers: { Cookie: cookie } });

test("English by default, Finnish from the cookie, junk ignored", async () => {
  const page = { path: "/", title: "t", content: "" };
  assert.match(await render(request(""), page).text(), /<html lang="en"[^>]*>[\s\S]*Standings/);
  assert.match(await render(request("lang=fi; theme=dark"), page).text(), /<html lang="fi" data-theme="dark"[^>]*>[\s\S]*Sarjataulukko/);
  assert.deepEqual(toPrefs('"><script>', "neon"), { lang: "en", theme: "system" });
});

test("redirects stay on this site", () => {
  for (const bad of [null, "https://evil.test", "//evil.test", "/\\evil.test"]) assert.equal(safeNext(bad), "/");
  assert.equal(safeNext("/settings"), "/settings");
});

test("selector escapes labels and marks the current item", () => {
  assert.match(segmented("d", [{ label: "<A>", href: "/a", on: true }]), /aria-current="true">&#60;A&#62;/);
});
