"use client";

import { useEffect, useState } from "react";
import type { Post, Project } from "@/lib/content/types";
import { fetchItem, liveEnabled, matchContentPath } from "@/lib/live";
import { basePath } from "@/lib/site-url";
import { PostArticle, ProjectArticle } from "./articles";

type State = { status: "idle" } | { status: "post"; item: Post } | { status: "project"; item: Project } | { status: "missing" };

/**
 * Tier 3: GitHub Pages serves 404.html for any URL it has no file for. If the
 * URL looks like /blog/<slug> or /work/<slug>, ask the database; if it has a
 * published item, render it right here at the pretty URL. The next deploy
 * turns it into a real static page.
 */
export function RouteResolver({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ status: "idle" });

  useEffect(() => {
    const done = () => delete document.documentElement.dataset.resolving;
    const match = liveEnabled ? matchContentPath(location.pathname, basePath) : null;
    if (!match) {
      done();
      return;
    }
    let cancelled = false;
    (async () => {
      const item = match.kind === "post" ? await fetchItem("post", match.slug) : await fetchItem("project", match.slug);
      if (cancelled) return;
      if (item) {
        document.title = document.title.replace(/^[^—]*/, `${item.title} `);
        setState(match.kind === "post" ? { status: "post", item: item as Post } : { status: "project", item: item as Project });
      } else {
        setState({ status: "missing" });
      }
    })();
    return () => {
      cancelled = true;
      done();
    };
  }, []);

  // Reveal only after the result is on screen, so the 404 text never flashes.
  useEffect(() => {
    if (state.status !== "idle") delete document.documentElement.dataset.resolving;
  }, [state.status]);

  if (state.status === "post") return <PostArticle post={state.item} />;
  if (state.status === "project") return <ProjectArticle project={state.item} />;
  return (
    <>
      <div className="resolving-skeleton" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading…</span>
        <div className="mt-20 h-4 w-24 rounded bg-surface-2" />
        <div className="mt-6 h-10 w-3/4 rounded bg-surface-2" />
        <div className="mt-4 h-5 w-1/2 rounded bg-surface-2" />
      </div>
      <div className="resolving-hide">{children}</div>
    </>
  );
}
