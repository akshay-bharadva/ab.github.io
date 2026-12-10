import type { Metadata } from "next";
import { AboutView } from "@/components/views/about";
import { getRepo } from "@/lib/content";

export const metadata: Metadata = {
  title: "About",
  description: "Background, experience and skills.",
};

export default async function AboutPage() {
  const repo = getRepo();
  const [site, about] = await Promise.all([repo.site(), repo.about()]);
  return <AboutView built={{ site, about }} />;
}
