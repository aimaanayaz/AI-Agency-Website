"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FiHeart, FiSearch } from "react-icons/fi";
import type { Reel } from "@/lib/terminal/types";
import { RunTimeline } from "../_components/RunTimeline";
import { useJob } from "../_components/useJob";
import { SkeletonRows, api, shortDate, useToast } from "../_components/ui";
import { ReelView } from "./ReelView";

// zaid.agency/terminal/content: one box to run the engine, then the reel list.
// Empty box + button = generate today's reel. A reel link in the box = remake that reel.
// Runs go to the "Z Terminal - Content Engine" workflow in n8n (terminal/docs/content-engine.md).

type Filter = "all" | "hearted" | "remakes";
const REEL_URL = /^https?:\/\/(www\.)?instagram\.com\/(reel|reels|p)\/[A-Za-z0-9_-]+/;

export function ContentEngine({ initialReel, focusRun }: { initialReel?: string; focusRun?: boolean }) {
  const toast = useToast();
  const [reels, setReels] = useState<Reel[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(initialReel ?? null);
  const [url, setUrl] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ reels: Reel[] }>("reels");
      setReels(r.reels);
    } catch (e) {
      toast((e as Error).message, "err");
      setReels([]);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (focusRun) inputRef.current?.focus();
  }, [focusRun]);

  // opening a reel starts you at the top of the page
  useEffect(() => {
    if (selected) window.scrollTo({ top: 0 });
  }, [selected]);

  const { job, running, starting, start, clear } = useJob("content", async (r) => {
    await load();
    if (r.reel) setSelected(r.reel.id);
  });

  const visible = useMemo(() => {
    const needle = q.toLowerCase().trim();
    return (reels ?? [])
      .filter((r) => (filter === "hearted" ? r.hearted : filter === "remakes" ? r.kind === "remake" : true))
      .filter((r) => !needle || `${r.title} ${r.hook} ${r.scriptRaw} ${r.caption}`.toLowerCase().includes(needle));
  }, [reels, filter, q]);

  const current = reels?.find((r) => r.id === selected) ?? null;
  const remake = url.trim().length > 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (remake && !REEL_URL.test(url.trim())) {
      toast("That isn't an Instagram reel link.", "err");
      return;
    }
    start(remake ? { mode: "remake", reelUrl: url.trim() } : { mode: "generate" });
    setUrl("");
  };

  const replace = (r: Reel) => setReels((list) => (list ?? []).map((x) => (x.id === r.id ? r : x)));
  const removed = (id: string) => {
    setReels((list) => (list ?? []).filter((x) => x.id !== id));
    setSelected(null);
  };

  return (
    <main className="zt-page">
      <h1 className="zt-h1 zt-page-title">Content Engine</h1>

      <section className="zt-box" aria-label="Make a reel">
        {job ? (
          <>
            <RunTimeline job={job} />
            {!running && (
              <div className="zt-box-foot">
                {job.status === "done" && job.resultIds[0] && (
                  <button type="button" className="zt-btn zt-btn-sm" onClick={() => setSelected(job.resultIds[0])}>
                    Open reel
                  </button>
                )}
                <button type="button" className="zt-btn zt-btn-sm zt-btn-ghost" onClick={clear}>
                  Done
                </button>
              </div>
            )}
          </>
        ) : (
          <form className="zt-run-form" onSubmit={submit}>
            <label className="zt-sr" htmlFor="zt-reel-url">
              Reel link to remake (leave empty to generate a new reel)
            </label>
            <input
              id="zt-reel-url"
              ref={inputRef}
              className="zt-input"
              type="url"
              inputMode="url"
              placeholder="Reel link to remake (optional)"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <button className={`zt-btn zt-btn-primary ${starting ? "is-loading" : ""}`} disabled={starting}>
              <span>{remake ? "Remake reel" : "Generate reel"}</span>
            </button>
          </form>
        )}
      </section>

      {current ? (
        <ReelView reel={current} onChange={replace} onDelete={removed} onBack={() => setSelected(null)} />
      ) : (
        <section aria-label="Reels">
          <div className="zt-list-tools">
            <div className="zt-search">
              <FiSearch aria-hidden />
              <input className="zt-input" type="search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search reels" />
            </div>
            <div className="zt-filters" role="group" aria-label="Filter reels">
              {(["all", "hearted", "remakes"] as Filter[]).map((f) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {f === "all" ? "All" : f === "hearted" ? "Hearted" : "Remakes"}
                </button>
              ))}
            </div>
          </div>

          {reels === null ? (
            <div className="zt-list">
              <SkeletonRows rows={5} label="Loading reels" />
            </div>
          ) : visible.length === 0 ? (
            <p className="zt-empty-line">{reels.length ? "Nothing matches." : "No reels yet."}</p>
          ) : (
            <ul className="zt-list">
              {visible.map((r) => (
                <li key={r.id}>
                  <button type="button" className="zt-list-row" onClick={() => setSelected(r.id)}>
                    <span className="zt-list-title">{r.title}</span>
                    <span className="zt-list-mark">{r.hearted && <FiHeart className="zt-list-heart" aria-label="Hearted" />}</span>
                    <span className="zt-list-date zt-tnum">{shortDate(r.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
