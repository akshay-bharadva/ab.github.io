// Drive storage: bytes in the private os-files bucket, details in os.files.
// Browser only.
import { adminClient } from "@/lib/admin/client";
import { deleteRow, insertRow, listRows, OsSetupError, updateRow } from "./db";
import { asWebp, BUCKET, cleanName, fitWithin, MAX_FILE, shouldShrink, storedType, type DriveFile, type Folder } from "./drive";

const bucket = async () => (await adminClient()).storage.from(BUCKET);

type StorageError = { message?: string; statusCode?: string | number; status?: number };

function raiseStorage(error: StorageError | null) {
  if (!error) return;
  const msg = error.message ?? "Storage error";
  if (/bucket not found/i.test(msg)) throw new OsSetupError("Drive’s storage isn’t set up yet.", "Run the Drive migration (supabase/migrations/…_os_drive.sql) in the Supabase SQL editor.");
  if (/payload too large|exceeded the maximum/i.test(msg) || String(error.statusCode) === "413") throw new Error("That file is over the 50 MB limit.");
  throw Object.assign(new Error(msg), { code: String(error.statusCode ?? error.status ?? "") });
}

export type Prepared = { blob: Blob; name: string; type: string; width: number | null; height: number | null; shrunk: boolean };

/**
 * Reads an image's size and, for big photos, makes a smaller WebP copy
 * (longest side 2000 px). Re-encoding also drops hidden photo data such as
 * the GPS location. Anything else passes through unchanged.
 */
export async function prepare(file: File, shrink: boolean): Promise<Prepared> {
  const base: Prepared = { blob: file, name: cleanName(file.name), type: file.type, width: null, height: null, shrunk: false };
  if (!/^image\/(jpeg|png|webp|gif|avif|bmp)$/i.test(file.type) || typeof createImageBitmap === "undefined") return base;
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    return base; // not decodable here: upload as is
  }
  try {
    if (!shrink || !shouldShrink(file.type, file.size, bmp.width, bmp.height)) return { ...base, width: bmp.width, height: bmp.height };
    const { w, h } = fitWithin(bmp.width, bmp.height);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", 0.85));
    // Some browsers can't encode WebP and quietly give PNG; keep the original if the copy isn't smaller.
    if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return { ...base, width: bmp.width, height: bmp.height };
    return { blob, name: asWebp(base.name), type: "image/webp", width: w, height: h, shrunk: true };
  } finally {
    bmp.close();
  }
}

/** Saves the details first (as "uploading"), then the bytes, then marks it ready. */
export async function upload(p: Prepared, folderId: string | null, name = p.name): Promise<DriveFile> {
  if (p.blob.size > MAX_FILE) throw new Error(`${name} is over the 50 MB limit.`);
  const row = (await insertRow("files", { name, folder_id: folderId, mime: p.type || "application/octet-stream", size: p.blob.size, width: p.width, height: p.height, status: "uploading" })) as DriveFile;
  try {
    const { error } = await (await bucket()).upload(row.id, await p.blob.arrayBuffer(), { contentType: storedType(p.type, name), upsert: false, cacheControl: "3600" });
    raiseStorage(error);
  } catch (e) {
    await deleteRow("files", row.id).catch(() => {});
    throw e;
  }
  return (await updateRow("files", row.id, { status: "ready" })) as DriveFile;
}

/** A short-lived link to view or download a file. */
export async function fileUrl(f: Pick<DriveFile, "id" | "name">, download = false): Promise<string> {
  const { data, error } = await (await bucket()).createSignedUrl(f.id, 600, download ? { download: f.name } : undefined);
  raiseStorage(error);
  return data!.signedUrl;
}

/** Deletes the bytes, then the details. A file whose bytes are already gone is still removed. */
export async function removeFile(id: string): Promise<void> {
  const { error } = await (await bucket()).remove([id]);
  if (error && !/not.?found/i.test(error.message ?? "")) raiseStorage(error);
  await deleteRow("files", id);
}

/** Links for many files at once (thumbnails): id → URL, for those that exist. */
export async function fileUrls(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const { data, error } = await (await bucket()).createSignedUrls(ids, 600);
  raiseStorage(error);
  return Object.fromEntries((data ?? []).flatMap((d) => (d.signedUrl && d.path ? [[d.path, d.signedUrl] as const] : [])));
}

/** A top-level folder by name, made if it isn't there (e.g. "Memories"). */
export async function topFolder(name: string): Promise<string> {
  const found = (await listRows("folders")).find((f) => f.parent_id === null && f.name === name);
  if (found) return found.id;
  return ((await insertRow("folders", { name, parent_id: null })) as Folder).id;
}
