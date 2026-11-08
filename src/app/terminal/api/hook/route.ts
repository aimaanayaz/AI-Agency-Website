import type { NextRequest } from "next/server";
import { hookAuthorized } from "@/lib/terminal/auth";
import { body, fail, json } from "@/lib/terminal/http";
import {
  addStep,
  createJob,
  failJob,
  finishJob,
  saveLeads,
  saveReels,
  toLead,
  toReel,
} from "@/lib/terminal/ingest";
import { read } from "@/lib/terminal/store";
import type { Job, JobKind, Lead, RecordSource } from "@/lib/terminal/types";

// The only door n8n uses. Every request must carry  x-terminal-secret: <TERMINAL_HOOK_SECRET>.
//
// Message types (all JSON, POST):
//
//   { type: "progress", job_id, stage, message }
//       A step finished inside a run started from the terminal. Shown live in the run timeline.
//
//   { type: "failed", job_id, message }
//       The run cannot continue (e.g. Apify could not scrape the reel). Shown as the run's error.
//
//   { type: "done", kind: "content", job_id, reel: {...} }
//   { type: "done", kind: "leads",   job_id, niche, city, leads: [...] }
//       The run finished. Records are saved and linked to the job.
//
//   { type: "mirror", kind: "content", source: "telegram" | "auto", reel: {...} }
//   { type: "mirror", kind: "leads",   source: "telegram", niche, city, leads: [...] }
//       Sent by the Telegram workflows after they deliver, so the terminal's database has everything.
//
//   { type: "import", kind: "content", reels: [...] }  |  { type: "import", kind: "leads", leads: [...] }
//       Sent once by the "Z Terminal — Backfill" workflow to load the history from Google Sheets.
//
// Field names inside reel / leads are documented in terminal/docs/n8n-contract.md.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Obj = Record<string, unknown>;
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);
const s = (v: unknown) => (v == null ? "" : String(v)).trim();
const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const union = (a: string[], b: string[]) => Array.from(new Set([...a, ...b]));

/** The job already created for this n8n execution, or a new one. */
async function jobForRef(ref: string, kind: JobKind, label: string, source: RecordSource, extra: Obj = {}): Promise<Job> {
  if (ref) {
    const existing = Object.values(await read("jobs")).find((j) => j.input.ref === ref);
    if (existing) return existing;
  }
  return createJob(kind, label, { source, ref, ...extra });
}

export async function POST(req: NextRequest) {
  if (!hookAuthorized(req)) return fail(401, "Bad or missing x-terminal-secret.");
  const b = await body<Obj>(req);
  if (!b) return fail(400, "Body must be JSON.");

  const type = s(b.type);
  const kind = s(b.kind);
  const jobId = s(b.job_id);

  try {
    switch (type) {
      case "progress": {
        if (!jobId) return fail(400, "job_id is required.");
        await addStep(jobId, s(b.stage) || "step", s(b.message));
        return json({ ok: true });
      }

      case "failed": {
        if (!jobId) return fail(400, "job_id is required.");
        await failJob(jobId, s(b.message) || "The workflow stopped.");
        return json({ ok: true });
      }

      case "done": {
        if (!jobId) return fail(400, "job_id is required.");
        const job = (await read("jobs"))[jobId];
        if (!job) return fail(404, "Unknown job_id.");

        if (kind === "content") {
          const reel = toReel((b.reel || {}) as Obj, "terminal", jobId);
          const ids = await saveReels([reel]);
          await finishJob(jobId, ids, `Ready: ${reel.title}`);
          return json({ ok: true, ids });
        }
        if (kind === "leads") {
          const leads = arr(b.leads)
            .map((l) => toLead(l, "terminal", jobId))
            .filter((l): l is Lead => !!l);
          const ids = await saveLeads(leads);
          const scripts = leads.filter((l) => l.pitch.status === "ok").length;
          await finishJob(
            jobId,
            ids,
            leads.length
              ? `${leads.length} new lead${leads.length === 1 ? "" : "s"}, ${scripts} with a cold-call script`
              : s(b.message) || "No new leads matched. Try another niche or city, or relax the filters.",
          );
          return json({ ok: true, ids });
        }
        return fail(400, 'kind must be "content" or "leads".');
      }

      case "mirror":
      case "import": {
        const source: RecordSource =
          type === "import" ? "import" : s(b.source) === "auto" ? "auto" : "telegram";
        const via = source === "import" ? "Imported from Google Sheets" : source === "auto" ? "Auto 9:30 AM" : "Telegram";
        // `ref` (the n8n execution id) groups repeated reports of the same run into one job:
        // the Telegram leads workflow can report twice, and the backfill sends leads in chunks.
        const ref = s(b.ref);

        if (kind === "content") {
          const raw = type === "import" ? arr(b.reels) : [((b.reel || {}) as Obj)];
          const reels = raw.filter((r) => s(r.title)).map((r) => toReel(r, source));
          if (!reels.length) return json({ ok: true, ids: [] });
          const label = reels.length === 1 ? `${via} · ${reels[0].title}` : `${via} · ${reels.length} reels`;
          const job = await jobForRef(ref, "content", label, source);
          reels.forEach((r) => (r.jobId = job.id));
          const ids = await saveReels(reels);
          await finishJob(job.id, union(job.resultIds, ids), label);
          return json({ ok: true, ids });
        }
        if (kind === "leads") {
          const raw = arr(b.leads);
          if (!raw.length) return json({ ok: true, ids: [] });
          const where = s(b.niche) && s(b.city) ? `${cap(s(b.niche))} in ${s(b.city)}` : "earlier leads";
          const job = await jobForRef(ref, "leads", `${via} · ${where}`, source, { niche: s(b.niche), city: s(b.city) });
          const leads = raw.map((l) => toLead(l, source, job.id)).filter((l): l is Lead => !!l);
          const ids = union(job.resultIds, await saveLeads(leads));
          await finishJob(job.id, ids, `${via}: ${ids.length} leads`);
          return json({ ok: true, ids });
        }
        return fail(400, 'kind must be "content" or "leads".');
      }

      default:
        return fail(400, `Unknown type "${type}".`);
    }
  } catch (e) {
    console.error("[terminal hook]", e);
    return fail(500, (e as Error).message);
  }
}
