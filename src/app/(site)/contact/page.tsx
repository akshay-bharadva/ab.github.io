import type { Metadata } from "next";
import { ContactView } from "@/components/views/contact";
import { getRepo } from "@/lib/content";

export const metadata: Metadata = {
  title: "Contact",
  description: "Get in touch about roles, projects or speaking.",
};

export default async function ContactPage() {
  return <ContactView built={{ site: await getRepo().site() }} />;
}
