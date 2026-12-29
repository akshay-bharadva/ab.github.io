import Link from "next/link";
import type { Site } from "@/lib/content/schemas";
import { NavLinks } from "./nav-links";
import { ThemePanel } from "./theme";
import { SocialIcon } from "./social-icon";

/** The page column: the same width and grid lines as every full-bleed band. */
export function Container({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`container-page ${className}`}>{children}</div>;
}

export function SiteHeader({ site }: { site: Site }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-bg/80 backdrop-blur-md">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Link
          href="/"
          className="flex items-center gap-2.5 font-semibold tracking-tight"
        >
          <span aria-hidden className="grid size-8 place-items-center rounded-[var(--radius-sm)] bg-text font-mono text-[0.7rem] font-bold text-bg">
            {site.shortName}
          </span>
          {/* The link's name is the name you see; on a phone only the monogram shows. */}
          <span className="sr-only sm:not-sr-only">{site.name}</span>
        </Link>
        <nav aria-label="Main" className="min-w-0">
          <NavLinks items={site.nav} />
        </nav>
        <div className="flex items-center gap-0.5">
          {site.socials
            .filter((s) => s.showInHeader)
            .map((s) => (
              <a
                key={s.url}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={s.label}
                className="hidden size-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-text md:inline-flex"
              >
                <SocialIcon platform={s.platform} />
              </a>
            ))}
          <ThemePanel />
        </div>
      </Container>
    </header>
  );
}

export function SiteFooter({ site }: { site: Site }) {
  const year = new Date().getFullYear();
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const pages = [
    ...site.nav,
    ...site.footerNav.filter((l) => !l.href.endsWith(".xml")),
  ];
  const feeds = site.footerNav.filter((l) => l.href.endsWith(".xml"));
  return (
    <footer className="bleed mt-[var(--band-y)] border-t border-border bg-surface/60">
      <div className="cols gap-y-10 py-14 sm:py-20">
        <div className="col-span-12 md:col-span-5">
          <p className="type-h3 font-semibold tracking-tight">{site.name}</p>
          <p className="mt-3 max-w-[44ch] text-step--1 text-muted">
            {site.bio.short}
          </p>
        </div>
        <nav
          aria-label="Footer"
          className="col-span-12 grid grid-cols-2 gap-[var(--gap)] text-step--1 sm:grid-cols-3 md:col-span-6 md:col-start-7"
        >
          <div>
            <p className="eyebrow mb-4">Pages</p>
            <ul className="space-y-2.5">
              {pages.map((l) => (
                <li key={l.href}>
                  <Link
                    className="text-muted transition-colors hover:text-text"
                    href={l.href}
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {site.socials.length > 0 && (
            <div>
              <p className="eyebrow mb-4">Elsewhere</p>
              <ul className="space-y-2.5">
                {site.socials.map((s) => (
                  <li key={s.url}>
                    <a
                      className="text-muted transition-colors hover:text-text"
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {feeds.length > 0 && (
            <div>
              <p className="eyebrow mb-4">Follow</p>
              <ul className="space-y-2.5">
                {feeds.map((l) => (
                  <li key={l.href}>
                    {/* Plain <a>: feeds are files, not app routes. */}
                    <a
                      className="text-muted transition-colors hover:text-text"
                      href={`${base}${l.href}`}
                    >
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </nav>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border py-6 text-step--1 text-muted">
        <p>
          © {year} {site.name}
        </p>
        <p>Built static, hosted free.</p>
      </div>
    </footer>
  );
}

/** Skip link, header, main landmark and footer: everything around a public page. */
export function SiteChrome({
  site,
  children,
}: {
  site: Site;
  children: React.ReactNode;
}) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-text focus:px-4 focus:py-2 focus:text-bg"
      >
        Skip to content
      </a>
      <SiteHeader site={site} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter site={site} />
    </>
  );
}
