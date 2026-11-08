import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { dataDir } from "./store";

// The terminal is private. Two separate locks:
//
// 1. PEOPLE: the PIN in the TERMINAL_PIN environment variable. The right PIN sets a cookie signed with a
//    random server secret (kept in the data folder), so each device asks once. Changing TERMINAL_PIN
//    signs every device out. Wrong PINs are rate limited per IP.
// 2. n8n: callbacks to /terminal/api/hook must carry the x-terminal-secret header equal to
//    TERMINAL_HOOK_SECRET. The site sends the same header when it starts a workflow.
//
// Without TERMINAL_PIN nothing opens. Without TERMINAL_HOOK_SECRET no automation can start or report back.

export const COOKIE = "zt_pass";
const COOKIE_MAX_AGE = 400 * 24 * 3600; // browsers cap cookies at 400 days; every visit renews it

let secretPromise: Promise<string> | null = null;
function serverSecret(): Promise<string> {
  if (!secretPromise) {
    secretPromise = (async () => {
      const file = path.join(await dataDir(), "secret.key");
      try {
        const s = (await readFile(file, "utf8")).trim();
        if (s.length >= 32) return s;
      } catch {
        // no secret yet
      }
      const s = randomBytes(32).toString("hex");
      await writeFile(file, s, { mode: 0o600 });
      return s;
    })().catch((e) => {
      secretPromise = null;
      throw e;
    });
  }
  return secretPromise;
}

export const sameText = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

async function sessionToken(): Promise<string | null> {
  const pin = process.env.TERMINAL_PIN;
  if (!pin) return null;
  return createHmac("sha256", await serverSecret()).update("z-terminal:" + pin).digest("base64url");
}

async function tokenOk(got: string | undefined): Promise<boolean> {
  if (!got) return false;
  const want = await sessionToken().catch(() => null);
  return !!want && sameText(got, want);
}

/** For API routes. Mutating requests must also send `x-zt: 1` (a page on another site cannot add it). */
export async function isUnlocked(req: NextRequest): Promise<boolean> {
  if (req.method !== "GET" && req.headers.get("x-zt") !== "1") return false;
  return tokenOk(req.cookies.get(COOKIE)?.value);
}

/** For server components (pages). */
export async function isUnlockedPage(): Promise<boolean> {
  return tokenOk(cookies().get(COOKIE)?.value);
}

export function pinConfigured(): boolean {
  return !!process.env.TERMINAL_PIN;
}

// ───────────────────────── Unlock with rate limiting

const attempts = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_TRIES = 8;

export function clientIp(req: NextRequest): string {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.ip || "unknown";
}

export type UnlockResult = { ok: true; cookie: string } | { ok: false; status: number; error: string };

export async function tryUnlock(req: NextRequest, pin: string): Promise<UnlockResult> {
  const real = process.env.TERMINAL_PIN;
  if (!real) return { ok: false, status: 503, error: "TERMINAL_PIN is not set on the server yet." };

  const ip = clientIp(req);
  const now = Date.now();
  const a = attempts.get(ip);
  if (a && now - a.first < WINDOW_MS && a.count >= MAX_TRIES) {
    return { ok: false, status: 429, error: "Too many wrong PINs. Wait 15 minutes and try again." };
  }
  if (!sameText(pin, real)) {
    if (!a || now - a.first >= WINDOW_MS) attempts.set(ip, { count: 1, first: now });
    else a.count++;
    return { ok: false, status: 401, error: "Wrong PIN." };
  }
  attempts.delete(ip);
  const token = await sessionToken();
  return { ok: true, cookie: cookieHeader(token!, COOKIE_MAX_AGE) };
}

export function cookieHeader(value: string, maxAge: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=${value}; Path=/terminal; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

/** True when the request carries the n8n shared secret. */
export function hookAuthorized(req: NextRequest): boolean {
  const want = process.env.TERMINAL_HOOK_SECRET;
  const got = req.headers.get("x-terminal-secret") || "";
  return !!want && sameText(got, want);
}
