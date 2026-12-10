import Link from "next/link";
import type { Site } from "@/lib/content/schemas";
import type { Heading, PostSummary, ProjectSummary } from "@/lib/content/types";
import { formatDate } from "@/lib/site-url";

export function PageHeader({ eyebrow, title, lead }: { eyebrow?: string; title: string; lead?: string }) {
  return (
    <div className="pb-10 pt-14 sm:pt-20">
      {eyebrow && <p className="mb-3 text-step--1 font-medium text-accent">{eyebrow}</p>}
      <h1 className="text-step-3">{title}</h1>
      {lead && <p className="mt-4 max-w-[60ch] text-step-1 leading-snug text-muted">{lead}</p>}
    </div>
  );
}

export function SectionHeading({ title, href, linkLabel }: { title: string; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-6 flex items-baseline justify-between gap-4">
      <h2 className="text-step-1">{title}</h2>
      {href && (
        <Link href={href} className="text-step--1 text-muted transition-colors hover:text-text">
          {linkLabel ?? "View all"} <span aria-hidden>→</span>
        </Link>
      )}
    </div>
  );
}

export function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full border border-border px-2.5 py-0.5 text-[0.78rem] text-muted">
      {children}
    </span>
  );
}

const AVAILABILITY: Record<Site["availability"]["status"], { label: string; dot: string }> = {
  open: { label: "Available for work", dot: "bg-emerald-500" },
  selective: { label: "Open to select opportunities", dot: "bg-amber-500" },
  closed: { label: "Not looking right now", dot: "bg-zinc-400" },
};

export function AvailabilityPill({ availability }: { availability: Site["availability"] }) {
  const a = AVAILABILITY[availability.status];
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-step--1 text-muted">
      <span className="relative flex size-2">
        {availability.status === "open" && (
          <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-60 ${a.dot}`} />
        )}
        <span className={`relative inline-flex size-2 rounded-full ${a.dot}`} />
      </span>
      {a.label}
      {availability.note && <span className="hidden text-muted/80 sm:inline">· {availability.note}</span>}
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
          <em key={i} className="not-italic text-accent">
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

export function ProjectCard({ project, large = false }: { project: ProjectSummary; large?: boolean }) {
  const year = project.start.slice(0, 4);
  return (
    <Link
      href={`/work/${project.slug}`}
      className="group block rounded-2xl border border-border bg-surface p-6 transition-[border-color,transform] duration-200 ease-out-soft hover:-translate-y-0.5 hover:border-muted/50 sm:p-7"
    >
      <div className="flex items-center justify-between gap-4 text-step--1 text-muted">
        <span>{projectKindLabel(project.kind)}</span>
        <span className="tabular">{year}</span>
      </div>
      <h3 className={`mt-4 ${large ? "text-step-2" : "text-step-1"} transition-colors group-hover:text-accent`}>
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

export function PostList({ posts }: { posts: PostSummary[] }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {posts.map((post) => (
        <li key={post.slug}>
          <Link
            href={`/blog/${post.slug}`}
            className="group grid gap-1 py-4 sm:grid-cols-[8.5rem_1fr_auto] sm:items-baseline sm:gap-6"
          >
            <time dateTime={post.publishedAt} className="tabular text-step--1 text-muted">
              {formatDate(post.publishedAt)}
            </time>
            <span className="font-medium transition-colors group-hover:text-accent">{post.title}</span>
            <span className="tabular text-step--1 text-muted">{post.readingMinutes} min</span>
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
      <p className="mb-3 font-medium">On this page</p>
      <ul className="space-y-2 border-l border-border">
        {headings.map((h) => (
          <li key={h.id} className={h.depth === 3 ? "pl-7" : "pl-4"}>
            <a href={`#${h.id}`} className="text-muted transition-colors hover:text-text">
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
