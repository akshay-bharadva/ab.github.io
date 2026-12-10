import type { Metadata } from "next";
import { Container } from "@/components/site-chrome";
import { PageHeader, PostList } from "@/components/ui";
import { getRepo } from "@/lib/content";

export const metadata: Metadata = {
  title: "Writing",
  description: "Notes on building software.",
};

export default async function BlogPage() {
  const posts = await getRepo().posts();

  // Year-grouped, newest first: the format that scales from 3 posts to 300.
  const byYear = new Map<string, typeof posts>();
  for (const post of posts) {
    const year = post.publishedAt.slice(0, 4);
    byYear.set(year, [...(byYear.get(year) ?? []), post]);
  }

  return (
    <Container>
      <PageHeader eyebrow="Writing" title="Notes on building software" lead="Engineering, design and the occasional book." />
      {posts.length === 0 ? (
        <p className="text-muted">Nothing published yet.</p>
      ) : (
        <div className="space-y-12">
          {[...byYear].map(([year, list]) => (
            <section key={year} aria-labelledby={`y-${year}`}>
              <h2 id={`y-${year}`} className="tabular mb-4 text-step-0 text-muted">
                {year}
              </h2>
              <PostList posts={list} />
            </section>
          ))}
        </div>
      )}
    </Container>
  );
}
