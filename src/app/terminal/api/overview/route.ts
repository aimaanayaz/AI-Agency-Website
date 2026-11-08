import type { NextRequest } from "next/server";
import { guard, json } from "@/lib/terminal/http";
import { settleStaleJobs } from "@/lib/terminal/ingest";
import { statusInfo } from "@/lib/terminal/modules";
import { systemsStatus } from "@/lib/terminal/n8n";
import { read } from "@/lib/terminal/store";
import { istDay, summarizeLead } from "@/lib/terminal/views";

// GET → everything the hub shows: per-module numbers, recent runs, runs in progress, background systems.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const locked = await guard(req);
  if (locked) return locked;

  const [jobsMap, reelsMap, leadsMap, systems] = await Promise.all([
    settleStaleJobs(),
    read("reels"),
    read("leads"),
    systemsStatus(),
  ]);
  const jobs = Object.values(jobsMap).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const reels = Object.values(reelsMap);
  const leads = Object.values(leadsMap);
  const today = istDay();
  const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;

  const lastOf = (kind: string) => jobs.find((j) => j.kind === kind) ?? null;

  // "Call next" on the hub: due follow-ups (oldest first), then call-backs, then new leads (ones with a script first).
  const open = leads.filter((l) => !statusInfo(l.status).closed);
  const due = open.filter((l) => l.followUp && l.followUp <= today).sort((a, b) => a.followUp!.localeCompare(b.followUp!));
  const callback = open.filter((l) => l.status === "callback" && !due.includes(l));
  const fresh = open
    .filter((l) => l.status === "new" && !due.includes(l))
    .sort((a, b) => Number(b.pitch.status === "ok") - Number(a.pitch.status === "ok") || b.createdAt.localeCompare(a.createdAt));
  const next = [...due, ...callback, ...fresh].slice(0, 4).map((l) => ({
    ...summarizeLead(l),
    reason: due.includes(l) ? "due" : l.status === "callback" ? "callback" : "new",
  }));

  return json({
    content: {
      total: reels.length,
      hearted: reels.filter((r) => r.hearted).length,
      thisWeek: reels.filter((r) => Date.parse(r.createdAt) >= weekAgo).length,
      latest: reels.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null,
      earlier: reels.slice(1, 4).map((r) => ({ id: r.id, title: r.title, createdAt: r.createdAt, hearted: r.hearted })),
      lastRun: lastOf("content"),
    },
    leads: {
      total: leads.length,
      fresh: leads.filter((l) => l.status === "new").length,
      workedToday: leads.filter((l) => l.statusChangedAt && istDay(l.statusChangedAt) === today).length,
      interested: leads.filter((l) => l.status === "interested" || l.status === "meeting").length,
      due: leads.filter((l) => l.followUp && l.followUp <= today && !statusInfo(l.status).closed).length,
      lastRun: lastOf("leads"),
      next,
    },
    running: jobs.filter((j) => j.status === "running"),
    recent: jobs.slice(0, 12),
    systems,
  });
}
