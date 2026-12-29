import Link from "next/link";
import type { Site } from "@/lib/content/schemas";
import type { Heading, PostSummary, ProjectSummary } from "@/lib/content/types";
import { formatDate } from "@/lib/site-url";

/**
 * The top of every page: a label, the page title at h1 size across most of
 * the grid, and the lead set off to the right so the eye lands on the title.
 */
export function PageHeader({
  eyebrow,
  title,
  lead,
}: {
  eyebrow?: string;
  title: string;
  lead?: string;
}) {
  return (
    <header className="cols items-end gap-y-6 pb-14 pt-16 sm:pb-20 sm:pt-24">
      <div className="col-span-12 lg:col-span-10">
        {eyebrow && <p className="eyebrow mb-5 !text-accent-ink">{eyebrow}</p>}
        <h1 className="type-h1 max-w-[20ch]" data-scramble>
          {title}
        </h1>
      </div>
      {lead && (
        <p className="type-lead col-span-12 max-w-[52ch] md:col-span-9 lg:col-span-6 lg:col-start-7">
          {lead}
        </p>
      )}
    </header>
  );
}

/**
 * A section on the grid: its number and label in the left three columns
 * (they stay in view while you read on wide screens), the content in the
 * other nine. Every section on every page uses it, so they all line up.
 */
