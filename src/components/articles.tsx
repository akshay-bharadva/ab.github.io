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
    project.teamSize
      ? { label: "Team", value: `${project.teamSize} people` }
      : null,
  ].filter((m): m is { label: string; value: string } => m !== null);

  return (
    <article>
      <header className="pb-12 pt-16 sm:pb-16 sm:pt-24">
        <Link href="/work" className="text-step--1 text-muted hover:text-text">
          <span aria-hidden>←</span> Work
        </Link>
        <p className="eyebrow mt-8 !text-accent-ink">
          {projectKindLabel(project.kind)}
        </p>
        <h1 className="type-h1 mt-4 max-w-[20ch]" data-scramble>
          {project.title}
        </h1>
        <p className="type-lead mt-6 max-w-[56ch]">{project.summary}</p>

        <dl className="mt-12 grid grid-cols-2 gap-[var(--gap)] border-y border-border py-6 sm:grid-cols-4">
          {meta.map((m) => (
            <div key={m.label}>
              <dt className="eyebrow">{m.label}</dt>
              <dd className="mt-1.5 font-medium">{m.value}</dd>
            </div>
          ))}
        </dl>

        {project.metrics.length > 0 && (
          <dl className="mt-[var(--gap)] grid gap-[var(--gap)] sm:grid-cols-3">
            {project.metrics.map((m) => (
              <div key={m.label} className="card p-5" data-tilt>
                <dd className="type-figure">{m.value}</dd>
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
            <a
              className="link ml-2 text-step--1"
              href={project.links.live}
              target="_blank"
              rel="noopener noreferrer"
            >
              Live site ↗
            </a>
          )}
          {project.links.repo && (
            <a
              className="link ml-2 text-step--1"
              href={project.links.repo}
              target="_blank"
              rel="noopener noreferrer"
            >
              Source ↗
            </a>
          )}
        </div>
      </header>

      <div className="cols gap-y-12 border-t border-border pt-[calc(var(--band-y)*0.6)]">
        <div className="col-span-12 min-w-0 lg:col-span-8">
          <Prose html={project.html} />
        </div>
        {project.toc && (
          <aside className="hidden lg:col-span-3 lg:col-start-10 lg:block">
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
      <header className="pb-12 pt-16 sm:pb-16 sm:pt-24">
        <Link href="/blog" className="text-step--1 text-muted hover:text-text">
          <span aria-hidden>←</span> Writing
        </Link>
        <h1 className="type-h1 mt-8 max-w-[22ch]" data-scramble>
          {post.title}
        </h1>
        {post.subtitle && (
          <p className="type-lead mt-5 max-w-[56ch]">{post.subtitle}</p>
        )}
        <p className="tabular mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-step--1 text-muted">
          <time dateTime={post.publishedAt}>
            {formatDate(post.publishedAt)}
          </time>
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

      <div className="cols gap-y-12 border-t border-border pt-[calc(var(--band-y)*0.6)]">
        <div className="col-span-12 min-w-0 lg:col-span-8">
          <Prose html={post.html} />
        </div>
        {post.toc && (
          <aside className="hidden lg:col-span-3 lg:col-start-10 lg:block">
            <div className="sticky top-24">
              <TableOfContents headings={post.headings} />
            </div>
          </aside>
        )}
      </div>
    </article>
  );
}
