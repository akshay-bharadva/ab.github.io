"use client";

import { useEffect } from "react";
import { basePath } from "@/lib/site-url";

// The last resort: the root layout itself failed, so none of the site's styles
// or fonts are here. Plain, readable in light and dark, and one way on.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <html lang="en">
      <body>
        <title>Something broke</title>
        <style>{`
          :root { color-scheme: light dark; }
          body { margin: 0; font: 16px/1.6 system-ui, sans-serif; background: Canvas; color: CanvasText; }
          main { max-width: 34rem; margin: 18vh auto; padding: 0 1.25rem; }
          h1 { font: 600 1.6rem/1.25 Georgia, serif; margin: .4rem 0 .8rem; }
          p { margin: 0 0 1.4rem; opacity: .8; }
          button, a { font: inherit; padding: .55rem 1rem; border-radius: .5rem; border: 1px solid currentColor; background: none; color: inherit; cursor: pointer; text-decoration: none; margin-right: .5rem; }
          button:focus-visible, a:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
        `}</style>
        <main>
          <h1>This page couldn’t be shown.</h1>
          <p>Something went wrong while loading it. Trying again, or reloading, usually fixes it.</p>
          <button type="button" onClick={retry}>
            Try again
          </button>
          {/* A full page load on purpose: the app that would route a <Link> is what broke. */}
          <a href={`${basePath}/`}>Home</a>
        </main>
      </body>
    </html>
  );
}
