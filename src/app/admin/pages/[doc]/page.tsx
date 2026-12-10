import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocumentEditor } from "@/components/admin/documents";
import { docConfig, DOCS } from "@/lib/admin/doc-specs";
import { createLocalRepo } from "@/lib/content/local";

export const dynamicParams = false;
export const generateStaticParams = () => DOCS.map((d) => ({ doc: d.key }));

export async function generateMetadata({ params }: PageProps<"/admin/pages/[doc]">): Promise<Metadata> {
  return { title: docConfig((await params).doc)?.title ?? "Pages" };
}

// The repo file is the starting point when the database has no copy yet.
export default async function Page({ params }: PageProps<"/admin/pages/[doc]">) {
  const { doc } = await params;
  const config = docConfig(doc);
  if (!config) notFound();
  const local = createLocalRepo();
  const [fileValue, projects] = await Promise.all([local[config.key](), local.projects()]);
  return <DocumentEditor docKey={doc} fileValue={fileValue} fileProjects={projects.map((p) => ({ value: p.slug, label: p.title }))} />;
}
