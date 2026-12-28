"use client";

import type { Home, Now, Site } from "@/lib/content/schemas";
import type { PostSummary, ProjectSummary } from "@/lib/content/types";
import { useLive } from "@/components/live-site";
import Link from "next/link";
import { ThemeShowcase } from "@/components/theme";
import {
  AvailabilityPill,
  Emphasis,
  PostList,
  ProjectRow,
  Rail,
} from "@/components/ui";
import { formatDate } from "@/lib/site-url";

export function HomeView({
  built,
}: {
  built: {
    site: Site;
    home: Home;
    projects: ProjectSummary[];
    posts: PostSummary[];
    now: Now;
  };
}) {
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

  const cta =
    "inline-flex h-12 items-center rounded-[var(--radius-sm)] px-6 font-medium transition";

  return (
    <>
      {/* Hero: who, what and one action fill the first screen. The headline is
          the biggest thing on the site; everything else steps down from it. */}
      <section className="bleed" aria-labelledby="hero-title">
        <div className="flex min-h-[min(calc(100svh-4rem),58rem)] flex-col justify-between gap-14 pb-12 pt-10 sm:pb-16 sm:pt-14">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <AvailabilityPill availability={site.availability} />
            {home.hero.eyebrow && (
              <p className="eyebrow">{home.hero.eyebrow}</p>
            )}
          </div>

          <h1
            id="hero-title"
            className="parallax-slow type-display max-w-[15ch]"
            data-scramble
          >
            <Emphasis text={home.hero.headline} />
          </h1>

          <div className="cols items-end gap-y-8">
            <p className="parallax-fast type-lead col-span-12 max-w-[46ch] md:col-span-7 lg:col-span-6">
              {home.hero.sub}
            </p>
            <div className="col-span-12 flex flex-wrap gap-3 md:col-span-5 md:justify-end lg:col-span-4 lg:col-start-9">
              <Link
                href={home.hero.primaryCta.href}
                className={`${cta} bg-text text-bg hover:opacity-85`}
              >
                {home.hero.primaryCta.label}{" "}
                <span aria-hidden className="ml-2">
                  →
                </span>
              </Link>
              {home.hero.secondaryCta && (
                <Link
                  href={home.hero.secondaryCta.href}
                  className={`${cta} border border-border backdrop-blur hover:bg-surface-2`}
                >
                  {home.hero.secondaryCta.label}
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Proof: a full-width strip of big numbers, one cell per fact. */}
      {home.proof.length > 0 && (
        <section
          className="bleed border-y border-border bg-surface/60"
          aria-label="At a glance"
        >
          <dl className="grid divide-y divide-border sm:auto-cols-fr sm:grid-flow-col sm:divide-x sm:divide-y-0">
            {home.proof.map((p) => (
              <div
                key={p.label}
                className="reveal flex flex-col-reverse justify-end gap-3 py-8 sm:px-[var(--gap)] sm:py-12 sm:first:pl-0 sm:last:pr-0"
              >
                <dt className="type-small max-w-[26ch] text-muted">
                  {p.label}
                </dt>
                <dd className="type-figure">{p.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <div className="container-page">
        {featured.length > 0 && (
          <Rail
            index="01"
            label="Selected work"
            href="/work"
            linkLabel="All work"
            className="border-t-0"
          >
            <div>
              {featured.map((p, i) => (
                <ProjectRow key={p.slug} project={p} index={i} />
              ))}
            </div>
          </Rail>
        )}
      </div>

      {(writing.length > 0 || latest) && (
        <div className="bleed border-y border-border bg-surface/60">
          {writing.length > 0 && (
            <Rail
              index="02"
              label="Writing"
              href="/blog"
              linkLabel="All posts"
              className="border-t-0"
            >
              <PostList posts={writing} />
            </Rail>
          )}
          {latest && (
            <Rail
              index="03"
              label="Now"
              href="/now"
              linkLabel="More"
              className={writing.length > 0 ? "" : "border-t-0"}
            >
              <div className="cols-9 gap-y-6">
                <p className="type-h3 col-span-9 xl:col-span-5">{now.intro}</p>
                <p className="col-span-9 border-l-2 border-accent pl-5 text-muted xl:col-span-3 xl:col-start-7">
                  <time className="eyebrow mb-2 block" dateTime={latest.date}>
                    {formatDate(latest.date)}
                  </time>
                  {latest.body}
                </p>
              </div>
            </Rail>
          )}
        </div>
      )}

      {home.themeShowcase && (
        <div className="container-page">
          <Rail
            index="04"
            label="Pick a look"
            title="Same content, four designs."
            className="border-t-0"
          >
            <p className="-mt-6 mb-8 max-w-[60ch] text-muted">
              Your choice is saved in this browser. Change it any time from the
              palette icon in the header.
            </p>
            <ThemeShowcase />
          </Rail>
        </div>
      )}

      {/* The one inverted band on the page: the closing call to action. */}
      <section
        className="flush-end bleed bg-inverse text-inverse-fg"
        aria-labelledby="cta-title"
      >
        <div className="band cols items-end gap-y-10">
          <h2
            id="cta-title"
            className="type-h1 col-span-12 max-w-[14ch] lg:col-span-8"
          >
            Have something in mind?
          </h2>
          <div className="col-span-12 lg:col-span-4">
            <p className="max-w-[44ch] text-inverse-muted">{site.bio.short}</p>
            <Link
              href="/contact"
              className={`${cta} mt-7 bg-accent text-accent-fg hover:opacity-90`}
            >
              Get in touch{" "}
              <span aria-hidden className="ml-2">
                →
              </span>
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
