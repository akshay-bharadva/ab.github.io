"use client";

import type { About, Site } from "@/lib/content/schemas";
import { useLive } from "@/components/live-site";
import { Container } from "@/components/site-chrome";
import { PageHeader, Rail, Tag } from "@/components/ui";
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

      <Rail index="01" label="Profile">
        <div className="max-w-[var(--measure)] space-y-5">
          {site.bio.long.split(/\n{2,}/).map((p, i) => (
            <p key={i} className={i === 0 ? "type-h3" : undefined}>
              {p}
            </p>
          ))}
        </div>
      </Rail>

      {about.experience.length > 0 && (
        <Rail index="02" label="Experience">
          <ol className="divide-y divide-border">
            {about.experience.map((job) => {
              const first = job.roles[job.roles.length - 1];
              const latest = job.roles[0];
              return (
                <li
                  key={job.company}
                  className="cols-9 gap-y-3 py-10 first:pt-0 last:pb-0"
                >
                  <p className="tabular type-small col-span-9 text-muted md:col-span-2 md:pt-1.5">
                    {formatRange(first.start, latest.end)}
                  </p>
                  <div className="col-span-9 md:col-span-7">
                    <h3 className="type-h3 font-semibold">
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
                            <span className="tabular type-small">
                              {formatRange(r.start, r.end)}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                    {job.summary && (
                      <p className="mt-3 max-w-[var(--measure)] text-muted">
                        {job.summary}
                      </p>
                    )}
                    {job.highlights.length > 0 && (
                      <ul className="mt-4 max-w-[var(--measure)] list-disc space-y-1.5 pl-5 marker:text-muted">
                        {job.highlights.map((h) => (
                          <li key={h}>{h}</li>
                        ))}
                      </ul>
                    )}
                    {job.stack.length > 0 && (
                      <div className="mt-5 flex flex-wrap gap-2">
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
        </Rail>
      )}

      <Rail index="03" label="Skills">
        <div className="grid gap-x-[var(--gap)] gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
          {about.skills.map((group) => (
            <div key={group.name} className="border-t border-border pt-5">
              <h3 className="type-h3 mb-4 font-semibold">{group.name}</h3>
              <dl className="space-y-3">
                {LEVELS.map(({ key, label }) => {
                  const names = group.skills
                    .filter((s) => s.level === key)
                    .map((s) => s.name);
                  if (names.length === 0) return null;
                  return (
                    <div key={key}>
                      <dt className="eyebrow">{label}</dt>
                      <dd className="mt-1">{names.join(", ")}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          ))}
        </div>
      </Rail>

      {about.education.length > 0 && (
        <Rail index="04" label="Education">
          <ul className="divide-y divide-border">
            {about.education.map((e) => (
              <li
                key={e.institution + e.start}
                className="cols-9 gap-y-1 py-5 first:pt-0 last:pb-0"
              >
                <p className="tabular type-small col-span-9 text-muted md:col-span-2 md:pt-0.5">
                  {formatDate(e.start)} –{" "}
                  {e.end ? formatDate(e.end) : "Present"}
                </p>
                <p className="col-span-9 md:col-span-7">
                  <span className="font-medium">
                    {e.degree}
                    {e.field ? `, ${e.field}` : ""}
                  </span>
                  <span className="text-muted"> · {e.institution}</span>
                </p>
              </li>
            ))}
          </ul>
        </Rail>
      )}

      {about.testimonials.length > 0 && (
        <Rail index="05" label="Kind words">
          <div className="grid gap-[var(--gap)] md:grid-cols-2">
            {about.testimonials.map((t) => (
              <figure key={t.author} className="card reveal p-7" data-tilt>
                <blockquote className="type-h3">“{t.quote}”</blockquote>
                <figcaption className="type-small mt-5 text-muted">
                  <span className="font-medium text-text">{t.author}</span> ·{" "}
                  {t.authorTitle}
                  {t.relation && <span className="block">{t.relation}</span>}
                </figcaption>
              </figure>
            ))}
          </div>
        </Rail>
      )}
    </Container>
  );
}
