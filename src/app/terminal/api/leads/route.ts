import type { NextRequest } from "next/server";
import { guard, json } from "@/lib/terminal/http";
import { LEAD_STATUSES, statusInfo } from "@/lib/terminal/modules";
import { read } from "@/lib/terminal/store";
import type { Lead } from "@/lib/terminal/types";
import { istDay, sortLeads, summarizeLead } from "@/lib/terminal/views";

// GET ?status=<key>|open|closed|due  &batch=<job id>  &q=text
// → { leads: LeadSummary[], counts: { <status>: n, all, due }, batches: [{ id, label, count, createdAt }] }
// Counts ignore the status filter (so the chips always show totals for the current batch/search).

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const locked = await guard(req);
  if (locked) return locked;
  const sp = req.nextUrl.searchParams;
  const status = sp.get("status") || "";
  const batch = sp.get("batch") || "";
  const q = (sp.get("q") || "").toLowerCase().trim();
  const today = istDay();

  const [leadsMap, jobs] = await Promise.all([read("leads"), read("jobs")]);
  const all = Object.values(leadsMap);

  const isDue = (l: Lead) => !!l.followUp && l.followUp <= today && !statusInfo(l.status).closed;
  const scoped = all
    .filter((l) => !batch || l.batchId === batch)
    .filter(
      (l) =>
        !q ||
        `${l.name} ${l.phone} ${l.sitePhone} ${l.city} ${l.niche} ${l.category} ${l.area}`.toLowerCase().includes(q),
    );

  const counts: Record<string, number> = { all: scoped.length, due: scoped.filter(isDue).length };
  for (const s of LEAD_STATUSES) counts[s.key] = 0;
  for (const l of scoped) counts[l.status] = (counts[l.status] || 0) + 1;

  const leads = scoped.filter((l) => {
    if (!status) return true;
    if (status === "open") return !statusInfo(l.status).closed;
    if (status === "closed") return statusInfo(l.status).closed;
    if (status === "due") return isDue(l);
    return l.status === status;
  });

  // Batches = the runs that produced leads, newest first, with how many leads each holds now.
  const perBatch = new Map<string, number>();
  for (const l of all) if (l.batchId) perBatch.set(l.batchId, (perBatch.get(l.batchId) || 0) + 1);
  const batches = Array.from(perBatch.entries())
    .map(([id, count]) => ({ id, count, label: jobs[id]?.label || "Earlier run", createdAt: jobs[id]?.createdAt || "" }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return json({ leads: sortLeads(leads).map(summarizeLead), counts, batches });
}
