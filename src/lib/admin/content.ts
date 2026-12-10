// Admin reads and writes for posts, projects and messages. Every call runs as
// the signed-in owner; row-level security refuses anything else.
import { adminClient } from "./client";

export type Kind = "post" | "project";
export const TABLE: Record<Kind, "posts" | "projects"> = { post: "posts", project: "projects" };

export type ListRow = { id: string; slug: string; title: string; status: string; published_at: string | null; updated_at: string };
export type DbError = { code?: string; message: string };

export class ConflictError extends Error {
  constructor() {
    super("This item changed in another tab or device since you opened it.");
  }
}

function raise(error: DbError | null): void {
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
}

export async function listItems(kind: Kind): Promise<ListRow[]> {
  const db = await adminClient();
  const { data, error } = await db
    .from(TABLE[kind])
    .select("id,slug,title,status,published_at,updated_at")
    .order("updated_at", { ascending: false });
  raise(error);
  return (data ?? []) as ListRow[];
}

export async function getItem(kind: Kind, id: string): Promise<Record<string, unknown> | null> {
  const db = await adminClient();
  const { data, error } = await db.from(TABLE[kind]).select("*").eq("id", id).limit(1);
  raise(error);
  return (data?.[0] as Record<string, unknown>) ?? null;
}

/**
 * Inserts (id null) or updates. Updates only succeed if the row still has the
 * updated_at we loaded, so two tabs can't silently overwrite each other.
 */
export async function saveItem(
  kind: Kind,
  id: string | null,
  row: Record<string, unknown>,
  loadedAt: string | null,
): Promise<{ id: string; updated_at: string }> {
  const db = await adminClient();
  if (!id) {
    const { data, error } = await db.from(TABLE[kind]).insert(row).select("id,updated_at");
    raise(error);
    return data![0] as { id: string; updated_at: string };
  }
  let q = db.from(TABLE[kind]).update(row).eq("id", id);
  if (loadedAt) q = q.eq("updated_at", loadedAt);
  const { data, error } = await q.select("id,updated_at");
  raise(error);
  if (!data?.length) throw new ConflictError();
  return data[0] as { id: string; updated_at: string };
}

export async function deleteItem(kind: Kind, id: string): Promise<void> {
  const db = await adminClient();
  const { error } = await db.from(TABLE[kind]).delete().eq("id", id);
  raise(error);
}

// ── Messages ─────────────────────────────────────────────────────────────────
export type MessageStatus = "new" | "read" | "replied" | "archived" | "spam";
export type Message = { id: string; name: string; email: string; reason: string; body: string; status: MessageStatus; created_at: string };

export async function listMessages(): Promise<Message[]> {
  const db = await adminClient();
  const { data, error } = await db.from("messages").select("*").order("created_at", { ascending: false }).limit(200);
  raise(error);
  return (data ?? []) as Message[];
}

export async function setMessageStatus(id: string, status: MessageStatus): Promise<void> {
  const db = await adminClient();
  const { error } = await db.from("messages").update({ status }).eq("id", id);
  raise(error);
}

export async function deleteMessage(id: string): Promise<void> {
  const db = await adminClient();
  const { error } = await db.from("messages").delete().eq("id", id);
  raise(error);
}

// ── Site documents (site, home, about, now, uses) ────────────────────────────
export type DocumentRow = { key: string; data: unknown; updated_at: string };

export async function listDocuments(): Promise<Omit<DocumentRow, "data">[]> {
  const db = await adminClient();
  const { data, error } = await db.from("site_documents").select("key,updated_at");
  raise(error);
  return (data ?? []) as Omit<DocumentRow, "data">[];
}

export async function getDocument(key: string): Promise<DocumentRow | null> {
  const db = await adminClient();
  const { data, error } = await db.from("site_documents").select("key,data,updated_at").eq("key", key).limit(1);
  raise(error);
  return (data?.[0] as DocumentRow) ?? null;
}

/**
 * Creates the document (loadedAt null) or updates it only if nobody else
 * saved it since we loaded it. Either way a lost race is a ConflictError.
 */
export async function saveDocument(key: string, value: unknown, loadedAt: string | null): Promise<string> {
  const db = await adminClient();
  if (!loadedAt) {
    const { data, error } = await db.from("site_documents").insert({ key, data: value }).select("updated_at");
    if (error?.code === "23505") throw new ConflictError();
    raise(error);
    return (data![0] as { updated_at: string }).updated_at;
  }
  const { data, error } = await db.from("site_documents").update({ data: value }).eq("key", key).eq("updated_at", loadedAt).select("updated_at");
  raise(error);
  if (!data?.length) throw new ConflictError();
  return (data[0] as { updated_at: string }).updated_at;
}

/** Removes the database copy, so the site goes back to the repo file. */
export async function deleteDocument(key: string): Promise<void> {
  const db = await adminClient();
  const { error } = await db.from("site_documents").delete().eq("key", key);
  raise(error);
}
