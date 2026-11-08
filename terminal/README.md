# Z Terminal

`zaid.agency/terminal` is Aimaan's private control room for the agency's automations. Until now they only ran
through Telegram bots. The terminal runs the same automations from a web page, shows the results properly, and keeps
a database of everything they have ever produced: reels you can heart, and leads you can mark as called, not picked,
not interested and so on.

| Page | What it does |
|---|---|
| `/terminal` | Overview: numbers for each engine, runs in progress, recent runs (terminal, Telegram and the 9:30 auto run), status of the background n8n workflows |
| `/terminal/content` | **Content Engine**: generate today's reel or remake any reel; library of every reel with heart, search, notes, read mode for recording |
| `/terminal/leads` | **Leads Engine**: niche + city + how many; database of every lead with cold-call script, status, follow-up date, notes, CSV export |

Per-engine docs: [docs/content-engine.md](docs/content-engine.md) · [docs/leads-engine.md](docs/leads-engine.md).
How the site and n8n talk: [docs/n8n-contract.md](docs/n8n-contract.md). Adding the next automation: [docs/adding-a-module.md](docs/adding-a-module.md).

---

## How it works

```
 Browser (/terminal, PIN cookie)
   │  POST /terminal/api/jobs  {kind, ...inputs}
   ▼
 Next.js on Hostinger ───────────────►  n8n on the VPS  (n8n.zaid.agency)
   │  creates a job (status running)      POST /webhook/z-terminal-leads | z-terminal-content
   │                                      header x-terminal-secret
   │                                      answers "started" at once, then works for 1–15 min
   │                                                │
   │  ◄──────────── POST /terminal/api/hook ────────┘  progress steps, then done / failed
   │                 header x-terminal-secret            (same secret)
   ▼
 ~/z-terminal-data/  jobs.json · reels.json · leads.json · snapshots/   (outside the deployed code)
   ▲
   │  the page polls GET /terminal/api/jobs/<id> every 2.5 s and shows each step live
```

The Telegram bots keep working exactly as before. They also send a copy of every run to the same hook
("Mirror to Terminal" nodes), so the terminal's database contains everything, whichever way it was started.

### The pieces

| Where | What |
|---|---|
| `src/app/terminal/` | The pages. `layout.tsx` does the PIN check for every page. `_components/` holds the shell, gate, timeline, helpers. `content/` and `leads/` are the two engines. `terminal.css` is the whole look (all classes start with `zt-`). |
| `src/app/terminal/api/` | The API. `hook/` is the only door n8n uses. `jobs/` starts and polls runs. `reels/`, `leads/` read and edit the database. `overview/` feeds the hub. `unlock/`, `lock/` handle the PIN. |
| `src/lib/terminal/` | Server logic. `store.ts` = the JSON database. `auth.ts` = PIN + secret. `n8n.ts` = starting workflows + systems status. `ingest.ts` = turning n8n payloads into records. `modules.ts` = **the registry** (engines, background systems, lead statuses, niche/city suggestions). `script.ts` = parses scripts for display. `types.ts` = all shapes. |
| `src/components/SiteChrome.tsx` | Turns off the marketing site's smooth scroll, noise and custom cursor under `/terminal`. |
| n8n | `Z Terminal — Leads Engine` (IfMFATx28nZFMvcP), `Z Terminal — Content Engine` (IwyARg5QjzLyfP46), `Z Terminal — Backfill` (tOGJyCFQnSz7J6Gn, manual), credential `Z Terminal Secret`. Mirror nodes inside `Z Leads Generator` and `Z SYSTEM-03 Reel Generator`. |
| `terminal/n8n/` | `build_workflows.py` regenerates all of the above from the live Telegram workflows. The `.json` files are redacted snapshots for reference (API keys removed), not for importing. |

### The database

Three JSON files in `~/z-terminal-data` on the Hostinger account (override with `TERMINAL_DATA_DIR`):

- `jobs.json`: every run. Steps with timestamps, the result ids, errors.
- `reels.json`: every reel package, by id.
- `leads.json`: every lead, by Google place id (so one business can never appear twice).
- `snapshots/YYYY-MM-DD/`: a copy of each file the first time it changes each day. The last 14 days are kept.
- `secret.key`: signs the PIN cookie. Deleting it signs every device out; nothing else is lost.

Writes are atomic (temp file + rename) and queued one at a time. To restore a day: stop the app, copy the files
from `snapshots/<day>/` over the live ones, start the app. A deploy never touches this folder.

The Google Sheets are still written by the workflows (the content engine needs its sheet to avoid repeating ideas,
the leads engine needs `Leads Sent` so a business is never found twice). The terminal's files are the working
database for statuses, hearts and notes. The sheets stay as the engines' memory.

---

## Setup (once)

**Before you start:** the PIN and the secret are already in `web/.env.local` on the laptop (generated when this was
built). The n8n workflows are already created and active. The steps below put the site live.

1. **Hostinger environment variables.** hPanel → your Node.js app → Environment variables. Add:
   - `TERMINAL_PIN`: copy from `.env.local` (or choose your own; changing it later signs every device out)
   - `TERMINAL_HOOK_SECRET`: copy from `.env.local`. **Must be exactly** the value in n8n's `Z Terminal Secret` credential.
   - `N8N_API_KEY` (optional): n8n → Settings → n8n API → Create an API key, label it "zaid.agency terminal". Only
     used to *read* workflow status for the hub. Without it the systems panel just lists the workflows.
