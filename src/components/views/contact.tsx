"use client";

import type { Site } from "@/lib/content/schemas";
import { useLive } from "@/components/live-site";
import { ContactForm } from "@/components/contact-form";
import { CopyEmail } from "@/components/copy-email";
import { Container } from "@/components/site-chrome";
import { AvailabilityPill, PageHeader } from "@/components/ui";

const REASONS = [
  { label: "A full-time role", subject: "Role" },
  { label: "A freelance project", subject: "Project" },
  { label: "Speaking or a podcast", subject: "Speaking" },
  { label: "Just saying hello", subject: "Hello" },
];

export function ContactView({ built }: { built: { site: Site } }) {
  const site = useLive("site", built.site);
  // Static mode: email-first reason links. Live mode: a form that lands in the admin inbox.
  return (
    <Container>
      <PageHeader
        eyebrow="Contact"
        title="Let's talk"
        lead="Email me or send a message here. I reply within two working days."
      />
      <div className="cols gap-y-12 border-t border-border pt-[calc(var(--band-y)*0.7)]">
        <section
          aria-label="Ways to reach me"
          className="col-span-12 space-y-8 md:col-span-5 lg:col-span-4"
        >
          <AvailabilityPill availability={site.availability} />
          <div>
            <p className="eyebrow">Email</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <a
                className="link type-h3 font-medium break-all"
                href={`mailto:${site.email}`}
              >
                {site.email}
              </a>
              <CopyEmail email={site.email} />
            </div>
          </div>
          <div>
            <p className="eyebrow">Elsewhere</p>
            <ul className="mt-2 space-y-1.5">
              {site.socials
                .filter((s) => s.platform !== "email")
                .map((s) => (
                  <li key={s.url}>
                    <a
                      className="link"
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {s.label} ↗
                    </a>
                  </li>
                ))}
            </ul>
          </div>
          {site.location && (
            <div>
              <p className="eyebrow">Based in</p>
              <p className="mt-2">{site.location}</p>
            </div>
          )}
        </section>

        <section
          aria-labelledby="reason"
          className="card col-span-12 p-7 sm:p-10 md:col-span-7 lg:col-span-7 lg:col-start-6"
        >
          <ContactForm
            email={site.email}
            fallback={
              <>
                <h2 id="reason" className="type-h2">
                  What’s it about?
                </h2>
                <p className="mt-2 text-muted">
                  Pick one to start an email with the subject filled in.
                </p>
                <ul className="mt-6 grid gap-3">
                  {REASONS.map((r) => (
                    <li key={r.subject}>
                      <a
                        href={`mailto:${site.email}?subject=${encodeURIComponent(`${r.subject}: `)}`}
                        className="flex items-center justify-between rounded-lg border border-border bg-bg px-4 py-3 transition-colors hover:border-accent"
                      >
                        {r.label}
                        <span aria-hidden className="text-muted">
                          →
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            }
          />
        </section>
      </div>
    </Container>
  );
}
