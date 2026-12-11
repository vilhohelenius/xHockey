// Bingo: the user's slip of skaters who should score a point tonight, with live results and saved picks.
// Slip logic (nights, reset at 14:00 Finnish time the next day) lives in _shared/bingo.ts, shared in spirit with Morning Hockey's table bingo_picks.
import { likeName } from "../_shared/finnishNames.ts";
import { getSession, type Env } from "../_shared/auth.ts";
import { buildBingoRows, currentNight, expiredThrough, gameNight, hasStarted, newPickRoundDate, nightLabel, pickPhase, type BingoGameData, type BingoPick, type BingoRow, type PickPhase } from "../_shared/bingo.ts";
import { addDays, helsinkiToday, timeLabel } from "../_shared/dates.ts";
import { dicts } from "../_shared/i18n.ts";
import { escapeHtml as esc, render } from "../_shared/layout.ts";
import { getBoxScore, loadBoxScoreRows } from "../_shared/mh/boxScoreCache.ts";
import { isGameLive } from "../_shared/mh/dayGames.ts";
import type { GameRow } from "../_shared/mh/types.ts";
import { readPrefs, readTz } from "../_shared/prefs.ts";

export const MAX_PICKS = 25;
const PATH = "/games/bingo";
const logo = (a: string) => `https://assets.nhle.com/logos/nhl/svg/${a}_light.svg`;

interface Pick extends BingoPick { round_date: string; phase: PickPhase }
interface Rosterish { player_id: number; name: string; headshot: string; position: string; team_abbrev: string }

// Games around now: a few days back cover the current night, a few ahead the next one.
const windowGames = async (db: D1Database): Promise<GameRow[]> => {
  const today = helsinkiToday();
  return (await db.prepare("SELECT * FROM games WHERE date >= ? AND date <= ? ORDER BY start_time_utc").bind(addDays(today, -3), addDays(today, 5)).all<GameRow>()).results;
};

const toPick = (r: Rosterish & { round_date?: string }): BingoPick => ({ player_id: r.player_id, name: r.name, headshot: r.headshot ?? "", position: r.position ?? "", team_abbrev: r.team_abbrev ?? "", team_logo: r.team_abbrev ? logo(r.team_abbrev) : "" });

async function loadPicks(db: D1Database, user: string, games: GameRow[], now: number): Promise<Pick[]> {
  const { results } = await db.prepare(
    `SELECT b.player_id, b.round_date, r.name, r.headshot, r.position, r.team_abbrev FROM bingo_picks b LEFT JOIN team_roster_skaters r ON r.player_id = b.player_id WHERE b.username = ? ORDER BY b.round_date, r.name`,
  ).bind(user).all<Rosterish & { round_date: string }>();
  const current = currentNight(games, now);
  return results.map((r) => ({ ...toPick({ ...r, name: r.name ?? `#${r.player_id}` }), round_date: r.round_date, phase: pickPhase(r.round_date, current, now) }));
}

// bingo_saved is created on first save, so a missing table just means nothing saved yet.
const loadSaved = async (db: D1Database, user: string): Promise<BingoPick[]> => {
  try {
    const { results } = await db.prepare(
      `SELECT r.player_id, r.name, r.headshot, r.position, r.team_abbrev FROM bingo_saved s JOIN team_roster_skaters r ON r.player_id = s.player_id WHERE s.username = ? ORDER BY r.name`,
    ).bind(user).all<Rosterish>();
    return results.map(toPick);
  } catch {
    return [];
  }
};

