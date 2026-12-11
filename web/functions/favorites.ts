// Favorite teams and players (tables shared with Morning Hockey): last night, tonight, season and last-5 stats.
import { likeName } from "./_shared/finnishNames.ts";
import { getSession, type Env } from "./_shared/auth.ts";
import { timeLabel, dayLabel, helsinkiToday, localDate } from "./_shared/dates.ts";
import { seasonStart } from "./_shared/standings.ts";
import { loadGames } from "./_shared/front.ts";
import { dicts } from "./_shared/i18n.ts";
import { escapeHtml as esc, render } from "./_shared/layout.ts";
import { latestRound, loadRoundCandidates } from "./_shared/mh/dayGames.ts";
import { buildDigest, currentSeasonId, fetchPlayerGameLog, goalieLast, MAX_FAVORITE_PLAYERS, skaterLast, teamLast, teamNickname } from "./_shared/mh/favorites.ts";
import type { GameRow, StandingsRow } from "./_shared/mh/types.ts";
import { readPrefs, readTz, safeNext } from "./_shared/prefs.ts";
import { englishDigest } from "./_shared/digest.ts";
import { favoriteCardGrid } from "./_shared/favoriteCards.ts";
import { pace } from "./_shared/xh/stats.ts";
import { img, nationalityFlag } from "./_shared/gamePage.ts";

interface Skater { player_id: number; team_abbrev: string; name: string; position: string; nationality: string; headshot: string; games_played: number; goals: number; assists: number; points: number; plus_minus: number }
interface Goalie { player_id: number; team_abbrev: string; name: string; nationality: string; headshot: string; games_played: number; wins: number; save_pct: number; goals_against_average: number }

