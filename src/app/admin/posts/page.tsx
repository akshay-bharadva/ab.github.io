import type { Metadata } from "next";
import { ContentList } from "@/components/admin/content";

export const metadata: Metadata = { title: "Posts" };

export default function Page() {
  return <ContentList kind="post" />;
}
