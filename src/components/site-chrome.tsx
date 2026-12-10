import Link from "next/link";
import type { Site } from "@/lib/content/schemas";
import { NavLinks } from "./nav-links";
import { ThemePanel } from "./theme";
import { SocialIcon } from "./social-icon";

export function Container({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-5xl px-5 sm:px-8 ${className}`}>{children}</div>;
}

export function SiteHeader({ site }: { site: Site }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-bg/75 backdrop-blur-md">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight" aria-label={`${site.name}, home`}>
          <span className="grid size-8 place-items-center rounded-[var(--radius-sm)] bg-text font-mono text-[0.7rem] font-bold text-bg">
            {site.shortName}
          </span>
          <span className="hidden sm:inline">{site.name}</span>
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
  return (
    <footer className="mt-24 border-t border-border">
      <Container className="flex flex-col gap-6 py-10 text-step--1 text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>
          © {year} {site.name}. Built static, hosted free.
        </p>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {[...site.footerNav].map((l) =>
              l.href.endsWith(".xml") ? (
                <li key={l.href}>
                  {/* Plain <a>: feeds are files, not app routes. */}
                  <a className="hover:text-text" href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${l.href}`}>
                    {l.label}
                  </a>
                </li>
              ) : (
                <li key={l.href}>
                  <Link className="hover:text-text" href={l.href}>
                    {l.label}
                  </Link>
                </li>
              ),
            )}
            {site.socials.map((s) => (
              <li key={s.url}>
                <a className="hover:text-text" href={s.url} target="_blank" rel="noopener noreferrer">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </Container>
    </footer>
  );
}

/** Skip link, header, main landmark and footer: everything around a public page. */
export function SiteChrome({ site, children }: { site: Site; children: React.ReactNode }) {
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
