import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/site-chrome";
import { Prose, TableOfContents, Tag, projectKindLabel } from "@/components/ui";
import { getRepo } from "@/lib/content";
import { formatRange } from "@/lib/site-url";

// Static export: every slug is known at build time (tier 1 in docs/ARCHITECTURE.md §2).
export const dynamicParams = false;

export async function generateStaticParams() {
  const projects = await getRepo().projects();
  return projects.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/work/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const project = await getRepo().project(slug);
  if (!project) return {};
  return {
    title: project.title,
    description: project.summary,
    openGraph: { type: "article", title: project.title, description: project.summary },
  };
}

export default async function ProjectPage({ params }: PageProps<"/work/[slug]">) {
  const { slug } = await params;
  const repo = getRepo();
  const [project, all] = await Promise.all([repo.project(slug), repo.projects()]);
  if (!project) notFound();

  const index = all.findIndex((p) => p.slug === project.slug);
  const next = all[(index + 1) % all.length];

  const meta = [
    { label: "Role", value: project.role },
    project.company ? { label: "Company", value: project.company } : null,
    { label: "Timeline", value: formatRange(project.start, project.end) },
    project.teamSize ? { label: "Team", value: `${project.teamSize} people` } : null,
  ].filter((m): m is { label: string; value: string } => m !== null);

  return (
    <Container>
      <article>
        <header className="pb-10 pt-14 sm:pt-20">
          <Link href="/work" className="text-step--1 text-muted hover:text-text">
            <span aria-hidden>←</span> Work
          </Link>
          <p className="mt-8 text-step--1 font-medium text-accent">{projectKindLabel(project.kind)}</p>
          <h1 className="mt-3 max-w-[22ch] text-step-3">{project.title}</h1>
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
                <div key={m.label} className="rounded-xl border border-border bg-surface p-5">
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

      {next && next.slug !== project.slug && (
        <nav aria-label="Next project" className="mt-20 border-t border-border pt-8">
          <Link href={`/work/${next.slug}`} className="group block">
            <span className="text-step--1 text-muted">Next</span>
            <span className="mt-1 block text-step-2 transition-colors group-hover:text-accent">
              {next.title} <span aria-hidden>→</span>
            </span>
          </Link>
        </nav>
      )}
    </Container>
  );
}
