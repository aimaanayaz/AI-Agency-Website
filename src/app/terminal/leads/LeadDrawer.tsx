"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  FiCheck,
  FiChevronDown,
  FiChevronRight,
  FiChevronUp,
  FiExternalLink,
  FiMapPin,
  FiPhone,
  FiTrash2,
  FiX,
} from "react-icons/fi";
import { LEAD_STATUSES, statusInfo } from "@/lib/terminal/modules";
import type { Lead, LeadStatus } from "@/lib/terminal/types";
import {
  CopyButton,
  Rating,
  SkeletonRows,
  api,
  clock,
  fullDate,
  initials,
  timeAgo,
  useToast,
} from "../_components/ui";

// The calling view for one lead: Call first, then status, follow-up, the script, reviews, details, notes.
// Keys: 1-8 set the status, J/K (or ↓/↑) move to the next/previous lead, Esc closes.

const PITCH_EMPTY: Record<string, string> = {
  irrelevant:
    "No script: none of their reviews point to a problem the AI Clinic OS fixes.",
  no_reviews:
    "No script: this business has no 2 to 4 star reviews to work from.",
  failed:
    "Script generation failed for this lead. Call it with the general pitch.",
  skipped:
    "No script: scripts were off for this run, or the lead came from the sheet import.",
};

