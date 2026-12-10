import type { Metadata } from "next";
import { ContentList } from "@/components/admin/content";

export const metadata: Metadata = { title: "Work" };

export default function Page() {
  return <ContentList kind="project" />;
}
