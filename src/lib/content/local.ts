import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import type { z } from "zod";
import { about } from "../../../content/about";
import { home } from "../../../content/home";
import { now } from "../../../content/now";
import { site } from "../../../content/site";
import { uses } from "../../../content/uses";
import { readingMinutes, renderMarkdown } from "./markdown";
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

type Options = {
  /** Folder holding projects/ and posts/ markdown. */
  contentDir?: string;
  /** Show drafts (local preview). Never on in the deploy build. */
  includeDrafts?: boolean;
};

function parse<S extends z.ZodTypeAny>(schema: S, value: unknown, where: string): z.infer<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
    throw new Error(`Invalid content in ${where}:\n${issues}`);
  }
  return result.data;
}

type MdFile = { slug: string; data: unknown; body: string; file: string };

async function readCollection(dir: string): Promise<MdFile[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const files = await Promise.all(
    names
      .filter((n) => n.endsWith(".md"))
      .map(async (name) => {
        const file = path.join(dir, name);
        const { data, content } = matter(await readFile(file, "utf8"));
        const slug = parse(slugSchema, name.replace(/\.md$/, ""), file);
        return { slug, data, body: content, file };
      }),
  );
  return files;
}

const newestFirst = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

export function createLocalRepo({
  contentDir = path.join(process.cwd(), "content"),
  includeDrafts = process.env.SHOW_DRAFTS === "1",
}: Options = {}): ContentRepository {
  const visible = (status: string) => status === "published" || (includeDrafts && status === "draft");

  async function projectFiles() {
    const files = await readCollection(path.join(contentDir, "projects"));
    return files
      .map((f) => ({ ...f, meta: parse(projectFrontmatterSchema, f.data, f.file) }))
      .filter((f) => visible(f.meta.status));
  }

  async function postFiles() {
    const files = await readCollection(path.join(contentDir, "posts"));
    return files
      .map((f) => ({ ...f, meta: parse(postFrontmatterSchema, f.data, f.file) }))
      .filter((f) => visible(f.meta.status));
  }

  return {
    site: async () => parse(siteSchema, site, "content/site.ts"),
    home: async () => parse(homeSchema, home, "content/home.ts"),
    about: async () => parse(aboutSchema, about, "content/about.ts"),
    now: async () => {
      const n = parse(nowSchema, now, "content/now.ts");
      return { ...n, updates: [...n.updates].sort((a, b) => newestFirst(a.date, b.date)) };
    },
    uses: async () => parse(usesSchema, uses, "content/uses.ts"),

    async projects(): Promise<ProjectSummary[]> {
      const files = await projectFiles();
      return files
        .map(({ slug, meta }) => ({ ...meta, slug }))
        .sort((a, b) => Number(b.featured) - Number(a.featured) || a.order - b.order || newestFirst(a.start, b.start));
    },

    async project(slug): Promise<Project | null> {
      const f = (await projectFiles()).find((p) => p.slug === slug);
      if (!f) return null;
      const { html, headings } = await renderMarkdown(f.body);
      return { ...f.meta, slug: f.slug, html, headings };
    },

    async posts(): Promise<PostSummary[]> {
      const files = await postFiles();
      return files
        .map(({ slug, meta, body }) => ({ ...meta, slug, readingMinutes: readingMinutes(body) }))
        .sort((a, b) => newestFirst(a.publishedAt, b.publishedAt));
    },

    async post(slug): Promise<Post | null> {
      const f = (await postFiles()).find((p) => p.slug === slug);
      if (!f) return null;
      const { html, headings } = await renderMarkdown(f.body);
      return { ...f.meta, slug: f.slug, readingMinutes: readingMinutes(f.body), html, headings };
    },
  };
}
