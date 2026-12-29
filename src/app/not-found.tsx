import Link from "next/link";
import { RouteResolver } from "@/components/route-resolver";
import { resolverScript } from "@/lib/live";
import { LiveSiteChrome } from "@/components/live-site";
import { Container } from "@/components/site-chrome";
import { contentRevision, getRepo } from "@/lib/content";

// Exported as out/404.html, which GitHub Pages serves for any unknown path.
// In live mode it doubles as the route resolver for posts and case studies
// published after the last build (tier 3, docs/ARCHITECTURE.md §2).
export default async function NotFound() {
  const [site, revision] = await Promise.all([getRepo().site(), contentRevision()]);
  const script = resolverScript();
  return (
    <LiveSiteChrome site={site} revision={revision}>
      {script && <script dangerouslySetInnerHTML={{ __html: script }} />}
      <Container>
        <RouteResolver>
          <div className="py-28">
            <p className="tabular text-step--1 font-medium text-accent-ink">404</p>
            <h1 className="mt-3 text-step-3">This page doesn’t exist.</h1>
            <p className="mt-4 max-w-[50ch] text-muted">It may have moved, or the link has a typo. These might help:</p>
            <ul className="mt-8 flex flex-wrap gap-3">
              {[
                { href: "/", label: "Home" },
                { href: "/work", label: "Work" },
                { href: "/blog", label: "Writing" },
                { href: "/contact", label: "Contact" },
              ].map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="inline-flex h-10 items-center rounded-[var(--radius-sm)] border border-border px-4 transition-colors hover:bg-surface-2"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </RouteResolver>
      </Container>
    </LiveSiteChrome>
  );
}
