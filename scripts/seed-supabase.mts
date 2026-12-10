// Copies the content/ folder into your Supabase project, so the database
// starts with exactly what the static site shows.
//
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SECRET_KEY=sb_secret_... npm run seed:supabase
//   add --dry-run to see what would be written.
//
// Safe to re-run: rows are upserted by slug / key. Never put the secret key
// in a NEXT_PUBLIC_ variable or commit it.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import matter from "gray-matter";
import { about } from "../content/about";
import { home } from "../content/home";
import { now } from "../content/now";
import { site } from "../content/site";
import { uses } from "../content/uses";
import {
  aboutSchema,
  homeSchema,
  nowSchema,
  postFrontmatterSchema,
  projectFrontmatterSchema,
  siteSchema,
  slugSchema,
  usesSchema,
} from "../src/lib/content/schemas";

const dryRun = process.argv.includes("--dry-run");
const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SECRET_KEY?.trim();
if (!url || !key) {
  console.error("Set SUPABASE_URL and SUPABASE_SECRET_KEY (Dashboard → Project Settings → API keys).");
  process.exit(1);
}
if (!key.startsWith("sb_secret_")) {
  console.error("SUPABASE_SECRET_KEY should be a secret key (sb_secret_…): RLS blocks writes with the publishable key.");
  process.exit(1);
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const root = path.resolve(import.meta.dirname, "..");

async function collection(dir: string) {
  const full = path.join(root, "content", dir);
  const names = (await readdir(full)).filter((n) => n.endsWith(".md"));
  return Promise.all(
    names.map(async (n) => {
      const { data, content } = matter(await readFile(path.join(full, n), "utf8"));
      return { slug: slugSchema.parse(n.replace(/\.md$/, "")), data, body: content.trim() };
    }),
  );
}

const documents = [
  { key: "site", data: siteSchema.parse(site) },
  { key: "home", data: homeSchema.parse(home) },
  { key: "about", data: aboutSchema.parse(about) },
  { key: "now", data: nowSchema.parse(now) },
  { key: "uses", data: usesSchema.parse(uses) },
];

const projects = (await collection("projects")).map(({ slug, data, body }) => {
  const m = projectFrontmatterSchema.parse(data);
  return {
    slug,
    status: m.status,
    published_at: m.status === "published" ? `${m.start.length === 7 ? `${m.start}-01` : m.start}T00:00:00Z` : null,
    sort_order: m.order,
    featured: m.featured,
    title: m.title,
    subtitle: m.subtitle ?? null,
    summary: m.summary,
    kind: m.kind,
    role: m.role,
    company: m.company ?? null,
    team_size: m.teamSize ?? null,
    start_month: m.start,
    end_month: m.end ?? null,
    cover: m.cover ?? null,
    cover_alt: m.coverAlt ?? null,
    stack: m.stack,
    tags: m.tags,
    metrics: m.metrics,
    links: m.links,
    toc: m.toc,
    body_md: body,
  };
});

const posts = (await collection("posts")).map(({ slug, data, body }) => {
  const m = postFrontmatterSchema.parse(data);
  return {
    slug,
    status: m.status,
    published_at: m.status === "published" ? `${m.publishedAt}T00:00:00Z` : null,
    title: m.title,
    subtitle: m.subtitle ?? null,
    excerpt: m.excerpt,
    body_md: body,
    tags: m.tags,
    featured: m.featured,
    canonical_url: m.canonicalUrl ?? null,
    toc: m.toc,
    content_updated_on: m.updatedAt ?? null,
  };
});

console.log(`documents: ${documents.map((d) => d.key).join(", ")}`);
console.log(`projects:  ${projects.map((p) => `${p.slug} (${p.status})`).join(", ")}`);
console.log(`posts:     ${posts.map((p) => `${p.slug} (${p.status})`).join(", ")}`);
if (dryRun) {
  console.log("\nDry run: nothing written.");
  process.exit(0);
}

for (const [table, rows, conflict] of [
  ["site_documents", documents, "key"],
  ["projects", projects, "slug"],
  ["posts", posts, "slug"],
] as const) {
  const { error } = await db.from(table).upsert(rows as never, { onConflict: conflict });
  if (error) {
    console.error(`✗ ${table}: ${error.message}`);
    process.exit(1);
  }
  console.log(`✓ ${table}: ${rows.length} rows`);
}
console.log("\nDone. The next deploy (or `npm run build` with the NEXT_PUBLIC_ settings) reads from Supabase.");
