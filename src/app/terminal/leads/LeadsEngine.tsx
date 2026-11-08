"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { FiDownload, FiFileText, FiSearch, FiShuffle } from "react-icons/fi";
import { CITY_POOL, LEAD_STATUSES, NICHE_POOL, statusInfo } from "@/lib/terminal/modules";
import type { Lead, LeadSummary } from "@/lib/terminal/types";
import { RunTimeline } from "../_components/RunTimeline";
import { useJob } from "../_components/useJob";
import { SkeletonRows, api, initials, shortDate, useToast } from "../_components/ui";
import { LeadDrawer } from "./LeadDrawer";

// zaid.agency/terminal/leads: one row to find leads, then the list to call through.
// Runs go to the "Z Terminal - Leads Engine" workflow in n8n (terminal/docs/leads-engine.md).

const COUNTS = [5, 10, 20, 40, 60];
const FORM_KEY = "zt-leads-form";

type Filters = { minStars: number; maxStars: number; minReviews: number; website: "any" | "yes" | "no"; scrape: boolean };
type Form = { niche: string; city: string; count: number; pitch: boolean; filters: Filters };
const DEFAULT_FORM: Form = {
  niche: "",
  city: "",
  count: 10,
  pitch: true,
  filters: { minStars: 0, maxStars: 5, minReviews: 0, website: "any", scrape: true },
};

type ListResponse = {
  leads: LeadSummary[];
  counts: Record<string, number>;
  batches: { id: string; label: string; count: number; createdAt: string }[];
};

const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];

