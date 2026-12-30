// Copies the content/ folder into your Supabase project, so the database
// starts with exactly what the static site shows.
//
//   npm run seed:supabase            (or npm run supabase:seed)
//   npm run seed:supabase -- --dry-run   shows what would be written
//   npm run seed:supabase -- --from seed/content   reads another folder laid out
//       like content/: keep your real content out of git (seed/ is ignored)
//       and build with CONTENT_SOURCE=database (README → Keep your content private)
//
// Reads SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SECRET_KEY
// from the environment, .env.local or .env, in that order of priority.
//
// Safe to re-run: rows are upserted by slug / key. Never put the secret key
// in a NEXT_PUBLIC_ variable or commit it.
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import matter from "gray-matter";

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

import { LATEST_SCHEMA_VERSION as LATEST_SCHEMA } from "../src/lib/schema-version";

const root = path.resolve(import.meta.dirname, "..");

// Like Next.js: real environment variables win, then .env.local, then .env.
// process.loadEnvFile never overwrites a variable that is already set.
for (const file of [".env.local", ".env"]) {
  const full = path.join(root, file);
  if (existsSync(full)) process.loadEnvFile(full);
}

// Exit by returning a code: process.exit() with sockets still open crashes
// Node on Windows (libuv "UV_HANDLE_CLOSING" assertion).
async function main(): Promise<number> {
  const dryRun = process.argv.includes("--dry-run");
  const fromAt = process.argv.indexOf("--from");
  const contentDir = path.resolve(root, fromAt > 0 && process.argv[fromAt + 1] ? process.argv[fromAt + 1] : "content");
  const missingFile = ["site.ts", "home.ts", "about.ts", "now.ts", "uses.ts"].find((f) => !existsSync(path.join(contentDir, f)));
  if (missingFile) {
    console.error(`✗ ${path.relative(root, contentDir) || "."} has no ${missingFile}: --from needs a folder laid out like content/.`);
    return 1;
  }
  const load = async <T,>(file: string, name: string): Promise<T> => (await import(pathToFileURL(path.join(contentDir, file)).href))[name] as T;
  const [site, home, about, now, uses] = await Promise.all([load("site.ts", "site"), load("home.ts", "home"), load("about.ts", "about"), load("now.ts", "now"), load("uses.ts", "uses")]);
  console.log(`Reading ${path.relative(root, contentDir) || "content"}/`);
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key) {
    console.error(
      `Missing ${[!url && "SUPABASE_URL", !key && "SUPABASE_SECRET_KEY"].filter(Boolean).join(" and ")}.\n` +
        "Add them to .env (see .env.example). Both are in the Supabase dashboard → Project Settings → API keys.",
    );
    return 1;
  }
  if (!key.startsWith("sb_secret_")) {
    console.error("SUPABASE_SECRET_KEY should be a secret key (sb_secret_…): RLS blocks writes with the publishable key.");
    return 1;
  }

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  // Before writing anything: is this the right project, and are the tables there?
  {
    const { data, error, status } = await db.rpc("site_health");
    if (error) {
      const missing = status === 404 || error.code === "PGRST202" || /could not find the function/i.test(error.message);
      console.error(
        missing
          ? "✗ The database isn't set up yet. In the Supabase dashboard → SQL Editor, run each file in supabase/migrations/ in order, then run this again."
          : status === 401 || status === 403
            ? `✗ Supabase refused the key (${status}). Check SUPABASE_SECRET_KEY belongs to the project at ${new URL(url).host}.`
            : `✗ Couldn't reach ${new URL(url).host}: ${error.message}`,
      );
      return 1;
    }
    const version = (data as { schema_version: number }).schema_version;
    console.log(`Connected to ${new URL(url).host} (schema v${version}).`);
    if (version < LATEST_SCHEMA)
      console.warn(`! The database is at schema v${version}; this code expects v${LATEST_SCHEMA}. Run the newer files in supabase/migrations/ (SQL editor), or live pages and some admin screens won't work.`);
  }

  async function collection(dir: string) {
    const full = path.join(contentDir, dir);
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
    return 0;
  }

  for (const [table, rows, conflict] of [
    ["site_documents", documents, "key"],
    ["projects", projects, "slug"],
    ["posts", posts, "slug"],
  ] as const) {
    const { error } = await db.from(table).upsert(rows as never, { onConflict: conflict });
    if (error) {
      console.error(`✗ ${table}: ${error.message}`);
      return 1;
    }
    console.log(`✓ ${table}: ${rows.length} rows`);
  }
  console.log("\nDone. The next deploy (or `npm run build` with the NEXT_PUBLIC_ settings) reads from Supabase.");
  return 0;
}

process.exitCode = await main();
