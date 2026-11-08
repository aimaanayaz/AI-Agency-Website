import type { NextRequest } from "next/server";
import { tryUnlock } from "@/lib/terminal/auth";
import { body, fail, json } from "@/lib/terminal/http";

// POST { pin } → sets the zt_pass cookie when the PIN matches TERMINAL_PIN.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (req.headers.get("x-zt") !== "1") return fail(400, "Bad request.");
  const b = await body<{ pin?: string }>(req);
  const pin = String(b?.pin ?? "").slice(0, 64);
  if (!pin) return fail(400, "Enter the PIN.");
  const r = await tryUnlock(req, pin);
  if (!r.ok) return fail(r.status, r.error);
  return json({ ok: true }, 200, { "Set-Cookie": r.cookie });
}
