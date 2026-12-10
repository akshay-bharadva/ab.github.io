import type { Metadata } from "next";
import { ContactForm } from "@/components/contact-form";
import { CopyEmail } from "@/components/copy-email";
import { Container } from "@/components/site-chrome";
import { AvailabilityPill, PageHeader } from "@/components/ui";
import { getRepo } from "@/lib/content";

export const metadata: Metadata = {
  title: "Contact",
  description: "Get in touch about roles, projects or speaking.",
};

const REASONS = [
  { label: "A full-time role", subject: "Role" },
  { label: "A freelance project", subject: "Project" },
  { label: "Speaking or a podcast", subject: "Speaking" },
  { label: "Just saying hello", subject: "Hello" },
];

export default async function ContactPage() {
  const site = await getRepo().site();
  // Static mode: email-first reason links. Live mode: a form that lands in the admin inbox.
  return (
    <Container>
      <PageHeader eyebrow="Contact" title="Let's talk" lead="Email me or send a message here. I reply within two working days." />
      <div className="grid gap-12 pb-8 md:grid-cols-[1fr_1fr]">
        <section className="space-y-8">
          <AvailabilityPill availability={site.availability} />
          <div>
            <p className="text-step--1 text-muted">Email</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <a className="link text-step-1 font-medium" href={`mailto:${site.email}`}>
                {site.email}
              </a>
              <CopyEmail email={site.email} />
            </div>
          </div>
          <div>
            <p className="text-step--1 text-muted">Elsewhere</p>
            <ul className="mt-2 space-y-1.5">
              {site.socials
                .filter((s) => s.platform !== "email")
                .map((s) => (
                  <li key={s.url}>
                    <a className="link" href={s.url} target="_blank" rel="noopener noreferrer">
                      {s.label} ↗
                    </a>
                  </li>
                ))}
            </ul>
          </div>
          {site.location && (
            <div>
              <p className="text-step--1 text-muted">Based in</p>
              <p className="mt-2">{site.location}</p>
            </div>
          )}
        </section>

        <section aria-labelledby="reason" className="card p-7">
          <ContactForm
            email={site.email}
            fallback={
              <>
                <h2 id="reason" className="text-step-1">
                  What’s it about?
                </h2>
                <p className="mt-2 text-muted">Pick one to start an email with the subject filled in.</p>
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
