"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FiArrowRight, FiChevronRight, FiFileText, FiPhone } from "react-icons/fi";
import type { SystemStatus } from "@/lib/terminal/n8n";
import type { Job, LeadSummary, Reel } from "@/lib/terminal/types";
import { SkeletonRows, api, elapsed, shortDate, timeAgo, useTick } from "./ui";

// zaid.agency/terminal: kept deliberately short. Greeting, one tile per engine, recent runs.
// Background systems are folded away; open the section to see them.

type NextLead = LeadSummary & { reason: "due" | "callback" | "new" };
type Overview = {
  content: { total: number; latest: Reel | null; earlier: { id: string; title: string; createdAt: string }[] };
  leads: { total: number; due: number; next: NextLead[] };
  running: Job[];
  recent: Job[];
  systems: { live: boolean; systems: SystemStatus[] };
};

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date()));
  return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const reason = (l: NextLead) =>
  l.reason === "due"
    ? { text: `Follow up ${l.followUp ? shortDate(l.followUp + "T12:00:00Z") : ""}`, warn: true }
    : l.reason === "callback"
      ? { text: "Call back", warn: true }
      : { text: "New", warn: false };

export function Hub() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  useTick(30_000);

  useEffect(() => {
    let stop = false;
    const load = () =>
      api<Overview>("overview")
        .then((d) => !stop && (setData(d), setError("")))
        .catch((e) => !stop && setError((e as Error).message));
    load();
    const t = setInterval(load, data?.running.length ? 4000 : 30_000); // faster while something runs
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [data?.running.length]);

  return (
    <main className="zt-page">
      <h1 className="zt-h1 zt-page-title">{greeting()}, Aimaan.</h1>
      {error && <p className="zt-alert is-err">{error}</p>}

      {data && data.running.length > 0 && (
        <div className="zt-running">
          {data.running.map((j) => (
            <Link key={j.id} href={j.kind === "leads" ? "/terminal/leads" : "/terminal/content"} className="zt-running-row">
              <span className="zt-spin" aria-hidden />
              <span className="zt-running-label">{j.label}</span>
              <span className="zt-mono zt-faint">{elapsed(j.createdAt)}</span>
            </Link>
          ))}
        </div>
      )}

      <div className="zt-tiles">
        <section className="zt-tile">
          <div className="zt-tile-head">
            <h2>Content</h2>
            <Link href="/terminal/content?run=1" className="zt-btn zt-btn-primary zt-btn-sm">
              Generate
            </Link>
          </div>
          <div className="zt-tile-body">
            {!data ? (
              <SkeletonRows rows={1} label="Loading" />
            ) : data.content.latest ? (
              [data.content.latest, ...data.content.earlier].slice(0, 3).map((r) => (
                <Link key={r.id} href={`/terminal/content?reel=${r.id}`} className="zt-tile-row">
                  <span className="zt-tile-row-main">{r.title}</span>
                  <span className="zt-faint">{timeAgo(r.createdAt)}</span>
                </Link>
              ))
            ) : (
              <p className="zt-faint">No reels yet.</p>
            )}
          </div>
          <Link href="/terminal/content" className="zt-tile-more">
            All reels{data ? ` (${data.content.total})` : ""} <FiArrowRight aria-hidden />
          </Link>
        </section>

        <section className="zt-tile">
          <div className="zt-tile-head">
            <h2>Leads</h2>
            <Link href="/terminal/leads?run=1" className="zt-btn zt-btn-primary zt-btn-sm">
              Find leads
            </Link>
          </div>
          <div className="zt-tile-body">
            {!data ? (
              <SkeletonRows rows={2} label="Loading" />
            ) : data.leads.next.length === 0 ? (
              <p className="zt-faint">Nobody to call right now.</p>
            ) : (
              data.leads.next.slice(0, 3).map((l) => {
                const r = reason(l);
                return (
                  <Link key={l.id} href={`/terminal/leads?lead=${encodeURIComponent(l.id)}`} className="zt-tile-row">
                    <span className="zt-tile-row-main">{l.name}</span>
                    <span className={r.warn ? "zt-warn-text" : "zt-faint"}>{r.text}</span>
                  </Link>
                );
              })
            )}
          </div>
          <Link href="/terminal/leads" className="zt-tile-more">
            All leads{data ? ` (${data.leads.total})` : ""} <FiArrowRight aria-hidden />
          </Link>
        </section>
      </div>

      <section className="zt-section-block">
        <h2 className="zt-h2">Recent</h2>
        {!data ? (
          <SkeletonRows rows={3} label="Loading recent runs" />
        ) : data.recent.length === 0 ? (
          <p className="zt-faint">Nothing has run yet.</p>
        ) : (
          <ul className="zt-feed">
            {data.recent.slice(0, 6).map((j) => (
              <li key={j.id}>
                <Link href={j.kind === "leads" ? `/terminal/leads?batch=${j.id}` : `/terminal/content${j.resultIds[0] ? `?reel=${j.resultIds[0]}` : ""}`}>
                  <span className="zt-feed-icon" aria-label={j.kind === "leads" ? "Leads" : "Reel"}>
                    {j.kind === "leads" ? <FiPhone /> : <FiFileText />}
                  </span>
                  <span className="zt-feed-label">{j.label}</span>
                  {j.status === "running" ? (
                    <span className="zt-feed-state">running</span>
                  ) : j.status === "failed" ? (
                    <span className="zt-feed-state zt-err-text">failed</span>
                  ) : (
                    <span className="zt-feed-when zt-tnum">{timeAgo(j.createdAt)}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="zt-fold">
        <summary>
          <FiChevronRight className="zt-fold-icon" aria-hidden /> Background systems
        </summary>
        <ul className="zt-systems">
          {(data?.systems.systems ?? []).map((s) => {
            const broken = s.active && s.lastRun?.status === "error";
            return (
              <li key={s.id}>
                <span className="zt-system-name">
                  {s.active !== null && <span className={`zt-dot ${!s.active ? "is-off" : broken ? "is-err" : "is-ok"}`} aria-hidden />}
                  {s.name}
                </span>
                <span className={`zt-system-meta ${broken ? "zt-err-text" : ""}`}>
                  {broken ? `Failed ${timeAgo(s.lastRun!.startedAt)}` : s.active === false ? "Switched off" : s.trigger}
                </span>
              </li>
            );
          })}
        </ul>
      </details>
    </main>
  );
}
