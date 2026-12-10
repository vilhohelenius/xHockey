# xHockey

NHL scores and analytics in one app: live and finished games with a spoiler shield, standings and playoff forecasts, and advanced statistics for players, goalies, teams and lines. Available in Finnish and English. Non-commercial; not affiliated with the NHL.

Live at https://xhockey-app.pages.dev

## What it contains
- **Games**: front page with scores and a spoiler shield, schedule, archive by date, prime-time games, scorer bingo, and a game page with box score, shot map, expected goals and win probability.
- **Best players**: Player of the Day, Week and Month.
- **Standings and forecasts**: standings with a form guide, playoff odds from a season simulation, and a power ranking.
- **Players and teams**: player cards and team pages with season and career stats, a compare view, and search.
- **Advanced stats**: players, goalies, teams and lines with expected goals (xG), WAR, RAPM, goals saved above expected (GSAx), and point streaks.
- **Countries**: how players of any country are doing, such as Finns.
- **Accounts**: Google login for favorite players and teams, and settings (language, theme, spoiler shield).

## How it is built
- `web/`: Cloudflare Pages Functions in TypeScript, rendered on the server without a framework, over a single Cloudflare D1 database.
- `sync/`: Python jobs that fetch NHL data and write the database: schedule and live scores, season stats, digests, xG and win-probability models, season simulation, streaks. `sync/classic/` holds the play-by-play pipeline for WAR, RAPM, lines and highlights.
- `worker/`: a Cloudflare Worker on a cron schedule that starts the sync workflows through GitHub Actions.
- `docs/`: planning notes.

## Develop
```
cd web && npm ci
npx wrangler d1 execute MH --local --file schema/consolidated.sql
npm run dev
npm run typecheck && npm test
cd ../sync && pip install -e ".[dev,xg]" && pytest
```

## Rules
- All visible text goes through `functions/_shared/i18n.ts`.
- A page view must not scan or sum a whole season of per-game rows. Read a summary table written by the sync.
- A sync writes a row only when it changed (`ON CONFLICT ... DO UPDATE ... WHERE` the values differ).
- Selectors use `segmented()`; no scrolling tab rows.
