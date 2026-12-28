"use client";

import type { PostSummary } from "@/lib/content/types";
import { useLive } from "@/components/live-site";
import { Container } from "@/components/site-chrome";
import { PageHeader, PostList, Rail } from "@/components/ui";

export function BlogView({ built }: { built: { posts: PostSummary[] } }) {
  const posts = useLive("posts", built.posts);

  // Year-grouped, newest first: the format that scales from 3 posts to 300.
  const byYear = new Map<string, typeof posts>();
  for (const post of posts) {
    const year = post.publishedAt.slice(0, 4);
    byYear.set(year, [...(byYear.get(year) ?? []), post]);
  }

  return (
    <Container>
      <PageHeader
        eyebrow="Writing"
        title="Notes on building software"
        lead="Engineering, design and the occasional book."
      />
      {posts.length === 0 ? (
        <Rail label="Posts">
          <p className="text-muted">Nothing published yet.</p>
        </Rail>
      ) : (
        [...byYear].map(([year, list]) => (
          <Rail key={year} label={year}>
            <PostList posts={list} />
          </Rail>
        ))
      )}
    </Container>
  );
}
