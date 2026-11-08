import type { NextRequest } from "next/server";
import { SYSTEMS } from "./modules";

// Everything the site says to n8n.
//
// STARTING a run: POST {N8N_WEBHOOK_BASE}/<path> with the x-terminal-secret header. The n8n workflow answers
// at once ("Workflow was started") and then works in the background, reporting each step to
// /terminal/api/hook (see src/app/terminal/api/hook/route.ts for every message type).
//
// READING status (optional): with N8N_API_KEY set, the hub's systems panel shows whether each background
// workflow is active and how its last run went. Without it the panel just lists them.

const WEBHOOK_BASE = (process.env.N8N_WEBHOOK_BASE || "https://n8n.zaid.agency/webhook").replace(/\/$/, "");
const API_BASE = (process.env.N8N_API_URL || "https://n8n.zaid.agency").replace(/\/$/, "") + "/api/v1";

export const WEBHOOKS = {
  leads: "z-terminal-leads",
  content: "z-terminal-content",
} as const;

/** Where n8n should send progress. On the live site this is always https://zaid.agency/terminal/api/hook. */
export function callbackUrl(req: NextRequest): string {
  if (process.env.TERMINAL_CALLBACK_URL) return process.env.TERMINAL_CALLBACK_URL;
  if (process.env.NODE_ENV === "production") return "https://zaid.agency/terminal/api/hook";
  const proto = req.headers.get("x-forwarded-proto") || "http";
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "localhost:3000";
  return `${proto}://${host}/terminal/api/hook`;
}

/** True when the callback URL points at this laptop, which n8n on the VPS cannot reach. */
export function callbackIsLocal(url: string): boolean {
  return /\/\/(localhost|127\.|0\.0\.0\.0|192\.168\.|10\.)/.test(url);
}

export async function startWorkflow(path: string, body: Record<string, unknown>): Promise<void> {
  const secret = process.env.TERMINAL_HOOK_SECRET;
  if (!secret) throw new Error("TERMINAL_HOOK_SECRET is not set on the server, so n8n cannot be started.");
  let res: Response;
  try {
    res = await fetch(`${WEBHOOK_BASE}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-terminal-secret": secret },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch (e) {
    throw new Error(`Could not reach n8n (${(e as Error).message}). Is the VPS up?`);
  }
  if (res.status === 404) {
    throw new Error("n8n answered 404: the Z Terminal workflow is not active. Open n8n and switch it on.");
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error("n8n refused the request: TERMINAL_HOOK_SECRET does not match the n8n credential.");
  }
  if (!res.ok) throw new Error(`n8n answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

// ───────────────────────── Systems panel

export interface SystemStatus {
  id: string;
  name: string;
  trigger: string;
  what: string;
  active: boolean | null; // null = unknown (no API key or n8n unreachable)
  lastRun: { status: string; startedAt: string } | null;
}

let systemsCache: { at: number; data: SystemStatus[] } | null = null;

export async function systemsStatus(): Promise<{ live: boolean; systems: SystemStatus[] }> {
  const base = SYSTEMS.map((s) => ({ ...s, active: null, lastRun: null }) as SystemStatus);
  const key = process.env.N8N_API_KEY;
  if (!key) return { live: false, systems: base };
  if (systemsCache && Date.now() - systemsCache.at < 60_000) return { live: true, systems: systemsCache.data };

  const get = async (p: string) => {
    const r = await fetch(API_BASE + p, {
      headers: { "X-N8N-API-KEY": key, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`n8n API ${r.status}`);
    return r.json();
  };

  try {
    const data = await Promise.all(
      base.map(async (s) => {
        const [wf, ex] = await Promise.all([
          get(`/workflows/${s.id}`).catch(() => null),
          get(`/executions?workflowId=${s.id}&limit=1`).catch(() => null),
        ]);
        const last = ex?.data?.[0];
        return {
          ...s,
          active: wf ? !!wf.active : null,
          lastRun: last ? { status: String(last.status), startedAt: String(last.startedAt) } : null,
        };
      }),
    );
    systemsCache = { at: Date.now(), data };
    return { live: true, systems: data };
  } catch {
    return { live: false, systems: base };
  }
}
