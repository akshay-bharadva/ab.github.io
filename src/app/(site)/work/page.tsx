import type { Metadata } from "next";
import { WorkView } from "@/components/views/work";
import { getRepo } from "@/lib/content";

export const metadata: Metadata = {
  title: "Work",
  description: "Case studies and projects.",
};

export default async function WorkPage() {
  return <WorkView built={{ projects: await getRepo().projects() }} />;
}
