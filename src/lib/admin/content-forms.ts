// Database row <-> editor form, for posts and projects. Pure and unit-tested.
// Validation mirrors the table constraints in
// supabase/migrations/20261210000100_init.sql, so mistakes are shown next to
// the field instead of coming back as a database error.

export type Status = "draft" | "published" | "archived";
export type Errors = Partial<Record<string, string>>;
type Row = Record<string, unknown>;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MONTH = /^\d{4}-\d{2}(-\d{2})?$/;
const URL_RE = /^https?:\/\/\S+$/;

export function slugify(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

const list = (s: string) =>
  Array.from(new Set(s.split(",").map((x) => x.trim()).filter(Boolean)));
const str = (v: unknown) => (typeof v === "string" ? v : "");
const opt = (s: string) => (s.trim() === "" ? null : s.trim());
const day = (v: unknown) => str(v).slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);

function common(f: { slug: string; title: string; status: Status; publishedOn: string }, errors: Errors, maxTitle: number) {
  if (!f.title.trim()) errors.title = "Give it a title.";
  else if (f.title.trim().length > maxTitle) errors.title = `Keep the title under ${maxTitle} characters.`;
  if (!SLUG.test(f.slug)) errors.slug = "Lowercase letters, numbers and single hyphens only, e.g. my-first-post.";
  if (f.publishedOn && !/^\d{4}-\d{2}-\d{2}$/.test(f.publishedOn)) errors.publishedOn = "Use a date like 2026-12-10.";
}

/** Published rows need a date: today unless one was set. Dates are stored as midnight UTC. */
function publishedAt(status: Status, publishedOn: string): string | null {
  const d = publishedOn || (status === "published" ? today() : "");
  return d ? `${d}T00:00:00Z` : null;
}

// ── Posts ────────────────────────────────────────────────────────────────────
export type PostForm = {
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  body: string;
  tags: string;
  status: Status;
  publishedOn: string;
  updatedOn: string;
  featured: boolean;
  toc: boolean;
  canonicalUrl: string;
};

export const emptyPost = (): PostForm => ({
  slug: "",
  title: "",
  subtitle: "",
  excerpt: "",
  body: "",
  tags: "",
  status: "draft",
  publishedOn: "",
  updatedOn: "",
  featured: false,
  toc: true,
  canonicalUrl: "",
});

export function postToForm(r: Row): PostForm {
  return {
    slug: str(r.slug),
    title: str(r.title),
    subtitle: str(r.subtitle),
    excerpt: str(r.excerpt),
    body: str(r.body_md),
    tags: ((r.tags as string[] | null) ?? []).join(", "),
    status: (r.status as Status) ?? "draft",
    publishedOn: day(r.published_at),
    updatedOn: day(r.content_updated_on),
    featured: Boolean(r.featured),
    toc: r.toc !== false,
    canonicalUrl: str(r.canonical_url),
  };
}

export function formToPost(f: PostForm): { row: Row; errors: Errors } {
  const errors: Errors = {};
  common(f, errors, 200);
  if (!f.excerpt.trim()) errors.excerpt = "Write a one or two sentence excerpt; it shows in lists and previews.";
  else if (f.excerpt.trim().length > 240) errors.excerpt = `Keep it under 240 characters (now ${f.excerpt.trim().length}).`;
  if (f.canonicalUrl && !URL_RE.test(f.canonicalUrl.trim())) errors.canonicalUrl = "Use a full link starting with https://";
  if (f.updatedOn && !/^\d{4}-\d{2}-\d{2}$/.test(f.updatedOn)) errors.updatedOn = "Use a date like 2026-12-10.";
  return {
    errors,
    row: {
      slug: f.slug,
      title: f.title.trim(),
      subtitle: opt(f.subtitle),
      excerpt: f.excerpt.trim(),
      body_md: f.body,
      tags: list(f.tags),
      status: f.status,
      published_at: publishedAt(f.status, f.publishedOn),
      content_updated_on: opt(f.updatedOn),
      featured: f.featured,
      toc: f.toc,
      canonical_url: opt(f.canonicalUrl),
    },
  };
}

// ── Projects ─────────────────────────────────────────────────────────────────
export const PROJECT_KINDS = [
  { value: "case_study", label: "Case study" },
  { value: "project", label: "Project" },
  { value: "oss", label: "Open source" },
  { value: "experiment", label: "Experiment" },
] as const;

export type ProjectForm = {
  slug: string;
  title: string;
  subtitle: string;
  summary: string;
  body: string;
  kind: (typeof PROJECT_KINDS)[number]["value"];
  role: string;
  company: string;
  teamSize: string;
  start: string;
  end: string;
  stack: string;
  tags: string;
  /** One per line: "value | label", e.g. "−38% | checkout time". */
  metrics: string;
  liveUrl: string;
  repoUrl: string;
  cover: string;
  coverAlt: string;
  status: Status;
  publishedOn: string;
  featured: boolean;
  order: string;
  toc: boolean;
};

