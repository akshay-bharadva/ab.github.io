import type { Metadata } from "next";
import { UsesView } from "@/components/views/uses";
import { getRepo } from "@/lib/content";

export const metadata: Metadata = {
  title: "Uses",
  description: "The hardware, software and services I use.",
};

export default async function UsesPage() {
  return <UsesView built={{ uses: await getRepo().uses() }} />;
}
