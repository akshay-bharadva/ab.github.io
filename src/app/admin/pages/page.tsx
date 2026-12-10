import type { Metadata } from "next";
import { DocumentsList } from "@/components/admin/documents";

export const metadata: Metadata = { title: "Pages" };

export default function Page() {
  return <DocumentsList />;
}
