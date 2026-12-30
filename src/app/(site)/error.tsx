"use client";

import Link from "next/link";
import { useEffect } from "react";

// A bug while drawing a page of the site. The header and footer around it
// still work; this says so plainly and offers a way on.
export default function SiteError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="container-page">
      <div className="py-28">
        <p className="tabular text-step--1 font-medium text-accent-ink">Something broke</p>
        <h1 className="mt-3 text-step-3">This page couldn’t be shown.</h1>
        <p className="mt-4 max-w-[50ch] text-muted">It’s a problem on this site, not with your connection or browser. Trying again often fixes it.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={retry}
            className="inline-flex h-10 items-center rounded-[var(--radius-sm)] bg-accent px-4 font-medium text-accent-fg transition-opacity hover:opacity-90"
          >
            Try again
          </button>
          <Link href="/" className="inline-flex h-10 items-center rounded-[var(--radius-sm)] border border-border px-4 transition-colors hover:bg-surface-2">
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}
