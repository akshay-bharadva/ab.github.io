"use client";

import type { ProjectSummary } from "@/lib/content/types";
import { useLive } from "@/components/live-site";
import { Container } from "@/components/site-chrome";
import { PageHeader, ProjectCard } from "@/components/ui";

export function WorkView({ built }: { built: { projects: ProjectSummary[] } }) {
  const projects = useLive("projects", built.projects);
  const caseStudies = projects.filter((p) => p.kind === "case_study");
  const other = projects.filter((p) => p.kind !== "case_study");

  return (
    <Container>
      <PageHeader
        eyebrow="Work"
        title="Case studies & projects"
        lead="The problem, my part in it, the trade-offs and what changed. Start with the TL;DR on each."
      />

      {caseStudies.length > 0 && (
        <section aria-labelledby="case-studies" className="pb-14">
          <h2 id="case-studies" className="sr-only">
            Case studies
          </h2>
          <div className="grid gap-5">
            {caseStudies.map((p) => (
              <ProjectCard key={p.slug} project={p} large />
            ))}
          </div>
        </section>
      )}

      {other.length > 0 && (
        <section aria-labelledby="projects" className="pb-8">
          <h2 id="projects" className="mb-6 text-step-1">
            Projects & open source
          </h2>
          <div className="grid gap-5 sm:grid-cols-2">
            {other.map((p) => (
              <ProjectCard key={p.slug} project={p} />
            ))}
          </div>
        </section>
      )}
    </Container>
  );
}
