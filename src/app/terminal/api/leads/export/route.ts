import type { NextRequest } from "next/server";
import { guard } from "@/lib/terminal/http";
import { statusInfo } from "@/lib/terminal/modules";
import { read } from "@/lib/terminal/store";
import { sortLeads } from "@/lib/terminal/views";

// GET ?batch=<job id> → CSV of all leads (or one batch), with status, notes and the cold-call script.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const cell = (v: unknown) => {
  const t = v == null ? "" : String(v);
  // Neutralise spreadsheet formulas, then quote.
  const safe = /^[=+\-@]/.test(t) ? `'${t}` : t;
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function GET(req: NextRequest) {
  const locked = await guard(req);
  if (locked) return locked;
  const batch = req.nextUrl.searchParams.get("batch") || "";
  const leads = sortLeads(Object.values(await read("leads")).filter((l) => !batch || l.batchId === batch));

  const head = ["Name", "Phone", "Website phone", "Status", "Follow-up", "Rating", "Reviews", "Category", "Niche", "City", "Address", "Website", "Notes", "Cold-call script", "Found"];
  const rows = leads.map((l) =>
    [
      l.name, l.phone, l.sitePhone, statusInfo(l.status).label, l.followUp ?? "", l.rating ?? "", l.reviews,
      l.category, l.niche, l.city, l.area, l.website,
      l.notes.map((n) => `${n.at.slice(0, 10)}: ${n.body}`).join(" | "),
      l.pitch.script, l.createdAt.slice(0, 10),
    ].map(cell).join(","),
  );
  const csv = "﻿" + [head.map(cell).join(","), ...rows].join("\r\n");
  const day = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="z-leads-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
