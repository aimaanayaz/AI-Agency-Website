# The site ↔ n8n contract

Every message between zaid.agency and n8n, in one place. If you change a field name on one side, change it here and
on the other side.

## Authentication

One shared secret, sent as the header `x-terminal-secret`, in both directions:

- **site → n8n:** the site reads `TERMINAL_HOOK_SECRET`. The n8n webhook nodes use *Header Auth* with the
  credential **Z Terminal Secret** (header name `x-terminal-secret`). Wrong or missing → n8n answers 403.
- **n8n → site:** every `Report: …` / `Mirror to Terminal` / `Import …` HTTP node uses the same credential.
  The hook (`src/app/terminal/api/hook/route.ts`) compares it with `TERMINAL_HOOK_SECRET` → 401 if different.

To rotate it: put a new value in the n8n credential and in Hostinger's `TERMINAL_HOOK_SECRET` (and `.env.local`),
then restart the app.

## Starting a run (site → n8n)

`POST https://n8n.zaid.agency/webhook/z-terminal-leads`
```json
{
  "job_id": "lj_…", "callback_url": "https://zaid.agency/terminal/api/hook",
  "niche": "aesthetic clinics", "city": "Leeds, UK", "count": 20, "pitch": true,
  "filters": { "minStars": 0, "maxStars": 5, "minReviews": 0, "website": "any|yes|no", "scrape": "on|off" }
}
```

`POST https://n8n.zaid.agency/webhook/z-terminal-content`
```json
{ "job_id": "cj_…", "callback_url": "https://zaid.agency/terminal/api/hook", "mode": "generate|remake", "reel_url": "" }
```

n8n answers `200 {"message":"Workflow was started"}` immediately and does the work in the background.
A request without `job_id` or `callback_url` is ignored (the first Code node returns nothing).

## Reporting back (n8n → site): `POST /terminal/api/hook`

| type | sent by | body |
|---|---|---|
| `progress` | `Report: …` nodes during a terminal run | `{ type, job_id, stage, message }` |
| `failed` | `Report: Idea Failed`, `Report: Scrape Failed` | `{ type, job_id, message }` |
| `done` (leads) | `Report: Done`, `Report: No Leads` | `{ type, kind:"leads", job_id, niche, city, leads:[Lead], message? }` |
| `done` (content) | `Report: Done`, `Report: Remake Done` | `{ type, kind:"content", job_id, reel:Reel }` |
| `mirror` | `Mirror to Terminal` nodes in the Telegram workflows | `{ type, kind, source:"telegram"/"auto", ref, reel }` or `{ …, niche, city, leads:[Lead] }` |
| `import` | `Z Terminal — Backfill` | `{ type, kind:"content", ref, reels:[Reel] }` or `{ type, kind:"leads", ref, leads:[Lead] }` |

`ref` = `<workflow id>:<execution id>`. Messages with the same `ref` are grouped into one run (the Telegram leads
workflow can send twice; the backfill sends leads in chunks of 400).

### Stages (must match `PLANS` in `src/app/terminal/_components/RunTimeline.tsx`)

- Leads: `search` → `reviews` → `scripts` (the last two only when scripts are on; `note` is sent instead when off) → done
- Generate: `scrape` (only when today's intel was missing) → `intel` → `idea` → `script` → done
- Remake: `scraped` → `analyzed` → `script` → done

### Lead (inside `leads`)

```json
{
  "place_id": "ChIJ…", "name": "", "category": "", "area": "", "phone": "+44 …",
  "site_phone": "", "phone_match": true, "rating": 4.6, "reviews": 132, "website": "", "city": "", "niche": "",
  "date": "ISO (backfill only)",
  "pitch": {
    "status": "ok | irrelevant | no_reviews | failed | skipped",
    "note": "why there is no script (irrelevant / failed)",
    "useful_reviews": [{ "stars": 3, "text": "…" }],
    "benefits": ["…"],
    "script": "the cold-call script"
  }
}
```

A lead that already exists keeps its status, notes and history; its details and script are refreshed (a real
script is never replaced by an empty one).

### Reel (inside `reel` / `reels`)

The fields of the workflow's *Assemble Package* node:

```json
{
  "kind": "generate | remake", "title": "", "pillar": "", "hook": "", "angle": "", "inspiration": "",
  "estimated_virality": "", "recording_difficulty": "", "script": "HOOK:\n…\n\nSCRIPT:\n…\n\nTOTAL ESTIMATED DURATION: …\nDELIVERY NOTE: …",
  "duration": "", "caption": "", "hashtags": "", "first_comment": "", "manychat_keyword": "", "created_date": "YYYY-MM-DD",
  "source_url": "(remake)",
  "analysis": { "username": "", "views": "", "likes": "", "comments": "", "transcript": "", "hook": "", "topic_summary": "", "key_facts": "a | b | c" }
}
```

`script` is stored as the raw text and split into hook / lines / duration / delivery note by `src/lib/terminal/script.ts`.
Reels with the same title on the same day are treated as duplicates.

## Responses from the hook

`200 {ok:true, ids:[…]}` · `400` bad body · `401` bad secret · `404` unknown `job_id` · `500` with `{error}`.
The Report and Mirror nodes are set to *continue on error*, so a site outage never breaks a run or a Telegram reply.
