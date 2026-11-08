import type { NextRequest } from "next/server";
import { guard, json } from "@/lib/terminal/http";
import { read } from "@/lib/terminal/store";

// GET ?filter=all|hearted|remakes&q=text → every reel, newest first. Reels are small, so the full records
// go to the page and search/filter also work instantly in the browser.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const locked = await guard(req);
  if (locked) return locked;
  const filter = req.nextUrl.searchParams.get("filter") || "all";
  const q = (req.nextUrl.searchParams.get("q") || "").toLowerCase().trim();
  const reels = Object.values(await read("reels"))
    .filter((r) => (filter === "hearted" ? r.hearted : filter === "remakes" ? r.kind === "remake" : true))
    .filter((r) => !q || `${r.title} ${r.hook} ${r.pillar} ${r.scriptRaw} ${r.caption}`.toLowerCase().includes(q))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return json({ reels });
}
