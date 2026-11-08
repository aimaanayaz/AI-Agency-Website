"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { FiDownload, FiFileText, FiRefreshCw, FiSearch, FiShuffle, FiSliders, FiZap } from "react-icons/fi";
import { CITY_POOL, LEAD_STATUSES, NICHE_POOL, statusInfo } from "@/lib/terminal/modules";
import type { Lead, LeadSummary } from "@/lib/terminal/types";
import { RunTimeline } from "../_components/RunTimeline";
import { useJob } from "../_components/useJob";
import { Rating, SkeletonRows, api, initials, shortDate, useToast } from "../_components/ui";
import { LeadDrawer } from "./LeadDrawer";

// zaid.agency/terminal/leads — find new leads and work through them on the phone.
// Runs go to the "Z Terminal — Leads Engine" workflow in n8n (terminal/docs/leads-engine.md).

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

function filterSummary(f: Filters) {
  const parts: string[] = [];
  if (f.minStars > 0 || f.maxStars < 5) parts.push(`${f.minStars} to ${f.maxStars} stars`);
  if (f.minReviews > 0) parts.push(`${f.minReviews}+ reviews`);
  if (f.website !== "any") parts.push(f.website === "yes" ? "has website" : "no website");
  if (!f.scrape) parts.push("phones not checked");
  return parts.length ? parts.join(" · ") : "Any rating · any website · phones checked";
}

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
  const runRef = useRef<HTMLElement>(null);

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

  // ── the database
  const [status, setStatus] = useState(initialStatus || "");
  const [batch, setBatch] = useState(initialBatch || "");
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [data, setData] = useState<ListResponse | null>(null);
  const [selected, setSelected] = useState<string | null>(initialLead ?? null); // ?lead=<id> from the hub opens it straight away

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
    if (focusRun) runRef.current?.scrollIntoView({ block: "start" });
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
      // update the row in place, then refresh counts quietly
      setData((d) => (d ? { ...d, leads: d.leads.map((x) => (x.id === l.id ? { ...x, status: l.status, followUp: l.followUp, noteCount: l.notes.length, statusChangedAt: l.statusChangedAt } : x)) } : d));
      load();
    },
    [load],
  );

  const exportHref = `/terminal/api/leads/export${batch ? `?batch=${encodeURIComponent(batch)}` : ""}`;

  return (
    <main className="zt-page">
      <header className="zt-page-head">
        <h1 className="zt-h1">Leads Engine</h1>
        <p className="zt-muted">
          Businesses from Google Maps with checked phone numbers. For each one it reads their 2 to 4 star reviews and writes a short cold-call
          script around the problems AI Clinic OS fixes. A business is never found twice, here or on Telegram.
        </p>
      </header>

      <section ref={runRef} className="zt-panel zt-runcard" aria-label="Find leads">
        {job ? (
          <>
            <RunTimeline job={job} />
            {!running && (
              <div className="zt-runcard-foot">
                <button type="button" className="zt-btn zt-btn-sm zt-btn-ghost" onClick={clear}>
                  <FiRefreshCw aria-hidden /> New search
                </button>
              </div>
            )}
          </>
        ) : (
          <form onSubmit={submit}>
            <div className="zt-form-grid">
              <div className="zt-field">
                <label className="zt-label" htmlFor="zt-niche">
                  Niche
                </label>
                <div className="zt-input-wrap">
                  <input
                    id="zt-niche"
                    className="zt-input"
                    list="zt-niches"
                    placeholder="e.g. aesthetic clinics"
                    value={form.niche}
                    onChange={(e) => setF({ niche: e.target.value })}
                    maxLength={80}
                  />
                  <button type="button" className="zt-input-btn" onClick={() => setF({ niche: pick(NICHE_POOL) })} aria-label="Random niche" title="Random niche">
                    <FiShuffle aria-hidden />
                  </button>
                </div>
                <datalist id="zt-niches">
                  {NICHE_POOL.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </div>
              <div className="zt-field">
                <label className="zt-label" htmlFor="zt-city">
                  City
                </label>
                <div className="zt-input-wrap">
                  <input
                    id="zt-city"
                    className="zt-input"
                    list="zt-cities"
                    placeholder="e.g. Manchester, UK"
                    value={form.city}
                    onChange={(e) => setF({ city: e.target.value })}
                    maxLength={80}
                  />
                  <button type="button" className="zt-input-btn" onClick={() => setF({ city: pick(CITY_POOL) })} aria-label="Random city" title="Random city">
                    <FiShuffle aria-hidden />
                  </button>
                </div>
                <datalist id="zt-cities">
                  {CITY_POOL.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <span className="zt-hint">Add the country for common names (Birmingham, UK). Leave niche or city empty for a random pick.</span>
              </div>
            </div>

            <div className="zt-field zt-mt">
              <span className="zt-label" id="zt-count-label">
                How many leads
              </span>
              <div className="zt-seg zt-seg-count" role="radiogroup" aria-labelledby="zt-count-label">
                {COUNTS.map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={form.count === n} onClick={() => setF({ count: n })} className="zt-tnum">
                    {n}
                  </button>
                ))}
              </div>
              <span className="zt-hint">Google returns at most 60 per search. Fewer can come back once filters and duplicates are removed.</span>
            </div>

            <div className="zt-form-row zt-mt">
              <label className="zt-check">
                <input type="checkbox" checked={form.pitch} onChange={(e) => setF({ pitch: e.target.checked })} />
                <span>
                  Write cold-call scripts <span className="zt-faint">(reads reviews with Apify, one Gemini call per lead)</span>
                </span>
              </label>
              <button type="button" className="zt-btn zt-btn-sm zt-btn-ghost" aria-expanded={showFilters} onClick={() => setShowFilters((s) => !s)}>
                <FiSliders aria-hidden /> Filters <span className="zt-faint zt-small">{filterSummary(form.filters)}</span>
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
                    <option value="yes">Has a website</option>
                    <option value="no">No website</option>
                  </select>
                </div>
                <label className="zt-check zt-span-all">
                  <input type="checkbox" checked={form.filters.scrape} onChange={(e) => setFilter({ scrape: e.target.checked })} />
                  <span>Check each phone number against the business&apos;s own website</span>
                </label>
                <button type="button" className="zt-btn zt-btn-sm zt-btn-ghost" onClick={() => setF({ filters: DEFAULT_FORM.filters })}>
                  Reset filters
                </button>
              </div>
            )}

            <div className="zt-runcard-foot">
              <button className={`zt-btn zt-btn-primary ${starting ? "is-loading" : ""}`} disabled={starting}>
                <FiZap aria-hidden /> Find {form.count} leads
              </button>
              <span className="zt-faint zt-small">Uses Google Places, Apify and Gemini 3.5 Flash</span>
            </div>
          </form>
        )}
      </section>

      <section className="zt-db" aria-label="Leads database">
        <div className="zt-db-tools">
          <div className="zt-search">
            <FiSearch aria-hidden />
            <input className="zt-input" type="search" placeholder="Search name, phone, city, niche" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search leads" />
          </div>
          <select className="zt-input zt-batch" value={batch} onChange={(e) => setBatch(e.target.value)} aria-label="Run">
            <option value="">All runs</option>
            {data?.batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.createdAt ? `${shortDate(b.createdAt)} · ` : ""}
                {b.label} ({b.count})
              </option>
            ))}
          </select>
          <a className="zt-btn zt-btn-sm zt-btn-ghost" href={exportHref} download>
            <FiDownload aria-hidden /> CSV
          </a>
        </div>

        <div className="zt-chips-row" role="group" aria-label="Filter by status">
          <button type="button" aria-pressed={status === ""} onClick={() => setStatus("")}>
            All <span className="zt-tnum">{data?.counts.all ?? 0}</span>
          </button>
          {(data?.counts.due ?? 0) > 0 && (
            <button type="button" aria-pressed={status === "due"} onClick={() => setStatus("due")} data-tone="warning">
              Follow-up due <span className="zt-tnum">{data?.counts.due}</span>
            </button>
          )}
          {LEAD_STATUSES.map((s) => (
            <button key={s.key} type="button" aria-pressed={status === s.key} onClick={() => setStatus(s.key)}>
              <span className="zt-tone-dot" data-tone={s.tone} aria-hidden />
              {s.label} <span className="zt-tnum">{data?.counts[s.key] ?? 0}</span>
            </button>
          ))}
        </div>

        {!data ? (
          <div className="zt-leads">
            <SkeletonRows rows={6} avatar label="Loading leads" />
          </div>
        ) : list.length === 0 ? (
          <div className="zt-empty">
            <p className="zt-empty-title">{data.counts.all === 0 && !batch && !qDebounced ? "No leads yet" : "Nothing here"}</p>
            <p className="zt-muted zt-small">
              {data.counts.all === 0 && !batch && !qDebounced
                ? "Run a search above. Leads found by the Telegram bot will show up here too."
                : "Try another status, run or search."}
            </p>
          </div>
        ) : (
          <ul className="zt-leads">
            {list.map((l) => {
              const s = statusInfo(l.status);
              return (
                <li key={l.id}>
                  <button type="button" className={`zt-lead ${s.closed ? "is-closed" : ""}`} aria-current={l.id === selected ? "true" : undefined} onClick={() => setSelected(l.id)}>
                    <span className="zt-lead-who">
                      <span className="zt-avatar" aria-hidden>
                        {initials(l.name)}
                      </span>
                      <span className="zt-lead-names">
                        <span className="zt-lead-name">
                          {l.name}
                          {l.hasScript && <FiFileText className="zt-lead-script" aria-label="Has a cold-call script" />}
                        </span>
                        <span className="zt-lead-phone zt-tnum">{l.phone}</span>
                      </span>
                    </span>
                    <span className="zt-lead-where">
                      {l.niche} · {l.city.split(",")[0]}
                    </span>
                    <span className="zt-lead-rating">
                      <Rating rating={l.rating} reviews={l.reviews} />
                    </span>
                    <span className="zt-lead-state">
                      {l.followUp && !s.closed && <span className="zt-tag zt-tnum">{l.followUp.slice(5)}</span>}
                      <span className="zt-pill" data-tone={s.tone}>
                        {s.label}
                      </span>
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
