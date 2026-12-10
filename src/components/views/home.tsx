"use client";

import type { Home, Now, Site } from "@/lib/content/schemas";
import type { PostSummary, ProjectSummary } from "@/lib/content/types";
import { useLive } from "@/components/live-site";
import Link from "next/link";
import { Container } from "@/components/site-chrome";
import { ThemeShowcase } from "@/components/theme";
import { AvailabilityPill, Emphasis, PostList, ProjectCard, SectionHeading } from "@/components/ui";
import { formatDate } from "@/lib/site-url";

export function HomeView({ built }: { built: { site: Site; home: Home; projects: ProjectSummary[]; posts: PostSummary[]; now: Now } }) {
  const site = useLive("site", built.site);
  const home = useLive("home", built.home);
  const projects = useLive("projects", built.projects);
  const posts = useLive("posts", built.posts);
  const now = useLive("now", built.now);

  const featured = home.featuredProjects
    .map((slug) => projects.find((p) => p.slug === slug))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));
  const writing = posts.slice(0, home.writingCount);
  const latest = now.updates[0];

  return (
    <Container>
      {/* Hero: who, what, proof and one action, all in the first viewport. */}
      <section className="pb-16 pt-16 sm:pb-24 sm:pt-28">
        {/* Two parallax layers: the headline drifts slower than the page. */}
        <div className="parallax-slow">
          <AvailabilityPill availability={site.availability} />
          {home.hero.eyebrow && <p className="eyebrow mt-8">{home.hero.eyebrow}</p>}
          <h1 className="mt-3 max-w-[18ch] text-step-4 leading-[1.05]" data-scramble>
            <Emphasis text={home.hero.headline} />
          </h1>
        </div>
        <p className="parallax-fast mt-6 max-w-[58ch] text-step-1 leading-snug text-muted">{home.hero.sub}</p>
        <div className="mt-9 flex flex-wrap items-center gap-3">
          <Link
            href={home.hero.primaryCta.href}
            className="inline-flex h-11 items-center rounded-[var(--radius-sm)] bg-text px-5 font-medium text-bg transition-opacity hover:opacity-85"
          >
            {home.hero.primaryCta.label}
          </Link>
          {home.hero.secondaryCta && (
            <Link
              href={home.hero.secondaryCta.href}
              className="inline-flex h-11 items-center rounded-[var(--radius-sm)] border border-border px-5 font-medium backdrop-blur transition-colors hover:bg-surface-2"
            >
              {home.hero.secondaryCta.label}
            </Link>
          )}
        </div>

        {home.proof.length > 0 && (
          <dl className="reveal mt-16 grid grid-cols-2 gap-x-8 gap-y-6 border-t border-border pt-8 sm:grid-cols-4">
            {home.proof.map((p) => (
              <div key={p.label}>
                <dt className="sr-only">{p.label}</dt>
                <dd className="tabular font-mono text-step-2 font-semibold tracking-tight">{p.value}</dd>
                <dd className="mt-1 text-step--1 text-muted">{p.label}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {featured.length > 0 && (
        <section className="py-12" aria-labelledby="featured-work">
          <div id="featured-work">
            <SectionHeading title="Selected work" href="/work" linkLabel="All work" />
          </div>
          <div className="grid gap-5">
            {featured.map((p) => (
              <ProjectCard key={p.slug} project={p} large />
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-16 py-12 lg:grid-cols-[1fr_20rem]">
        {writing.length > 0 && (
          <section aria-labelledby="writing">
            <div id="writing">
              <SectionHeading title="Writing" href="/blog" linkLabel="All posts" />
            </div>
            <PostList posts={writing} />
          </section>
        )}

        {latest && (
          <section aria-labelledby="now">
            <div id="now">
              <SectionHeading title="Now" href="/now" linkLabel="More" />
            </div>
            <div className="card reveal p-6">
              <p className="text-muted">{now.intro}</p>
              <p className="mt-5 border-t border-border pt-4 text-step--1">
                <span className="text-muted">
                  <time dateTime={latest.date}>{formatDate(latest.date)}</time> ·{" "}
                </span>
                {latest.body}
              </p>
            </div>
          </section>
        )}
      </div>

      {home.themeShowcase && (
        <section className="py-12" aria-labelledby="pick-a-look">
          <div id="pick-a-look">
            <SectionHeading title="Pick a look" />
          </div>
          <p className="-mt-3 mb-6 max-w-[60ch] text-muted">
            Same content, four designs. Your choice is saved in this browser; change it any time from the palette icon in the header.
          </p>
          <ThemeShowcase />
        </section>
      )}

      <section className="card reveal my-16 px-6 py-12 text-center sm:px-12">
        <h2 className="text-step-2">Have something in mind?</h2>
        <p className="mx-auto mt-3 max-w-[48ch] text-muted">{site.bio.short}</p>
        <Link
          href="/contact"
          className="mt-7 inline-flex h-11 items-center rounded-[var(--radius-sm)] bg-accent px-5 font-medium text-accent-fg transition-opacity hover:opacity-90"
        >
          Get in touch
        </Link>
      </section>
    </Container>
  );
}
