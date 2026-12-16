"use client";

import type { About, Site } from "@/lib/content/schemas";
import { useLive } from "@/components/live-site";
import { Container } from "@/components/site-chrome";
import { PageHeader, Tag } from "@/components/ui";
import { formatDate, formatRange } from "@/lib/site-url";

const LEVELS = [
  { key: "daily", label: "Every day" },
  { key: "proficient", label: "Proficient" },
  { key: "familiar", label: "Familiar" },
] as const;

export function AboutView({ built }: { built: { site: Site; about: About } }) {
  const site = useLive("site", built.site);
  const about = useLive("about", built.about);

  return (
    <Container>
      <PageHeader
        eyebrow="About"
        title={`Hi, I'm ${site.name.split(" ")[0]}.`}
        lead={site.bio.short}
      />

      <section className="max-w-[var(--measure)] space-y-5 pb-16 text-step-0">
        {site.bio.long.split(/\n{2,}/).map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </section>

      {about.experience.length > 0 && (
        <section
          aria-labelledby="experience"
          className="border-t border-border py-14"
        >
          <h2 id="experience" className="mb-10 text-step-2">
            Experience
          </h2>
          <ol className="space-y-12">
            {about.experience.map((job) => {
              const first = job.roles[job.roles.length - 1];
              const latest = job.roles[0];
              return (
                <li
                  key={job.company}
                  className="grid gap-4 md:grid-cols-[12rem_1fr] md:gap-10"
                >
                  <p className="tabular text-step--1 text-muted md:pt-1">
                    {formatRange(first.start, latest.end)}
                  </p>
                  <div>
                    <h3 className="text-step-1">
                      {job.companyUrl ? (
                        <a
                          className="link"
                          href={job.companyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {job.company}
                        </a>
                      ) : (
                        job.company
                      )}
                    </h3>
                    <ul className="mt-2 space-y-1">
                      {job.roles.map((r) => (
                        <li
                          key={r.title + r.start}
                          className="flex flex-wrap justify-between gap-x-4 text-muted"
                        >
                          <span className="font-medium text-text">
                            {r.title}
                          </span>
                          {job.roles.length > 1 && (
                            <span className="tabular text-step--1">
                              {formatRange(r.start, r.end)}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                    {job.summary && (
                      <p className="mt-3 text-muted">{job.summary}</p>
                    )}
                    {job.highlights.length > 0 && (
                      <ul className="mt-4 list-disc space-y-1.5 pl-5 marker:text-muted">
                        {job.highlights.map((h) => (
                          <li key={h}>{h}</li>
                        ))}
                      </ul>
                    )}
                    {job.stack.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {job.stack.map((s) => (
                          <Tag key={s}>{s}</Tag>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section
        aria-labelledby="skills"
        className="border-t border-border py-14"
      >
        <h2 id="skills" className="mb-10 text-step-2">
          Skills
        </h2>
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
          {about.skills.map((group) => (
            <div key={group.name}>
              <h3 className="mb-4 text-step-0">{group.name}</h3>
              <dl className="space-y-3">
                {LEVELS.map(({ key, label }) => {
                  const names = group.skills
                    .filter((s) => s.level === key)
                    .map((s) => s.name);
                  if (names.length === 0) return null;
                  return (
                    <div key={key}>
                      <dt className="text-step--1 text-muted">{label}</dt>
                      <dd className="mt-1">{names.join(", ")}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          ))}
        </div>
      </section>

      {about.education.length > 0 && (
        <section
          aria-labelledby="education"
          className="border-t border-border py-14"
        >
          <h2 id="education" className="mb-8 text-step-2">
            Education
          </h2>
          <ul className="space-y-6">
            {about.education.map((e) => (
              <li
                key={e.institution + e.start}
                className="grid gap-1 md:grid-cols-[12rem_1fr] md:gap-10"
              >
                <p className="tabular text-step--1 text-muted">
                  {formatDate(e.start)} –{" "}
                  {e.end ? formatDate(e.end) : "Present"}
                </p>
                <p>
                  <span className="font-medium">
                    {e.degree}
                    {e.field ? `, ${e.field}` : ""}
                  </span>
                  <span className="text-muted"> · {e.institution}</span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {about.testimonials.length > 0 && (
        <section
          aria-labelledby="kind-words"
          className="border-t border-border py-14"
        >
          <h2 id="kind-words" className="mb-8 text-step-2">
            Kind words
          </h2>
          <div className="grid gap-8 md:grid-cols-2">
            {about.testimonials.map((t) => (
              <figure key={t.author} className="card reveal p-7" data-tilt>
                <blockquote className="text-step-1 leading-snug">
                  “{t.quote}”
                </blockquote>
                <figcaption className="mt-5 text-step--1 text-muted">
                  <span className="font-medium text-text">{t.author}</span> ·{" "}
                  {t.authorTitle}
                  {t.relation && <span className="block">{t.relation}</span>}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
    </Container>
  );
}
