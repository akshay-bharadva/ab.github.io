// The weekly reflection is one note in Notes (folder Reviews), written in
// Markdown under "## " headings. The review screen edits it as three fields
// and joins them back, so reviews saved before the fields existed still open:
// the old template's "Next week’s focus" and any text above the first heading
// are kept under Anything else. Other "## " lines are ordinary text.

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
/** Drops blank lines around a field's text but keeps its first line's indent (Markdown code). */
const tidy = (text: string) => text.replace(/^(?:[ \t]*\n)+/, "").trimEnd();
const normal = (heading: string) => heading.trim().toLowerCase().replace(/’/g, "'");
/** The old template's last section: kept, under Anything else, with its heading. */
const LEGACY = new Set(["next week's focus"]);
const isSection = (heading: string) => normal(heading) in KEY_OF || LEGACY.has(normal(heading));

export function splitReflection(md: string): ReflectionParts {
  const parts: Record<keyof ReflectionParts, string[]> = { well: [], notWell: [], other: [] };
  // Sections in order: [heading or null for the preamble, body lines].
  const sections: { heading: string | null; lines: string[] }[] = [{ heading: null, lines: [] }];
  for (const line of md.replace(/\r\n/g, "\n").split("\n")) {
    // Only the review's own headings start a section. Any other "## " line is
    // text the person typed, and stays in the field it was typed in.
    if (line.startsWith("## ") && isSection(line.slice(3))) sections.push({ heading: line.slice(3), lines: [] });
    else sections.at(-1)!.lines.push(line);
  }
  for (const { heading, lines } of sections) {
    const body = tidy(lines.join("\n"));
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
  return REFLECTION_FIELDS.map((f) => `## ${f.label}\n\n${tidy(p[f.key])}`).join("\n\n") + "\n";
}