export const emptyProject = (): ProjectForm => ({
  slug: "",
  title: "",
  subtitle: "",
  summary: "",
  body: "",
  kind: "case_study",
  role: "",
  company: "",
  teamSize: "",
  start: "",
  end: "",
  stack: "",
  tags: "",
  metrics: "",
  liveUrl: "",
  repoUrl: "",
  cover: "",
  coverAlt: "",
  status: "draft",
  publishedOn: "",
  featured: false,
  order: "0",
  toc: true,
});

export function projectToForm(r: Row): ProjectForm {
  const links = (r.links as Record<string, string> | null) ?? {};
  const metrics = (r.metrics as { label: string; value: string }[] | null) ?? [];
  return {
    slug: str(r.slug),
    title: str(r.title),
    subtitle: str(r.subtitle),
    summary: str(r.summary),
    body: str(r.body_md),
    kind: (r.kind as ProjectForm["kind"]) ?? "case_study",
    role: str(r.role),
    company: str(r.company),
    teamSize: r.team_size == null ? "" : String(r.team_size),
    start: str(r.start_month),
    end: str(r.end_month),
    stack: ((r.stack as string[] | null) ?? []).join(", "),
    tags: ((r.tags as string[] | null) ?? []).join(", "),
    metrics: metrics.map((m) => `${m.value} | ${m.label}`).join("\n"),
    liveUrl: links.live ?? "",
    repoUrl: links.repo ?? "",
    cover: str(r.cover),
    coverAlt: str(r.cover_alt),
    status: (r.status as Status) ?? "draft",
    publishedOn: day(r.published_at),
    featured: Boolean(r.featured),
    order: String(r.sort_order ?? 0),
    toc: r.toc !== false,
  };
}

export function parseMetrics(text: string): { metrics: { value: string; label: string }[]; bad: number[] } {
  const metrics: { value: string; label: string }[] = [];
  const bad: number[] = [];
  text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    const [value, ...rest] = line.split("|");
    const label = rest.join("|").trim();
    if (!value.trim() || !label) bad.push(i + 1);
    else metrics.push({ value: value.trim(), label });
  });
  return { metrics, bad };
}

export function formToProject(f: ProjectForm): { row: Row; errors: Errors } {
  const errors: Errors = {};
  common(f, errors, 160);
  if (!f.summary.trim()) errors.summary = "Write a one-line summary; it shows on cards.";
  else if (f.summary.trim().length > 200) errors.summary = `Keep it under 200 characters (now ${f.summary.trim().length}).`;
  if (!f.role.trim()) errors.role = "What was your role? e.g. Lead engineer.";
  if (!MONTH.test(f.start)) errors.start = "Use a month like 2025-03.";
  if (f.end && !MONTH.test(f.end)) errors.end = "Use a month like 2025-09, or leave empty if ongoing.";
  if (f.end && MONTH.test(f.start) && MONTH.test(f.end) && f.end < f.start) errors.end = "Ends before it starts.";
  const team = f.teamSize.trim() === "" ? null : Number(f.teamSize);
  if (team !== null && !(Number.isInteger(team) && team > 0)) errors.teamSize = "A whole number of people, or leave empty.";
  const order = Number(f.order || 0);
  if (!Number.isInteger(order)) errors.order = "A whole number; lower shows first.";
  for (const [key, v] of [
    ["liveUrl", f.liveUrl],
    ["repoUrl", f.repoUrl],
  ] as const) {
    if (v && !URL_RE.test(v.trim())) errors[key] = "Use a full link starting with https://";
  }
  if (f.cover && !f.coverAlt.trim()) errors.coverAlt = "Describe the cover image for people who can’t see it.";
  const { metrics, bad } = parseMetrics(f.metrics);
  if (bad.length) errors.metrics = `Line ${bad.join(", ")}: write it as “value | label”.`;
  if (metrics.length > 3) errors.metrics = "Up to three metrics; pick the strongest.";

  const links: Record<string, string> = {};
  if (f.liveUrl.trim()) links.live = f.liveUrl.trim();
  if (f.repoUrl.trim()) links.repo = f.repoUrl.trim();

  return {
    errors,
    row: {
      slug: f.slug,
      title: f.title.trim(),
      subtitle: opt(f.subtitle),
      summary: f.summary.trim(),
      body_md: f.body,
      kind: f.kind,
      role: f.role.trim(),
      company: opt(f.company),
      team_size: team,
      start_month: f.start,
      end_month: opt(f.end),
      stack: list(f.stack),
      tags: list(f.tags),
      metrics,
      links,
      cover: opt(f.cover),
      cover_alt: opt(f.coverAlt),
      status: f.status,
      published_at: publishedAt(f.status, f.publishedOn),
      featured: f.featured,
      sort_order: order,
      toc: f.toc,
    },
  };
}

/** Friendly text for database errors that slip past the form checks. */
export function explainDbError(e: { code?: string; message?: string }): string {
  if (e.code === "23505") return "Another item already uses this slug. Pick a different one.";
  if (e.code === "23514") return "The database rejected a value (a date, link or length). Check the highlighted fields.";
  if (e.code === "42501" || e.code === "PGRST301") return "Your session can’t write. Sign in again with your code.";
  return e.message ?? "Couldn’t save. Try again.";
}
