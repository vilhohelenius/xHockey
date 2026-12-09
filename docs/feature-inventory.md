# Feature inventory: old apps vs xHockey (2026-12-09)

Source: route lists of Morning Hockey (MH), xHockey Classic and this app. "Done" = ported, "Link" = menu item still points to MH, "Missing" = no equivalent.

| Old feature | Source | xHockey | Status |
|---|---|---|---|
| Front page, results, spoiler shield | MH | `/` | Done |
| Schedule, game page | MH | `/games`, `/games/[id]` | Done |
| Standings, form guide | MH | `/standings` | Done |
| Forecasts (old /playoffit) | MH | `/forecasts` | Done |
| Player page | MH + xH | `/player/[id]` | Done |
| Team page | MH + xH | `/team/[abbrev]` | Done |
| Search | MH | `/search` | Done |
| Favorites, settings, login, privacy | MH | `/favorites`, `/settings`, `/login`, `/privacy` | Done |
| Finland table, night's Finns (any country) | MH | `/country` | Done |
| Players, goalies, teams, lines (advanced) | xH | `/stats/*` | Done |
| Compare, glossary, methodology | xH | `/compare`, `/glossary`, `/methodology` | Done |
| Player of the Day / Week / Month | MH + new | `/potd` | Done |
| Teams index (all 32 teams) | MH `/joukkueet` | `/teams` is a placeholder | **Missing** |
| Team schedule page | MH `/joukkueet/X/ottelut` | team page has schedule; no full page | Check |
| Prime time | MH `/primetime` | menu link to MH | **Link** |
| Scorer bingo + saved picks | MH `/bingo`, `/omat/bingo` | menu link to MH | **Link** |
| Archive by date | MH `/arkisto` | menu link to MH | **Link** |
| Analytics (points-race charts) | MH `/analytiikka` | menu link to MH | **Link** |
| Basic leaders (points, goalies) | MH `/pisteporssi`, `/maalivahtiporssi`, `/tilastot` | probably covered by `/stats/players|goalies` sorted; no basic league leaders view | Check |
| Expected (xG) leaders, 3 tabs | MH `/odotetut` | xG columns exist in stats; no summed per-season table | Phase 5 (season totals table) |
| Bug report | MH `/omat/bugi` | none | **Missing** |
| YouTube highlights toggle | MH `/omat/highlights` | `highlights` table exists; no setting | Check |
| Points streaks | MH roadmap | none | Check |
| Playoff series views | planned | none | Spring |

## Proposed order (for the user to prioritise)
1. Teams index (placeholder in the main menu).
2. Bingo, Prime time, Archive (three menu links off the app).
3. Analytics charts.
4. Bug report, highlights toggle, basic leaders view if the stats pages do not cover them.
5. Playoff series views in spring.
