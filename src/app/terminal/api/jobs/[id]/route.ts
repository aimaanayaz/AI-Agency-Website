import type { NextRequest } from "next/server";
import { fail, guard, json } from "@/lib/terminal/http";
import { settleStaleJobs } from "@/lib/terminal/ingest";
import { read } from "@/lib/terminal/store";
import { sortLeads, summarizeLead } from "@/lib/terminal/views";

// GET → { job, reel? , leads? }. The pages poll this every few seconds while a run is going.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const locked = await guard(req);
  if (locked) return locked;
  const job = (await settleStaleJobs())[params.id];
  if (!job) return fail(404, "No such run.");
  if (job.status !== "done") return json({ job });

  if (job.kind === "content") {
    const reels = await read("reels");
    return json({ job, reel: job.resultIds.map((id) => reels[id]).find(Boolean) ?? null });
  }
  const leads = await read("leads");
  return json({
    job,
    leads: sortLeads(job.resultIds.map((id) => leads[id]).filter(Boolean).map(summarizeLead)),
  });
}
