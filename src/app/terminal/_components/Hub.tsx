"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FiArrowRight, FiFileText, FiHeart, FiPhone } from "react-icons/fi";
import { MODULES } from "@/lib/terminal/modules";
import type { SystemStatus } from "@/lib/terminal/n8n";
import type { Job, LeadSummary, Reel } from "@/lib/terminal/types";
import { SkeletonRows, api, elapsed, shortDate, timeAgo, useTick } from "./ui";

// zaid.agency/terminal: what needs doing across the automations, and the door into each one.
// Each engine panel leads with real content (the latest reel; the next leads to call), not stat tiles.

type NextLead = LeadSummary & { reason: "due" | "callback" | "new" };
type Overview = {
  content: {
    total: number;
    hearted: number;
    thisWeek: number;
    latest: Reel | null;
    earlier: { id: string; title: string; createdAt: string; hearted: boolean }[];
    lastRun: Job | null;
  };
  leads: { total: number; fresh: number; workedToday: number; interested: number; due: number; lastRun: Job | null; next: NextLead[] };
  running: Job[];
  recent: Job[];
  systems: { live: boolean; systems: SystemStatus[] };
};

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date()));
  return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

function reasonText(l: NextLead) {
  if (l.reason === "due") return { text: `Follow-up ${l.followUp ? shortDate(l.followUp + "T12:00:00Z") : "due"}`, tone: "warning" };
  if (l.reason === "callback") return { text: "Asked for a call back", tone: "warning" };
  return { text: l.hasScript ? "New, script ready" : "New", tone: "neutral" };
}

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
    // refresh faster while something is running
    const t = setInterval(load, data?.running.length ? 4000 : 30_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [data?.running.length]);

  const content = MODULES.find((m) => m.slug === "content")!;
  const leads = MODULES.find((m) => m.slug === "leads")!;

  return (
    <main className="zt-page">
      <header className="zt-hero">
        <h1 className="zt-h1">{greeting()}, Aimaan.</h1>
        {data ? (
          <p className="zt-hero-stats">
            <span>
              {plural(data.content.total, "reel")}, {data.content.hearted} hearted
            </span>
            <span>
              {plural(data.leads.total, "lead")}, {data.leads.workedToday} worked today
            </span>
            {data.leads.due > 0 && (
              <Link href="/terminal/leads?status=due" className="zt-warn-link">
                {plural(data.leads.due, "follow-up")} due
              </Link>
            )}
          </p>
        ) : (
          <p className="zt-hero-stats zt-faint">{error || "Loading the latest numbers"}</p>
        )}
        {error && data && <p className="zt-alert is-err">{error}</p>}
      </header>

      {data && data.running.length > 0 && (
        <section className="zt-running" aria-label="Running now">
          {data.running.map((j) => (
            <Link key={j.id} href={j.kind === "leads" ? "/terminal/leads" : "/terminal/content"} className="zt-running-row">
              <span className="zt-spin" aria-hidden />
              <span className="zt-running-label">{j.label}</span>
              <span className="zt-muted zt-running-step">{j.steps[j.steps.length - 1]?.message}</span>
              <span className="zt-mono zt-faint">{elapsed(j.createdAt)}</span>
            </Link>
          ))}
        </section>
      )}

      <section className="zt-doors" aria-label="Automations">
        <article className="zt-door">
          <div className="zt-door-head">
            <h2>
              <Link href="/terminal/content">{content.name}</Link>
            </h2>
            <Link href="/terminal/content?run=1" className="zt-btn zt-btn-primary zt-btn-sm">
              {content.action} <FiArrowRight aria-hidden />
            </Link>
          </div>
          <p className="zt-door-tag">{content.tagline}</p>

          <div className="zt-door-body">
            {!data ? (
              <SkeletonRows rows={2} label="Loading the latest reel" />
            ) : data.content.latest ? (
              <Link href={`/terminal/content?reel=${data.content.latest.id}`} className="zt-latest">
                <span className="zt-latest-meta">Latest reel, {timeAgo(data.content.latest.createdAt)}</span>
                <span className="zt-latest-title">{data.content.latest.title}</span>
                {data.content.latest.hook && <span className="zt-latest-hook">&ldquo;{data.content.latest.hook}&rdquo;</span>}
              </Link>
            ) : (
              <p className="zt-muted zt-door-empty">No reels yet. Generate one, or wait for the 9:30 AM run if auto mode is on.</p>
            )}
            {data && data.content.earlier.length > 0 && (
              <ul className="zt-earlier" aria-label="Earlier reels">
                {data.content.earlier.map((r) => (
                  <li key={r.id}>
                    <Link href={`/terminal/content?reel=${r.id}`}>
                      <span className="zt-earlier-title">{r.title}</span>
                      <span className="zt-earlier-mark">{r.hearted && <FiHeart className="zt-earlier-heart" aria-label="Hearted" />}</span>
                      <span className="zt-earlier-date zt-tnum">{shortDate(r.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="zt-door-foot">
            {data && (
              <span>
                {plural(data.content.total, "reel")}, {data.content.thisWeek} this week, {data.content.hearted} hearted
              </span>
            )}
            <span className="zt-faint">
              Telegram <code>/generate</code> <code>/remake</code>
            </span>
          </div>
        </article>

        <article className="zt-door">
          <div className="zt-door-head">
            <h2>
              <Link href="/terminal/leads">{leads.name}</Link>
            </h2>
            <Link href="/terminal/leads?run=1" className="zt-btn zt-btn-primary zt-btn-sm">
              {leads.action} <FiArrowRight aria-hidden />
            </Link>
          </div>
          <p className="zt-door-tag">{leads.tagline}</p>

          <div className="zt-door-body">
            <h3 className="zt-label">Call next</h3>
            {!data ? (
              <SkeletonRows rows={3} label="Loading leads to call" />
            ) : data.leads.next.length === 0 ? (
              <p className="zt-muted zt-door-empty">Nobody waiting. Find leads and the ones to call show up here.</p>
            ) : (
              <ul className="zt-next">
                {data.leads.next.map((l) => {
                  const r = reasonText(l);
                  return (
                    <li key={l.id}>
                      <Link href={`/terminal/leads?lead=${encodeURIComponent(l.id)}`}>
                        <span className="zt-next-name">{l.name}</span>
                        <span className="zt-next-phone zt-tnum">{l.phone}</span>
                        <span className="zt-next-reason" data-tone={r.tone}>
                          {r.text}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="zt-door-foot">
            {data && (
              <span>
                {plural(data.leads.total, "lead")}, {data.leads.fresh} not called, {data.leads.interested} interested
              </span>
            )}
            <span className="zt-faint">
              Telegram <code>/find</code>
            </span>
          </div>
        </article>
      </section>

      <section className="zt-columns">
        <div className="zt-panel">
          <div className="zt-panel-head">
            <h2>Recent runs</h2>
            <span className="zt-faint zt-small">Terminal, Telegram and the 9:30 AM run</span>
          </div>
          {!data ? (
            <SkeletonRows rows={4} label="Loading recent runs" />
          ) : data.recent.length === 0 ? (
            <p className="zt-empty-line">Nothing yet. Runs started here, from Telegram and by the morning auto run all land in this list.</p>
          ) : (
            <ul className="zt-feed">
              {data.recent.map((j) => (
                <li key={j.id}>
                  <Link href={j.kind === "leads" ? `/terminal/leads?batch=${j.id}` : `/terminal/content${j.resultIds[0] ? `?reel=${j.resultIds[0]}` : ""}`}>
                    <span className="zt-feed-icon" aria-label={j.kind === "leads" ? "Leads" : "Reel"}>
                      {j.kind === "leads" ? <FiPhone /> : <FiFileText />}
                    </span>
                    <span className="zt-feed-label">{j.label}</span>
                    {j.status === "running" ? (
                      <span className="zt-feed-state">
                        <span className="zt-spin" aria-hidden /> running
                      </span>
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
        </div>

        <div className="zt-panel">
          <div className="zt-panel-head">
            <h2>Background systems</h2>
            <span className="zt-faint zt-small">{data?.systems.live ? "Live from n8n" : "Add N8N_API_KEY for live status"}</span>
          </div>
          <ul className="zt-systems">
            {(data?.systems.systems ?? []).map((s) => {
              const broken = s.active && s.lastRun?.status === "error";
              return (
                <li key={s.id}>
                  <div className="zt-system-main">
                    <div className="zt-system-name">
                      {s.active !== null && <span className={`zt-dot ${!s.active ? "is-off" : broken ? "is-err" : "is-ok"}`} aria-hidden />}
                      {s.name}
                      {s.active === false && <span className="zt-tag">switched off</span>}
                    </div>
                    <div className="zt-faint zt-small">{s.what}</div>
                  </div>
                  <div className="zt-system-meta">
                    <div>{s.trigger}</div>
                    {s.lastRun && (
                      <div className={broken ? "zt-err-text" : "zt-faint"}>
                        {s.lastRun.status === "success" ? "Ran" : s.lastRun.status === "error" ? "Failed" : s.lastRun.status} {timeAgo(s.lastRun.startedAt)}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </main>
  );
}