export function LeadDrawer({
  leadId,
  onClose,
  onChanged,
  onNav,
  hasPrev,
  hasNext,
}: {
  leadId: string;
  onClose: () => void;
  onChanged: (l: Lead) => void;
  onNav: (dir: 1 | -1) => void;
  hasPrev: boolean;
  hasNext: boolean;
}) {
  const toast = useToast();
  const [lead, setLead] = useState<Lead | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let stop = false;
    setLead(null);
    api<{ lead: Lead }>(`leads/${encodeURIComponent(leadId)}`)
      .then((r) => !stop && setLead(r.lead))
      .catch((e) => toast((e as Error).message, "err"));
    return () => {
      stop = true;
    };
  }, [leadId, toast]);

  const patch = useCallback(
    async (p: {
      status?: LeadStatus;
      followUp?: string;
      note?: string;
      deleteNoteId?: string;
    }) => {
      if (!lead) return;
      const before = lead;
      if (p.status) setLead({ ...lead, status: p.status }); // optimistic for the buttons
      try {
        const r = await api<{ lead: Lead }>(
          `leads/${encodeURIComponent(lead.id)}`,
          { method: "PATCH", json: p },
        );
        setLead(r.lead);
        onChanged(r.lead);
        if (p.status)
          toast(`Marked ${statusInfo(p.status).label.toLowerCase()}`);
      } catch (e) {
        setLead(before);
        toast((e as Error).message, "err");
      }
    },
    [lead, onChanged, toast],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") onClose();
      else if ((e.key === "j" || e.key === "ArrowDown") && hasNext) {
        e.preventDefault();
        onNav(1);
      } else if ((e.key === "k" || e.key === "ArrowUp") && hasPrev) {
        e.preventDefault();
        onNav(-1);
      } else if (/^[1-8]$/.test(e.key))
        patch({ status: LEAD_STATUSES[Number(e.key) - 1].key as LeadStatus });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onNav, hasNext, hasPrev, patch]);

  const addNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setSaving(true);
    await patch({ note });
    setNote("");
    setSaving(false);
  };

  const mapsUrl = lead
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lead.name)}&query_place_id=${encodeURIComponent(lead.id)}`
    : "";

  return (
    <>
      <div className="zt-scrim" onClick={onClose} aria-hidden />
      <aside
        className="zt-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="zt-drawer-title"
      >
        <div className="zt-drawer-head">
          <span className="zt-avatar" aria-hidden>
            {initials(lead?.name || "")}
          </span>
          <div className="zt-drawer-titles">
            <h2 id="zt-drawer-title">{lead?.name || "Loading…"}</h2>
            {lead && (
              <div className="zt-faint zt-small">
                {[lead.category, lead.city].filter(Boolean).join(" · ")}
              </div>
            )}
          </div>
          <div className="zt-drawer-nav">
            <button
              type="button"
              className="zt-btn zt-btn-sm zt-btn-ghost zt-btn-icon"
              onClick={() => onNav(-1)}
              disabled={!hasPrev}
              aria-label="Previous lead (K)"
            >
              <FiChevronUp aria-hidden />
            </button>
            <button
              type="button"
              className="zt-btn zt-btn-sm zt-btn-ghost zt-btn-icon"
              onClick={() => onNav(1)}
              disabled={!hasNext}
              aria-label="Next lead (J)"
            >
              <FiChevronDown aria-hidden />
            </button>
            <button
              type="button"
              className="zt-btn zt-btn-sm zt-btn-ghost zt-btn-icon"
              onClick={onClose}
              aria-label="Close (Esc)"
            >
              <FiX aria-hidden />
            </button>
          </div>
        </div>

        {!lead ? (
          <div className="zt-drawer-body">
            <SkeletonRows rows={5} label="Loading lead" />
          </div>
        ) : (
          <div className="zt-drawer-body">
            <div className="zt-call-row">
              {lead.phone ? (
                <a
                  className="zt-btn zt-btn-primary"
                  href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`}
                >
                  <FiPhone aria-hidden /> Call {lead.phone}
                </a>
              ) : (
                <span className="zt-muted">No phone number</span>
              )}
              <CopyButton text={lead.phone} label="Copy" small={false} />
            </div>
            {lead.sitePhone && !lead.phoneMatch && (
              <p className="zt-small zt-warn-text">
                Their website lists a different number:{" "}
                <span className="zt-tnum">{lead.sitePhone}</span>{" "}
                <a href={`tel:${lead.sitePhone.replace(/[^\d+]/g, "")}`}>
                  call that instead
                </a>
              </p>
            )}
            {lead.phoneMatch && (
              <p className="zt-small zt-ok-text zt-icon-line">
                <FiCheck aria-hidden /> Same number on their website
              </p>
            )}

            <section className="zt-drawer-section">
              <h3 className="zt-label">Status</h3>
              <div
                className="zt-status-grid"
                role="group"
                aria-label="Lead status"
              >
                {LEAD_STATUSES.map((s, i) => (
                  <button
                    key={s.key}
                    type="button"
                    className="zt-status-btn"
                    data-tone={s.tone}
                    aria-pressed={lead.status === s.key}
                    onClick={() => patch({ status: s.key as LeadStatus })}
                  >
                    <span
                      className="zt-tone-dot"
                      data-tone={s.tone}
                      aria-hidden
                    />
                    {s.label}
                    <kbd className="zt-kbd">{i + 1}</kbd>
                  </button>
                ))}
              </div>
              <p className="zt-faint zt-small zt-mt-sm">
                {lead.statusChangedAt
                  ? `Marked ${statusInfo(lead.status).label.toLowerCase()} ${timeAgo(lead.statusChangedAt)}.`
                  : "Not worked yet."}
              </p>
            </section>

            <section className="zt-drawer-section">
              <h3 className="zt-label">Follow-up</h3>
              <div className="zt-inline">
                <input
                  className="zt-input zt-date"
                  type="date"
                  value={lead.followUp || ""}
                  onChange={(e) => patch({ followUp: e.target.value })}
                  aria-label="Follow-up date"
                />
                {lead.followUp && (
                  <button
                    type="button"
                    className="zt-btn zt-btn-sm zt-btn-ghost"
                    onClick={() => patch({ followUp: "" })}
                  >
                    Clear
                  </button>
                )}
              </div>
            </section>

            <section className="zt-drawer-section">
              <div className="zt-section-head">
                <h3 className="zt-label">Cold-call script</h3>
                {lead.pitch.script && <CopyButton text={lead.pitch.script} />}
              </div>
              {lead.pitch.status === "ok" && lead.pitch.script ? (
                <div className="zt-callscript">
                  {lead.pitch.script
                    .split(/\n+/)
                    .filter((p) => p.trim())
                    .map((p, i) => (
                      <p key={i}>{p.replace(/\*\*/g, "")}</p>
                    ))}
                </div>
              ) : (
                <p className="zt-muted">
                  {lead.pitch.note ||
                    PITCH_EMPTY[lead.pitch.status] ||
                    PITCH_EMPTY.skipped}
                </p>
              )}
            </section>

            {lead.pitch.usefulReviews.length > 0 && (
              <section className="zt-drawer-section">
                <h3 className="zt-label">Reviews you can bring up</h3>
                <ul className="zt-reviews">
                  {lead.pitch.usefulReviews.map((r, i) => (
                    <li key={i}>
                      <span className="zt-stars">
                        <Rating rating={r.stars} />
                      </span>
                      <q>{r.text}</q>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="zt-drawer-section">
              <h3 className="zt-label">Notes</h3>
              <form onSubmit={addNote} className="zt-note-form">
                <textarea
                  className="zt-textarea"
                  rows={2}
                  maxLength={4000}
                  placeholder="What happened on the call?"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey))
                      addNote(e as unknown as FormEvent);
                  }}
                />
                <button
                  className={`zt-btn zt-btn-sm ${saving ? "is-loading" : ""}`}
                  disabled={!note.trim()}
                >
                  <span>Add note</span>
                </button>
              </form>
              {lead.notes.map((n) => (
                <div key={n.id} className="zt-note">
                  <div className="zt-note-meta zt-mono">
                    {fullDate(n.at)}, {clock(n.at)}
                    <button
                      type="button"
                      className="zt-icon-btn"
                      onClick={() =>
                        window.confirm("Delete this note?") &&
                        patch({ deleteNoteId: n.id })
                      }
                      aria-label="Delete note"
                    >
                      <FiTrash2 aria-hidden />
                    </button>
                  </div>
                  <p className="zt-pre">{n.body}</p>
                </div>
              ))}
            </section>

            <details className="zt-fold">
              <summary>
                <FiChevronRight className="zt-fold-icon" aria-hidden /> More
                details
              </summary>
              <div className="zt-fold-body">
                {lead.pitch.benefits.length > 0 && (
                  <ul className="zt-bullets">
                    {lead.pitch.benefits.map((b, i) => (
                      <li key={i}>{b.replace(/\*\*/g, "")}</li>
                    ))}
                  </ul>
                )}
                <dl className="zt-kv">
                  <dt>Rating</dt>
                  <dd>
                    <Rating rating={lead.rating} reviews={lead.reviews} />
                  </dd>
                  <dt>Address</dt>
                  <dd>
                    {lead.area || "Not listed"}{" "}
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="zt-link"
                    >
                      <FiMapPin aria-hidden /> Maps
                    </a>
                  </dd>
                  <dt>Website</dt>
                  <dd>
                    {lead.website ? (
                      <a
                        href={lead.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="zt-link zt-break"
                      >
                        {lead.website
                          .replace(/^https?:\/\/(www\.)?/, "")
                          .replace(/\/$/, "")}{" "}
                        <FiExternalLink aria-hidden />
                      </a>
                    ) : (
                      "None listed"
                    )}
                  </dd>
                  <dt>Search</dt>
                  <dd>
                    {lead.niche} in {lead.city}
                  </dd>
                  <dt>Found</dt>
                  <dd className="zt-tnum">
                    {fullDate(lead.createdAt)},{" "}
                    {lead.source === "terminal"
                      ? "terminal"
                      : lead.source === "telegram"
                        ? "Telegram bot"
                        : "sheet import"}
                  </dd>
                </dl>
                {lead.history.length > 0 && (
                  <ul className="zt-history">
                    {[...lead.history].reverse().map((h, i) => (
                      <li key={i}>
                        <span
                          className="zt-tone-dot"
                          data-tone={statusInfo(h.status).tone}
                          aria-hidden
                        />
                        {statusInfo(h.status).label}
                        <span className="zt-faint zt-mono">
                          {fullDate(h.at)}, {clock(h.at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </details>
          </div>
        )}
      </aside>
    </>
  );
}
