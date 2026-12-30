import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/site-chrome";
import { ProjectArticle } from "@/components/articles";
import { LiveArticle } from "@/components/live-article";
import { getRepo } from "@/lib/content";
import { slugParams } from "@/lib/content/static-params";

// Static export: every slug is known at build time (tier 1 in docs/ARCHITECTURE.md §2).
export const dynamicParams = false;

export async function generateStaticParams() {
  return slugParams(await getRepo().projects());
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

  return (
    <Container>
      <LiveArticle kind="project" slug={project.slug} revision={project.revision}>
        <ProjectArticle project={project} />
      </LiveArticle>

      {next && next.slug !== project.slug && (
        <nav aria-label="Next project" className="mt-20 border-t border-border pt-8">
          <Link href={`/work/${next.slug}`} className="group block">
            <span className="text-step--1 text-muted">Next</span>
            <span className="mt-1 block text-step-2 transition-colors group-hover:text-accent-ink">
              {next.title} <span aria-hidden>→</span>
            </span>
          </Link>
        </nav>
      )}
    </Container>
  );
}
