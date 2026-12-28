"use client";

import type { ProjectSummary } from "@/lib/content/types";
import { useLive } from "@/components/live-site";
import { Container } from "@/components/site-chrome";
import { PageHeader, ProjectCard, ProjectRow, Rail } from "@/components/ui";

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
        <Rail index="01" label="Case studies">
          <div>
            {caseStudies.map((p, i) => (
              <ProjectRow key={p.slug} project={p} index={i} />
            ))}
          </div>
        </Rail>
      )}

      {other.length > 0 && (
        <Rail
          index={caseStudies.length > 0 ? "02" : "01"}
          label="Projects & open source"
        >
          <div className="grid gap-[var(--gap)] sm:grid-cols-2">
            {other.map((p) => (
              <ProjectCard key={p.slug} project={p} />
            ))}
          </div>
        </Rail>
      )}
    </Container>
  );
}