export function Rail({
  index,
  label,
  title,
  href,
  linkLabel,
  className = "",
  children,
}: {
  index?: string;
  label: string;
  title?: string;
  href?: string;
  linkLabel?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const id = `s-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const Label = title ? "p" : "h2";
  return (
    <section
      aria-labelledby={id}
      className={`cols gap-y-8 border-t border-border py-[calc(var(--band-y)*0.7)] ${className}`}
    >
      <div className="col-span-12 lg:col-span-3">
        <div className="flex items-baseline justify-between gap-4 lg:sticky lg:top-24 lg:block">
          <Label
            id={title ? undefined : id}
            className="eyebrow flex items-baseline gap-3"
          >
            {index && <span className="tabular !text-accent-ink">{index}</span>}
            <span>{label}</span>
          </Label>
          {href && (
            <Link
              href={href}
              className="text-step--1 text-muted transition-colors hover:text-text lg:mt-4 lg:inline-block"
            >
              {linkLabel ?? "View all"} <span aria-hidden>→</span>
            </Link>
          )}
        </div>
      </div>
      <div className="col-span-12 min-w-0 lg:col-span-9">
        {title && (
          <h2 id={id} className="type-h2 mb-10 max-w-[24ch]">
            {title}
          </h2>
        )}
        {children}
      </div>
    </section>
  );
}

export function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-[var(--radius-sm)] border border-border px-2.5 py-0.5 font-mono text-[0.74rem] text-muted">
      {children}
    </span>
  );
}

const AVAILABILITY: Record<
  Site["availability"]["status"],
  { label: string; dot: string }
> = {
  open: { label: "Available for work", dot: "bg-emerald-500" },
  selective: { label: "Open to select opportunities", dot: "bg-amber-500" },
  closed: { label: "Not looking right now", dot: "bg-zinc-400" },
};

export function AvailabilityPill({
  availability,
}: {
  availability: Site["availability"];
}) {
  const a = AVAILABILITY[availability.status];
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-step--1 text-muted backdrop-blur">
      <span className="relative flex size-2">
        {availability.status === "open" && (
          <span
            className={`absolute inline-flex size-full animate-ping rounded-full opacity-60 ${a.dot}`}
          />
        )}
        <span className={`relative inline-flex size-2 rounded-full ${a.dot}`} />
      </span>
      {a.label}
      {availability.note && (
        <span className="hidden text-muted sm:inline">
          · {availability.note}
        </span>
      )}
    </span>
  );
}

/** Renders *word* as accent-coloured emphasis, so headlines stay plain strings in content. */
export function Emphasis({ text }: { text: string }) {
  const parts = text.split(/(\*[^*]+\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("*") && p.endsWith("*") ? (
          <em key={i} className="not-italic text-accent-ink">
            {p.slice(1, -1)}
          </em>
        ) : (
          p
        ),
      )}
    </>
  );
}

const KIND_LABEL: Record<ProjectSummary["kind"], string> = {
  case_study: "Case study",
  project: "Project",
  oss: "Open source",
  experiment: "Experiment",
};

export function projectKindLabel(kind: ProjectSummary["kind"]) {
  return KIND_LABEL[kind];
}

export function ProjectCard({
  project,
  large = false,
}: {
  project: ProjectSummary;
  large?: boolean;
}) {
  const year = project.start.slice(0, 4);
  return (
    <Link
      href={`/work/${project.slug}`}
      data-tilt
      className="card reveal group block p-6 hover:border-muted/50 sm:p-7"
    >
      <div className="eyebrow flex items-center justify-between gap-4">
        <span>{projectKindLabel(project.kind)}</span>
        <span className="tabular">{year}</span>
      </div>
      <h3
        className={`mt-4 ${large ? "type-h2" : "type-h3"} transition-colors group-hover:text-accent-ink`}
      >
        {project.title}
      </h3>
      <p className="mt-3 max-w-[60ch] text-muted">{project.summary}</p>
      {project.metrics.length > 0 && large && (
        <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-border pt-5 sm:grid-cols-3">
          {project.metrics.slice(0, 3).map((m) => (
            <div key={m.label}>
              <dt className="text-step--1 text-muted">{m.label}</dt>
              <dd className="tabular mt-1 font-semibold">{m.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="mt-5 text-step--1 text-muted">
        {project.role}
        {project.company ? ` · ${project.company}` : ""}
      </p>
    </Link>
  );
}

/**
 * A featured project as a wide row: what it is and the outcome on the left,
 * its numbers on the right. Rows separated by rules read as a ranked list,
 * where cards would read as a pile.
 */
export function ProjectRow({
  project,
  index,
}: {
  project: ProjectSummary;
  index: number;
}) {
  return (
    <Link
      href={`/work/${project.slug}`}
      className="reveal group cols-9 gap-y-6 border-b border-border py-10 first:pt-0 last:border-b-0 last:pb-0"
    >
      <div className="col-span-9 md:col-span-6">
        <p className="eyebrow flex flex-wrap items-baseline gap-x-3">
          <span className="tabular">{String(index + 1).padStart(2, "0")}</span>
          <span>{projectKindLabel(project.kind)}</span>
          <span className="tabular">{project.start.slice(0, 4)}</span>
        </p>
        <h3 className="type-h2 mt-4 transition-colors group-hover:text-accent-ink">
          {project.title}
          <span
            aria-hidden
            className="ml-3 inline-block translate-x-0 text-muted transition-transform group-hover:translate-x-1 group-hover:text-accent-ink"
          >
            →
          </span>
        </h3>
        <p className="mt-4 max-w-[58ch] text-muted">{project.summary}</p>
        <p className="type-small mt-4 text-muted">
          {project.role}
          {project.company ? ` · ${project.company}` : ""}
        </p>
      </div>
      {project.metrics.length > 0 && (
        <dl className="col-span-9 grid grid-cols-3 gap-[var(--gap)] md:col-span-3 md:grid-cols-1 md:gap-5 md:border-l md:border-border md:pl-[var(--gap)]">
          {project.metrics.slice(0, 3).map((m) => (
            <div key={m.label} className="flex flex-col-reverse">
              <dt className="type-small mt-1 text-muted">{m.label}</dt>
              <dd className="tabular text-step-2 font-semibold tracking-tight">
                {m.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Link>
  );
}

export function PostList({ posts }: { posts: PostSummary[] }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {posts.map((post) => (
        <li key={post.slug}>
          <Link
            href={`/blog/${post.slug}`}
            className="group grid gap-1 py-4 sm:grid-cols-[8.5rem_1fr_auto] sm:items-baseline sm:gap-6"
          >
            <time
              dateTime={post.publishedAt}
              className="tabular text-step--1 text-muted"
            >
              {formatDate(post.publishedAt)}
            </time>
            <span className="font-medium transition-colors group-hover:text-accent-ink">
              {post.title}
            </span>
            <span className="tabular text-step--1 text-muted">
              {post.readingMinutes} min
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function TableOfContents({ headings }: { headings: Heading[] }) {
  if (headings.length < 2) return null;
  return (
    <nav aria-label="On this page" className="text-step--1">
      <p className="eyebrow mb-3">On this page</p>
      <ul className="space-y-2 border-l border-border">
        {headings.map((h) => (
          <li key={h.id} className={h.depth === 3 ? "pl-7" : "pl-4"}>
            <a
              href={`#${h.id}`}
              className="text-muted transition-colors hover:text-text"
            >
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Prose({ html }: { html: string }) {
  // Local markdown is trusted repo content; database content will be sanitized first.
  return <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />;
}
