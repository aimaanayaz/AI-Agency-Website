import type { NextRequest } from "next/server";
import { body, fail, guard, json } from "@/lib/terminal/http";
import { createJob, failJob, runningJob, settleStaleJobs } from "@/lib/terminal/ingest";
import { CITY_POOL, NICHE_POOL } from "@/lib/terminal/modules";
import { WEBHOOKS, callbackIsLocal, callbackUrl, startWorkflow } from "@/lib/terminal/n8n";
import type { JobKind } from "@/lib/terminal/types";

// GET  ?kind=leads|content&limit=20   recent runs, newest first
// POST { kind: "content", mode: "generate" | "remake", reelUrl? }
// POST { kind: "leads", niche, city, count, pitch, filters: { minStars, maxStars, minReviews, website, scrape } }
//      Creates the job, starts the n8n workflow and returns the job. Only one run per kind at a time.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Obj = Record<string, unknown>;
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const clamp = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};
const REEL_URL = /^https?:\/\/(www\.)?instagram\.com\/(reel|reels|p)\/[A-Za-z0-9_-]+/;

export async function GET(req: NextRequest) {
  const locked = await guard(req);
  if (locked) return locked;
  const kind = req.nextUrl.searchParams.get("kind");
  const limit = clamp(req.nextUrl.searchParams.get("limit"), 1, 100, 20);
  const jobs = Object.values(await settleStaleJobs())
    .filter((j) => !kind || j.kind === kind)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
  return json({ jobs });
}

export async function POST(req: NextRequest) {
  const locked = await guard(req);
  if (locked) return locked;
  const b = await body<Obj>(req);
  if (!b) return fail(400, "Body must be JSON.");

  const kind = b.kind as JobKind;
  if (kind !== "leads" && kind !== "content") return fail(400, 'kind must be "leads" or "content".');

  const busy = await runningJob(kind);
  if (busy) return json({ error: "A run is already in progress. It will show here when it finishes.", job: busy }, 409);

  let label: string;
  let payload: Obj;
  let path: string;

  if (kind === "content") {
    const mode = b.mode === "remake" ? "remake" : "generate";
    const reelUrl = String(b.reelUrl ?? "").trim();
    if (mode === "remake" && !REEL_URL.test(reelUrl)) {
      return fail(400, "Paste a public Instagram reel link, like https://www.instagram.com/reel/ABC123/");
    }
    label = mode === "remake" ? `Remake · ${reelUrl.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)}` : "Generate · today's reel";
    payload = { mode, reel_url: mode === "remake" ? reelUrl : "" };
    path = WEBHOOKS.content;
  } else {
    const niche = String(b.niche ?? "").trim().slice(0, 80) || pick(NICHE_POOL);
    const city = String(b.city ?? "").trim().slice(0, 80) || pick(CITY_POOL);
    const count = Math.round(clamp(b.count, 1, 60, 20));
    const f = (b.filters || {}) as Obj;
    const website = ["yes", "no", "any"].includes(String(f.website)) ? String(f.website) : "any";
    const filters = {
      minStars: clamp(f.minStars, 0, 5, 0),
      maxStars: clamp(f.maxStars, 0, 5, 5),
      minReviews: Math.round(clamp(f.minReviews, 0, 100000, 0)),
      website,
      scrape: f.scrape === false ? "off" : "on",
    };
    const nicheTitle = niche[0].toUpperCase() + niche.slice(1);
    label = `${nicheTitle} in ${city} · ${count} lead${count === 1 ? "" : "s"}`;
    payload = { niche, city, count, pitch: b.pitch !== false, filters };
    path = WEBHOOKS.leads;
  }

  const job = await createJob(kind, label, payload);
  const cb = callbackUrl(req);
  try {
    await startWorkflow(path, { ...payload, job_id: job.id, callback_url: cb });
  } catch (e) {
    await failJob(job.id, (e as Error).message);
    return json({ error: (e as Error).message, job: { ...job, status: "failed", error: (e as Error).message } }, 502);
  }

  const warning = callbackIsLocal(cb)
    ? "You are running the site on your laptop. n8n on the VPS cannot reach it, so this run's results will not appear here. Test on zaid.agency/terminal."
    : undefined;
  return json({ job, warning }, 201);
}
