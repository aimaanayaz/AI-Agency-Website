"use client";

import { useEffect, useState } from "react";
import { FiArrowLeft, FiBookOpen, FiExternalLink, FiHeart, FiTrash2, FiX } from "react-icons/fi";
import { parseScript, spokenText } from "@/lib/terminal/script";
import type { Reel } from "@/lib/terminal/types";
import { CopyButton, api, clock, copyText, fullDate, useToast } from "../_components/ui";

// One reel package, laid out for recording: hook, the script line by line, then the caption package.

const SOURCE_LABEL: Record<Reel["source"], string> = {
  terminal: "Terminal",
  telegram: "Telegram",
  auto: "Auto 9:30",
  import: "Sheet import",
};

export function packageText(r: Reel): string {
  const s = parseScript(r.scriptRaw);
  return [
    r.title,
    "",
    "HOOK",
    s.hook,
    "",
    "SCRIPT",
    ...s.lines,
    s.duration ? `\nDuration: ${s.duration || r.duration}` : "",
    s.deliveryNote ? `Delivery: ${s.deliveryNote}` : "",
    "",
    "CAPTION",
    r.caption,
    "",
    r.firstComment ? `FIRST COMMENT\n${r.firstComment}` : "",
    r.keyword ? `\nKEYWORD: ${r.keyword}` : "",
  ]
    .filter((x) => x !== undefined)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function ReelView({
  reel,
  onChange,
  onDelete,
  onBack,
}: {
  reel: Reel;
  onChange: (r: Reel) => void;
  onDelete: (id: string) => void;
  onBack: () => void;
}) {
  const toast = useToast();
  const s = parseScript(reel.scriptRaw);
  const [notes, setNotes] = useState(reel.notes);
  const [reading, setReading] = useState(false);
  useEffect(() => setNotes(reel.notes), [reel.id, reel.notes]);

  const patch = async (p: Partial<Pick<Reel, "hearted" | "notes">>) => {
    onChange({ ...reel, ...p }); // optimistic
    try {
      const r = await api<{ reel: Reel }>(`reels/${reel.id}`, { method: "PATCH", json: p });
      onChange(r.reel);
    } catch (e) {
      onChange(reel);
      toast((e as Error).message, "err");
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${reel.title}" from the terminal? The Google Sheet copy stays.`)) return;
    try {
      await api(`reels/${reel.id}`, { method: "DELETE" });
      onDelete(reel.id);
      toast("Reel deleted");
    } catch (e) {
      toast((e as Error).message, "err");
    }
  };

  const duration = s.duration || reel.duration;

  return (
    <article className="zt-reel">
      <button type="button" className="zt-btn zt-btn-sm zt-btn-ghost zt-back" onClick={onBack}>
        <FiArrowLeft aria-hidden /> All reels
      </button>

      <header className="zt-reel-head">
        <h2 className="zt-reel-title">{reel.title}</h2>
        <p className="zt-reel-meta">
          {reel.kind === "remake" ? "Remade" : "Generated"} {fullDate(reel.createdAt)}, {clock(reel.createdAt)}, from {SOURCE_LABEL[reel.source]}
        </p>
        <div className="zt-chips">
          {reel.pillar && <span className="zt-chip">{reel.pillar}</span>}
          {reel.virality && <span className="zt-chip">{reel.virality} virality</span>}
          {reel.difficulty && <span className="zt-chip">{reel.difficulty} to record</span>}
          {duration && <span className="zt-chip zt-tnum">{duration}</span>}
          {s.wordCount > 0 && <span className="zt-chip zt-tnum">{s.wordCount} words</span>}
        </div>
        <div className="zt-reel-actions">
          <button
            type="button"
            className={`zt-btn zt-btn-sm zt-heart ${reel.hearted ? "is-on" : ""}`}
            aria-pressed={reel.hearted}
            onClick={() => patch({ hearted: !reel.hearted })}
          >
            <FiHeart aria-hidden /> {reel.hearted ? "Hearted" : "Heart"}
          </button>
          <button type="button" className="zt-btn zt-btn-sm" onClick={() => setReading(true)} disabled={!s.lines.length}>
            <FiBookOpen aria-hidden /> Read mode
          </button>
          <CopyButton text={spokenText(reel.scriptRaw)} label="Copy script" />
          <CopyButton text={packageText(reel)} label="Copy everything" />
          <button type="button" className="zt-btn zt-btn-sm zt-btn-ghost zt-btn-danger zt-push-right" onClick={remove} aria-label="Delete reel">
            <FiTrash2 aria-hidden />
          </button>
        </div>
      </header>

      {s.hook && (
        <section className="zt-hook">
          <h3 className="zt-label">
            Hook <span className="zt-faint">first 3 seconds</span>
          </h3>
          <p className="zt-hook-text">{s.hook}</p>
        </section>
      )}

      <section className="zt-section">
        <h3 className="zt-label">Script</h3>
        {s.lines.length ? (
          <ol className="zt-script">
            {s.lines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        ) : (
          <p className="zt-muted">No script text was saved for this reel.</p>
        )}
        {s.deliveryNote && (
          <p className="zt-note-callout">
            <span className="zt-note-callout-label">Delivery</span> {s.deliveryNote}
          </p>
        )}
      </section>

      <div className="zt-reel-grid">
        <section className="zt-section">
          <div className="zt-section-head">
            <h3 className="zt-label">Caption</h3>
            <CopyButton text={reel.caption} />
          </div>
          <p className="zt-pre">{reel.caption || <span className="zt-muted">No caption.</span>}</p>
          {reel.hashtags && (
            <>
              <div className="zt-section-head zt-mt">
                <h3 className="zt-label">Hashtags</h3>
                <CopyButton text={reel.hashtags} />
              </div>
              <p className="zt-hashtags">{reel.hashtags}</p>
            </>
          )}
          {reel.firstComment && (
            <>
              <div className="zt-section-head zt-mt">
                <h3 className="zt-label">First comment</h3>
                <CopyButton text={reel.firstComment} />
              </div>
              <p>{reel.firstComment}</p>
            </>
          )}
          {reel.keyword && (
            <p className="zt-mt">
              <span className="zt-label">Comment keyword</span>{" "}
              <button type="button" className="zt-keyword" onClick={() => copyText(reel.keyword).then(() => toast("Keyword copied"))}>
                {reel.keyword}
              </button>
            </p>
          )}
        </section>

        <section className="zt-section">
          {reel.kind === "remake" ? (
            <>
              <h3 className="zt-label">Source reel</h3>
              {reel.sourceUrl && (
                <a className="zt-link" href={reel.sourceUrl} target="_blank" rel="noopener noreferrer">
                  {reel.analysis?.username ? `@${reel.analysis.username}` : "Open on Instagram"} <FiExternalLink aria-hidden />
                </a>
              )}
              {reel.analysis && (
                <>
                  <p className="zt-muted zt-small zt-tnum zt-mt-sm">
                    {[reel.analysis.views && `${reel.analysis.views} views`, reel.analysis.likes && `${reel.analysis.likes} likes`, reel.analysis.comments && `${reel.analysis.comments} comments`]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                  {reel.analysis.topicSummary && <p className="zt-mt">{reel.analysis.topicSummary}</p>}
                  {reel.analysis.keyFacts && (
                    <>
                      <h3 className="zt-label zt-mt">Facts kept from the original</h3>
                      <ul className="zt-bullets">
                        {reel.analysis.keyFacts.split(" | ").filter(Boolean).map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    </>
                  )}
                  {reel.analysis.transcript && (
                    <details className="zt-details">
                      <summary>Original transcript</summary>
                      <p className="zt-pre zt-small">{reel.analysis.transcript}</p>
                    </details>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <h3 className="zt-label">Why this reel</h3>
              {reel.angle ? <p>{reel.angle}</p> : <p className="zt-muted">No angle saved.</p>}
              {reel.inspiration && (
                <>
                  <h3 className="zt-label zt-mt">Inspired by</h3>
                  <p className="zt-muted">{reel.inspiration}</p>
                </>
              )}
            </>
          )}

          <h3 className="zt-label zt-mt">Your notes</h3>
          <textarea
            className="zt-textarea"
            rows={3}
            placeholder="How did it do? What would you change?"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => notes !== reel.notes && patch({ notes })}
          />
        </section>
      </div>

      {reading && <ReadMode reel={reel} onClose={() => setReading(false)} />}
    </article>
  );
}

/** Full-screen, big-text script for reading once before recording. Esc or the X closes it. */
function ReadMode({ reel, onClose }: { reel: Reel; onClose: () => void }) {
  const s = parseScript(reel.scriptRaw);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);
  return (
    <div className="zt-read" role="dialog" aria-modal="true" aria-label={`Read mode: ${reel.title}`}>
      <button type="button" className="zt-btn zt-btn-icon zt-read-close" onClick={onClose} aria-label="Close read mode" autoFocus>
        <FiX aria-hidden />
      </button>
      <div className="zt-read-inner">
        <p className="zt-read-title">{reel.title}</p>
        {s.lines.map((line, i) => (
          <p key={i} className={i === 0 ? "zt-read-hook" : ""}>
            {line}
          </p>
        ))}
        {s.deliveryNote && <p className="zt-read-note">{s.deliveryNote}</p>}
      </div>
    </div>
  );
}
