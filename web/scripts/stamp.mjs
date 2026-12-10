// Version for /static css/js links = hash of their contents, so the long browser cache can never go stale.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const h = createHash("sha1");
for (const f of readdirSync("public/static").sort()) if (/\.(css|js)$/.test(f)) h.update(f).update(readFileSync(`public/static/${f}`));
writeFileSync("functions/_shared/assetVersion.ts", `export const ASSET_VERSION = "${h.digest("hex").slice(0, 10)}";\n`);