async function activeRows(db: D1Database, games: GameRow[], picks: Pick[], now: number): Promise<BingoRow[]> {
  const current = currentNight(games, now);
  const active = picks.filter((p) => p.phase === "active");
  if (!current || !active.length) return [];
  const teams = new Set(active.map((p) => p.team_abbrev));
  const tonight = games.filter((g) => gameNight(g.start_time_utc) === current && (teams.has(g.away_abbrev) || teams.has(g.home_abbrev)));
  const started = tonight.filter((g) => hasStarted(g, now));
  const preloaded = await loadBoxScoreRows(db, started.map((g) => g.game_id));
  const budget = { left: 5 }; // a request may make 50 subrequests and one uncached game costs about 7
  const data: BingoGameData[] = [];
  for (const game of tonight) {
    const box = started.includes(game) ? (await getBoxScore(db, game, preloaded, budget)).box : null;
    data.push({ game, live: isGameLive(game, now), liveText: "", awaySkaters: box?.awaySkaters ?? [], homeSkaters: box?.homeSkaters ?? [], boxLoaded: !!box });
  }
  return buildBingoRows(active, data, now);
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const prefs = readPrefs(request);
  const t = dicts[prefs.lang];
  const b = t.bingo;
  const tz = readTz(request);
  const page = (content: string) => render(request, { path: PATH, prefs, title: b.title, content: `<link rel="stylesheet" href="/static/mh.css"><link rel="stylesheet" href="/static/xh.css"><h1>${b.title}</h1>${content}`, headers: new Headers({ "Cache-Control": "no-store" }) });
  const user = (await getSession(request, env))?.username;
  if (!user) return page(`<section class="panel"><p>${b.signIn}</p><p><a class="btn" href="/login?next=${PATH}">${t.signIn}</a></p></section>`);

  const db = env.MH;
  const now = Date.now();
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 40);
  const games = await windowGames(db);
  const picks = (await loadPicks(db, user, games, now)).filter((p) => p.phase !== "stale");
  const [saved, rows] = await Promise.all([loadSaved(db, user), activeRows(db, games, picks, now)]);
  const savedIds = new Set(saved.map((p) => p.player_id));
  const onSlip = new Set(picks.map((p) => p.player_id));

  const form = (action: string, fields: Record<string, string | number>, label: string, cls = "bg-btn") =>
    `<form method="post" action="${PATH}">${Object.entries({ action, ...fields }).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(String(v))}">`).join("")}<button class="${cls}">${label}</button></form>`;
  const star = (p: BingoPick) => form(savedIds.has(p.player_id) ? "unsave" : "save", { player_id: p.player_id }, savedIds.has(p.player_id) ? "★" : "☆", "bg-x");
  const who = (p: BingoPick, sub = "") => `<img class="hs" src="${esc(p.headshot)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><span><a href="/player/${p.player_id}"><b>${esc(p.name)}</b></a><small><img class="tl" src="${esc(p.team_logo)}" alt=""> ${esc(p.team_abbrev)}${p.position ? ` · ${esc(p.position)}` : ""}${sub}</small></span>`;

  // slip, grouped by night (usually tonight and maybe the next)
  const groups = new Map<string, Pick[]>();
  for (const p of picks) groups.set(p.round_date, [...(groups.get(p.round_date) ?? []), p]);
  const slip = picks.length
    ? [...groups].map(([date, list]) => `${groups.size > 1 ? `<h3 class="bg-night">${b.round} ${nightLabel(date)}</h3>` : ""}<ul class="bg-list">${list.map((p) => `<li>${who(p, p.phase === "upcoming" ? ` · <i class="bg-chip">${b.nextRound}</i>` : "")}<span class="bg-acts">${star(p)}${form("remove", { player_id: p.player_id, round_date: p.round_date }, "×", "bg-x")}</span></li>`).join("")}</ul>`).join("")
    : `<p class="sub">${b.empty}</p>`;

  let found = "";
  if (q.length >= 3) {
    const { results } = await db.prepare("SELECT player_id, name, headshot, position, team_abbrev FROM team_roster_skaters WHERE name LIKE ? ORDER BY games_played DESC LIMIT 15").bind(likeName(q)).all<Rosterish>();
    found = results.length ? `<ul class="bg-list">${results.map((r) => { const p = toPick(r); return `<li>${who(p)}<span class="bg-acts">${onSlip.has(p.player_id) ? `<small>${b.onSlip}</small>` : form("add", { player_id: p.player_id }, b.add)}${star(p)}</span></li>`; }).join("")}</ul>` : `<p class="sub">${b.noMatch}</p>`;
  }

  const savedList = saved.length
    ? `${form("add_saved", {}, b.addAll)}<ul class="bg-list">${saved.map((p) => `<li>${who(p)}<span class="bg-acts">${onSlip.has(p.player_id) ? `<small>${b.onSlip}</small>` : form("add", { player_id: p.player_id }, b.add)}${star(p)}</span></li>`).join("")}</ul>`
    : `<p class="sub">${b.savedEmpty}</p>`;

  const sum = (k: "goals" | "assists" | "points") => rows.reduce((n, r) => n + r[k], 0);
  const result = (r: BingoRow) => {
    const g = r.data?.game;
    const home = r.isHome;
    const match = g ? `${home ? "vs" : "@"} <img class="tl" src="${esc(logo(home ? g.away_abbrev : g.home_abbrev))}" alt=""> ${hasStarted(g, now) ? `${home ? g.home_score : g.away_score}–${home ? g.away_score : g.home_score}${r.data!.live ? ` <i class="bg-chip">${b.live}</i>` : ""}` : timeLabel(g.start_time_utc, prefs.lang, tz)}` : "";
    const val = r.status === "played" ? `<b>${r.points}</b> <small>${r.goals}G ${r.assists}A</small>` : `<small>${{ dnp: r.data?.live ? b.notYet : b.dnp, waiting: timeLabel(g?.start_time_utc ?? "", prefs.lang, tz), nogame: b.noGame, unknown: b.noData, played: "" }[r.status]}</small>`;
    return `<li class="${r.points ? "hit" : ""}">${who(r.pick, match ? ` · ${match}` : "")}<span class="pts">${val}</span></li>`;
  };
  const resultsCard = `<section class="panel bg-card"><h2>${b.results}</h2>${rows.length ? `<div class="bg-total"><div><b>${sum("goals")}</b><span>${b.goals}</span></div><div><b>${sum("assists")}</b><span>${b.assists}</span></div><div><b>${sum("points")}</b><span>${b.points}</span></div></div><ul class="bg-list">${rows.map(result).join("")}</ul>` : `<p class="sub">${b.noRound}</p>`}</section>`;

  return page(`<p class="sub">${b.sub(MAX_PICKS)}</p><div class="bg-grid">
<section class="panel bg-card"><h2>${b.slip} <small>${picks.length} / ${MAX_PICKS}</small></h2>${slip}
<form method="get" action="${PATH}" class="search"><input class="bg-search" type="search" name="q" id="bg-q" value="${esc(q)}" placeholder="${b.search}" autocomplete="off"><button class="btn">${b.find}</button></form>
<div id="bg-found">${found}</div>
${picks.length ? form("clear", {}, b.clear) : ""}<p class="sub bg-rules">${b.rules}</p></section>
<section class="panel bg-card"><h2>${b.saved}</h2><p class="sub">${b.savedSub}</p>${savedList}</section></div>
${resultsCard}
<script>(function(){var i=document.getElementById("bg-q"),box=document.getElementById("bg-found"),timer,seq=0;i.addEventListener("input",function(){clearTimeout(timer);var q=i.value.trim();if(q.length<3){if(!q)box.innerHTML="";return}timer=setTimeout(function(){var mine=++seq;fetch("${PATH}?q="+encodeURIComponent(q),{credentials:"same-origin"}).then(function(r){return r.text()}).then(function(h){if(mine!==seq)return;var d=new DOMParser().parseFromString(h,"text/html").getElementById("bg-found");if(d)box.innerHTML=d.innerHTML}).catch(function(){})},200)})})()</script>`);
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = (await getSession(request, env))?.username;
  if (!user) return new Response("Sign in first.", { status: 401 });
  const form = await request.formData();
  const action = String(form.get("action") ?? "");
  const id = Number(form.get("player_id"));
  const db = env.MH;
  const done = () => new Response(null, { status: 303, headers: { Location: PATH } });

  if (action === "clear") await db.prepare("DELETE FROM bingo_picks WHERE username = ?").bind(user).run();
  else if (action === "remove" && Number.isInteger(id)) await db.prepare("DELETE FROM bingo_picks WHERE username = ? AND player_id = ? AND round_date = ?").bind(user, id, String(form.get("round_date") ?? "")).run();
  else if (action === "save" && Number.isInteger(id)) {
    await db.prepare("CREATE TABLE IF NOT EXISTS bingo_saved (username TEXT NOT NULL, player_id INTEGER NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (username, player_id))").run();
    await db.prepare("INSERT INTO bingo_saved (username, player_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(user, id, new Date().toISOString()).run();
  } else if (action === "unsave" && Number.isInteger(id)) await db.prepare("DELETE FROM bingo_saved WHERE username = ? AND player_id = ?").bind(user, id).run().catch(() => {});
  else if (action === "add" || action === "add_saved") {
    const now = Date.now();
    const round = newPickRoundDate(await windowGames(db), now);
    // Picks of nights that have already been reset go first; picks for this night are never touched by the 14:00 reset of the previous one.
    await db.prepare("DELETE FROM bingo_picks WHERE username = ? AND round_date <= ?").bind(user, expiredThrough(now)).run();
    const have = (await db.prepare("SELECT player_id FROM bingo_picks WHERE username = ? AND round_date = ?").bind(user, round).all<{ player_id: number }>()).results.map((r) => r.player_id);
    const wanted = action === "add"
      ? [id]
      : (await db.prepare("SELECT s.player_id FROM bingo_saved s JOIN team_roster_skaters r ON r.player_id = s.player_id WHERE s.username = ?").bind(user).all<{ player_id: number }>().catch(() => ({ results: [] as { player_id: number }[] }))).results.map((r) => r.player_id);
    const fresh = wanted.filter((p, i) => Number.isInteger(p) && !have.includes(p) && wanted.indexOf(p) === i).slice(0, Math.max(0, MAX_PICKS - have.length));
    if (fresh.length) {
      const ok = new Set((await db.prepare(`SELECT player_id FROM team_roster_skaters WHERE player_id IN (${fresh.map(() => "?").join(",")})`).bind(...fresh).all<{ player_id: number }>()).results.map((r) => r.player_id));
      const stmt = db.prepare("INSERT INTO bingo_picks (username, player_id, round_date, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING");
      const at = new Date(now).toISOString();
      const inserts = fresh.filter((p) => ok.has(p)).map((p) => stmt.bind(user, p, round, at));
      if (inserts.length) await db.batch(inserts);
    }
  }
  return done();
};