export function LeadsEngine({
  initialStatus,
  initialBatch,
  initialLead,
  focusRun,
}: {
  initialStatus?: string;
  initialBatch?: string;
  initialLead?: string;
  focusRun?: boolean;
}) {
  const toast = useToast();
  const nicheRef = useRef<HTMLInputElement>(null);

  // ── the search form (remembered on this device)
  const [form, setForm] = useState<Form>(DEFAULT_FORM);
  const [showFilters, setShowFilters] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FORM_KEY) || "null");
      if (saved) setForm({ ...DEFAULT_FORM, ...saved, filters: { ...DEFAULT_FORM.filters, ...saved.filters } });
    } catch {
      // storage blocked: keep defaults
    }
  }, []);
  const setF = (p: Partial<Form>) =>
    setForm((f) => {
      const next = { ...f, ...p };
      try {
        localStorage.setItem(FORM_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  const setFilter = (p: Partial<Filters>) => setF({ filters: { ...form.filters, ...p } });

  // ── the list
  const [status, setStatus] = useState(initialStatus || "");
  const [batch, setBatch] = useState(initialBatch || "");
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [data, setData] = useState<ListResponse | null>(null);
  const [selected, setSelected] = useState<string | null>(initialLead ?? null); // ?lead=<id> from the overview opens it

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 220);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (status) sp.set("status", status);
    if (batch) sp.set("batch", batch);
    if (qDebounced) sp.set("q", qDebounced);
    try {
      setData(await api<ListResponse>(`leads?${sp}`));
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }, [status, batch, qDebounced, toast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (focusRun) nicheRef.current?.focus();
  }, [focusRun]);

  const { job, running, starting, start, clear } = useJob("leads", (r) => {
    setStatus("");
    setQ("");
    setBatch(r.job.id); // show exactly what this run found
    toast(r.leads?.length ? `${r.leads.length} new leads` : "No new leads this time");
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    start({ ...form, niche: form.niche.trim(), city: form.city.trim() });
  };

  const list = data?.leads ?? [];
  const idx = selected ? list.findIndex((l) => l.id === selected) : -1;

  const changed = useCallback(
    (l: Lead) => {
      setData((d) =>
        d ? { ...d, leads: d.leads.map((x) => (x.id === l.id ? { ...x, status: l.status, followUp: l.followUp, noteCount: l.notes.length, statusChangedAt: l.statusChangedAt } : x)) } : d,
      );
      load(); // refresh counts quietly
    },
    [load],
  );

  const exportHref = `/terminal/api/leads/export${batch ? `?batch=${encodeURIComponent(batch)}` : ""}`;
  const c = data?.counts ?? {};

  return (
    <main className="zt-page">
      <h1 className="zt-h1 zt-page-title">Leads Engine</h1>

      <section className="zt-box" aria-label="Find leads">
        {job ? (
          <>
            <RunTimeline job={job} />
            {!running && (
              <div className="zt-box-foot">
                <button type="button" className="zt-btn zt-btn-sm zt-btn-ghost" onClick={clear}>
                  Done
                </button>
              </div>
            )}
          </>
        ) : (
          <form onSubmit={submit}>
            <div className="zt-find-row">
              <div className="zt-input-wrap">
                <label className="zt-sr" htmlFor="zt-niche">
                  Niche
                </label>
                <input
                  id="zt-niche"
                  ref={nicheRef}
                  className="zt-input"
                  list="zt-niches"
                  placeholder="Niche"
                  value={form.niche}
                  onChange={(e) => setF({ niche: e.target.value })}
                  maxLength={80}
                />
                <button type="button" className="zt-input-btn" onClick={() => setF({ niche: pick(NICHE_POOL) })} aria-label="Random niche" title="Random niche">
                  <FiShuffle aria-hidden />
                </button>
              </div>
              <div className="zt-input-wrap">
                <label className="zt-sr" htmlFor="zt-city">
                  City
                </label>
                <input
                  id="zt-city"
                  className="zt-input"
                  list="zt-cities"
                  placeholder="City"
                  value={form.city}
                  onChange={(e) => setF({ city: e.target.value })}
                  maxLength={80}
                />
                <button type="button" className="zt-input-btn" onClick={() => setF({ city: pick(CITY_POOL) })} aria-label="Random city" title="Random city">
                  <FiShuffle aria-hidden />
                </button>
              </div>
              <label className="zt-sr" htmlFor="zt-count">
                How many leads
              </label>
              <select id="zt-count" className="zt-input zt-count" value={form.count} onChange={(e) => setF({ count: Number(e.target.value) })}>
                {COUNTS.map((n) => (
                  <option key={n} value={n}>
                    {n} leads
                  </option>
                ))}
              </select>
              <button className={`zt-btn zt-btn-primary ${starting ? "is-loading" : ""}`} disabled={starting}>
                <span>Find leads</span>
              </button>
            </div>
            <datalist id="zt-niches">
              {NICHE_POOL.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            <datalist id="zt-cities">
              {CITY_POOL.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>

            <div className="zt-find-opts">
              <label className="zt-check">
                <input type="checkbox" checked={form.pitch} onChange={(e) => setF({ pitch: e.target.checked })} />
                <span>Cold-call scripts</span>
              </label>
              <button type="button" className="zt-text-btn" aria-expanded={showFilters} onClick={() => setShowFilters((s) => !s)}>
                {showFilters ? "Hide filters" : "Filters"}
              </button>
            </div>

            {showFilters && (
              <div className="zt-filters-panel">
                <div className="zt-field">
                  <label className="zt-label" htmlFor="zt-min">
                    Min stars
                  </label>
                  <input id="zt-min" className="zt-input" type="number" min={0} max={5} step={0.1} value={form.filters.minStars} onChange={(e) => setFilter({ minStars: Number(e.target.value) })} />
                </div>
                <div className="zt-field">
                  <label className="zt-label" htmlFor="zt-max">
                    Max stars
                  </label>
                  <input id="zt-max" className="zt-input" type="number" min={0} max={5} step={0.1} value={form.filters.maxStars} onChange={(e) => setFilter({ maxStars: Number(e.target.value) })} />
                </div>
                <div className="zt-field">
                  <label className="zt-label" htmlFor="zt-rev">
                    Min reviews
                  </label>
                  <input id="zt-rev" className="zt-input" type="number" min={0} step={1} value={form.filters.minReviews} onChange={(e) => setFilter({ minReviews: Number(e.target.value) })} />
                </div>
                <div className="zt-field">
                  <label className="zt-label" htmlFor="zt-web">
                    Website
                  </label>
                  <select id="zt-web" className="zt-input" value={form.filters.website} onChange={(e) => setFilter({ website: e.target.value as Filters["website"] })}>
                    <option value="any">Any</option>
                    <option value="yes">Has one</option>
                    <option value="no">None</option>
                  </select>
                </div>
                <label className="zt-check zt-span-all">
                  <input type="checkbox" checked={form.filters.scrape} onChange={(e) => setFilter({ scrape: e.target.checked })} />
                  <span>Check phone numbers on their website</span>
                </label>
              </div>
            )}
          </form>
        )}
      </section>

      <section aria-label="Leads">
        <div className="zt-list-tools zt-list-tools-leads">
          <div className="zt-search">
            <FiSearch aria-hidden />
            <input className="zt-input" type="search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search leads" />
          </div>
          <select className="zt-input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">All ({c.all ?? 0})</option>
            {(c.due ?? 0) > 0 && <option value="due">Follow-up due ({c.due})</option>}
            {LEAD_STATUSES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label} ({c[s.key] ?? 0})
              </option>
            ))}
          </select>
          <select className="zt-input" value={batch} onChange={(e) => setBatch(e.target.value)} aria-label="Run">
            <option value="">All runs</option>
            {data?.batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.createdAt ? `${shortDate(b.createdAt)}, ` : ""}
                {b.label} ({b.count})
              </option>
            ))}
          </select>
          <a className="zt-btn zt-btn-ghost zt-btn-icon" href={exportHref} download title="Download CSV" aria-label="Download CSV">
            <FiDownload aria-hidden />
          </a>
        </div>

        {!data ? (
          <div className="zt-list">
            <SkeletonRows rows={5} avatar label="Loading leads" />
          </div>
        ) : list.length === 0 ? (
          <p className="zt-empty-line">{c.all === 0 && !batch && !qDebounced ? "No leads yet." : "Nothing matches."}</p>
        ) : (
          <ul className="zt-list">
            {list.map((l) => {
              const s = statusInfo(l.status);
              return (
                <li key={l.id}>
                  <button type="button" className={`zt-lead ${s.closed ? "is-closed" : ""}`} aria-current={l.id === selected ? "true" : undefined} onClick={() => setSelected(l.id)}>
                    <span className="zt-avatar" aria-hidden>
                      {initials(l.name)}
                    </span>
                    <span className="zt-lead-names">
                      <span className="zt-lead-name">
                        {l.name}
                        {l.hasScript && <FiFileText className="zt-lead-script" aria-label="Has a cold-call script" />}
                      </span>
                      <span className="zt-lead-sub zt-tnum">
                        {l.phone}
                        {l.city ? `, ${l.city.split(",")[0]}` : ""}
                      </span>
                    </span>
                    <span className="zt-pill" data-tone={s.tone}>
                      {s.label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {selected && (
        <LeadDrawer
          leadId={selected}
          onClose={() => setSelected(null)}
          onChanged={changed}
          onNav={(dir) => {
            const next = list[idx + dir];
            if (next) setSelected(next.id);
          }}
          hasPrev={idx > 0}
          hasNext={idx >= 0 && idx < list.length - 1}
        />
      )}
    </main>
  );
}
