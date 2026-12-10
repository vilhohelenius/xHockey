import assert from "node:assert/strict";
import { test } from "node:test";
import { saveSettings } from "../functions/_shared/settings.ts";

// Fake D1: records the statements and binds; the first INSERT may be made to fail.
function fakeDb(failInsert = false) {
  const sql: string[] = [];
  const binds: unknown[][] = [];
  const db = {
    prepare: (q: string) => ({
      bind: (...a: unknown[]) => ({ run: async () => { sql.push(q); binds.push(a); if (failInsert && q.startsWith("INSERT")) throw new Error("boom"); } }),
      run: async () => { sql.push(q); },
    }),
  } as unknown as D1Database;
  return { db, sql, binds };
}

test("saveSettings writes only valid keys into account_settings", async () => {
  const { db, sql, binds } = fakeDb();
  await saveSettings(db, "u", { country: "SWE", accent: "nope", spoiler: "on" });
  assert.ok(sql.some((q) => q.includes("INTO account_settings")));
  assert.deepEqual(JSON.parse(binds.at(-1)![1] as string), { country: "SWE", spoiler: "on" });
});

test("saveSettings never throws when the write fails", async () => {
  const { db } = fakeDb(true);
  await saveSettings(db, "u", { country: "FIN" });
});
