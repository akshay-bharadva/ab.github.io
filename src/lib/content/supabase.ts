import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { readingMinutes, renderMarkdown } from "./markdown";
import type { SupabaseEnv } from "./probe";
import {
  aboutSchema,
  homeSchema,
  nowSchema,
  postFrontmatterSchema,
  projectFrontmatterSchema,
  siteSchema,
  slugSchema,
  usesSchema,
} from "./schemas";
import type { ContentRepository, Post, PostSummary, Project, ProjectSummary } from "./types";

/** Thrown when the database simply doesn't have something; the fallback layer then uses repo files. */
export class MissingContentError extends Error {}

function parse<S extends z.ZodTypeAny>(schema: S, value: unknown, where: string): z.infer<S> {
  const r = schema.safeParse(value);
  if (!r.success) {
    const issues = r.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
    throw new Error(`Invalid ${where} from Supabase: ${issues}`);
  }
  return r.data;
}

// Columns for list views: no bodies, so listings stay small.
const PROJECT_LIST =
  "slug,title,subtitle,summary,kind,status,role,company,team_size,start_month,end_month,featured,sort_order,cover,cover_alt,stack,tags,metrics,links,toc,updated_at";
const POST_LIST = "slug,title,subtitle,excerpt,status,published_at,content_updated_on,tags,featured,canonical_url,toc,body_md,updated_at";

type ProjectRow = Record<string, unknown>;
type PostRow = Record<string, unknown>;

const day = (ts: unknown) => (typeof ts === "string" ? ts.slice(0, 10) : undefined);
const opt = <T>(v: T | null | undefined) => (v === null ? undefined : v);

export function toProjectSummary(row: ProjectRow): ProjectSummary {
  const slug = parse(slugSchema, row.slug, "project slug");
  const meta = parse(
    projectFrontmatterSchema,
    {
      title: row.title,
      subtitle: opt(row.subtitle),
      summary: row.summary,
      kind: row.kind,
      status: row.status,
      role: row.role,
      company: opt(row.company),
      teamSize: opt(row.team_size),
      start: row.start_month,
      end: opt(row.end_month),
      featured: row.featured,
      order: row.sort_order,
      cover: opt(row.cover),
      coverAlt: opt(row.cover_alt),
      stack: row.stack,
      tags: row.tags,
      metrics: row.metrics,
      links: row.links,
      toc: row.toc,
    },
    `project "${slug}"`,
  );
  return { ...meta, slug, revision: typeof row.updated_at === "string" ? row.updated_at : undefined };
}

export function toPostSummary(row: PostRow): PostSummary {
  const slug = parse(slugSchema, row.slug, "post slug");
  const meta = parse(
    postFrontmatterSchema,
    {
      title: row.title,
      subtitle: opt(row.subtitle),
      excerpt: row.excerpt,
      status: row.status,
      publishedAt: day(row.published_at),
      updatedAt: opt(row.content_updated_on),
      tags: row.tags,
      featured: row.featured,
      canonicalUrl: opt(row.canonical_url),
      toc: row.toc,
    },
    `post "${slug}"`,
  );
  return {
    ...meta,
    slug,
    readingMinutes: readingMinutes(String(row.body_md ?? "")),
    revision: typeof row.updated_at === "string" ? row.updated_at : undefined,
  };
}

/** The singleton documents and the schema each must match. */
export const DOCUMENT_SCHEMAS = { site: siteSchema, home: homeSchema, about: aboutSchema, now: nowSchema, uses: usesSchema } as const;
export type DocumentKey = keyof typeof DOCUMENT_SCHEMAS;
export type Documents = { [K in DocumentKey]: z.infer<(typeof DOCUMENT_SCHEMAS)[K]> };

/** Validates a stored document (throws with readable issues) and applies the same ordering everywhere. */
export function parseDocument<K extends DocumentKey>(key: K, data: unknown): Documents[K] {
  const doc = parse(DOCUMENT_SCHEMAS[key], data, `"${key}" document`) as Documents[K];
  if (key === "now") {
    const n = doc as Documents["now"];
    return { ...n, updates: [...n.updates].sort((a, b) => (a.date < b.date ? 1 : -1)) } as Documents[K];
  }
  return doc;
}

export function createSupabaseRepo(env: SupabaseEnv, client?: SupabaseClient): ContentRepository {
  const db =
    client ??
    createClient(env.url, env.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

  async function doc<K extends DocumentKey>(key: K): Promise<Documents[K]> {
    const { data, error } = await db.from("site_documents").select("data").eq("key", key).maybeSingle();
    if (error) throw new Error(`Supabase: reading "${key}" failed: ${error.message}`);
    if (!data) throw new MissingContentError(`No "${key}" document in Supabase`);
    return parseDocument(key, data.data);
  }

  return {
    site: () => doc("site"),
    home: () => doc("home"),
    about: () => doc("about"),
    now: () => doc("now"),
    uses: () => doc("uses"),

    async projects() {
      // RLS already limits anon to published, live rows; the filter keeps intent explicit.
      const { data, error } = await db
        .from("projects")
        .select(PROJECT_LIST)
        .eq("status", "published")
        .order("featured", { ascending: false })
        .order("sort_order")
        .order("start_month", { ascending: false });
      if (error) throw new Error(`Supabase: listing projects failed: ${error.message}`);
      return (data as unknown as ProjectRow[]).map(toProjectSummary);
    },

    async project(slug): Promise<Project | null> {
      const { data, error } = await db
        .from("projects")
        .select(`${PROJECT_LIST},body_md`)
        .eq("status", "published")
        .eq("slug", slug)
        .maybeSingle();
      if (error) throw new Error(`Supabase: reading project "${slug}" failed: ${error.message}`);
      if (!data) return null;
      const row = data as unknown as ProjectRow;
      const { html, headings } = await renderMarkdown(String(row.body_md ?? ""), { trusted: false });
      return { ...toProjectSummary(row), html, headings };
    },

    async posts() {
      const { data, error } = await db
        .from("posts")
        .select(POST_LIST)
        .eq("status", "published")
        .order("published_at", { ascending: false });
      if (error) throw new Error(`Supabase: listing posts failed: ${error.message}`);
      return (data as unknown as PostRow[]).map(toPostSummary);
    },

    async post(slug): Promise<Post | null> {
      const { data, error } = await db.from("posts").select(POST_LIST).eq("status", "published").eq("slug", slug).maybeSingle();
      if (error) throw new Error(`Supabase: reading post "${slug}" failed: ${error.message}`);
      if (!data) return null;
      const row = data as unknown as PostRow;
      const { html, headings } = await renderMarkdown(String(row.body_md ?? ""), { trusted: false });
      return { ...toPostSummary(row), html, headings };
    },
  };
}
