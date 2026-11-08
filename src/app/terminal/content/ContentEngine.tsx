"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FiHeart, FiRefreshCw, FiSearch, FiZap } from "react-icons/fi";
import type { Reel } from "@/lib/terminal/types";
import { RunTimeline } from "../_components/RunTimeline";
import { useJob } from "../_components/useJob";
import { SkeletonRows, api, shortDate, useToast } from "../_components/ui";
import { ReelView } from "./ReelView";

// zaid.agency/terminal/content — run the Content Engine and browse every reel it has written.
// The run goes to the "Z Terminal — Content Engine" workflow in n8n (terminal/docs/content-engine.md).

type Filter = "all" | "hearted" | "remakes";
const REEL_URL = /^https?:\/\/(www\.)?instagram\.com\/(reel|reels|p)\/[A-Za-z0-9_-]+/;

export function ContentEngine({ initialReel, focusRun }: { initialReel?: string; focusRun?: boolean }) {
  const toast = useToast();
  const [reels, setReels] = useState<Reel[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(initialReel ?? null);
  const [mode, setMode] = useState<"generate" | "remake">("generate");
  const [url, setUrl] = useState("");
  const runRef = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ reels: Reel[] }>("reels");
      setReels(r.reels);
      return r.reels;
    } catch (e) {
      toast((e as Error).message, "err");
      setReels([]);
      return [];
    }
  }, [toast]);

  useEffect(() => {
    load().then((list) => {
      // On wide screens open the newest reel straight away
      if (!initialReel && list[0] && window.matchMedia("(min-width: 960px)").matches) setSelected(list[0].id);
    });
  }, [load, initialReel]);

  useEffect(() => {
    if (focusRun) runRef.current?.scrollIntoView({ block: "start" });
  }, [focusRun]);

  // On phones the list and the reel share one column: bring the opened reel (or the list again) into view.
  const libraryRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current && !initialReel) {
      firstRender.current = false;
      return;
    }
    firstRender.current = false;
    if (!window.matchMedia("(min-width: 960px)").matches) libraryRef.current?.scrollIntoView({ block: "start" });
  }, [selected, initialReel]);

  const { job, running, starting, start, clear } = useJob("content", async (r) => {
    await load();
    if (r.reel) {
      setSelected(r.reel.id);
      toast("Your reel is ready");
    }
  });

  const visible = useMemo(() => {
    const needle = q.toLowerCase().trim();
    return (reels ?? [])
      .filter((r) => (filter === "hearted" ? r.hearted : filter === "remakes" ? r.kind === "remake" : true))
      .filter((r) => !needle || `${r.title} ${r.hook} ${r.pillar} ${r.scriptRaw} ${r.caption}`.toLowerCase().includes(needle));
  }, [reels, filter, q]);

  const current = reels?.find((r) => r.id === selected) ?? null;
  const counts = {
    all: reels?.length ?? 0,
    hearted: reels?.filter((r) => r.hearted).length ?? 0,
    remakes: reels?.filter((r) => r.kind === "remake").length ?? 0,
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === "remake" && !REEL_URL.test(url.trim())) {
      toast("Paste a public Instagram reel link, like https://www.instagram.com/reel/ABC123/", "err");
      return;
    }
    start(mode === "remake" ? { mode, reelUrl: url.trim() } : { mode });
  };

  const replace = (r: Reel) => setReels((list) => (list ?? []).map((x) => (x.id === r.id ? r : x)));
  const removed = (id: string) => {
    setReels((list) => (list ?? []).filter((x) => x.id !== id));
    setSelected(null);
  };

  return (
    <main className="zt-page">
      <header className="zt-page-head">
        <h1 className="zt-h1">Content Engine</h1>
        <p className="zt-muted">
          One reel ready to record: the idea comes from today&apos;s competitor reels and AI news, then the script and the caption package.
          The Telegram bot and the 9:30 AM auto run land here too.
        </p>
      </header>

      <section ref={runRef} className="zt-panel zt-runcard" aria-label="Run the Content Engine">
        {job ? (
          <>
            <RunTimeline job={job} />
            {!running && (
              <div className="zt-runcard-foot">
                {job.status === "done" && job.resultIds[0] && (
                  <button type="button" className="zt-btn zt-btn-sm" onClick={() => setSelected(job.resultIds[0])}>
                    Open the reel
                  </button>
                )}
                <button type="button" className="zt-btn zt-btn-sm zt-btn-ghost" onClick={clear}>
                  <FiRefreshCw aria-hidden /> New run
                </button>
              </div>
            )}
          </>
        ) : (
          <form onSubmit={submit}>
            <div className="zt-seg" role="tablist" aria-label="What to make">
              <button type="button" role="tab" aria-selected={mode === "generate"} onClick={() => setMode("generate")}>
                Generate from intel
              </button>
              <button type="button" role="tab" aria-selected={mode === "remake"} onClick={() => setMode("remake")}>
                Remake a reel
              </button>
            </div>
            {mode === "generate" ? (
              <p className="zt-runcard-copy">
                Reads the competitor reels and AI news scraped today (scrapes first if today&apos;s are missing), picks the single best idea
                for your pillars, writes a 20 to 45 second talking-head script and the caption package. Takes about 1 to 2 minutes.
              </p>
            ) : (
              <>
                <p className="zt-runcard-copy">
                  Paste any public reel. The engine watches it (transcript, on-screen text, structure) and rebuilds the same content in your
                  voice. Takes about 2 to 3 minutes.
                </p>
                <label className="zt-label" htmlFor="zt-reel-url">
                  Reel link
                </label>
                <input
                  id="zt-reel-url"
                  className="zt-input zt-mt-sm"
                  type="url"
                  inputMode="url"
                  placeholder="https://www.instagram.com/reel/…"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </>
            )}
            <div className="zt-runcard-foot">
              <button className={`zt-btn zt-btn-primary ${starting ? "is-loading" : ""}`} disabled={starting || (mode === "remake" && !url.trim())}>
                <FiZap aria-hidden /> {mode === "generate" ? "Generate today's reel" : "Remake this reel"}
              </button>
              <span className="zt-faint zt-small">Runs on Gemini 3 Flash and Gemini 2.5 Flash</span>
            </div>
          </form>
        )}
      </section>

      <section ref={libraryRef} className={`zt-library ${current ? "has-selection" : ""}`} aria-label="Reel library">
        <aside className="zt-library-list">
          <div className="zt-library-tools">
            <div className="zt-search">
              <FiSearch aria-hidden />
              <input className="zt-input" type="search" placeholder="Search reels" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search reels" />
            </div>
            <div className="zt-filters" role="group" aria-label="Filter reels">
              {(["all", "hearted", "remakes"] as Filter[]).map((f) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {f === "all" ? "All" : f === "hearted" ? "Hearted" : "Remakes"} <span className="zt-tnum zt-faint">{counts[f]}</span>
                </button>
              ))}
            </div>
          </div>

          {reels === null ? (
            <SkeletonRows rows={6} label="Loading reels" />
          ) : visible.length === 0 ? (
            <div className="zt-empty">
              <p className="zt-empty-title">{reels.length ? "Nothing matches" : "No reels yet"}</p>
              <p className="zt-muted zt-small">
                {reels.length
                  ? "Try another search or filter."
                  : "Generate one above. Reels from the Telegram bot and the 9:30 AM auto run will also appear here."}
              </p>
            </div>
          ) : (
            <ul className="zt-reel-list">
              {visible.map((r) => (
                <li key={r.id}>
                  <button type="button" className="zt-reel-row" aria-current={r.id === selected ? "true" : undefined} onClick={() => setSelected(r.id)}>
                    <span className="zt-reel-row-date zt-mono">{shortDate(r.createdAt)}</span>
                    <span className="zt-reel-row-main">
                      <span className="zt-reel-row-title">{r.title}</span>
                      <span className="zt-reel-row-meta">
                        {r.kind === "remake" ? "Remake" : r.pillar || "Reel"}
                        {r.source !== "terminal" && ` · ${r.source === "auto" ? "auto" : r.source === "telegram" ? "telegram" : "imported"}`}
                      </span>
                    </span>
                    {r.hearted && <FiHeart className="zt-reel-row-heart" aria-label="Hearted" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <div className="zt-library-detail">
          {current ? (
            <ReelView reel={current} onChange={replace} onDelete={removed} onBack={() => setSelected(null)} />
          ) : (
            reels &&
            reels.length > 0 && (
              <div className="zt-empty zt-empty-detail">
                <p className="zt-empty-title">Pick a reel</p>
                <p className="zt-muted zt-small">Its hook, script and caption package open here.</p>
              </div>
            )
          )}
        </div>
      </section>
    </main>
  );
}
