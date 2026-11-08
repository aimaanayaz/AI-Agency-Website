import type { NextRequest } from "next/server";
import { body, fail, guard, json } from "@/lib/terminal/http";
import { LEAD_STATUSES } from "@/lib/terminal/modules";
import { newId, read, update } from "@/lib/terminal/store";
import type { LeadStatus } from "@/lib/terminal/types";

// GET → the full lead (script, reviews, notes, history)
// PATCH { status?, followUp?: "YYYY-MM-DD" | "", note?: string, deleteNoteId?: string } → updated lead

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: { id: string } };
const KEYS = LEAD_STATUSES.map((s) => s.key) as string[];

export async function GET(req: NextRequest, { params }: Ctx) {
  const locked = await guard(req);
  if (locked) return locked;
  const lead = (await read("leads"))[decodeURIComponent(params.id)];
  return lead ? json({ lead }) : fail(404, "No such lead.");
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const locked = await guard(req);
  if (locked) return locked;
  const b = await body<{ status?: string; followUp?: string; note?: string; deleteNoteId?: string }>(req);
  if (!b) return fail(400, "Body must be JSON.");
  if (b.status !== undefined && !KEYS.includes(b.status)) return fail(400, "Unknown status.");
  if (b.followUp !== undefined && b.followUp !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(b.followUp)) {
    return fail(400, "Follow-up must be a date.");
  }

  const now = new Date().toISOString();
  const lead = await update("leads", (leads) => {
    const l = leads[decodeURIComponent(params.id)];
    if (!l) return null;
    if (b.status && b.status !== l.status) {
      l.status = b.status as LeadStatus;
      l.statusChangedAt = now;
      l.history.push({ status: l.status, at: now });
    }
    if (b.followUp !== undefined) l.followUp = b.followUp || undefined;
    const note = (b.note || "").trim();
    if (note) l.notes.unshift({ id: newId("note"), body: note.slice(0, 4000), at: now });
    if (b.deleteNoteId) l.notes = l.notes.filter((n) => n.id !== b.deleteNoteId);
    l.updatedAt = now;
    return l;
  });
  return lead ? json({ lead }) : fail(404, "No such lead.");
}
