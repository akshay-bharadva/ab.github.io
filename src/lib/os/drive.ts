// Drive: files in a private Supabase Storage bucket, described by os.files.
// Pure helpers here (tested in drive.test.ts); storage calls in drive-store.ts.

export type Folder = { id: string; name: string; parent_id: string | null; created_at: string; updated_at: string };
export type DriveFile = {
  id: string;
  folder_id: string | null;
  name: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  status: "uploading" | "ready";
  note: string;
  created_at: string;
  updated_at: string;
};

export const BUCKET = "os-files";
export const MAX_FILE = 50 * 1024 * 1024; // the bucket's limit (Supabase free tier)
export const FREE_STORAGE = 1024 * 1024 * 1024; // 1 GB on the free tier
export const SHRINK_TO = 2000; // longest side, in pixels, for shrunk photos

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

export type FileKind = "image" | "pdf" | "video" | "audio" | "text" | "other";

/** Types a browser would run as a page or script if the file were opened directly. */
const ACTIVE = /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/xml|application\/xml|text\/javascript|application\/javascript|application\/x-javascript|text\/ecmascript|application\/ecmascript)$/i;
const ACTIVE_EXT = /\.(html?|xhtml|svg|svgz|xml|js|mjs)$/i;

/**
 * The content type to store. Anything a browser could run (HTML, SVG, XML,
 * scripts) is stored as plain bytes, so opening its link downloads it instead
 * of running it on the storage domain.
 */
export function storedType(mime: string, name: string): string {
  if (!mime || ACTIVE.test(mime) || ACTIVE_EXT.test(name)) return "application/octet-stream";
  return mime;
}

/** How to preview a file. Only what's stored with a safe type is previewed inline. */
export function kindOf(f: Pick<DriveFile, "mime" | "name">): FileKind {
  const stored = storedType(f.mime, f.name);
  if (/^image\/(png|jpeg|gif|webp|avif|bmp)$/i.test(stored)) return "image";
  if (stored === "application/pdf") return "pdf";
  if (/^video\/(mp4|webm|quicktime)$/i.test(stored)) return "video";
  if (/^audio\//i.test(stored)) return "audio";
  if (/^text\/(plain|markdown|csv)$/i.test(stored) || /\.(txt|md|csv|log)$/i.test(f.name)) return "text";
  return "other";
}

/** A size that fits within `max` on its longest side, keeping the shape. */
export function fitWithin(w: number, h: number, max = SHRINK_TO): { w: number; h: number } {
  const scale = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

/** Whether to shrink a photo before upload: big JPEG/PNG/WebP images only (GIFs may be animated). */
export function shouldShrink(type: string, size: number, w: number, h: number): boolean {
  return /^image\/(jpeg|png|webp)$/i.test(type) && (Math.max(w, h) > SHRINK_TO || size > 1.5 * 1024 * 1024);
}

export const asWebp = (name: string) => `${name.replace(/\.[^./]+$/, "") || "image"}.webp`;

/** Keeps a name usable: no slashes, trimmed, at most 255 characters, never empty. */
export function cleanName(name: string): string {
  const n = name.replace(/[/\\]/g, "-").replace(/[\u0000-\u001f]/g, "").trim();
  if (!n) return "untitled";
  if (n.length <= 255) return n;
  const ext = /\.[^.]{1,10}$/.exec(n)?.[0] ?? "";
  return n.slice(0, 255 - ext.length) + ext;
}

/** "photo.jpg" → "photo (2).jpg" when the name is taken in that folder. */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((t) => t.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  const m = /^(.*?)(\.[^.]{1,10})?$/.exec(name)!;
  for (let i = 2; ; i++) {
    const candidate = `${m[1]} (${i})${m[2] ?? ""}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

/** Folders from the top down to `id`, for breadcrumbs. */
export function folderPath(folders: Folder[], id: string | null): Folder[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out: Folder[] = [];
  const seen = new Set<string>();
  let cur = id ? byId.get(id) : undefined;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    out.unshift(cur);
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  return out;
}

/** A folder and everything inside it: where it can't be moved to. */
export type Column = { id: string | null; name: string; selected: string | null; rail: boolean };

/**
 * The column view: one column per level from the top down to `here`, each
 * marking the folder that was opened from it. Only the last `keep` stay full;
 * the ones before fold to narrow strips (click one to go back there).
 */
export function columnsFor(folders: Folder[], here: string | null, keep = 2): Column[] {
  const levels = [{ id: null as string | null, name: "Drive" }, ...folderPath(folders, here)];
  return levels.map((l, i) => ({ id: l.id, name: l.name, selected: levels[i + 1]?.id ?? null, rail: i < levels.length - keep }));
}

export function subtree(folders: Folder[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) if (f.parent_id && out.has(f.parent_id) && !out.has(f.id)) {
      out.add(f.id);
      grew = true;
    }
  }
  return out;
}

export function usage(files: Pick<DriveFile, "size">[]) {
  const used = files.reduce((n, f) => n + f.size, 0);
  return { used, share: used / FREE_STORAGE };
}

export const matchesFile = (f: Pick<DriveFile, "name" | "note">, query: string) => {
  const q = query.trim().toLowerCase();
  return !q || f.name.toLowerCase().includes(q) || f.note.toLowerCase().includes(q);
};
