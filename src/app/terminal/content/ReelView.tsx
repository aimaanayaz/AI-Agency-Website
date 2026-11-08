"use client";

import { useEffect, useState } from "react";
import { FiArrowLeft, FiBookOpen, FiChevronRight, FiExternalLink, FiHeart, FiTrash2, FiX } from "react-icons/fi";
import { parseScript, spokenText } from "@/lib/terminal/script";
import type { Reel } from "@/lib/terminal/types";
import { CopyButton, api, copyText, shortDate, useToast } from "../_components/ui";

// One reel, in recording order: hook, script, caption. Everything else is folded under "More details".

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
    "",
    "CAPTION",
    r.caption,
    r.firstComment ? `\nFIRST COMMENT\n${r.firstComment}` : "",
    r.keyword ? `\nKEYWORD: ${r.keyword}` : "",
  ]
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
    if (!window.confirm(`Delete "${reel.title}"? The Google Sheet copy stays.`)) return;
    try {
      await api(`reels/${reel.id}`, { method: "DELETE" });
      onDelete(reel.id);
      toast("Deleted");
    } catch (e) {
      toast((e as Error).message, "err");
    }
  };

  const duration = s.duration || reel.duration;
  // The hook is the first thing he says, so it leads the script (set larger) instead of being shown twice.
  const spoken = s.hook && s.lines[0] !== s.hook ? [s.hook, ...s.lines] : s.lines;

  return (
    <article className="zt-reel">
      <button type="button" className="zt-btn zt-btn-sm zt-btn-ghost zt-back" onClick={onBack}>
        <FiArrowLeft aria-hidden /> All reels
      </button>

      <h2 className="zt-reel-title">{reel.title}</h2>
      <p className="zt-reel-meta">
        {shortDate(reel.createdAt)}, {SOURCE_LABEL[reel.source]}
        {duration ? `, ${duration}` : ""}
      </p>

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
          <FiBookOpen aria-hidden /> Read
        </button>
        <CopyButton text={spokenText(reel.scriptRaw)} label="Copy script" />
        <CopyButton text={packageText(reel)} label="Copy all" />
      </div>

      <section className="zt-section">
        <h3 className="zt-label">Script</h3>
        {spoken.length ? (
          <div className="zt-script">
            {spoken.map((line, i) => (
              <p key={i} className={i === 0 ? "zt-script-hook" : undefined}>
                {line}
              </p>
            ))}
          </div>
        ) : (
          <p className="zt-faint">No script was saved for this reel.</p>
        )}
        {s.deliveryNote && <p className="zt-delivery">{s.deliveryNote}</p>}
      </section>

      <section className="zt-section">
        <div className="zt-section-head">
          <h3 className="zt-label">Caption</h3>
          <CopyButton text={[reel.caption, reel.hashtags].filter(Boolean).join("\n\n")} />
        </div>
        <p className="zt-pre">{reel.caption || <span className="zt-faint">No caption.</span>}</p>
        {reel.hashtags && <p className="zt-hashtags">{reel.hashtags}</p>}
        {(reel.firstComment || reel.keyword) && (
          <dl className="zt-kv zt-mt">
            {reel.firstComment && (
              <>
                <dt>First comment</dt>
                <dd>{reel.firstComment}</dd>
              </>
            )}
            {reel.keyword && (
              <>
                <dt>Keyword</dt>
                <dd>
                  <button type="button" className="zt-keyword" onClick={() => copyText(reel.keyword).then(() => toast("Keyword copied"))}>
                    {reel.keyword}
                  </button>
                </dd>
              </>
            )}
          </dl>
        )}
      </section>

      <details className="zt-fold zt-mt">
        <summary>
          <FiChevronRight className="zt-fold-icon" aria-hidden /> More details
        </summary>
        <div className="zt-fold-body">
          {reel.kind === "remake" && reel.sourceUrl && (
            <p>
              <a className="zt-link" href={reel.sourceUrl} target="_blank" rel="noopener noreferrer">
                Original reel{reel.analysis?.username ? ` by @${reel.analysis.username}` : ""} <FiExternalLink aria-hidden />
              </a>
            </p>
          )}
          {reel.angle && <p className="zt-muted">{reel.angle}</p>}
          {reel.inspiration && <p className="zt-faint zt-small">Inspired by {reel.inspiration}</p>}
          {reel.analysis?.topicSummary && <p className="zt-muted">{reel.analysis.topicSummary}</p>}
          {[reel.pillar, reel.virality && `${reel.virality} virality`, reel.difficulty && `${reel.difficulty} to record`].filter(Boolean).length > 0 && (
            <p className="zt-faint zt-small">
              {[reel.pillar, reel.virality && `${reel.virality} virality`, reel.difficulty && `${reel.difficulty} to record`].filter(Boolean).join(", ")}
            </p>
          )}
          <label className="zt-label" htmlFor={`notes-${reel.id}`}>
            Notes
          </label>
          <textarea
            id={`notes-${reel.id}`}
            className="zt-textarea"
            rows={2}
            placeholder="How did it do?"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => notes !== reel.notes && patch({ notes })}
          />
          <button type="button" className="zt-btn zt-btn-sm zt-btn-ghost zt-btn-danger" onClick={remove}>
            <FiTrash2 aria-hidden /> Delete reel
          </button>
        </div>
      </details>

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
        {s.lines.map((line, i) => (
          <p key={i} className={i === 0 ? "zt-read-hook" : ""}>
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}
