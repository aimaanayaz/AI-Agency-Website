// The terminal's table of contents. The hub page, the nav bar and the systems panel all read from here.
//
// To add a new automation to the terminal, see terminal/docs/adding-a-module.md. In short:
//   1. build its n8n "Z Terminal — …" workflow (webhook in, callbacks out),
//   2. add an entry to MODULES below,
//   3. add its page under src/app/terminal/<slug>/ and its handling in the hook route.
// Background workflows that only run on a schedule go in SYSTEMS (they show up in the systems panel).

export interface TerminalModule {
  slug: string;
  name: string;
  tagline: string; // one line on the hub card
  href: string;
  action: string; // label of the hub card's button
  telegram: string; // the same automation's Telegram entry point, for reference
  workflows: { name: string; id: string; role: string }[];
  doc: string; // path of this module's documentation in the repo
}

export const MODULES: TerminalModule[] = [
  {
    slug: "content",
    name: "Content Engine",
    tagline: "One ready-to-record reel: idea from competitor intel and AI news, script and caption package.",
    href: "/terminal/content",
    action: "Generate a reel",
    telegram: "Z Content Bot: /generate, /remake <link>, /auto_on, /auto_off",
    workflows: [
      { name: "Z Terminal — Content Engine", id: "IwyARg5QjzLyfP46", role: "Runs when you press Generate or Remake here" },
      { name: "Z SYSTEM-03 Reel Generator", id: "nY93O4gc9PT7vkmT", role: "The Telegram bot and the 9:30 AM auto run; mirrors every reel here" },
    ],
    doc: "terminal/docs/content-engine.md",
  },
  {
    slug: "leads",
    name: "Leads Engine",
    tagline: "Businesses from Google Maps with checked phone numbers, their weak reviews and a cold-call script for each.",
    href: "/terminal/leads",
    action: "Find leads",
    telegram: "Leads bot: /find <niche> in <city>, /leads, /leadsin, /leadsfor, /set",
    workflows: [
      { name: "Z Terminal — Leads Engine", id: "IfMFATx28nZFMvcP", role: "Runs when you press Find leads here" },
      { name: "Z Leads Generator", id: "NrfQ3ekzXYcwlpAr", role: "The Telegram bot; mirrors every lead here" },
    ],
    doc: "terminal/docs/leads-engine.md",
  },
];

export interface BackgroundSystem {
  id: string; // n8n workflow id
  name: string;
  trigger: string; // human description of when it runs
  what: string;
}

export const SYSTEMS: BackgroundSystem[] = [
  { id: "dAsA5agBVYXiU7Mn", name: "Instagram Scraper", trigger: "Daily 6:30 AM", what: "Pulls competitors' latest reels from Apify into the Competitor_Reels sheet." },
  { id: "4h3pIN9qS6ZCBzh6", name: "Competitor Tracker", trigger: "Daily 7:30 AM", what: "Ranks the scraped reels and sends the competitor report to Telegram." },
  { id: "wff00txJSJCBWORz", name: "AI News Researcher", trigger: "Daily 8:00 AM", what: "Curates TechCrunch, The Verge and Hacker News AI stories into the AI_News sheet." },
  { id: "nY93O4gc9PT7vkmT", name: "Reel Generator", trigger: "Daily 9:30 AM when auto mode is on · Telegram", what: "The Content Engine's Telegram side." },
  { id: "NrfQ3ekzXYcwlpAr", name: "Leads Generator", trigger: "Telegram commands", what: "The Leads Engine's Telegram side." },
  { id: "wwLlIyKveMzG6WPt", name: "Instagram DM Router", trigger: "Meta webhook", what: "Routes client Instagram DMs to each client's bot." },
];

// Lead statuses: the order here is the order of the buttons in the lead drawer.
// `closed` statuses sink to the bottom of the list. Number keys 1-8 pick them in the drawer.
export const LEAD_STATUSES = [
  { key: "new", label: "New", tone: "neutral", closed: false },
  { key: "called", label: "Called", tone: "accent", closed: false },
  { key: "no_answer", label: "Not picked", tone: "warning", closed: false },
  { key: "callback", label: "Call back", tone: "warning", closed: false },
  { key: "interested", label: "Interested", tone: "success", closed: false },
  { key: "meeting", label: "Meeting booked", tone: "success", closed: true },
  { key: "not_interested", label: "Not interested", tone: "danger", closed: true },
  { key: "wrong_number", label: "Wrong number", tone: "danger", closed: true },
] as const;

export const statusInfo = (key: string) => LEAD_STATUSES.find((s) => s.key === key) ?? LEAD_STATUSES[0];

// Suggestions for the leads form (the same pools the Telegram bot picks from at random).
export const NICHE_POOL = [
  "interior designers", "cosmetic dentists", "orthodontists", "plastic surgeons",
  "dermatology clinics", "med spas", "chiropractors", "physiotherapists",
  "veterinary clinics", "law firms", "accounting firms", "financial advisors",
  "real estate agencies", "architects", "landscaping companies", "roofing contractors",
  "HVAC companies", "custom home builders", "wedding photographers", "event planners",
  "private gyms", "jewelers", "boutique hotels", "aesthetic clinics",
];

export const CITY_POOL = [
  "Scottsdale, Arizona, USA", "Naples, Florida, USA", "Boulder, Colorado, USA",
  "Bellevue, Washington, USA", "Ann Arbor, Michigan, USA", "Plano, Texas, USA",
  "Cambridge, UK", "Harrogate, UK", "Cheltenham, UK", "Uppsala, Sweden",
  "Gothenburg, Sweden", "Aarhus, Denmark", "Bergen, Norway", "Stavanger, Norway",
  "Eindhoven, Netherlands", "Utrecht, Netherlands", "Zug, Switzerland", "Basel, Switzerland",
  "Freiburg, Germany", "Stuttgart, Germany", "Lyon, France", "Annecy, France",
  "Cork, Ireland", "Graz, Austria", "Ghent, Belgium", "Perth, Australia", "Calgary, Canada",
];
