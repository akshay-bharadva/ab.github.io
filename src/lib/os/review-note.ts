// The weekly reflection is one note in Notes (folder Reviews), written in
// Markdown under "## " headings. The review screen edits it as three fields
// and joins them back, so reviews saved before the fields existed still open:
// any section the fields don't name (an old "Next week’s focus", a heading
// of your own, text above the first heading) is kept under Anything else.

export type ReflectionParts = { well: string; notWell: string; other: string };

export const REFLECTION_FIELDS: { key: keyof ReflectionParts; label: string; id: string }[] = [
  { key: "well", label: "What went well", id: "review-well" },
  { key: "notWell", label: "What didn’t", id: "review-not-well" },
  { key: "other", label: "Anything else", id: "review-other" },
];

const KEY_OF: Record<string, keyof ReflectionParts> = {
  "what went well": "well",
  "what didn't": "notWell",
  "anything else": "other",
};
const normal = (heading: string) => heading.trim().toLowerCase().replace(/’/g, "'");

export function splitReflection(md: string): ReflectionParts {
  const parts: Record<keyof ReflectionParts, string[]> = { well: [], notWell: [], other: [] };
  // Sections in order: [heading or null for the preamble, body lines].
  const sections: { heading: string | null; lines: string[] }[] = [{ heading: null, lines: [] }];
  for (const line of md.replace(/\r\n/g, "\n").split("\n")) {
    if (line.startsWith("## ")) sections.push({ heading: line.slice(3), lines: [] });
    else sections.at(-1)!.lines.push(line);
  }
  for (const { heading, lines } of sections) {
    const body = lines.join("\n").trim();
    const key = heading === null ? undefined : KEY_OF[normal(heading)];
    if (key) {
      if (body) parts[key].push(body);
    } else if (heading !== null) {
      // An empty section holds nothing to keep (the old template's last heading).
      if (body) parts.other.push(`## ${heading.trim()}\n\n${body}`);
    } else if (body) {
      parts.other.push(body);
    }
  }
  return { well: parts.well.join("\n\n"), notWell: parts.notWell.join("\n\n"), other: parts.other.join("\n\n") };
}

export function joinReflection(p: ReflectionParts): string {
  return REFLECTION_FIELDS.map((f) => `## ${f.label}\n\n${p[f.key].trim()}`).join("\n\n") + "\n";
}
