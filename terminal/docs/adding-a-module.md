# Adding the next automation to the terminal

Example: you want the AI News Researcher or a new "Cold Email" engine runnable from the terminal.

## 1. The n8n workflow

Make a copy of the Telegram/scheduled workflow called `Z Terminal — <Name>` (or add it to `build_workflows.py` like
the other two, so it can be regenerated):

1. Replace the trigger with a **Webhook** node: POST, path `z-terminal-<slug>`, *Header Auth* → credential
   **Z Terminal Secret**, *Respond: Immediately*.
2. First node after it: a Code node that reads `$json.body` and returns `{ job_id, callback_url, …inputs }`.
   Return `[]` if `job_id` or `callback_url` is missing.
3. Replace every "send to Telegram" node with an **HTTP Request** POST to
   `{{ $('<first code node>').first().json.callback_url }}`, *Generic credential → Header Auth → Z Terminal Secret*,
   *On error: continue*, body `{ type:'progress', job_id, stage:'<key>', message:'<what just happened>' }`.
   Make sure the node gets **one** item (put a Code node that returns one item in front if needed), or it reports
   once per item.
4. Last node: `{ type:'done', kind:'<slug>', job_id, …results }`. On a dead end: `{ type:'failed', job_id, message }`.
5. Activate it.

## 2. The site

1. `src/lib/terminal/types.ts`: add the kind to `JobKind` and a type for its records.
2. `src/lib/terminal/store.ts`: add a collection to `Collections` if it stores records.
3. `src/lib/terminal/n8n.ts`: add the webhook path to `WEBHOOKS`.
4. `src/app/terminal/api/jobs/route.ts`: validate its inputs and build its label + payload in `POST`.
   Add its stale timeout in `STALE_AFTER_MS` (`src/lib/terminal/ingest.ts`).
5. `src/app/terminal/api/hook/route.ts`: handle `type:"done", kind:"<slug>"` (save the records, `finishJob`).
6. `src/app/terminal/_components/RunTimeline.tsx`: add its `PLANS` entry (stage keys = the ones n8n sends).
7. `src/lib/terminal/modules.ts`: add it to `MODULES` (this adds it to the nav), and a card in
   `src/app/terminal/_components/Hub.tsx`.
8. The page: `src/app/terminal/<slug>/page.tsx` + a client component. Reuse `useJob` for start/poll/resume,
   `RunTimeline` for progress, and the `zt-*` classes from `terminal.css`.
9. Document it in `terminal/docs/<slug>.md` and add a line to `terminal/README.md`.

## Only want it on the systems panel?

Scheduled workflows that you just want to *see* go in `SYSTEMS` in `modules.ts` (n8n workflow id, name, when it runs,
one line on what it does). The panel shows whether it is active and how its last run went (needs `N8N_API_KEY`).
