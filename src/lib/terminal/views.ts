import { statusInfo } from "./modules";
import type { Lead, LeadSummary } from "./types";

// Read-side helpers shared by the leads, jobs and overview routes.

export function summarizeLead(l: Lead): LeadSummary {
  return {
    id: l.id,
    name: l.name,
    category: l.category,
    phone: l.phone,
    rating: l.rating,
    reviews: l.reviews,
    city: l.city,
    niche: l.niche,
    status: l.status,
    statusChangedAt: l.statusChangedAt,
    followUp: l.followUp,
    batchId: l.batchId,
    createdAt: l.createdAt,
    hasScript: l.pitch.status === "ok" && !!l.pitch.script,
    noteCount: l.notes.length,
  };
}

/** Open leads first (newest first), closed ones (meeting / not interested / wrong number) at the bottom. */
export function sortLeads<T extends { status: string; createdAt: string }>(leads: T[]): T[] {
  return [...leads].sort((a, b) => {
    const ca = statusInfo(a.status).closed ? 1 : 0;
    const cb = statusInfo(b.status).closed ? 1 : 0;
    if (ca !== cb) return ca - cb;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

/** YYYY-MM-DD in India time, which is what "today" means for follow-ups and the hub stats. */
export function istDay(d: Date | string = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(d));
}
