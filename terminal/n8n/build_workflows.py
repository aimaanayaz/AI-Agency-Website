"""
Builds the n8n side of Z Terminal from the LIVE Telegram workflows, so prompts and logic stay identical.

    python terminal/n8n/build_workflows.py            # build/update everything and activate
    python terminal/n8n/build_workflows.py --dry-run  # only write the JSON files, touch nothing in n8n

What it does
  1. "Z Terminal — Leads Engine"   (webhook /webhook/z-terminal-leads)   from "Z Leads Generator"
  2. "Z Terminal — Content Engine" (webhook /webhook/z-terminal-content) from "Z SYSTEM-03 Reel Generator"
  3. "Z Terminal — Backfill"       (manual trigger, inactive)            imports the Google Sheets history once
  4. Adds "Mirror to Terminal" nodes to the two live Telegram workflows, so their runs land in the terminal too.
     Re-running is safe: existing mirror nodes are replaced, not duplicated.
  5. Saves a redacted copy of each generated workflow next to this file (API keys stripped).

Needs: N8N_API_URL + N8N_API_KEY in the environment (falls back to the n8n-mcp entry in ~/.claude.json).
Docs: terminal/docs/n8n-contract.md
"""

import json
import os
import re
import sys
import urllib.request
import uuid
from pathlib import Path

HERE = Path(__file__).parent
DRY = "--dry-run" in sys.argv

# ── ids in Aimaan's n8n (not secrets)
SRC_LEADS = "NrfQ3ekzXYcwlpAr"  # Z Leads Generator (Telegram)
SRC_REELS = "nY93O4gc9PT7vkmT"  # Z SYSTEM-03 Reel Generator (Telegram + 9:30 auto)
CRED_SECRET = {"id": "FI3R2oVGpWe1HooR", "name": "Z Terminal Secret"}  # httpHeaderAuth x-terminal-secret
CRED_SHEETS_LEADS = {"id": "UwpwQwy6c5oG3ZQl", "name": "Google Sheets account"}
CRED_SHEETS_CONTENT = {"id": "p3tua2g2rrMr2QYg", "name": "Z Content Engine"}
HOOK_URL = "https://zaid.agency/terminal/api/hook"  # where the Telegram workflows + backfill report
CONTENT_SHEET = "1JiX1HIDt5FyKzMCTi93a1cyA30iC9Hp1x-IUne64aBQ"
LEADS_SHEET = "1xZ5atuzL-CaJGtQ4ynx1VRCMzaAwSM_lo25v7klCWiA"

NAME_LEADS = "Z Terminal — Leads Engine"
NAME_CONTENT = "Z Terminal — Content Engine"
NAME_BACKFILL = "Z Terminal — Backfill"


# ───────────────────────── n8n REST

def _env():
    url, key = os.environ.get("N8N_API_URL"), os.environ.get("N8N_API_KEY")
    if url and key:
        return url, key
    d = json.load(open(Path.home() / ".claude.json", encoding="utf-8"))

    def walk(o):
        if isinstance(o, dict):
            if "n8n-mcp" in o.get("mcpServers", {}):
                return o["mcpServers"]["n8n-mcp"]["env"]
            for v in o.values():
                r = walk(v)
                if r:
                    return r

    e = walk(d)
    return e["N8N_API_URL"], e["N8N_API_KEY"]


API_URL, API_KEY = _env()


