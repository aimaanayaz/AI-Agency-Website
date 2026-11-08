import type { NextRequest } from "next/server";
import { isUnlocked } from "./auth";

// Small helpers shared by every /terminal/api route.

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });

export const fail = (status: number, error: string) => json({ error }, status);

/** Returns a 401 response when the request is not from an unlocked device, else null. */
export async function guard(req: NextRequest): Promise<Response | null> {
  return (await isUnlocked(req)) ? null : fail(401, "Locked. Enter the terminal PIN again.");
}

export async function body<T = Record<string, unknown>>(req: NextRequest): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}
