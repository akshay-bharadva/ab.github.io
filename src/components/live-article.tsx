"use client";

import { useEffect, useState } from "react";
import { fetchItem, fetchRevision, liveEnabled, whenIdle, type LiveKind } from "@/lib/live";
import type { Post, Project } from "@/lib/content/types";
import { PostArticle, ProjectArticle } from "./articles";

/**
 * Tier 2: shows the built article immediately, then quietly checks the
 * database. Only if the database has a newer version does it swap in, with
 * no spinner and no layout jump. Any problem leaves the built version alone.
 */
export function LiveArticle({
  kind,
  slug,
  revision,
  children,
}: {
  kind: LiveKind;
  slug: string;
  /** updated_at of the version that was built; undefined when built from repo files. */
  revision?: string;
  children: React.ReactNode;
}) {
  const [fresh, setFresh] = useState<Post | Project | null>(null);

  useEffect(() => {
    if (!liveEnabled) return;
    let cancelled = false;
    const cancelIdle = whenIdle(async () => {
      const current = await fetchRevision(kind, slug);
      if (cancelled || !current || current === revision) return;
      const item = kind === "post" ? await fetchItem("post", slug) : await fetchItem("project", slug);
      if (!cancelled && item) setFresh(item);
    });
    return () => {
      cancelled = true;
      cancelIdle();
    };
  }, [kind, slug, revision]);

  if (!fresh) return <>{children}</>;
  return (
    <div data-live="updated">
      {kind === "post" ? <PostArticle post={fresh as Post} /> : <ProjectArticle project={fresh as Project} />}
    </div>
  );
}
