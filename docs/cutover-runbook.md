# Cutover runbook (standalone phase C)

Prepared 2026-12-10. MH db ~71 MB, XH db ~50 MB: both export and import comfortably. Schema: `web/schema/consolidated.sql` (82 objects, dumped from the live databases, loads in sqlite).

## A. Before the window (user, no downtime)
1. Create the database: `npx wrangler d1 create xhockey_app` (note the id).
2. Cloudflare API token: existing `CF_API_TOKEN` already has D1 edit on the account, so it can be reused. Check in the dashboard that its scope is "account" and not limited to the two old databases; if it is limited, add the new one.
3. GitHub secrets in this repo: add `CF_APP_DATABASE_ID` (the new id). Keep `CF_MH_DATABASE_ID` and `CF_XH_DATABASE_ID` until the old databases are retired.
4. Worker secret: fine-grained GitHub PAT for this repo only (Actions read+write), `cd worker && npx wrangler secret put GITHUB_TOKEN`. Do NOT deploy yet.
5. Load the schema into the empty database: `npx wrangler d1 execute xhockey_app --remote --file web/schema/consolidated.sql`.

## B. Rehearsal (agent can do it once A is done)
Export both old databases, import into `xhockey_app`, compare row counts table by table, point a preview deployment at it and click through. Then empty the new database again (or re-import fresh in the window).

## C. The window (few minutes)
1. Disable the old schedulers: old Workers (`morning-hockey-cron-trigger`, `xhockey-cron-trigger`) `wrangler delete` or remove their crons; wait for running workflows to finish.
2. `wrangler d1 export` MH and XH (data only is enough, `--no-schema`), import both into `xhockey_app`.
3. Compare row counts (script from the rehearsal).
4. In `web/wrangler.toml` set both bindings (`MH`, `XH`) to `xhockey_app`; deploy Pages.
5. Switch this repo's workflows: `CF_MH_DATABASE_ID` / `CF_XH_DATABASE_ID` -> `CF_APP_DATABASE_ID`; `classic-update` writes to the same database.
6. Deploy `xhockey-cron`. Dispatch every workflow once; verify counts and the site.

## D. Afterwards
Keep the old databases untouched 14 days (rollback = point the bindings back and re-enable the old Workers). Then phase D.

## Free-tier note
A second 120 MB copy fits the 5 GB limit. The import writes ~all rows once, so do it right after the daily write counter resets (00:00 UTC) so it does not stack on a normal day's writes (100k/day free limit; the paid plan is not affected).
