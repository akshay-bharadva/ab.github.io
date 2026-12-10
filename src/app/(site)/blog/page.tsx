import type { Metadata } from "next";
import { BlogView } from "@/components/views/blog";
import { getRepo } from "@/lib/content";

export const metadata: Metadata = {
  title: "Writing",
  description: "Notes on building software.",
};

export default async function BlogPage() {
  return <BlogView built={{ posts: await getRepo().posts() }} />;
}
