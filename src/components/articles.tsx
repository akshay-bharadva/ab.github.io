import Link from "next/link";
import type { Post, Project } from "@/lib/content/types";
import { formatDate, formatRange } from "@/lib/site-url";
import { Prose, TableOfContents, Tag, projectKindLabel } from "./ui";

// Pure presentational components: rendered on the server at build time, and
// in the browser for live updates and for slugs published after the build.

export function ProjectArticle({ project }: { project: Project }) {
  const meta = [
    { label: "Role", value: project.role },
    project.company ? { label: "Company", value: project.company } : null,
    { label: "Timeline", value: formatRange(project.start, project.end) },
    project.teamSize ? { label: "Team", value: `${project.teamSize} people` } : null,
  ].filter((m): m is { label: string; value: string } => m !== null);

  return (
    <article>
      <header className="pb-10 pt-14 sm:pt-20">
        <Link href="/work" className="text-step--1 text-muted hover:text-text">
          <span aria-hidden>←</span> Work
        </Link>
        <p className="eyebrow mt-8 !text-accent">{projectKindLabel(project.kind)}</p>
        <h1 className="mt-3 max-w-[22ch] text-step-3" data-scramble>
          {project.title}
        </h1>
        <p className="mt-5 max-w-[60ch] text-step-1 leading-snug text-muted">{project.summary}</p>

        <dl className="mt-10 grid grid-cols-2 gap-6 border-y border-border py-6 sm:grid-cols-4">
          {meta.map((m) => (
            <div key={m.label}>
              <dt className="text-step--1 text-muted">{m.label}</dt>
              <dd className="mt-1 font-medium">{m.value}</dd>
            </div>
          ))}
        </dl>

        {project.metrics.length > 0 && (
          <dl className="mt-6 grid gap-4 sm:grid-cols-3">
            {project.metrics.map((m) => (
              <div key={m.label} className="card p-5" data-tilt>
                <dd className="tabular text-step-2 font-semibold tracking-tight">{m.value}</dd>
                <dt className="mt-1 text-step--1 text-muted">{m.label}</dt>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2">
          {project.stack.map((s) => (
            <Tag key={s}>{s}</Tag>
          ))}
          {project.links.live && (
            <a className="link ml-2 text-step--1" href={project.links.live} target="_blank" rel="noopener noreferrer">
              Live site ↗
            </a>
          )}
          {project.links.repo && (
            <a className="link ml-2 text-step--1" href={project.links.repo} target="_blank" rel="noopener noreferrer">
              Source ↗
            </a>
          )}
        </div>
      </header>

      <div className="grid gap-12 xl:grid-cols-[minmax(0,1fr)_14rem]">
        <Prose html={project.html} />
        {project.toc && (
          <aside className="hidden xl:block">
            <div className="sticky top-24">
              <TableOfContents headings={project.headings} />
            </div>
          </aside>
        )}
      </div>
    </article>
  );
}

export function PostArticle({ post }: { post: Post }) {
  return (
    <article>
      <header className="pb-10 pt-14 sm:pt-20">
        <Link href="/blog" className="text-step--1 text-muted hover:text-text">
          <span aria-hidden>←</span> Writing
        </Link>
        <h1 className="mt-8 max-w-[24ch] text-step-3" data-scramble>
          {post.title}
        </h1>
        {post.subtitle && <p className="mt-4 max-w-[60ch] text-step-1 text-muted">{post.subtitle}</p>}
        <p className="tabular mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-step--1 text-muted">
          <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
          <span aria-hidden>·</span>
          <span>{post.readingMinutes} min read</span>
          {post.updatedAt && (
            <>
              <span aria-hidden>·</span>
              <span>Updated {formatDate(post.updatedAt)}</span>
            </>
          )}
        </p>
        {post.tags.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {post.tags.map((t) => (
              <Tag key={t}>{t}</Tag>
            ))}
          </div>
        )}
      </header>

      <div className="grid gap-12 xl:grid-cols-[minmax(0,1fr)_14rem]">
        <Prose html={post.html} />
        {post.toc && (
          <aside className="hidden xl:block">
            <div className="sticky top-24">
              <TableOfContents headings={post.headings} />
            </div>
          </aside>
        )}
      </div>
    </article>
  );
}
