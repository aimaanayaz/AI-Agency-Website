"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Job, JobKind, LeadSummary, Reel } from "@/lib/terminal/types";
import { ApiError, api, useToast } from "./ui";

// Starts a run, polls it every 2.5 s, and picks a run back up if you reload the page mid-way.

export type JobResult = { job: Job; reel?: Reel | null; leads?: LeadSummary[] };

export function useJob(kind: JobKind, onFinished: (r: JobResult) => void) {
  const [job, setJob] = useState<Job | null>(null);
  const [starting, setStarting] = useState(false);
  const toast = useToast();
  const finished = useRef(onFinished);
  finished.current = onFinished;

  // Resume a run that is still going (e.g. after a reload or from another device).
  useEffect(() => {
    api<{ jobs: Job[] }>(`jobs?kind=${kind}&limit=1`)
      .then(({ jobs }) => {
        if (jobs[0]?.status === "running") setJob(jobs[0]);
      })
      .catch(() => {});
  }, [kind]);

  const running = job?.status === "running";
  const jobId = job?.id;

  useEffect(() => {
    if (!running || !jobId) return;
    let stop = false;
    const tick = async () => {
      try {
        const r = await api<JobResult>(`jobs/${jobId}`);
        if (stop) return;
        setJob(r.job);
        if (r.job.status === "done") finished.current(r);
        if (r.job.status === "failed") toast("The run stopped. Details are in the timeline.", "err");
      } catch {
        // network blip: try again next tick
      }
    };
    const t = setInterval(tick, 2500);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [running, jobId, toast]);

  const start = useCallback(
    async (payload: Record<string, unknown>) => {
      setStarting(true);
      try {
        const r = await api<{ job: Job; warning?: string }>("jobs", { method: "POST", json: { kind, ...payload } });
        setJob(r.job);
        if (r.warning) toast(r.warning, "err");
      } catch (e) {
        const err = e as ApiError;
        if (err.data?.job) setJob(err.data.job as Job); // 409 = already running; 502 = n8n refused
        toast(err.message, "err");
      } finally {
        setStarting(false);
      }
    },
    [kind, toast],
  );

  return { job, running, starting, start, clear: () => setJob(null) };
}
