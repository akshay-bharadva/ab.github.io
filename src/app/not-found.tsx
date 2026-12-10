import Link from "next/link";
import { Container } from "@/components/site-chrome";

// Exported as out/404.html, which GitHub Pages serves for unknown paths.
// When Supabase is added, this becomes the client route resolver for slugs
// published after the build (tier 3, docs/ARCHITECTURE.md §2).
export default function NotFound() {
  return (
    <Container className="py-28">
      <p className="tabular text-step--1 font-medium text-accent">404</p>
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
            <Link href={l.href} className="inline-flex h-10 items-center rounded-lg border border-border px-4 transition-colors hover:bg-surface-2">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </Container>
  );
}
