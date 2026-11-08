// Shared shapes for Z Terminal. Used by the API routes (server) and the pages (browser),
// so keep this file free of Node-only imports.

// ───────────────────────── Jobs (one run of an automation)

export type JobKind = "leads" | "content";
export type JobStatus = "running" | "done" | "failed";

export interface JobStep {
  stage: string; // machine key, e.g. "search", "reviews", "script"
  message: string; // what the user sees under the step
  at: string; // ISO time the step was reported
}

export interface Job {
  id: string;
  kind: JobKind;
  status: JobStatus;
  label: string; // human summary, e.g. "Wedding photographers in London · 10 leads"
  input: Record<string, unknown>; // exactly what was sent to n8n (minus secrets)
  steps: JobStep[];
  error?: string;
  resultIds: string[]; // lead ids (place ids) or the one reel id
  createdAt: string;
  updatedAt: string;
  finishedAt?: string;
}

// ───────────────────────── Content Engine

export type ReelKind = "generate" | "remake";
// Where the reel came from: started here, from the Telegram bot, the 9:30 auto run, or the sheet backfill.
export type RecordSource = "terminal" | "telegram" | "auto" | "import";

export interface ReelAnalysis {
  username: string;
  views: string;
  likes: string;
  comments: string;
  transcript: string;
  hook: string;
  topicSummary: string;
  keyFacts: string;
}

export interface Reel {
  id: string;
  kind: ReelKind;
  source: RecordSource;
  title: string;
  pillar: string;
  hook: string;
  angle: string;
  inspiration: string;
  virality: string; // "Low" | "Medium" | "High" (free text from the model)
  difficulty: string; // "Easy" | "Medium"
  scriptRaw: string; // the model's full plain-text output; parsed for display by lib/terminal/script.ts
  duration: string;
  caption: string;
  hashtags: string;
  firstComment: string;
  keyword: string;
  sourceUrl?: string; // remakes only
  analysis?: ReelAnalysis; // remakes only
  hearted: boolean;
  notes: string;
  jobId?: string;
  createdAt: string;
}

// ───────────────────────── Leads Engine

export type PitchStatus =
  | "ok" // script written
  | "irrelevant" // reviews had nothing our product fixes; model said so honestly
  | "no_reviews" // no 2-4 star reviews to work from
  | "failed" // model call or parse failed
  | "skipped"; // scripts were switched off for this run, or the lead came from a backfill

export interface Pitch {
  status: PitchStatus;
  note: string;
  usefulReviews: { stars: number; text: string }[];
  benefits: string[];
  script: string;
}

export type LeadStatus =
  | "new"
  | "called"
  | "no_answer"
  | "callback"
  | "interested"
  | "meeting"
  | "not_interested"
  | "wrong_number";

export interface LeadNote {
  id: string;
  body: string;
  at: string;
}

export interface Lead {
  id: string; // = Google place id, so the same business is never stored twice
  name: string;
  category: string;
  area: string;
  phone: string;
  sitePhone: string; // number found on their own website, if any
  phoneMatch: boolean; // true when the website number matches Google's
  rating: number | null;
  reviews: number;
  website: string;
  city: string;
  niche: string;
  source: RecordSource;
  batchId?: string; // the job that found it
  pitch: Pitch;
  status: LeadStatus;
  statusChangedAt?: string;
  followUp?: string; // YYYY-MM-DD
  notes: LeadNote[];
  history: { status: LeadStatus; at: string }[];
  createdAt: string;
  updatedAt: string;
}

// The list endpoint sends this lighter shape; the drawer fetches the full Lead.
export type LeadSummary = Pick<
  Lead,
  | "id"
  | "name"
  | "category"
  | "phone"
  | "rating"
  | "reviews"
  | "city"
  | "niche"
  | "status"
  | "statusChangedAt"
  | "followUp"
  | "batchId"
  | "createdAt"
> & { hasScript: boolean; noteCount: number };
