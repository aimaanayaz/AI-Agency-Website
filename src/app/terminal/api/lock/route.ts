import { cookieHeader } from "@/lib/terminal/auth";
import { json } from "@/lib/terminal/http";

// POST → forgets this device (clears the cookie). The PIN is asked again on the next visit.

export const dynamic = "force-dynamic";

export async function POST() {
  return json({ ok: true }, 200, { "Set-Cookie": cookieHeader("", 0) });
}
