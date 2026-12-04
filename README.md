# xHockey

Scores and analytics for the NHL: the successor to [Morning Hockey](https://github.com/vilhohelenius/morning-hockey)
and [xHockey Classic](https://github.com/vilhohelenius/xHockey-classic). Non-commercial; not affiliated with the NHL.

Cloudflare Pages Functions (TypeScript, server-rendered, no framework) over two D1 databases.

```
cd web && npm ci
npx wrangler d1 execute MH --local --file schema/mh.sql
npm run dev
npm run typecheck && npm test
```

## Rules
- All visible text goes through `functions/_shared/i18n.ts`.
- Schema changes are additive: the old apps read and write the same databases.
- A page view must not scan or sum a whole season of per-game rows. Read a summary table written by the sync.
- A sync writes a row only when it changed (`ON CONFLICT ... DO UPDATE ... WHERE` the values differ).
- Selectors use `segmented()`; no scrolling tab rows.
