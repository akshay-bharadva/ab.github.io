import type { Metadata } from "next";
import { ContentEditor } from "@/components/admin/content";

export const metadata: Metadata = { title: "Edit post" };

export default function Page() {
  return <ContentEditor kind="post" />;
}
