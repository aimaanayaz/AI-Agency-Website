# Content Engine (terminal module)

**Page:** `zaid.agency/terminal/content` · **n8n:** `Z Terminal — Content Engine` (IwyARg5QjzLyfP46),
webhook `z-terminal-content` · **Telegram twin:** `Z SYSTEM-03 Reel Generator` (nY93O4gc9PT7vkmT) on the Z Content Bot.

## What it makes

One ready-to-record talking-head reel for @zaid.agency's brand: title, pillar, virality estimate, recording
difficulty, the hook (first 3 seconds), a 60–110 word script split into spoken lines, estimated duration, a delivery
note, and the caption package (caption, 15–20 hashtags, first comment, comment keyword).

## The two modes

### Generate from intel
1. **Freshness check.** Reads `Competitor_Reels` and `AI_News`. If nothing was scraped today it runs
   `Z SYSTEM-00 Instagram Scraper` and/or `Z SYSTEM-02 AI News Researcher` first (stage `scrape`, 1–3 min).
   Those scrapers post their own progress to the Telegram group, as they always have.
2. **Intel** (stage `intel`): top 10 competitor reels of the last 7 days (with transcripts and visual hooks), AI news
   from the last 3 days, the `Brand_Bible`, and the last 40 calendar titles (so ideas never repeat).
3. **Idea** (stage `idea`): Gemini 3 Flash picks ONE idea as JSON.
4. **Script** (stage `script`): Gemini 3 Flash writes the script in the required HOOK / SCRIPT / DURATION / DELIVERY format.
5. **Caption:** Gemini 2.5 Flash writes the caption package as JSON.
6. **Saved** to `Weekly_Content_Calendar` (status GENERATED), `Scripts` and `Captions` in the *Z Content Engine*
   Google Sheet, exactly like a Telegram `/generate`, then sent to the terminal.

### Remake a reel
1. Apify `instagram-scraper` pulls the reel (caption, numbers, video URL) → stage `scraped`.
2. The video (≤14 MB) goes to Gemini 2.5 Flash, which returns transcript, on-screen text, shot structure, hook, CTA,
   summary and key facts → stage `analyzed`.
3. Gemini 3 Flash rewrites the same content in your voice (keeps every fact, never copies sentences) → stage `script`.
4. Caption package, saved to `Scripts` + `Captions` (pillar `Remake`), sent to the terminal with the analysis.

The prompts are copied from the Telegram workflow by `terminal/n8n/build_workflows.py`. To change a prompt, change it in
`Z SYSTEM-03 Reel Generator`, then re-run the builder.

> The Telegram workflow's node labels still say "Claude Opus" / "Claude Sonnet"; the calls actually go to Gemini.
> The terminal workflow uses the honest names (`Gemini Idea`, `Gemini Script`).

## In the terminal

- **Library:** every reel, newest first, from all sources: `terminal`, `telegram` (/generate, /remake), `auto`
  (the 9:30 AM run when `/auto_on`), `imported` (the one-time sheet backfill). Filters: All / Hearted / Remakes, and
  search across title, hook, script and caption.
- **Heart** a reel that worked. **Notes** save when you click away. **Delete** removes it from the terminal only.
- **Read mode:** the script full-screen in big type. Esc closes it.
- **Copy script** copies only the spoken lines. **Copy everything** copies the whole package as plain text.

## Data

`reels.json` records (see `src/lib/terminal/types.ts → Reel`). Mirrors from Telegram arrive through the
`Mirror to Terminal` and `Mirror to Terminal (Remake)` nodes, wired after the caption message is sent.

## Costs per run

Generate: 3 Gemini calls (+ scraper runs on Apify if today's intel is missing). Remake: 1 Apify scrape, 1 video
analysis, 2 Gemini calls.
