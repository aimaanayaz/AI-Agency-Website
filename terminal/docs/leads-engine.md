# Leads Engine (terminal module)

**Page:** `zaid.agency/terminal/leads` · **n8n:** `Z Terminal — Leads Engine` (IfMFATx28nZFMvcP), webhook
`z-terminal-leads` · **Telegram twin:** `Z Leads Generator` (NrfQ3ekzXYcwlpAr) on the Leads bot.

## What a run does

1. **Search** (stage `search`). Google Places *Text Search* for "`<niche>` in `<city>`", up to 3 pages of 20
   (Google's ceiling is 60 per query), stopping once it has the number you asked for. Drops businesses with no phone,
   anything already in the `Leads Sent` sheet (so nothing is ever found twice, here or on Telegram), and anything
   outside your filters (min/max stars, min reviews, website yes/no). With phone checking on, it opens each
   business's website and looks for its number: *confirmed* when it matches Google's, or shown as a second number
   when the site lists a different one.
2. **Saved to `Leads Sent`** (command `terminal`), which keeps the Telegram bot's no-duplicates promise.
3. **Reviews** (stage `reviews`, only with scripts on). Apify `compass/google-maps-reviews-scraper`, lowest-rated
   first, 40 per business, in groups of 20 businesses. Keeps the 2–4 star reviews that have text.
4. **Scripts** (stage `scripts`). For each lead with usable reviews, Gemini 3.5 Flash gets the AI Clinic OS product
   spec, the business details, its website text and the reviews, and returns:
   - whether any review shows a problem the product actually fixes (missed calls, hard to book, no follow-up,
     no-shows, slow replies…). Clinical complaints are ignored on purpose;
   - which reviews to bring up, which modules fit, and a short (<180 words), non-salesy cold-call script for
     Aimaan, built on the "honest take on something I built" ask. It never offers anything free.
   If nothing is relevant it says so (`irrelevant`) instead of inventing a pitch.
5. **Done.** Every lead is saved in the terminal with its pitch.

Scripts off = steps 3–4 are skipped (faster, no Apify/Gemini cost).

## Calling from the terminal

- Click a lead → drawer with **Call** (opens the phone dialer), the website's alternative number if different,
  **status**, **follow-up date**, the **cold-call script**, **reviews you can bring up**, **what fits them**,
  details (rating, address + Maps, website), **notes** and the **status history**.
- Keys in the drawer: `1`–`8` set status, `J`/`K` (or ↓/↑) next/previous lead, `Esc` close.
- Statuses: New · Called · Not picked · Call back · Interested · Meeting booked · Not interested · Wrong number.
  The last three count as *closed*: those leads sink to the bottom and fade.
- Follow-up dates show as *Follow-up due* (chip + hub warning) on and after the date, until the lead is closed.
- Filter by status, by run (each search is a "run"), or search name / phone / city / niche. **CSV** exports
  what you are looking at (all leads or the selected run), including notes and scripts.

To change the statuses: `LEAD_STATUSES` in `src/lib/terminal/modules.ts`. Keep the `key`s of statuses already in use,
or existing leads lose theirs.

## Telegram leads in the terminal

The Telegram bot's runs are mirrored by the `Terminal Mirror Payload` + `Mirror to Terminal` nodes (after the leads are
sent to Telegram), so `/find`, `/leads`, `/leadsin`, `/leadsfor` results appear as runs labelled "Telegram · …",
with their scripts, ready to be marked. The bot's `/set` filters stay separate from the terminal's form.

## Costs per run

1–3 Places Text Search calls (+ one website fetch per lead when checking phones). With scripts: one Apify reviews run
per 20 leads, one Gemini call per lead with usable reviews. A 60-lead run with scripts takes roughly 5–15 minutes.
