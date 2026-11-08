import { newId, read, update } from "./store";
import type { Job, JobKind, Lead, Pitch, PitchStatus, RecordSource, Reel, ReelKind } from "./types";

// Converts what n8n sends into stored records, and keeps job bookkeeping in one place.
// n8n payloads use snake_case (that is how the workflows build them); stored records use camelCase.

type Obj = Record<string, unknown>;
const str = (v: unknown) => (v == null ? "" : String(v)).trim();
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : null;
};
const nowIso = () => new Date().toISOString();

// ───────────────────────── Jobs

// A run that has not reported anything for this long is marked failed (n8n crashed, VPS restarted, etc.).
const STALE_AFTER_MS: Record<JobKind, number> = {
  content: 10 * 60 * 1000,
  leads: 25 * 60 * 1000, // reviews scraping + one script per lead can take a while for 60 leads
};

export async function createJob(kind: JobKind, label: string, input: Obj): Promise<Job> {
  const job: Job = {
    id: newId(kind === "leads" ? "lj" : "cj"),
    kind,
    status: "running",
    label,
    input,
    steps: [{ stage: "start", message: "Sent to n8n", at: nowIso() }],
    resultIds: [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  await update("jobs", (jobs) => {
    jobs[job.id] = job;
  });
  return job;
}

export async function addStep(jobId: string, stage: string, message: string): Promise<void> {
  await update("jobs", (jobs) => {
    const j = jobs[jobId];
    if (!j || j.status !== "running") return;
    j.steps.push({ stage, message: message.slice(0, 600), at: nowIso() });
    j.updatedAt = nowIso();
  });
}

export async function finishJob(jobId: string, resultIds: string[], message: string): Promise<void> {
  await update("jobs", (jobs) => {
    const j = jobs[jobId];
    if (!j) return;
    j.status = "done";
    j.resultIds = resultIds;
    j.steps.push({ stage: "done", message, at: nowIso() });
    j.updatedAt = j.finishedAt = nowIso();
    delete j.error;
  });
}

export async function failJob(jobId: string, error: string): Promise<void> {
  await update("jobs", (jobs) => {
    const j = jobs[jobId];
    if (!j || j.status === "done") return;
    j.status = "failed";
    j.error = error.slice(0, 600);
    j.updatedAt = j.finishedAt = nowIso();
  });
}

/** Marks silent runs as failed. Call before showing jobs. Returns the (possibly updated) jobs. */
export async function settleStaleJobs(): Promise<Record<string, Job>> {
  const jobs = await read("jobs");
  const now = Date.now();
  const stale = Object.values(jobs).filter(
    (j) => j.status === "running" && now - Date.parse(j.updatedAt) > STALE_AFTER_MS[j.kind],
  );
  if (!stale.length) return jobs;
  for (const j of stale) {
    await failJob(
      j.id,
      "No word from n8n for a while, so this run was stopped. Open n8n → Executions for the Z Terminal workflow to see where it broke.",
    );
  }
  return read("jobs");
}

export async function runningJob(kind: JobKind): Promise<Job | null> {
  const jobs = await settleStaleJobs();
  return Object.values(jobs).find((j) => j.kind === kind && j.status === "running") ?? null;
}

// ───────────────────────── Reels

export function toReel(p: Obj, source: RecordSource, jobId?: string): Reel {
  const a = (p.analysis || null) as Obj | null;
  const kind: ReelKind = str(p.kind) === "remake" || str(p.pillar) === "Remake" || !!p.source_url ? "remake" : "generate";
  const day = str(p.created_date);
  // Sheet rows only have a date; keep the real time for live runs.
  const createdAt = source === "import" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day}T09:30:00.000Z` : nowIso();
  return {
    id: newId("reel"),
    kind,
    source,
    title: str(p.title) || "Untitled reel",
    pillar: str(p.pillar),
    hook: str(p.hook),
    angle: str(p.angle),
    inspiration: str(p.inspiration),
    virality: str(p.estimated_virality),
    difficulty: str(p.recording_difficulty),
    scriptRaw: str(p.script),
    duration: str(p.duration),
    caption: str(p.caption),
    hashtags: str(p.hashtags),
    firstComment: str(p.first_comment),
    keyword: str(p.manychat_keyword),
    sourceUrl: str(p.source_url) || undefined,
    analysis: a
      ? {
          username: str(a.username),
          views: str(a.views),
          likes: str(a.likes),
          comments: str(a.comments),
          transcript: str(a.transcript),
          hook: str(a.hook),
          topicSummary: str(a.topic_summary),
          keyFacts: str(a.key_facts),
        }
      : undefined,
    hearted: false,
    notes: "",
    jobId,
    createdAt,
  };
}

/** Saves reels, skipping ones already stored (same title on the same day). Returns the ids kept. */
export async function saveReels(reels: Reel[]): Promise<string[]> {
  return update("reels", (all) => {
    const key = (r: Reel) => `${r.title.toLowerCase()}|${r.createdAt.slice(0, 10)}`;
    const seen = new Map(Object.values(all).map((r) => [key(r), r.id]));
    const ids: string[] = [];
    for (const r of reels) {
      const existing = seen.get(key(r));
      if (existing) {
        ids.push(existing);
        continue;
      }
      all[r.id] = r;
      seen.set(key(r), r.id);
      ids.push(r.id);
    }
    return ids;
  });
}

// ───────────────────────── Leads

const PITCH_STATUSES: PitchStatus[] = ["ok", "irrelevant", "no_reviews", "failed", "skipped"];

function toPitch(p: unknown): Pitch {
  const o = (p || {}) as Obj;
  const status = PITCH_STATUSES.includes(o.status as PitchStatus) ? (o.status as PitchStatus) : "skipped";
  const reviews = Array.isArray(o.useful_reviews) ? (o.useful_reviews as Obj[]) : [];
  return {
    status,
    note: str(o.note),
    usefulReviews: reviews
      .map((r) => ({ stars: num(r.stars) ?? 0, text: str(r.text) }))
      .filter((r) => r.text),
    benefits: Array.isArray(o.benefits) ? (o.benefits as unknown[]).map(str).filter(Boolean) : [],
    script: str(o.script),
  };
}

export function toLead(p: Obj, source: RecordSource, batchId?: string): Lead | null {
  const id = str(p.place_id);
  if (!id) return null;
  // Sheet backfill rows store "Google number | site: website number" in one cell.
  let phone = str(p.phone);
  let sitePhone = str(p.site_phone);
  const split = phone.match(/^(.*?)\s*\|\s*site:\s*(.*)$/i);
  if (split) {
    phone = split[1].trim();
    sitePhone = sitePhone || split[2].trim();
  }
  const created = str(p.date);
  return {
    id,
    name: str(p.name) || "Unnamed business",
    category: str(p.category),
    area: str(p.area),
    phone,
    sitePhone,
    phoneMatch: p.phone_match === true,
    rating: num(p.rating),
    reviews: num(p.reviews) ?? 0,
    website: str(p.website),
    city: str(p.city),
    niche: str(p.niche),
    source,
    batchId,
    pitch: toPitch(p.pitch),
    status: "new",
    notes: [],
    history: [],
    createdAt: source === "import" && !Number.isNaN(Date.parse(created)) ? new Date(created).toISOString() : nowIso(),
    updatedAt: nowIso(),
  };
}

const weakPitch = (p: Pitch) => p.status === "skipped" || p.status === "failed" || p.status === "no_reviews";

/** Saves leads. An existing lead keeps its status, notes and history; its data and script are refreshed. */
export async function saveLeads(leads: Lead[]): Promise<string[]> {
  return update("leads", (all) => {
    const ids: string[] = [];
    for (const l of leads) {
      const old = all[l.id];
      if (!old) {
        all[l.id] = l;
      } else {
        all[l.id] = {
          ...old,
          name: l.name || old.name,
          category: l.category || old.category,
          area: l.area || old.area,
          phone: l.phone || old.phone,
          sitePhone: l.sitePhone || old.sitePhone,
          phoneMatch: l.phoneMatch || old.phoneMatch,
          rating: l.rating ?? old.rating,
          reviews: l.reviews || old.reviews,
          website: l.website || old.website,
          city: old.city || l.city,
          niche: old.niche || l.niche,
          batchId: old.batchId || l.batchId,
          // never replace a real script with an empty one (a mirror can arrive twice)
          pitch: weakPitch(l.pitch) && !weakPitch(old.pitch) ? old.pitch : l.pitch,
          updatedAt: nowIso(),
        };
      }
      ids.push(l.id);
    }
    return ids;
  });
}
