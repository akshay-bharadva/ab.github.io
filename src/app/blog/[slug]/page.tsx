import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/site-chrome";
import { Prose, TableOfContents, Tag } from "@/components/ui";
import { getRepo } from "@/lib/content";
import { absoluteUrl, formatDate } from "@/lib/site-url";

export const dynamicParams = false;

export async function generateStaticParams() {
  const posts = await getRepo().posts();
  return posts.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const post = await getRepo().post(slug);
  if (!post) return {};
  return {
    title: post.title,
    description: post.excerpt,
    alternates: post.canonicalUrl ? { canonical: post.canonicalUrl } : undefined,
    openGraph: {
      type: "article",
      title: post.title,
      description: post.excerpt,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      tags: post.tags,
    },
  };
}

export default async function PostPage({ params }: PageProps<"/blog/[slug]">) {
  const { slug } = await params;
  const repo = getRepo();
  const [post, all, site] = await Promise.all([repo.post(slug), repo.posts(), repo.site()]);
  if (!post) notFound();

  const i = all.findIndex((p) => p.slug === post.slug);
  const newer = i > 0 ? all[i - 1] : undefined;
  const older = i < all.length - 1 ? all[i + 1] : undefined;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt ?? post.publishedAt,
    author: { "@type": "Person", name: site.name },
    url: absoluteUrl(`/blog/${post.slug}/`),
  };

  return (
    <Container>
      <article>
        <header className="pb-10 pt-14 sm:pt-20">
          <Link href="/blog" className="text-step--1 text-muted hover:text-text">
            <span aria-hidden>←</span> Writing
          </Link>
          <h1 className="mt-8 max-w-[24ch] text-step-3" data-scramble>{post.title}</h1>
          {post.subtitle && <p className="mt-4 max-w-[60ch] text-step-1 text-muted">{post.subtitle}</p>}
          <p className="tabular mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-step--1 text-muted">
            <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
            <span aria-hidden>·</span>
            <span>{post.readingMinutes} min read</span>
            {post.updatedAt && (
              <>
                <span aria-hidden>·</span>
                <span>Updated {formatDate(post.updatedAt)}</span>
              </>
            )}
          </p>
          {post.tags.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {post.tags.map((t) => (
                <Tag key={t}>{t}</Tag>
              ))}
            </div>
          )}
        </header>

        <div className="grid gap-12 xl:grid-cols-[minmax(0,1fr)_14rem]">
          <Prose html={post.html} />
          {post.toc && (
            <aside className="hidden xl:block">
              <div className="sticky top-24">
                <TableOfContents headings={post.headings} />
              </div>
            </aside>
          )}
        </div>
      </article>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      {(newer || older) && (
        <nav aria-label="More posts" className="mt-20 grid gap-6 border-t border-border pt-8 sm:grid-cols-2">
          {older ? (
            <Link href={`/blog/${older.slug}`} className="group">
              <span className="text-step--1 text-muted">← Older</span>
              <span className="mt-1 block font-medium transition-colors group-hover:text-accent">{older.title}</span>
            </Link>
          ) : (
            <span />
          )}
          {newer && (
            <Link href={`/blog/${newer.slug}`} className="group sm:text-right">
              <span className="text-step--1 text-muted">Newer →</span>
              <span className="mt-1 block font-medium transition-colors group-hover:text-accent">{newer.title}</span>
            </Link>
          )}
        </nav>
      )}
    </Container>
  );
}