2. **Deploy:** commit and push `main` as usual, then restart the app in hPanel (Hostinger needs the manual restart).
3. **Open** `https://zaid.agency/terminal`, enter the PIN. Each device asks once.
4. **Load the history (once):** n8n → open `Z Terminal — Backfill` → *Execute workflow*. It reads the Scripts,
   Captions, Calendar and Leads Sent sheets and posts them to the terminal. Reels arrive with their caption package,
   old leads arrive as *New* without a script. Running it twice is harmless: reels already present (same title, same
   day) are skipped and leads merge by place id.

**Gotchas**
- Testing on the laptop (`npm run dev`): pages, PIN, database and editing all work, but a run you start there will
  never finish there. n8n on the VPS cannot reach your laptop, so its reports go nowhere. The page warns you.
  Test runs on the live site.
- Only one run per engine at a time (a second click is refused with "already in progress").
- A run that sends no news for 10 min (content) or 25 min (leads) is marked failed automatically. Look in n8n →
  Executions for that workflow to see which node broke.
- `TERMINAL_HOOK_SECRET` wrong on either side → starting a run says "n8n refused the request", or runs never
  finish because the hook answers 401 (visible on the Report nodes in the n8n execution).

---

## Everyday use

- **Generate a reel:** Content → *Generate today's reel*. Watch the steps; the reel opens when ready. Heart the
  good ones. *Read mode* shows the script in big text for reading once before you record in the car.
- **Remake a reel:** Content → *Remake a reel* → paste the link.
- **Find leads:** Leads → niche, city (empty = surprise me), how many, scripts on/off, optional filters → *Find*.
  When it finishes the list switches to that run.
- **Call session:** click a lead, press *Call*, then press a number key for the outcome: `1` New, `2` Called,
  `3` Not picked, `4` Call back, `5` Interested, `6` Meeting booked, `7` Not interested, `8` Wrong number.
  `J`/`K` move to the next/previous lead. Add a follow-up date and they show under *Follow-up due* on that day.
- **Export:** Leads → CSV (all, or just the selected run).

## Troubleshooting

| Symptom | Look at |
|---|---|
| PIN screen says the PIN is not set | `TERMINAL_PIN` missing on Hostinger, or the app was not restarted after adding it |
| "Could not reach n8n" | VPS or n8n down: `ssh` in, `sudo systemctl status n8n` (see the `vps` skill) |
| "n8n answered 404: … not active" | n8n → the `Z Terminal — …` workflow → toggle Active on |
| Run stuck, then "No word from n8n" | n8n → Executions → that workflow → the red node. Common: Gemini quota, Apify credit, Google Sheets rate limit |
| Run finished in n8n but nothing in the terminal | The `Report: Done` node's output in that execution: 401 = secret mismatch, 404 = site not deployed, 5xx = the site's logs |
| Telegram runs not showing | The `Mirror to Terminal` node in the Telegram workflow's execution (same causes as above) |
| Hub says "set N8N_API_KEY" | Optional. Add the key to Hostinger to see live workflow status |

## Design rules

The terminal is a work tool, so it follows the client Leads UI's system (`Claude Code/Z Agency Leads UI/DESIGN.md`):
near-black ground, white hairlines, Inter, one violet accent, 10px radius. Polished on 2026-11-08 with
`/impeccable` + `/taste`, then simplified the same day at Aimaan's request ("very simple, things in the middle").
Keep these when you change anything:

- **Simple first.** One centered column (`--col: 820px`) on every page, top bar aligned to it. Page = title,
  one control box, the list. No description paragraphs or helper text; extras go in a collapsed "More details".
- **Content page:** one input + one button. Empty input generates; a pasted reel link remakes.
- **Leads page:** one row (niche, city, count, Find leads). Scripts and filters are small options under it.

- **One accent, for state only:** current page, selected row, focus, running, hearted. Never decoration (hashtags,
  chips and icons stay neutral). Status colours (green/amber/red) only mean a lead status or a failure.
- **No labels above headings** (no breadcrumbs, dates or kickers over a title). Meta goes on one plain line *under* the title.
- **Section labels are sentence case** (`.zt-label`), never uppercase-tracked.
- **No big-number stat tiles.** The overview tiles list real items (latest reels, who to call next).
- **Mono only for data:** times, durations, commands (`<code>`), the comment keyword. Not for prose or credits.
- **Icons from react-icons/fi only**, never unicode stand-ins (no ★ ✓ ›). Ratings use `<Rating>`.
- **No em/en dashes in UI copy.** Write "2 to 4", or use a comma.
- **Dots only when they carry state** (a system's active/failed). No dot on every row.
- **Loading = skeletons** (`<SkeletonRows>`) shaped like the content, not "Loading…" text or spinners in content.

## Changing things

- **Prompts / AI logic:** change them in the Telegram workflows (the source of truth), then run
  `python terminal/n8n/build_workflows.py` to regenerate the terminal workflows from them. It refuses to run (and
  says which line) if a node it patches was changed in a way it does not recognise. Hand edits made directly to
  the `Z Terminal — …` workflows are overwritten by the next build.
- **Lead statuses, niche/city suggestions, the hub's list of background systems:** `src/lib/terminal/modules.ts`.
- **Look:** `src/app/terminal/terminal.css` (tokens at the top).
- **Run steps shown in the timeline:** `PLANS` in `src/app/terminal/_components/RunTimeline.tsx` + the matching
  `Report: …` nodes in the n8n workflow (same `stage` names).
