import { copyFile, mkdir, readFile, readdir, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Job, Lead, Reel } from "./types";

// Z Terminal's database: three JSON files in a data folder that lives OUTSIDE the deployed code,
// so a deploy never touches it (same approach as /dsa).
//
//   <data dir>/jobs.json    every run of an automation (progress steps, result ids)
//   <data dir>/reels.json   every reel package, keyed by id
//   <data dir>/leads.json   every lead, keyed by Google place id
//   <data dir>/snapshots/YYYY-MM-DD/*.json   one copy per day, last 14 days kept
//
// The folder is TERMINAL_DATA_DIR if set, else ~/z-terminal-data. Writes are atomic (temp file + rename)
// and queued one at a time, so two quick clicks can never corrupt a file.

export type Collections = {
  jobs: Record<string, Job>;
  reels: Record<string, Reel>;
  leads: Record<string, Lead>;
};
type Name = keyof Collections;

const SNAPSHOTS_KEPT = 14;

// ───────────────────────── Data folder (first writable candidate wins)

let dirPromise: Promise<string> | null = null;
export function dataDir(): Promise<string> {
  if (!dirPromise) {
    dirPromise = (async () => {
      const candidates = [
        process.env.TERMINAL_DATA_DIR,
        path.join(os.homedir(), "z-terminal-data"),
        path.join(process.cwd(), "..", "z-terminal-data"),
        path.join(process.cwd(), ".z-terminal-data"), // last resort: inside the app folder, may not survive a deploy
      ].filter((d): d is string => !!d);
      for (const dir of candidates) {
        try {
          await mkdir(dir, { recursive: true });
          const probe = path.join(dir, ".write-test");
          await writeFile(probe, "ok");
          await unlink(probe);
          return dir;
        } catch {
          // not writable here, try the next one
        }
      }
      throw new Error("No writable folder for Z Terminal data");
    })().catch((e) => {
      dirPromise = null;
      throw e;
    });
  }
  return dirPromise;
}

// ───────────────────────── Reading (cached until the file changes on disk)

const cache = new Map<Name, { mtimeMs: number; data: unknown }>();

async function load<N extends Name>(name: N): Promise<Collections[N]> {
  const file = path.join(await dataDir(), `${name}.json`);
  let mtimeMs: number;
  try {
    mtimeMs = (await stat(file)).mtimeMs;
  } catch {
    return {} as Collections[N]; // file not created yet = empty collection
  }
  const hit = cache.get(name);
  if (hit && hit.mtimeMs === mtimeMs) return hit.data as Collections[N];
  const data = JSON.parse(await readFile(file, "utf8")) as Collections[N];
  cache.set(name, { mtimeMs, data });
  return data;
}

/** Read a whole collection. Treat the result as read-only; change data through `update`. */
export async function read<N extends Name>(name: N): Promise<Collections[N]> {
  await queue; // never read half-way through a queued write
  return load(name);
}

// ───────────────────────── Writing (one at a time, atomic, with a daily snapshot)

let queue: Promise<unknown> = Promise.resolve();

/**
 * Change a collection. `fn` gets a fresh copy, mutates it, and may return a value that is passed back.
 * Example: await update("leads", (leads) => { leads[id].status = "called"; });
 */
export function update<N extends Name, R>(name: N, fn: (data: Collections[N]) => R): Promise<R> {
  const run = queue.then(async () => {
    const dir = await dataDir();
    const data = structuredClone(await load(name));
    const result = fn(data);
    await snapshotOncePerDay(dir, name);
    const file = path.join(dir, `${name}.json`);
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, JSON.stringify(data));
    await rename(tmp, file);
    cache.delete(name);
    return result;
  });
  queue = run.catch(() => undefined); // a failed write must not block the next one
  return run;
}

async function snapshotOncePerDay(dir: string, name: Name) {
  const day = new Date().toISOString().slice(0, 10);
  const snapDir = path.join(dir, "snapshots", day);
  const target = path.join(snapDir, `${name}.json`);
  try {
    await stat(target);
    return; // already have today's copy
  } catch {
    // no copy yet today
  }
  try {
    await mkdir(snapDir, { recursive: true });
    await copyFile(path.join(dir, `${name}.json`), target);
  } catch {
    return; // nothing to snapshot yet (first ever write)
  }
  try {
    const days = (await readdir(path.join(dir, "snapshots"))).sort();
    for (const old of days.slice(0, Math.max(0, days.length - SNAPSHOTS_KEPT))) {
      await rm(path.join(dir, "snapshots", old), { recursive: true, force: true });
    }
  } catch {
    // pruning is best-effort
  }
}

/** Short random id for jobs, reels and notes. */
export function newId(prefix: string): string {
  const t = Date.now().toString(36);
  const r = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${t}${r}`;
}