const marks = (list: unknown[]) => list.map(() => "?").join(",");
const pct = (v: number | null) => (v === null ? "–" : v.toFixed(3).replace(/^0/, ""));
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const s = t.favorites;
  const db = env.MH;
  const page = (content: string) => render(request, { path: "/favorites", prefs, title: s.title, content: `<link rel="stylesheet" href="/static/mh.css"><link rel="stylesheet" href="/static/xh.css"><h1>${s.title}</h1>${content}` });
  const user = (await getSession(request, env))?.username;
  if (!user) return page(`<section class="card"><p>${s.signIn}</p><p><a class="btn" href="/login?next=/favorites">${t.signIn}</a></p></section>`);

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 40);
  const [favTeams, favPlayers, { results: teams }] = await Promise.all([
    db.prepare("SELECT team_abbrev FROM favorite_teams WHERE username = ?").bind(user).all<{ team_abbrev: string }>(),
    db.prepare("SELECT player_id, is_goalie FROM favorite_players WHERE username = ?").bind(user).all<{ player_id: number; is_goalie: number }>(),
    db.prepare("SELECT * FROM standings_rows ORDER BY name").all<StandingsRow>(),
  ]);
  const abbrevs = favTeams.results.map((r) => r.team_abbrev);
  const roster = async <T>(table: string, ids: number[]): Promise<T[]> =>
    ids.length ? (await db.prepare(`SELECT * FROM ${table} WHERE player_id IN (${marks(ids)})`).bind(...ids).all<T>()).results : [];
  const [skaters, goalies] = await Promise.all([
    roster<Skater>("team_roster_skaters", favPlayers.results.filter((r) => !r.is_goalie).map((r) => r.player_id)),
    roster<Goalie>("team_roster_goalies", favPlayers.results.filter((r) => r.is_goalie).map((r) => r.player_id)),
  ]);
  skaters.sort((a, b) => b.points - a.points || b.goals - a.goals);
  goalies.sort((a, b) => b.save_pct - a.save_pct);
  const mine = teams.filter((x) => abbrevs.includes(x.abbrev)).sort((a, b) => b.points - a.points);

  const toggle = (kind: "team" | "player", id: string | number, on: boolean, label: string, extra = "") =>
    `<form method="post"><input type="hidden" name="${kind}" value="${esc(String(id))}">${extra}<input type="hidden" name="next" value="${esc(url.pathname + url.search)}"><button name="action" value="${on ? "remove" : "add"}" aria-pressed="${on}">${label}</button></form>`;

  // ---- manage ----
  const teamPicker = `<div class="team-picker">${teams.map((x) => toggle("team", x.abbrev, abbrevs.includes(x.abbrev), `<img src="${esc(x.logo)}" alt="" loading="lazy">${esc(x.abbrev)}`)).join("")}</div>`;
  let found = "";
  if (q.length >= 2) {
    const like = likeName(q);
    const search = (table: string, goalie: number) => db.prepare(`SELECT player_id, name, team_abbrev, ${goalie} AS is_goalie FROM ${table} WHERE name LIKE ? ORDER BY games_played DESC LIMIT 10`).bind(like).all<{ player_id: number; name: string; team_abbrev: string; is_goalie: number }>();
    const [a, b] = await Promise.all([search("team_roster_skaters", 0), search("team_roster_goalies", 1)]);
    const owned = new Set(favPlayers.results.map((r) => r.player_id));
    found = [...a.results, ...b.results].map((p) => `<li><span>${esc(p.name)} <small>${esc(p.team_abbrev)}</small></span>${toggle("player", p.player_id, owned.has(p.player_id), owned.has(p.player_id) ? s.remove : s.add, `<input type="hidden" name="goalie" value="${p.is_goalie}">`)}</li>`).join("") || `<li>${s.noMatch}</li>`;
  }
  const full = url.searchParams.has("full") ? `<p role="alert">${s.limit(MAX_FAVORITE_PLAYERS)}</p>` : "";
  const manage = `<details class="panel manage"${q || full || (!abbrevs.length && !favPlayers.results.length) ? " open" : ""}><summary>${s.manage}</summary>
<h2>${s.teams}</h2>${teamPicker}<h2>${s.players}</h2>${full}
<form method="get" class="search"><input type="search" name="q" value="${esc(q)}" minlength="2" maxlength="40" aria-label="${s.search}" placeholder="${s.search}"><button class="btn">${s.find}</button></form><ul class="found">${found}</ul></details>`;
  if (!abbrevs.length && !favPlayers.results.length) return page(`<p class="empty">${s.empty}</p>${manage}`);

  // ---- data for the views ----
  const relevant = [...new Set([...abbrevs, ...skaters.map((p) => p.team_abbrev), ...goalies.map((p) => p.team_abbrev)])];
  const games = relevant.length
    ? (await db.prepare(`SELECT * FROM games WHERE date >= ? AND (away_abbrev IN (${marks(relevant)}) OR home_abbrev IN (${marks(relevant)}))`).bind(seasonStart(helsinkiToday()), ...relevant, ...relevant).all<GameRow>()).results
    : [];
  const upcoming = games.filter((g) => !g.is_finished).sort((a, b) => a.start_time_utc.localeCompare(b.start_time_utc));
  const plays = (g: GameRow, team: string) => g.away_abbrev === team || g.home_abbrev === team;
  const playerLink = (p: { name: string; headshot: string; player_id: number; team_abbrev: string; nationality: string }, pos: string) =>
    `<a class="player" href="/player/${p.player_id}">${img(p.headshot, "fav-face")}<span><b>${nationalityFlag(p.nationality)} ${esc(p.name)}</b><small>${esc(pos)} · ${esc(p.team_abbrev)}</small></span></a>`;
  const table = (title: string, head: string[], rows: string[], cls: string) =>
    rows.length ? `<section class="panel"><h2>${title}</h2><div class="table-scroll"><table class="players fav-table ${cls}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div></section>` : "";

  // ---- last night ----
  let night = "";
  {
    const round = latestRound(await loadRoundCandidates(db)).filter((g) => g.is_finished);
    const { data } = await loadGames(db, round.filter((g) => relevant.some((a) => plays(g, a))), { left: 5 });
    const teamResults = mine.flatMap((team) => {
      const g = round.find((x) => plays(x, team.abbrev));
      if (!g) return [];
      const home = g.home_abbrev === team.abbrev;
      return [{ nickname: teamNickname(team.name), goalsFor: home ? g.home_score : g.away_score, goalsAgainst: home ? g.away_score : g.home_score, finalType: g.final_type, id: g.game_id, abbrev: team.abbrev }];
    });
    const boxSkaters = data.flatMap((d) => [...(d.box?.awaySkaters ?? []), ...(d.box?.homeSkaters ?? [])].map((p) => ({ ...p, gameId: d.game.game_id })));
    const boxGoalies = data.flatMap((d) => [...(d.box?.awayGoalies ?? []), ...(d.box?.homeGoalies ?? [])].map((p) => ({ ...p, gameId: d.game.game_id })));
    const played = [
      ...skaters.flatMap((p) => { const x = boxSkaters.find((b) => b.player_id === p.player_id); return x ? [{ p, gameId: x.gameId, value: `${x.goals}+${x.assists}`, skater: x }] : []; }),
      ...goalies.flatMap((p) => { const x = boxGoalies.find((b) => b.player_id === p.player_id && b.shots_against); return x ? [{ p, gameId: x.gameId, value: `${x.saves}/${x.shots_against}`, skater: null }] : []; }),
    ];
    const last = (name: string) => name.slice(name.lastIndexOf(" ") + 1);
    const scorers = played.filter((x) => x.skater && x.skater.points > 0).sort((a, b) => b.skater!.points - a.skater!.points).map((x) => ({ lastName: last(x.p.name), goals: x.skater!.goals, assists: x.skater!.assists }));
    const blanks = played.filter((x) => x.skater && !x.skater.points).map((x) => last(x.p.name));
    const items = [
      ...teamResults.map((r) => `<li><a href="/games/${r.id}"><b>${esc(r.abbrev)}</b><span>${r.goalsFor}–${r.goalsAgainst}${r.finalType === "REG" ? "" : ` ${r.finalType}`}</span></a></li>`),
      ...played.map((x) => `<li><a href="/games/${x.gameId}"><span>${esc(x.p.name)}</span><b>${x.value}</b></a></li>`),
    ].join("");
    if (items) night = `<section class="panel"><h2>${s.lastNight}</h2><p>${(prefs.lang === "fi" ? buildDigest : englishDigest)(teamResults, scorers, blanks)}</p><ul class="fav-list">${items}</ul></section>`;
  }

  // ---- next games with a favorite in them ----
  const tz = readTz(request);
  const nextDate = upcoming[0] && localDate(upcoming[0].start_time_utc, tz);
  const tonight = upcoming.filter((g) => localDate(g.start_time_utc, tz) === nextDate).map((g) => {
    const names = [...skaters, ...goalies].filter((p) => plays(g, p.team_abbrev)).map((p) => p.name);
    return `<li><a href="/games/${g.game_id}"><span><b>${esc(g.away_abbrev)} @ ${esc(g.home_abbrev)}</b>${names.length ? `<small>${names.map(esc).join(", ")}</small>` : ""}</span><span>${timeLabel(g.start_time_utc, prefs.lang, tz)}</span></a></li>`;
  }).join("");

  // ---- stats ----
  const teamRows = mine.map((team) => {
    const last = teamLast(games, team.abbrev, 5);
    const next = upcoming.find((g) => plays(g, team.abbrev));
    return `<tr><td><a class="player" href="/team/${esc(team.abbrev)}"><img src="${esc(team.logo)}" alt="" class="mini"><span><b class="t-name">${esc(team.name)}</b><b class="t-abbr">${esc(team.abbrev)}</b></span></a></td><td>${team.games_played}</td><td>${team.wins}-${team.losses}-${team.ot_losses}</td><td><b>${team.points}</b></td><td>${last.results.map((r) => t.standings.result[r]).join(" ") || "–"}</td><td>${last.results.length ? `${last.gf}–${last.ga}` : "–"}</td><td>${next ? `${next.away_abbrev === team.abbrev ? `@ ${esc(next.home_abbrev)}` : `vs ${esc(next.away_abbrev)}`} ${esc(dayLabel(next.date, prefs.lang))}` : "–"}</td></tr>`;
  });
  // One NHL game-log request per favorite player (max 30, edge-cached 5 min).
  const season = currentSeasonId();
  const logs = new Map(await Promise.all([...skaters, ...goalies].map(async (p) => [p.player_id, await fetchPlayerGameLog(p.player_id, season)] as const)));
  const remove = (id: number) => toggle("player", id, true, "×");
  const skaterRows = skaters.map((p) => {
    const l = skaterLast(logs.get(p.player_id) ?? [], 5);
    return `<tr><td>${playerLink(p, p.position)}</td><td>${p.games_played}</td><td>${p.goals}</td><td>${p.assists}</td><td><b>${p.points}</b></td><td>${p.games_played ? (p.points / p.games_played).toFixed(2) : "–"}</td><td>${p.games_played ? pace(p.points, p.games_played, teams.find((x) => x.abbrev === p.team_abbrev)?.games_played) : "–"}</td><td>${signed(p.plus_minus)}</td><td>${l.gp ? `${l.goals}+${l.assists}` : "–"}</td><td>${remove(p.player_id)}</td></tr>`;
  });
  const goalieRows = goalies.map((p) => {
    const l = goalieLast(logs.get(p.player_id) ?? [], 5);
    return `<tr><td>${playerLink(p, "G")}</td><td>${p.games_played}</td><td>${p.wins}</td><td><b>${pct(p.save_pct)}</b></td><td>${p.goals_against_average.toFixed(2)}</td><td>${pct(l.savePct)}</td><td>${remove(p.player_id)}</td></tr>`;
  });

  const cards = await favoriteCardGrid(db, user, prefs.lang, t, readTz(request));
  const side = `${night}${tonight ? `<section class="panel"><h2>${s.next} · ${esc(dayLabel(nextDate!, prefs.lang))}</h2><ul class="fav-list">${tonight}</ul></section>` : ""}`;
  return page(`${cards}<div class="favorites"><div class="fav-side">${side}</div><div class="fav-main">${table(s.teams, s.teamColumns, teamRows, "fav-teams")}${table(s.players, s.skaterColumns, skaterRows, "fav-skaters")}${table(s.goalies, s.goalieColumns, goalieRows, "fav-goalies")}${manage}</div></div>`);
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = (await getSession(request, env))?.username;
  if (!user) return new Response("Sign in first.", { status: 401 });
  const form = await request.formData();
  const add = form.get("action") === "add";
  const next = safeNext(String(form.get("next") ?? "/favorites"));
  const now = new Date().toISOString();
  let location = next;
  const team = String(form.get("team") ?? "").toUpperCase();
  const player = Number(form.get("player"));
  if (/^[A-Z]{3}$/.test(team)) {
    await env.MH.prepare(add ? "INSERT OR IGNORE INTO favorite_teams (username, team_abbrev, created_at) VALUES (?1, ?2, ?3)" : "DELETE FROM favorite_teams WHERE username = ?1 AND team_abbrev = ?2")
      .bind(...(add ? [user, team, now] : [user, team])).run();
  } else if (Number.isInteger(player) && player > 0) {
    if (!add) await env.MH.prepare("DELETE FROM favorite_players WHERE username = ? AND player_id = ?").bind(user, player).run();
    else {
      // Count check and insert in one statement so parallel adds can't pass the limit.
      const result = await env.MH.prepare(`INSERT OR IGNORE INTO favorite_players (username, player_id, is_goalie, created_at)
        SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM favorite_players WHERE username = ?1) < ?5`)
        .bind(user, player, form.get("goalie") === "1" ? 1 : 0, now, MAX_FAVORITE_PLAYERS).run();
      if (!result.meta.changes) location = "/favorites?full=1";
    }
  } else return new Response("Bad request.", { status: 400 });
  if (request.headers.has("x-fetch")) return new Response(null, { status: location === next ? 204 : 409 });
  return new Response(null, { status: 303, headers: { Location: location } });
};
