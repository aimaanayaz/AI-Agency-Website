// Turns the script writer's plain-text output into parts the UI can lay out.
//
// The n8n prompt asks for exactly:
//   HOOK:
//   <first line>
//
//   SCRIPT:
//   <one short thought per line>
//
//   TOTAL ESTIMATED DURATION: <X seconds>
//   DELIVERY NOTE: <tip>
//
// Older scripts in the sheet used a scene-by-scene format (SCENE 1, VOICEOVER:, ON-SCREEN TEXT:), so anything
// that does not match falls back to "every non-empty line is a spoken line".

export interface ParsedScript {
  hook: string;
  lines: string[];
  duration: string;
  deliveryNote: string;
  wordCount: number;
}

const clean = (s: string) =>
  s
    .replace(/\*\*/g, "")
    .replace(/^#+\s*/, "")
    .replace(/^[-•]\s+/, "")
    .trim();

export function parseScript(raw: string): ParsedScript {
  const text = (raw || "").replace(/\r\n/g, "\n");
  let hook = "";
  let duration = "";
  let deliveryNote = "";
  const lines: string[] = [];
  let section: "none" | "hook" | "script" = "none";

  for (const rawLine of text.split("\n")) {
    const line = clean(rawLine);
    if (!line) continue;
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^TOTAL ESTIMATED DURATION\s*:\s*(.*)$/i))) {
      duration = m[1].trim();
      section = "none";
      continue;
    }
    if ((m = line.match(/^DELIVERY NOTE\s*:\s*(.*)$/i))) {
      deliveryNote = m[1].trim();
      section = "none";
      continue;
    }
    if ((m = line.match(/^(MUSIC MOOD|KEY SCREEN RECORDINGS NEEDED)\s*:/i))) {
      section = "none";
      continue;
    }
    if ((m = line.match(/^HOOK\s*:\s*(.*)$/i))) {
      section = "hook";
      if (m[1]) hook = m[1].trim();
      continue;
    }
    if ((m = line.match(/^SCRIPT\s*:\s*(.*)$/i))) {
      section = "script";
      if (m[1]) lines.push(m[1].trim());
      continue;
    }
    if (section === "hook") {
      hook = hook ? `${hook} ${line}` : line;
      continue;
    }
    if (section === "script") {
      lines.push(line);
      continue;
    }
    // Unknown format: keep spoken-looking lines, drop scene labels.
    if ((m = line.match(/^(VOICEOVER|ON[- ]SCREEN TEXT|VISUAL)\s*:\s*(.*)$/i))) {
      if (/^VOICEOVER/i.test(m[1]) && m[2]) lines.push(m[2]);
      continue;
    }
    if (/^(SCENE\s*\d+|CTA)\b/i.test(line)) continue;
    lines.push(line);
  }

  if (!hook && lines.length) hook = lines[0];
  const wordCount = lines.join(" ").split(/\s+/).filter(Boolean).length;
  return { hook, lines, duration, deliveryNote, wordCount };
}

/** The words he actually says, as one block (for "copy script"). */
export function spokenText(raw: string): string {
  return parseScript(raw).lines.join("\n");
}
