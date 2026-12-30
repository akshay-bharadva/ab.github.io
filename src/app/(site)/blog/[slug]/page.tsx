import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/site-chrome";
import { PostArticle } from "@/components/articles";
import { LiveArticle } from "@/components/live-article";
import { getRepo } from "@/lib/content";
import { slugParams } from "@/lib/content/static-params";
import { absoluteUrl } from "@/lib/site-url";

export const dynamicParams = false;

export async function generateStaticParams() {
  return slugParams(await getRepo().posts());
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
      <LiveArticle kind="post" slug={post.slug} revision={post.revision}>
        <PostArticle post={post} />
      </LiveArticle>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      {(newer || older) && (
        <nav aria-label="More posts" className="mt-20 grid gap-6 border-t border-border pt-8 sm:grid-cols-2">
          {older ? (
            <Link href={`/blog/${older.slug}`} className="group">
              <span className="text-step--1 text-muted">← Older</span>
              <span className="mt-1 block font-medium transition-colors group-hover:text-accent-ink">{older.title}</span>
            </Link>
          ) : (
            <span />
          )}
          {newer && (
            <Link href={`/blog/${newer.slug}`} className="group sm:text-right">
              <span className="text-step--1 text-muted">Newer →</span>
              <span className="mt-1 block font-medium transition-colors group-hover:text-accent-ink">{newer.title}</span>
            </Link>
          )}
        </nav>
      )}
    </Container>
  );
}
