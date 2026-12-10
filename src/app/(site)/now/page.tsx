import type { Metadata } from "next";
import { NowView } from "@/components/views/now";
import { getRepo } from "@/lib/content";

export const metadata: Metadata = {
  title: "Now",
  description: "What I'm focused on at the moment, plus short updates.",
};

export default async function NowPage() {
  return <NowView built={{ now: await getRepo().now() }} />;
}