def api(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(
        API_URL.rstrip("/") + "/api/v1" + path, data=data, method=method,
        headers={"X-N8N-API-KEY": API_KEY, "Content-Type": "application/json", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(r, timeout=120) as resp:
            t = resp.read().decode()
            return json.loads(t) if t else {}
    except urllib.error.HTTPError as e:
        raise SystemExit(f"n8n {method} {path} -> {e.code}: {e.read().decode()[:1500]}")


ALLOWED_SETTINGS = {"executionOrder", "saveDataErrorExecution", "saveDataSuccessExecution", "saveManualExecutions",
                    "saveExecutionProgress", "callerPolicy", "timezone", "errorWorkflow", "executionTimeout"}


def clean_settings(s):
    return {k: v for k, v in (s or {}).items() if k in ALLOWED_SETTINGS}


def find_by_name(name):
    for w in api("GET", "/workflows?limit=250")["data"]:
        if w["name"] == name and not w.get("isArchived"):
            return w
    return None


def upsert(wf, activate=True):
    existing = find_by_name(wf["name"])
    body = {"name": wf["name"], "nodes": wf["nodes"], "connections": wf["connections"], "settings": wf["settings"]}
    if existing:
        res = api("PUT", f"/workflows/{existing['id']}", body)
    else:
        res = api("POST", "/workflows", body)
    if activate:
        api("POST", f"/workflows/{res['id']}/activate")
    return res["id"]


# ───────────────────────── node helpers

def node(name, ntype, version, params, pos, **extra):
    n = {"id": str(uuid.uuid4()), "name": name, "type": ntype, "typeVersion": version, "position": pos, "parameters": params}
    n.update(extra)
    return n


def code(name, js, pos, mode="runOnceForAllItems"):
    return node(name, "n8n-nodes-base.code", 2, {"mode": mode, "jsCode": js}, pos)


def webhook(name, path, pos):
    return node(name, "n8n-nodes-base.webhook", 2,
                {"httpMethod": "POST", "path": path, "authentication": "headerAuth", "responseMode": "onReceived", "options": {}},
                pos, webhookId=str(uuid.uuid4()), credentials={"httpHeaderAuth": CRED_SECRET})


def report(name, body_expr, pos, url_expr):
    """HTTP POST to the terminal hook with the shared secret. Never stops the workflow if the site is down."""
    return node(name, "n8n-nodes-base.httpRequest", 4.2, {
        "method": "POST", "url": url_expr,
        "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
        "sendBody": True, "specifyBody": "json",
        "jsonBody": "={{ JSON.stringify(" + body_expr + ") }}",
        "options": {"timeout": 20000},
    }, pos, credentials={"httpHeaderAuth": CRED_SECRET}, onError="continueRegularOutput")


def if_node(name, left, op_type, operation, right, pos):
    cond = {"id": str(uuid.uuid4()), "leftValue": left, "operator": {"type": op_type, "operation": operation}}
    if right is not None:
        cond["rightValue"] = right
    else:
        cond["operator"]["singleValue"] = True
    return node(name, "n8n-nodes-base.if", 2.2, {
        "conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
                       "conditions": [cond], "combinator": "and"},
        "options": {}}, pos)


def connect(conns, src, dst, out=0):
    m = conns.setdefault(src, {"main": []})["main"]
    while len(m) <= out:
        m.append([])
    m[out].append({"node": dst, "type": "main", "index": 0})


def chain(conns, *names):
    for a, b in zip(names, names[1:]):
        connect(conns, a, b)


def clone(src_nodes, name, new_name=None, pos=None, **overrides):
    n = json.loads(json.dumps(next(x for x in src_nodes if x["name"] == name)))
    n["id"] = str(uuid.uuid4())
    if new_name:
        n["name"] = new_name
    if pos:
        n["position"] = pos
    n.pop("webhookId", None)
    n.update(overrides)
    return n


def must_replace(text, old, new):
    if old not in text:
        raise SystemExit(f"Source workflow changed: could not find {old[:70]!r}. Update build_workflows.py.")
    return text.replace(old, new)


def live_nodes(wid):
    """The published (active) version if there is one, else the draft."""
    w = api("GET", f"/workflows/{wid}")
    av = w.get("activeVersion") or {}
    return w, (av.get("nodes") or w["nodes"]), (av.get("connections") or w["connections"])


SETTINGS = {"executionOrder": "v1", "saveDataErrorExecution": "all", "saveDataSuccessExecution": "all",
            "saveManualExecutions": True, "callerPolicy": "workflowsFromSameOwner"}

# Shared JS: pull a JSON object out of a Gemini response, repairing a truncated tail (from Format Pitch Message).
GEMINI_PARSE_JS = r"""
const extractJson = (text) => {
  const s = text.indexOf('{');
  if (s === -1) return null;
  let depth = 0, inStr = false, escp = false;
  for (let i = s; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (escp) escp = false; else if (c === '\\') escp = true; else if (c === '"') inStr = false; }
    else { if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return text.slice(s, i + 1); } }
  }
  return text.slice(s).trimEnd() + (inStr ? '"' : '') + '}'.repeat(Math.max(depth, 0));
};
const parseGemini = (resp) => {
  try {
    const parts = ((((resp || {}).candidates || [])[0] || {}).content || {}).parts || [];
    const text = parts.filter(p => !p.thought).map(p => p.text || '').join('');
    const objText = extractJson(text);
    return objText ? JSON.parse(objText) : null;
  } catch (e) { return null; }
};
// One lead + its Gemini answer -> the pitch object the terminal stores.
const toPitch = (lead, enriched, resp, pitchOn) => {
  if (!pitchOn) return { status: 'skipped' };
  if (!enriched || enriched.needs_pitch !== 'yes') return { status: 'no_reviews' };
  const g = parseGemini(resp);
  if (!g) return { status: 'failed', note: 'Script generation failed for this lead.' };
  if (g.relevant === false) return { status: 'irrelevant', note: g.note || '' };
  const kept = enriched.reviews_kept || [];
  const nums = Array.isArray(g.useful_review_numbers) ? g.useful_review_numbers : [];
  return {
    status: 'ok', note: '',
    useful_reviews: nums.map(n => kept[n - 1]).filter(Boolean),
    benefits: Array.isArray(g.benefits) ? g.benefits : [],
    script: g.script || '',
  };
};
const leadOut = (l, pitch) => ({
  place_id: l.place_id, name: l.name, category: l.category, area: l.area, phone: l.phone,
  site_phone: l.site_phone || '', phone_match: !!l.phone_match, rating: l.rating, reviews: l.reviews,
  website: l.website, city: l.city, niche: l.niche, pitch,
});
"""


# ───────────────────────── 1. Leads Engine

def build_leads():
    _, src, _ = live_nodes(SRC_LEADS)
    P = "$('Parse Request').first().json"
    URL = "={{ " + P + ".callback_url }}"
    nodes, c = [], {}

    nodes.append(webhook("Terminal Request", "z-terminal-leads", [0, 200]))
    nodes.append(code("Parse Request", r"""// Everything the terminal sent: job id, where to report, what to search, filters.
const b = $input.first().json.body || {};
if (!b.job_id || !b.callback_url) return [];
const f = b.filters || {};
const settings = {
  minStars: Number(f.minStars) || 0,
  maxStars: f.maxStars == null ? 5 : Number(f.maxStars),
  minReviews: Number(f.minReviews) || 0,
  website: ['yes', 'no', 'any'].includes(f.website) ? f.website : 'any',
  scrape: f.scrape === 'off' ? 'off' : 'on',
};
const niche = String(b.niche || '').trim();
const city = String(b.city || '').trim();
const count = Math.max(1, Math.min(60, Math.round(Number(b.count) || 20)));
return [{ json: {
  job_id: String(b.job_id), callback_url: String(b.callback_url),
  niche, city, count, pitch: b.pitch !== false, settings,
  command: 'terminal', query: niche + ' in ' + city,
} }];""", [220, 200]))

    nodes.append(clone(src, "Usage Row (LG)", pos=[440, 420]))
    nodes.append(clone(src, "Log API Usage", pos=[660, 420]))
    nodes.append(clone(src, "Read Sent Sheet", pos=[440, 200]))

    fetch = clone(src, "Fetch & Dedupe", pos=[660, 200])
    js = fetch["parameters"]["jsCode"]
    js = must_replace(js, "const p = $('Parse Command').first().json;",
                      "const p = $('Parse Request').first().json;\n// How many leads the terminal asked for (Google gives at most 60 per search: 3 pages of 20).\nconst TARGET = Math.max(1, Math.min(60, Number(p.count) || 20));")
    js = must_replace(js, "page < 3 && survivors.length < 20", "page < 3 && survivors.length < TARGET")
    js = must_replace(js, "if (survivors.length >= 20) break;", "if (survivors.length >= TARGET) break;")
    fetch["parameters"]["jsCode"] = js
    nodes.append(fetch)

    nodes.append(clone(src, "Has Leads?", pos=[880, 200]))
    nodes.append(report("Report: No Leads",
        "{ type: 'done', kind: 'leads', job_id: " + P + ".job_id, niche: " + P + ".niche, city: " + P + ".city, leads: [], "
        "message: 'No new businesses with a phone number matched ' + " + P + ".query + '. Try another niche or city, or relax the filters.' }",
        [1100, 400], URL))
    nodes.append(clone(src, "Append Sent", pos=[1100, 200]))

    nodes.append(code("Prep Review Batch", r"""// Group the new leads into chunks of 20 for the reviews scraper (Apify's sync call caps at 5 minutes),
// and write the summary line the terminal shows for the search step.
const leads = $('Fetch & Dedupe').all().map(i => i.json).filter(l => l.place_id);
const ids = leads.map(l => l.place_id);
const chunks = [];
for (let i = 0; i < ids.length; i += 20) chunks.push(ids.slice(i, i + 20));
const S = $('Parse Request').first().json.settings;
const checked = leads.filter(l => l.site_phone).length;
const matched = leads.filter(l => l.phone_match).length;
let summary = 'Found ' + leads.length + ' new business' + (leads.length === 1 ? '' : 'es') + ' with a phone number';
if (S.scrape === 'on') {
  summary += '; ' + matched + ' number' + (matched === 1 ? '' : 's') + ' confirmed on their own website';
  if (checked > matched) summary += ', ' + (checked - matched) + ' website' + (checked - matched === 1 ? ' shows' : 's show') + ' a different number';
}
return [{ json: { chunks, count: leads.length, summary: summary + '.' } }];""", [1320, 200]))

    nodes.append(report("Report: Search", "{ type: 'progress', job_id: " + P + ".job_id, stage: 'search', message: $json.summary }", [1540, 200], URL))
    nodes.append(if_node("Scripts On?", "={{ " + P + ".pitch }}", "boolean", "true", None, [1760, 200]))
    nodes.append(code("Explode Chunks", "return $('Prep Review Batch').first().json.chunks.map(placeIds => ({ json: { placeIds } }));", [1980, 100]))

    pull = clone(src, "Pull Reviews", pos=[2200, 100])
    pull["parameters"]["jsonBody"] = "={{ JSON.stringify({ placeIds: $json.placeIds, reviewsSort: 'lowestRanking', maxReviews: 40, language: 'en' }) }}"
    nodes.append(pull)

    enrich = clone(src, "Enrich Leads", pos=[2420, 100])
    enrich["parameters"]["jsCode"] = must_replace(
        enrich["parameters"]["jsCode"],
        "const wanted = new Set(($('Prep Review Batch').first().json.placeIds) || []);",
        "const wanted = new Set($('Fetch & Dedupe').all().map(i => i.json.place_id).filter(Boolean));")
    nodes.append(enrich)

    nodes.append(code("Pitch Summary", r"""const leads = $input.all().map(i => i.json);
const yes = leads.filter(l => l.needs_pitch === 'yes').length;
const reviews = leads.reduce((a, l) => a + (l.raw_review_count || 0), 0);
const summary = reviews === 0
  ? 'Could not read any reviews (Apify returned none), so these leads are saved without scripts.'
  : 'Read ' + reviews + ' reviews. ' + yes + ' of ' + leads.length + ' leads have 2-4 star reviews worth a script.';
return [{ json: { toPitch: yes, skip: yes === 0, summary } }];""", [2640, 100]))
    nodes.append(report("Report: Reviews", "{ type: 'progress', job_id: " + P + ".job_id, stage: 'reviews', message: $json.summary }", [2860, 100], URL))
    nodes.append(if_node("Any To Pitch?", "={{ $('Pitch Summary').first().json.skip }}", "boolean", "false", None, [3080, 100]))

    orig_prompt = next(x for x in src if x["name"] == "Build Gemini Prompt")["parameters"]["jsCode"]
    body = must_replace(orig_prompt, "const l = $json;", "")
    body = must_replace(body, "return { json: { ...l, prompt } };", "return { ...l, prompt };")
    nodes.append(code("Build Prompts",
        "// Same prompt as the Telegram bot's \"Build Gemini Prompt\" node, one item per lead that has usable reviews.\n"
        "function build(l) {\n" + body + "\n}\n"
        "return $('Enrich Leads').all().map(i => i.json).filter(l => l.needs_pitch === 'yes').map(l => ({ json: build(l) }));",
        [3300, 0]))

    gem = clone(src, "Gemini Pitch", pos=[3520, 0])
    gem["parameters"]["options"] = {"timeout": 120000, "batching": {"batch": {"batchSize": 4, "batchInterval": 500}}}
    nodes.append(gem)

    nodes.append(code("Assemble Results", GEMINI_PARSE_JS + r"""
// Every lead from this run with its pitch, in the shape the terminal stores (see terminal/docs/n8n-contract.md).
const p = $('Parse Request').first().json;
const all = $('Fetch & Dedupe').all().map(i => i.json).filter(l => l.place_id);
const enriched = {};
try { for (const i of $('Enrich Leads').all()) enriched[i.json.place_id] = i.json; } catch (e) {}
const answer = {};
try {
  const prompts = $('Build Prompts').all().map(i => i.json);
  const responses = $('Gemini Pitch').all().map(i => i.json);
  prompts.forEach((l, i) => { answer[l.place_id] = responses[i]; });
} catch (e) {}
const leads = all.map(l => leadOut(l, toPitch(l, enriched[l.place_id], answer[l.place_id], p.pitch)));
const ok = leads.filter(l => l.pitch.status === 'ok').length;
const irrelevant = leads.filter(l => l.pitch.status === 'irrelevant').length;
const failed = leads.filter(l => l.pitch.status === 'failed').length;
let scripts_message = p.pitch
  ? 'Wrote ' + ok + ' script' + (ok === 1 ? '' : 's') + '.' + (irrelevant ? ' ' + irrelevant + ' had reviews unrelated to what we sell, so no script.' : '') + (failed ? ' ' + failed + ' failed.' : '')
  : 'Scripts were off for this run.';
return [{ json: { leads, scripts_message } }];""", [3740, 200]))

    nodes.append(report("Report: Scripts",
        "{ type: 'progress', job_id: " + P + ".job_id, stage: " + P + ".pitch ? 'scripts' : 'note', message: $json.scripts_message }",
        [3960, 200], URL))
    nodes.append(report("Report: Done",
        "{ type: 'done', kind: 'leads', job_id: " + P + ".job_id, niche: " + P + ".niche, city: " + P + ".city, leads: $('Assemble Results').first().json.leads }",
        [4180, 200], URL))

    chain(c, "Terminal Request", "Parse Request", "Read Sent Sheet", "Fetch & Dedupe", "Has Leads?")
    chain(c, "Parse Request", "Usage Row (LG)", "Log API Usage")
    connect(c, "Has Leads?", "Append Sent", 0)
    connect(c, "Has Leads?", "Report: No Leads", 1)
    chain(c, "Append Sent", "Prep Review Batch", "Report: Search", "Scripts On?")
    connect(c, "Scripts On?", "Explode Chunks", 0)
    connect(c, "Scripts On?", "Assemble Results", 1)
    chain(c, "Explode Chunks", "Pull Reviews", "Enrich Leads", "Pitch Summary", "Report: Reviews", "Any To Pitch?")
    connect(c, "Any To Pitch?", "Build Prompts", 0)
    connect(c, "Any To Pitch?", "Assemble Results", 1)
    chain(c, "Build Prompts", "Gemini Pitch", "Assemble Results", "Report: Scripts", "Report: Done")
    return {"name": NAME_LEADS, "nodes": nodes, "connections": c, "settings": SETTINGS}


# ───────────────────────── 2. Content Engine

def build_content():
    _, src, _ = live_nodes(SRC_REELS)
    R = "$('Route Command').first().json"
    URL = "={{ " + R + ".callback_url }}"
    pos_of = {n["name"]: n["position"] for n in src}
    nodes, c = [], {}

    nodes.append(webhook("Terminal Request", "z-terminal-content", [0, -48]))
    # Named "Route Command" on purpose: the copied remake nodes read $('Route Command').first().json.reelUrl
    nodes.append(code("Route Command", r"""// What the terminal asked for. mode: generate | remake (reel_url).
const b = $input.first().json.body || {};
if (!b.job_id || !b.callback_url) return [];
const command = b.mode === 'remake' ? 'remake' : 'generate';
return [{ json: { command, reelUrl: String(b.reel_url || ''), job_id: String(b.job_id), callback_url: String(b.callback_url) } }];""", [224, -48]))
    nodes.append(if_node("Is Remake?", "={{ $json.command }}", "string", "equals", "remake", [448, -48]))

    keep = [
        "Check Intel: Read Reels", "Check Intel: Read News", "Check Intel Freshness", "Intel Fresh?",
        "Need Reels Scrape?", "Run Instagram Scraper", "Need News Scrape?", "Run News Researcher",
        "Read Competitor Reels", "Read AI News", "Read Brand Bible", "Read Calendar", "Build Idea Prompt",
        "Parse Idea", "Idea OK?", "Build Script Prompt", "Parse Script", "Build Caption Prompt", "Parse Caption",
        "Assemble Package", "Write to Calendar", "Write to Scripts", "Write to Captions",
        "Remake: Parse Scrape", "Remake: Scrape OK?", "Remake: Download Video", "Remake: Prepare Analysis",
        "Remake: Parse Analysis", "Remake: Read Brand Bible", "Remake: Build Script Prompt", "Remake: Parse Script",
        "Remake: Build Caption Prompt", "Remake: Parse Caption", "Remake: Assemble", "Remake: Write Script", "Remake: Write Caption",
    ]
    for name in keep:
        nodes.append(clone(src, name))
    # Model calls: honest names, and a failed call flows on to the parse node (which reports the failure)
    for old, new in [("Claude Opus Idea", "Gemini Idea"), ("Claude Sonnet Script", "Gemini Script"), ("Gemini Caption", None),
                     ("Remake: Apify Scrape", None), ("Remake: Gemini Analyze", None), ("Remake: Claude Script", "Remake: Gemini Script"),
                     ("Remake: Gemini Caption", None)]:
        nodes.append(clone(src, old, new_name=new, onError="continueRegularOutput"))

    nodes.append(code("Build Intel Report", r"""function safeAll(name) { try { const r = $(name); return r ? r.all().filter(x => !(x.json && x.json.error)) : []; } catch (e) { return []; } }
let reels = safeAll('Read Competitor Reels');
if (reels.length === 0) reels = safeAll('Check Intel: Read Reels');
let news = safeAll('Read AI News').filter(n => (n.json.headline || '') !== 'PARSE_ERROR');
if (news.length === 0) news = safeAll('Check Intel: Read News').filter(n => (n.json.headline || '') !== 'PARSE_ERROR');
const cal = safeAll('Read Calendar');
const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
const recent = reels.filter(r => new Date(r.json.scraped_date) >= weekAgo).length;
return [{ json: { intelMsg: reels.length + ' competitor reels (' + recent + ' from the last 7 days), ' + news.length + ' AI news items, ' + cal.length + ' past reels checked so nothing repeats.' } }];""",
        pos_of["Build Intel Report"]))

    F = "$('Check Intel Freshness').first().json"
    I = "$('Parse Idea').first().json"
    S = "$('Parse Script').first().json"
    RS = "$('Remake: Parse Scrape').first().json"
    RA = "$('Remake: Parse Analysis').first().json"
    nodes += [
        report("Report: Scraping", "{ type: 'progress', job_id: " + R + ".job_id, stage: 'scrape', message: \"Today's \" + ["
               + F + ".reelsToday === 0 ? 'competitor reels' : '', " + F + ".newsToday === 0 ? 'AI news' : ''].filter(Boolean).join(' and ') + ' were missing, so the scrapers run first (1-3 minutes).' }",
               pos_of["Send Scraping Update"], URL),
        report("Report: Intel", "{ type: 'progress', job_id: " + R + ".job_id, stage: 'intel', message: $json.intelMsg }", pos_of["Send Intel Report"], URL),
        report("Report: Idea", "{ type: 'progress', job_id: " + R + ".job_id, stage: 'idea', message: " + I + ".title + ' · ' + " + I + ".pillar + (" + I + ".estimated_virality ? ' · ' + " + I + ".estimated_virality + ' virality' : '') }",
               pos_of["Send Idea Update"], URL),
        report("Report: Idea Failed", "{ type: 'failed', job_id: " + R + ".job_id, message: 'The idea step came back unreadable (the model call failed or returned bad JSON). Try again.' }",
               pos_of["Send Error"], URL),
        report("Report: Script", "{ type: 'progress', job_id: " + R + ".job_id, stage: 'script', message: 'Script written' + (" + S + ".duration ? ' (' + " + S + ".duration + ')' : '') + '. Writing the caption package.' }",
               pos_of["Send Script Update"], URL),
        report("Report: Done", "{ type: 'done', kind: 'content', job_id: " + R + ".job_id, reel: Object.assign({}, $('Assemble Package').first().json, { kind: 'generate', formatted_script: undefined }) }",
               pos_of["Send Reel Package"], URL),
        report("Report: Scraped", "{ type: 'progress', job_id: " + R + ".job_id, stage: 'scraped', message: '@' + (" + RS + ".username || 'unknown') + ' · ' + ["
               + RS + ".views ? " + RS + ".views + ' views' : '', " + RS + ".likes ? " + RS + ".likes + ' likes' : '', " + RS + ".comments ? " + RS + ".comments + ' comments' : ''].filter(Boolean).join(' · ') }",
               pos_of["Remake: Send Analyzing"], URL),
        report("Report: Scrape Failed", "{ type: 'failed', job_id: " + R + ".job_id, message: 'Apify could not scrape that reel. Check it is a public Instagram reel and try again.' }",
               pos_of["Remake: Send Scrape Failed"], URL),
        report("Report: Analyzed", "{ type: 'progress', job_id: " + R + ".job_id, stage: 'analyzed', message: ($('Remake: Prepare Analysis').first().json.hasVideo ? 'Watched the video. ' : 'The video could not be downloaded, so this works from the caption only. ') + (" + RA + ".topic_summary || '') }",
               pos_of["Remake: Send Deconstructed"], URL),
        report("Report: Remake Script", "{ type: 'progress', job_id: " + R + ".job_id, stage: 'script', message: 'Rewritten in your voice' + ($('Remake: Parse Script').first().json.duration ? ' (' + $('Remake: Parse Script').first().json.duration + ')' : '') + '. Writing the caption package.' }",
               pos_of["Remake: Send Script Done"], URL),
        report("Report: Remake Done", "{ type: 'done', kind: 'content', job_id: " + R + ".job_id, reel: Object.assign({}, $('Remake: Assemble').first().json, { kind: 'remake', formatted_script: undefined, analysis: Object.assign({}, "
               + RA + ", { views: " + RS + ".views, likes: " + RS + ".likes, comments: " + RS + ".comments }) }) }",
               pos_of["Remake: Send Script Package"], URL),
    ]

    chain(c, "Terminal Request", "Route Command", "Is Remake?")
    # generate
    connect(c, "Is Remake?", "Check Intel: Read Reels", 1)
    chain(c, "Check Intel: Read Reels", "Check Intel: Read News", "Check Intel Freshness", "Intel Fresh?")
    connect(c, "Intel Fresh?", "Read Brand Bible", 0)
    connect(c, "Intel Fresh?", "Report: Scraping", 1)
    chain(c, "Report: Scraping", "Need Reels Scrape?")
    connect(c, "Need Reels Scrape?", "Run Instagram Scraper", 0)
    connect(c, "Need Reels Scrape?", "Need News Scrape?", 1)
    chain(c, "Run Instagram Scraper", "Need News Scrape?")
    connect(c, "Need News Scrape?", "Run News Researcher", 0)
    connect(c, "Need News Scrape?", "Read Competitor Reels", 1)
    chain(c, "Run News Researcher", "Read Competitor Reels")
    chain(c, "Read Competitor Reels", "Read AI News", "Read Brand Bible", "Read Calendar", "Build Intel Report", "Report: Intel",
          "Build Idea Prompt", "Gemini Idea", "Parse Idea", "Idea OK?")
    connect(c, "Idea OK?", "Report: Idea", 0)
    connect(c, "Idea OK?", "Report: Idea Failed", 1)
    chain(c, "Report: Idea", "Build Script Prompt", "Gemini Script", "Parse Script", "Report: Script", "Build Caption Prompt",
          "Gemini Caption", "Parse Caption", "Assemble Package", "Write to Calendar", "Write to Scripts", "Write to Captions", "Report: Done")
    # remake
    connect(c, "Is Remake?", "Remake: Apify Scrape", 0)
    chain(c, "Remake: Apify Scrape", "Remake: Parse Scrape", "Remake: Scrape OK?")
    connect(c, "Remake: Scrape OK?", "Report: Scraped", 0)
    connect(c, "Remake: Scrape OK?", "Report: Scrape Failed", 1)
    chain(c, "Report: Scraped", "Remake: Download Video", "Remake: Prepare Analysis", "Remake: Gemini Analyze", "Remake: Parse Analysis",
          "Report: Analyzed", "Remake: Read Brand Bible", "Remake: Build Script Prompt", "Remake: Gemini Script", "Remake: Parse Script",
          "Report: Remake Script", "Remake: Build Caption Prompt", "Remake: Gemini Caption", "Remake: Parse Caption", "Remake: Assemble",
          "Remake: Write Script", "Remake: Write Caption", "Report: Remake Done")
    return {"name": NAME_CONTENT, "nodes": nodes, "connections": c, "settings": SETTINGS}


# ───────────────────────── 3. Backfill (run once by hand after the site is deployed)

def sheet_read(name, doc, sheet, cred, pos):
    return node(name, "n8n-nodes-base.googleSheets", 4.5, {
        "authentication": "serviceAccount",
        "documentId": {"__rl": True, "value": doc, "mode": "id"},
        "sheetName": {"__rl": True, "value": sheet, "mode": "name"},
        "options": {}}, pos, credentials={"googleApi": cred}, executeOnce=True, alwaysOutputData=True,
        retryOnFail=True, maxTries=4, waitBetweenTries=10000)


def build_backfill():
    URL = "=" + HOOK_URL
    nodes, c = [], {}
    nodes.append(node("Run Once", "n8n-nodes-base.manualTrigger", 1, {}, [0, 0]))
    nodes.append(sheet_read("Read Scripts", CONTENT_SHEET, "Scripts", CRED_SHEETS_CONTENT, [220, 0]))
    nodes.append(sheet_read("Read Captions", CONTENT_SHEET, "Captions", CRED_SHEETS_CONTENT, [440, 0]))
    nodes.append(sheet_read("Read Calendar", CONTENT_SHEET, "Weekly_Content_Calendar", CRED_SHEETS_CONTENT, [660, 0]))
    nodes.append(code("Build Reels", r"""// Join Scripts + Captions + Calendar rows by title into terminal reels.
const norm = s => String(s || '').trim().toLowerCase();
const rows = name => $(name).all().map(i => i.json).filter(r => r && r.title);
const caps = {}; for (const c of rows('Read Captions')) caps[norm(c.title)] = c;
const cal = {}; for (const c of rows('Read Calendar')) cal[norm(c.title)] = c;
const reels = rows('Read Scripts').map(s => {
  const c = caps[norm(s.title)] || {}, k = cal[norm(s.title)] || {};
  return {
    kind: s.pillar === 'Remake' ? 'remake' : 'generate', title: s.title, pillar: s.pillar || k.pillar || '',
    hook: k.hook || '', angle: k.angle || '', inspiration: k.inspiration || '',
    estimated_virality: k.estimated_virality || '', recording_difficulty: k.recording_difficulty || '',
    script: s.script || '', duration: s.duration || '',
    caption: c.caption || '', hashtags: c.hashtags || '', first_comment: c.first_comment || '', manychat_keyword: c.manychat_keyword || '',
    created_date: s.created_date || k.assigned_date || '',
  };
});
return [{ json: { type: 'import', kind: 'content', ref: 'backfill:' + $execution.id + ':reels', reels } }];""", [880, 0]))
    nodes.append(report("Import Reels", "$json", [1100, 0], URL))
    nodes.append(sheet_read("Read Leads Sent", LEADS_SHEET, "sent", CRED_SHEETS_LEADS, [1320, 0]))
    nodes.append(code("Build Lead Chunks", r"""// Every lead the Telegram bot ever sent, 400 per request. They arrive as "New" with no script.
const rows = $('Read Leads Sent').all().map(i => i.json).filter(r => r && r.place_id);
const ref = 'backfill:' + $execution.id + ':leads';
const out = [];
for (let i = 0; i < rows.length; i += 400) {
  out.push({ json: { type: 'import', kind: 'leads', ref, leads: rows.slice(i, i + 400).map(r => ({
    place_id: r.place_id, name: r.name, category: r.category, area: r.area, phone: r.phone, website: r.website,
    city: r.city, niche: r.niche, date: r.date, pitch: { status: 'skipped' },
  })) } });
}
return out.length ? out : [{ json: { type: 'import', kind: 'leads', ref, leads: [] } }];""", [1540, 0]))
    imp = report("Import Leads", "$json", [1760, 0], URL)
    imp["parameters"]["options"]["batching"] = {"batch": {"batchSize": 1, "batchInterval": 1000}}
    nodes.append(imp)
    for n in nodes:  # the backfill should show a red error if the site refuses, not carry on silently
        if n["name"] in ("Import Reels", "Import Leads"):
            n.pop("onError", None)
    chain(c, "Run Once", "Read Scripts", "Read Captions", "Read Calendar", "Build Reels", "Import Reels",
          "Read Leads Sent", "Build Lead Chunks", "Import Leads")
    return {"name": NAME_BACKFILL, "nodes": nodes, "connections": c, "settings": SETTINGS}


# ───────────────────────── 4. Mirror nodes on the live Telegram workflows

def mirror_node(name, body_expr, pos):
    n = report(name, body_expr, pos, "=" + HOOK_URL)
    n["parameters"]["options"]["timeout"] = 10000
    n["notes"] = "Z Terminal: copies this run into zaid.agency/terminal. Safe to fail. See terminal/docs/n8n-contract.md"
    return n


def add_mirrors_reels():
    w, nodes, conns = live_nodes(SRC_REELS)
    nodes = [n for n in nodes if not n["name"].startswith("Mirror to Terminal")]
    conns = {k: v for k, v in conns.items() if not k.startswith("Mirror to Terminal")}
    for k in conns:
        for out in conns[k].get("main", []):
            out[:] = [x for x in out if not x["node"].startswith("Mirror to Terminal")]
    ref = "$workflow.id + ':' + $execution.id"
    src = "(() => { try { return $('Check Auto Mode').first().json.source === 'auto' ? 'auto' : 'telegram'; } catch (e) { return 'telegram'; } })()"
    pos = {n["name"]: n["position"] for n in nodes}
    nodes.append(mirror_node("Mirror to Terminal",
        "{ type: 'mirror', kind: 'content', ref: " + ref + ", source: " + src + ", reel: Object.assign({}, $('Assemble Package').first().json, { kind: 'generate', formatted_script: undefined }) }",
        [pos["Send Caption Package"][0] + 224, pos["Send Caption Package"][1] + 160]))
    nodes.append(mirror_node("Mirror to Terminal (Remake)",
        "{ type: 'mirror', kind: 'content', ref: " + ref + ", source: 'telegram', reel: Object.assign({}, $('Remake: Assemble').first().json, { kind: 'remake', formatted_script: undefined, "
        "analysis: Object.assign({}, $('Remake: Parse Analysis').first().json, { views: $('Remake: Parse Scrape').first().json.views, likes: $('Remake: Parse Scrape').first().json.likes, comments: $('Remake: Parse Scrape').first().json.comments }) }) }",
        [pos["Remake: Send Caption Package"][0] + 224, pos["Remake: Send Caption Package"][1] + 160]))
    connect(conns, "Send Caption Package", "Mirror to Terminal")
    connect(conns, "Remake: Send Caption Package", "Mirror to Terminal (Remake)")
    return {"id": w["id"], "name": w["name"], "nodes": nodes, "connections": conns, "settings": clean_settings(w.get("settings"))}


def add_mirrors_leads():
    w, nodes, conns = live_nodes(SRC_LEADS)
    drop = ("Terminal Mirror Payload", "Mirror to Terminal")
    nodes = [n for n in nodes if n["name"] not in drop]
    conns = {k: v for k, v in conns.items() if k not in drop}
    for k in conns:
        for out in conns[k].get("main", []):
            out[:] = [x for x in out if x["node"] not in drop]
    nodes.append(code("Terminal Mirror Payload", GEMINI_PARSE_JS + r"""
// Z Terminal: every lead this Telegram run delivered, with its script, for zaid.agency/terminal.
// Runs after either Format node; the terminal merges repeats (same ref = same execution).
const pc = $('Parse Command').first().json;
const leads = $('Enrich Leads').all().map(i => i.json).filter(l => l.place_id);
const answer = {};
try {
  const prompts = $('Build Gemini Prompt').all().map(i => i.json);
  const responses = $('Gemini Pitch').all().map(i => i.json);
  prompts.forEach((l, i) => { answer[l.place_id] = responses[i]; });
} catch (e) {}
return [{ json: {
  type: 'mirror', kind: 'leads', source: 'telegram', ref: $workflow.id + ':' + $execution.id,
  niche: pc.niche, city: pc.city,
  leads: leads.map(l => leadOut(l, toPitch(l, l, answer[l.place_id], true))),
} }];""", [3344, 460]))
    nodes.append(mirror_node("Mirror to Terminal", "$json", [3568, 460]))
    connect(conns, "Format Pitch Message", "Terminal Mirror Payload")
    connect(conns, "Format Basic Message", "Terminal Mirror Payload")
    connect(conns, "Terminal Mirror Payload", "Mirror to Terminal")
    return {"id": w["id"], "name": w["name"], "nodes": nodes, "connections": conns, "settings": clean_settings(w.get("settings"))}


# ───────────────────────── run

def redact(wf):
    t = json.dumps(wf, indent=2, ensure_ascii=False)
    t = re.sub(r"(key=)[A-Za-z0-9._\-]+", r"\1<REDACTED>", t)
    t = re.sub(r"(token=)[A-Za-z0-9._\-]+", r"\1<REDACTED>", t)
    t = re.sub(r"AIza[0-9A-Za-z_\-]{20,}", "<REDACTED>", t)
    t = re.sub(r"bot\d+:[A-Za-z0-9_\-]+", "bot<REDACTED>", t)
    return t


def main():
    built = [build_leads(), build_content(), build_backfill()]
    mirrors = [add_mirrors_reels(), add_mirrors_leads()]
    for wf in built + mirrors:
        fname = re.sub(r"[^a-z0-9]+", "-", wf["name"].lower()).strip("-") + ".json"
        (HERE / fname).write_text(redact({k: wf[k] for k in ("name", "nodes", "connections", "settings")}), encoding="utf-8")
    if DRY:
        print("dry run: JSON written to", HERE)
        return
    ids = {}
    ids[NAME_LEADS] = upsert(built[0])
    ids[NAME_CONTENT] = upsert(built[1])
    ids[NAME_BACKFILL] = upsert(built[2], activate=False)
    for m in mirrors:
        api("PUT", f"/workflows/{m['id']}", {k: m[k] for k in ("name", "nodes", "connections", "settings")})
        api("POST", f"/workflows/{m['id']}/activate")  # publish the new version
        ids[m["name"]] = m["id"]
    print(json.dumps(ids, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
