# Standalone plan: xHockey without Morning Hockey and xHockey Classic

Goal (2026-12-09): xHockey runs entirely on its own database, Workers, cron and sync jobs, all in this repo.
Status: plan only, nothing migrated yet.

## 1. What xHockey depends on today

| Area | Where it lives now | Who writes it |
| --- | --- | --- |
| Schedule, scores (`games`), standings, clinch, rosters, season stats, Finnish / rookie lists, digest, streaks | MH D1 (`morning_hockey_db`, binding `MH`) | MH Python (`morning_hockey.sync_fast_tier / sync_slow_tier / sync_digest / sync_streaks`) via GitHub Actions in the MH repo |
| Per-game xG, on-ice xG, shot maps, win probability, Game Score (`skater_game_xg`, `goalie_game_xg`, `team_game_xg`, `game_shot_maps`, `game_win_prob`, `game_score_stats`) | MH D1 | MH `sync_xg` (Actions, installs the xG extras) |
| Season simulation, playoff odds inputs (`season_sim*`) | MH D1 | MH `sync_season_sim` |
| Box score cache (`game_box_scores`) | MH D1 | xHockey and MH web code on first view; since 2026-12-09 MH's fast tier warms it (MH PR #3) |
| Users, sessions, prefs, favorites, spoiler state, `potd_cards`, `period_top` | MH D1 (xHockey's own tables, `schema/mh.sql`) | xHockey app |
| WAR, RAPM, skater / goalie / team rows, highlights, playoff odds (`war_rows`, `skater_rows`, `goalie_rows`, `team_rows`, `highlights`, `playoff_odds`, `playoff_opponents`) | XH D1 (`xhockey`, binding `XH`) | xHockey Classic repo: `pipeline/` (download, aggregate, WAR, odds, highlights), daily via its own Worker cron + `update.yml` |
| Schedulers | Two Cloudflare Workers: `morning-hockey-cron-trigger` (10 min / 2 h / 6 h, also opens the xHockey front page for Player of the Day) and `xhockey-cron-trigger` (daily 09:03 Helsinki) | those repos |
| Secrets | `CF_ACCOUNT_ID`, `CF_D1_DATABASE_ID`, `CF_API_TOKEN`, `GITHUB_TOKEN` in the old repos | the user |

Rule in force until the end: schema changes are additive, because the old apps read and write the same databases.

## 2. Target

- One repo (xHockey) with `web/` (Pages), `sync/` (Python jobs), `worker/` (cron Worker), `.github/workflows/`.
- One D1 database (`xhockey_app`) holding every table above. MH and XH table names do not collide, so a single database works.
- One cron Worker owned by this repo. Light jobs (schedule, standings, box score warming, Player of the Day trigger) can run in the Worker itself; heavy jobs (xG, WAR/RAPM, simulation) stay in GitHub Actions, which is free for a public repo.
- No code path reads or writes MH or Classic databases, repos, Workers or secrets.

## 3. Phases

Each phase ends with the app working and can be paused.

**Phase A: port the jobs (no cutover).**
Copy the MH sync package (fast tier, slow tier, digest, streaks, xG, season sim) and Classic `pipeline/` + `xg/` into `sync/`; copy the tests; add workflows to this repo, manual-dispatch only. Run them against the *current* databases with the old workflows still active and compare outputs row for row. Nothing is switched yet. Includes the two xG models (MH per-game, Classic for WAR): keep both for now, unify later as a separate decision.

**Phase B: own cron Worker.**
New Worker `xhockey-cron` in `worker/`: dispatches this repo's workflows on the same cadences, warms box scores, and opens the front page once a day for Player of the Day (that hack disappears when POTD is saved by the Worker directly). Cron has to fire twice-safe (the old Worker already guards that).

**Phase C: new database and cutover.**
1. Create `xhockey_app`; load a consolidated schema (all tables, additive from today).
2. Point *both* bindings (`MH`, `XH`) at it. No code change, since table names are disjoint.
3. Maintenance window of a few minutes: pause old crons, `wrangler d1 export` of both old databases, import into the new one (including users, sessions, favorites, `potd_cards`, `period_top`, `game_box_scores`, so nobody has to log in again and saved cards stay), flip the binding in Pages, switch this repo's workflows to schedule mode, run each job once, verify counts.
4. Keep the old databases untouched for 14 days as backup.

**Phase D: retire the old apps.**
Disable the old workflows and Workers, remove their secrets, archive the repos, decide what the old sites show (redirect to xHockey or a notice). Remove the "old apps share the DB" rule and any compatibility code (`functions/_shared/mh/` naming, `scripts/scope-mh-css.py`), and collapse the two bindings into one (`env.DB`) as a mechanical cleanup.

## 4. Things only the user can do

Creating the D1 database, a Cloudflare API token and the GitHub secrets in this repo (the agent's attempts to create production resources have been blocked before), the maintenance window itself, and the decision on the old sites.

## 5. Free-tier checks

- D1 free: 5 GB per account, 5 M reads and 100 k writes per day. A temporary second copy fits; reads and writes were estimated earlier and the move does not add any.
- Workers cron triggers are free; a Worker invocation has 50 subrequests on the free plan, hence heavy work stays in Actions.
- GitHub Actions minutes are free for public repos; the xG and WAR jobs download several hundred MB of play-by-play, cached (Actions cache limit 10 GB).

## 6. Risks and open decisions

- MoneyPuck data is used in Classic's pipeline; its terms need a check before opening the app wider (also on the release-readiness list).
- Two xG models exist (MH, Classic). Decide whether to keep both.
- Spoiler shield and Google login must keep working through the cutover (sessions are copied, redirect URI unchanged because the Pages domain stays).
- Plan assumes the Pages project `xhockey-app` and its domain stay as they are.

## 7. Suggested order

A → B → C → D. A and B can start now. C needs the user for a short window. D follows after two weeks of clean running.

## 8. Progress

- 2026-12-10, phase A part 1: MH sync package, tests and `d1/schema.sql` copied to `sync/` as package `xhockey_sync` (105 tests pass). Workflows `sync-fast-tier`, `sync-slow-tier`, `sync-digest` are manual-dispatch only and use this repo's secrets (`CF_MH_DATABASE_ID` as the target DB); `sync-tests` runs pytest on `sync/**` changes. The box warmer now opens xhockey-app `/games/<id>` instead of the MH site. Not yet: Classic `pipeline/` + `xg/`, row-for-row comparison against the old jobs.
- 2026-12-10, phase A part 2: Classic `pipeline/`, `xg/` (models) and `tests/` copied to `sync/classic/` (same relative layout, scripts find `data/` via their parent folder; `data/` is gitignored). `classic-update` workflow = old `update.yml`, manual only, writes through `wrangler d1 execute XH` (the `test_cards` check is left out: it reads the old site's code). `sync-tests` also runs the five data-free Classic checks. `pipeline/odds.py` still finds the MH database by name (`morning_hockey_db`): switch to the shared id at the cutover. Not yet: dispatching the ported workflows and comparing row counts with the old runs (needs the user's go-ahead), phase B Worker.
- 2026-12-10, phase B: `worker/` = Worker `xhockey-cron` (crons */10, 2h, 6h dispatch the three sync workflows, 06:03 UTC dispatches classic-update; duplicate-fire guard; front-page hit at 12 UTC for POTD). Typechecks, NOT deployed: the old Workers still run, two schedulers would double every job. Deploy at cutover (user: `cd worker && npx wrangler secret put GITHUB_TOKEN && npx wrangler deploy`, PAT for this repo with Actions read+write), after switching off the old cron Workers.
- 2026-12-10, phase C done: old cron Workers deleted (morning-hockey-cron-trigger, xhockey-cron-trigger; redeployable from their repos), fresh export imported into `xhockey_app` (57 tables, counts equal), PR #128 pointed both bindings, workflows and odds source at it, Pages redeployed, `xhockey-cron` deployed, every workflow dispatched once and green. Old databases `morning_hockey_db` and `xhockey` are untouched backups until 2026-12-24. The old sites (Morning Hockey, classic xHockey) still read the old databases and no longer get fresh data. Phase D left: retire old apps, remove CF_MH_DATABASE_ID / CF_XH_DATABASE_ID secrets, collapse bindings into one.
