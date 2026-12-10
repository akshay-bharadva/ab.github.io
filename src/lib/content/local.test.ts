import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createLocalRepo } from "./local";

async function fixture(files: Record<string, string>) {
  const dir = await mkdtemp(path.join(tmpdir(), "content-"));
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(dir, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }
  return dir;
}

const post = (fm: string, body = "Hello world") => `---\n${fm}\n---\n${body}\n`;

describe("local content repository", () => {
  it("lists published posts newest first and skips drafts", async () => {
    const dir = await fixture({
      "posts/old.md": post(`title: Old\nexcerpt: x\npublishedAt: "2024-01-01"`),
      "posts/new.md": post(`title: New\nexcerpt: x\npublishedAt: "2025-06-01"`),
      "posts/wip.md": post(`title: WIP\nexcerpt: x\npublishedAt: "2026-01-01"\nstatus: draft`),
    });
    const repo = createLocalRepo({ contentDir: dir, includeDrafts: false });
    const posts = await repo.posts();
    expect(posts.map((p) => p.slug)).toEqual(["new", "old"]);
    expect(await repo.post("wip")).toBeNull();
  });

  it("includes drafts when asked (local preview)", async () => {
    const dir = await fixture({
      "posts/wip.md": post(`title: WIP\nexcerpt: x\npublishedAt: "2026-01-01"\nstatus: draft`),
    });
    const repo = createLocalRepo({ contentDir: dir, includeDrafts: true });
    expect((await repo.posts()).map((p) => p.slug)).toEqual(["wip"]);
  });

  it("names the file and field when frontmatter is invalid", async () => {
    const dir = await fixture({
      "posts/bad.md": post(`title: Bad\nexcerpt: x\npublishedAt: "last tuesday"`),
    });
    const repo = createLocalRepo({ contentDir: dir });
    await expect(repo.posts()).rejects.toThrow(/bad\.md[\s\S]*publishedAt/);
  });

  it("rejects file names that are not valid slugs", async () => {
    const dir = await fixture({
      "posts/Not A Slug.md": post(`title: T\nexcerpt: x\npublishedAt: "2025-01-01"`),
    });
    await expect(createLocalRepo({ contentDir: dir }).posts()).rejects.toThrow(/Invalid content/);
  });

  it("renders a post with headings for the table of contents", async () => {
    const dir = await fixture({
      "posts/p.md": post(`title: P\nexcerpt: x\npublishedAt: "2025-01-01"`, "## First\n\ntext\n\n### Second\n"),
    });
    const p = await createLocalRepo({ contentDir: dir }).post("p");
    expect(p?.headings).toEqual([
      { id: "first", text: "First", depth: 2 },
      { id: "second", text: "Second", depth: 3 },
    ]);
    expect(p?.html).toContain('<h2 id="first">');
  });

  it("orders projects featured first, then by order", async () => {
    const proj = (title: string, extra: string) =>
      post(`title: ${title}\nsummary: s\nkind: project\nrole: r\nstart: "2024-01"\n${extra}`);
    const dir = await fixture({
      "projects/a.md": proj("A", "order: 2"),
      "projects/b.md": proj("B", "order: 1"),
      "projects/c.md": proj("C", "featured: true\norder: 9"),
    });
    const projects = await createLocalRepo({ contentDir: dir }).projects();
    expect(projects.map((p) => p.slug)).toEqual(["c", "b", "a"]);
  });

  it("validates the real content folder", async () => {
    const repo = createLocalRepo();
    await expect(
      Promise.all([repo.site(), repo.home(), repo.about(), repo.now(), repo.uses(), repo.projects(), repo.posts()]),
    ).resolves.toBeDefined();
    const [home, projects] = await Promise.all([repo.home(), repo.projects()]);
    for (const slug of home.featuredProjects) {
      expect(projects.map((p) => p.slug), `featured project "${slug}" must exist`).toContain(slug);
    }
  });
});
