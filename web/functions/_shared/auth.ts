// Google OAuth + server-side sessions in the MH database (same tables as Morning Hockey).
// The cookie holds a random token; D1 holds only its SHA-256.
import { readCookie } from "./prefs.ts";

export interface Env {
  MH: D1Database;
  XH: D1Database;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  INVITE_CODE?: string;
}

const SESSION = "xh_session";
const MAX_AGE = 30 * 24 * 60 * 60;

export const randomHex = (bytes = 32): string =>
  [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

export const sha256 = async (value: string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));

const hashHex = async (value: string): Promise<string> =>
  [...(await sha256(value))].map((b) => b.toString(16).padStart(2, "0")).join("");

export const cookie = (name: string, value: string, maxAge: number, path = "/"): string =>
  `${name}=${value}; Path=${path}; Max-Age=${maxAge}; SameSite=Lax; HttpOnly; Secure`;

export interface Session {
  username: string | null; // null = signed in with Google, no account yet
  google_sub: string;
}

// One lookup per request, however many callers ask (page, layout, shield).
const sessions = new WeakMap<Request, Promise<Session | null>>();
export function getSession(request: Request, env: Env): Promise<Session | null> {
  let hit = sessions.get(request);
  if (!hit) {
    hit = (async () => {
      const token = readCookie(request, SESSION);
      if (!token) return null;
      return env.MH.prepare("SELECT username, google_sub FROM sessions WHERE id_hash = ? AND expires_at > ?")
        .bind(await hashHex(token), new Date().toISOString())
        .first<Session>();
    })();
    sessions.set(request, hit);
  }
  return hit;
}

// Returns the Set-Cookie value.
export async function createSession(env: Env, googleSub: string, username: string | null): Promise<string> {
  const token = randomHex();
  await env.MH.prepare("INSERT INTO sessions (id_hash, username, google_sub, expires_at) VALUES (?, ?, ?, ?)")
    .bind(await hashHex(token), username, googleSub, new Date(Date.now() + MAX_AGE * 1000).toISOString())
    .run();
  return cookie(SESSION, token, MAX_AGE);
}

export async function setSessionUsername(request: Request, env: Env, username: string): Promise<void> {
  await env.MH.prepare("UPDATE sessions SET username = ? WHERE id_hash = ?")
    .bind(username, await hashHex(readCookie(request, SESSION) ?? ""))
    .run();
}

// Returns the Set-Cookie value that clears the cookie.
export async function endSession(request: Request, env: Env): Promise<string> {
  const token = readCookie(request, SESSION);
  if (token) await env.MH.prepare("DELETE FROM sessions WHERE id_hash = ?").bind(await hashHex(token)).run();
  return cookie(SESSION, "", 0);
}
