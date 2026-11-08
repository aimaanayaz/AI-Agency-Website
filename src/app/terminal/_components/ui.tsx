"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { FiCheck, FiCopy, FiStar } from "react-icons/fi";

// Small pieces every terminal page uses: the API helper, toasts, copy buttons and time formatting.

// ───────────────────────── API

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(status: number, message: string, data: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

/** fetch() for /terminal/api. Adds the x-zt header, parses JSON, throws ApiError with the server's message. */
export async function api<T = Record<string, unknown>>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(`/terminal/api/${path}`, {
    ...rest,
    headers: { "x-zt": "1", ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...rest.headers },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 401) {
    // the cookie expired or the PIN changed: show the gate again
    window.location.reload();
  }
  if (!res.ok) throw new ApiError(res.status, String(data.error || `Request failed (${res.status})`), data);
  return data as T;
}

// ───────────────────────── Toasts

type Toast = { id: number; text: string; tone: "ok" | "err" };
const ToastCtx = createContext<(text: string, tone?: "ok" | "err") => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "err" ? 5200 : 2600);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="zt-toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`zt-toast ${t.tone === "err" ? "is-err" : ""}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ───────────────────────── Copy

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // old browsers / insecure context fallback
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function CopyButton({ text, label = "Copy", className = "", small = true }: { text: string; label?: string; className?: string; small?: boolean }) {
  const [done, setDone] = useState(false);
  const toast = useToast();
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className={`zt-btn ${small ? "zt-btn-sm" : ""} zt-btn-ghost ${className}`}
      disabled={!text}
      onClick={async () => {
        if (await copyText(text)) {
          setDone(true);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setDone(false), 1400);
        } else toast("Could not copy. Select the text and copy it by hand.", "err");
      }}
    >
      {done ? <FiCheck aria-hidden /> : <FiCopy aria-hidden />}
      <span>{done ? "Copied" : label}</span>
    </button>
  );
}

// ───────────────────────── Loading + small displays

/** Placeholder rows shaped like the list that is loading (no spinners in the middle of content). */
export function SkeletonRows({ rows = 4, avatar = false, label = "Loading" }: { rows?: number; avatar?: boolean; label?: string }) {
  return (
    <div className="zt-skel-list" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="zt-skel-row">
          {avatar && <span className="zt-skel zt-skel-avatar" />}
          <span className="zt-skel-lines">
            <span className="zt-skel" style={{ width: `${62 - ((i * 13) % 24)}%` }} />
            <span className="zt-skel zt-skel-sub" style={{ width: `${34 + ((i * 7) % 16)}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Google rating as icon + number + review count. */
export function Rating({ rating, reviews }: { rating: number | null; reviews?: number }) {
  if (rating == null) return <span className="zt-faint">No rating</span>;
  return (
    <span className="zt-rating zt-tnum">
      <FiStar aria-hidden className="zt-rating-icon" />
      {rating}
      {reviews != null && <span className="zt-faint"> ({reviews})</span>}
      <span className="zt-sr">{` stars${reviews != null ? ` from ${reviews} reviews` : ""}`}</span>
    </span>
  );
}

// ───────────────────────── Time

const IST = "Asia/Kolkata";

export function timeAgo(iso?: string | null): string {
  if (!iso) return "";
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return shortDate(iso);
}

export const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: IST, day: "2-digit", month: "short" }).format(new Date(iso));

export const fullDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: IST, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

export const clock = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

export function elapsed(fromIso: string, toIso?: string): string {
  const s = Math.max(0, Math.round(((toIso ? Date.parse(toIso) : Date.now()) - Date.parse(fromIso)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Re-renders the caller every `ms` (for live elapsed timers). */
export function useTick(ms: number, on = true) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms, on]);
}

export const initials = (name: string) =>
  name
    .replace(/[^A-Za-z0-9À-ɏ\s]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";
