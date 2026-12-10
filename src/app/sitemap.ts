import type { MetadataRoute } from "next";
import { getRepo } from "@/lib/content";
import { absoluteUrl } from "@/lib/site-url";

export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const repo = getRepo();
  const [projects, posts] = await Promise.all([repo.projects(), repo.posts()]);
  const pages = ["/", "/work/", "/blog/", "/about/", "/now/", "/uses/", "/contact/"].map((p) => ({ url: absoluteUrl(p) }));
  return [
    ...pages,
    ...projects.map((p) => ({ url: absoluteUrl(`/work/${p.slug}/`), lastModified: p.end ?? p.start })),
    ...posts.map((p) => ({ url: absoluteUrl(`/blog/${p.slug}/`), lastModified: p.updatedAt ?? p.publishedAt })),
  ];
}
