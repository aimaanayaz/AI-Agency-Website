import type { NextRequest } from "next/server";
import { body, fail, guard, json } from "@/lib/terminal/http";
import { update } from "@/lib/terminal/store";

// PATCH { hearted?: boolean, notes?: string } → updated reel
// DELETE → removes the reel from the terminal (the Google Sheet copy is untouched)

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: { id: string } };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const locked = await guard(req);
  if (locked) return locked;
  const b = await body<{ hearted?: unknown; notes?: unknown }>(req);
  if (!b) return fail(400, "Body must be JSON.");
  const reel = await update("reels", (reels) => {
    const r = reels[params.id];
    if (!r) return null;
    if (typeof b.hearted === "boolean") r.hearted = b.hearted;
    if (typeof b.notes === "string") r.notes = b.notes.slice(0, 4000);
    return r;
  });
  return reel ? json({ reel }) : fail(404, "No such reel.");
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const locked = await guard(req);
  if (locked) return locked;
  const gone = await update("reels", (reels) => {
    if (!reels[params.id]) return false;
    delete reels[params.id];
    return true;
  });
  return gone ? json({ ok: true }) : fail(404, "No such reel.");
}
