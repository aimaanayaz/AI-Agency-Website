"use client";

import { FiAlertTriangle, FiCheck } from "react-icons/fi";
import type { Job } from "@/lib/terminal/types";
import { clock, elapsed, useTick } from "./ui";

// The live view of one run. Each n8n callback ("progress" with a stage) ticks one step.
// The plan says which steps to expect, so the not-yet-done steps can be shown greyed out.
// To change the steps of a module: edit PLANS here AND the matching callback nodes in its n8n workflow.

type PlanStep = { stage: string; label: string; optional?: boolean };

const PLANS: Record<string, PlanStep[]> = {
  generate: [
    { stage: "start", label: "Sent to n8n" },
    { stage: "scrape", label: "Refreshing today's intel", optional: true },
    { stage: "intel", label: "Reading competitor reels and AI news" },
    { stage: "idea", label: "Picking today's idea" },
    { stage: "script", label: "Writing the script" },
    { stage: "done", label: "Caption package, saved" },
  ],
  remake: [
    { stage: "start", label: "Sent to n8n" },
    { stage: "scraped", label: "Scraping the reel" },
    { stage: "analyzed", label: "Watching the video" },
    { stage: "script", label: "Rewriting it in your voice" },
    { stage: "done", label: "Caption package, saved" },
  ],
  leads: [
    { stage: "start", label: "Sent to n8n" },
    { stage: "search", label: "Searching Google Maps and checking phone numbers" },
    { stage: "reviews", label: "Reading their Google reviews", optional: true },
    { stage: "scripts", label: "Writing cold-call scripts", optional: true },
    { stage: "done", label: "Saving the leads" },
  ],
};

export function planFor(job: Job): PlanStep[] {
  if (job.kind === "leads") {
    const pitch = job.input.pitch !== false;
    // reviews + scripts only happen when "Write cold-call scripts" was on
    return PLANS.leads.map((s) => (s.stage === "reviews" || s.stage === "scripts" ? { ...s, optional: !pitch } : s));
  }
  return job.input.mode === "remake" ? PLANS.remake : PLANS.generate;
}

export function RunTimeline({ job }: { job: Job }) {
  const running = job.status === "running";
  useTick(1000, running);
  const plan = planFor(job);
  const reported = new Map(job.steps.map((s) => [s.stage, s]));
  // Show every reported step, plus the expected steps that have not happened yet (skipping optional ones).
  const visible = plan.filter((p) => reported.has(p.stage) || !p.optional);
  const firstPending = visible.findIndex((p) => !reported.has(p.stage));

  return (
    <div className="zt-run" aria-live="polite">
      <div className="zt-run-head">
        <span className={`zt-dot ${running ? "is-live" : job.status === "done" ? "is-ok" : "is-err"}`} aria-hidden />
        <span className="zt-run-label">{job.label}</span>
        <span className="zt-mono zt-faint zt-run-time">{elapsed(job.createdAt, job.finishedAt)}</span>
      </div>
      <ol className="zt-steps">
        {visible.map((p, i) => {
          const step = reported.get(p.stage);
          const state = step ? "done" : running && i === firstPending ? "current" : "pending";
          return (
            <li key={p.stage} className={`zt-step is-${state}`}>
              <span className="zt-step-icon" aria-hidden>
                {state === "done" ? <FiCheck /> : state === "current" ? <span className="zt-spin" /> : null}
              </span>
              <div className="zt-step-body">
                <div className="zt-step-label">
                  {p.label}
                  {step && <span className="zt-mono zt-faint zt-step-time">{clock(step.at)}</span>}
                </div>
                {step && step.message && step.stage !== "start" && <div className="zt-step-msg">{step.message}</div>}
              </div>
            </li>
          );
        })}
      </ol>
      {job.status === "failed" && (
        <div className="zt-alert is-err" role="alert">
          <FiAlertTriangle aria-hidden />
          <span>{job.error || "The run stopped."}</span>
        </div>
      )}
    </div>
  );
}
