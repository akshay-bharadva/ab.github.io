import type { Metadata } from "next";
import { Container } from "@/components/site-chrome";
import { PageHeader } from "@/components/ui";
import { getRepo } from "@/lib/content";

export const metadata: Metadata = {
  title: "Uses",
  description: "The hardware, software and services I use.",
};

export default async function UsesPage() {
  const uses = await getRepo().uses();
  return (
    <Container>
      <PageHeader eyebrow="Uses" title="What I work with" lead="Tools, hardware and services, and why." />
      <div className="space-y-14">
        {uses.map((group) => (
          <section key={group.category} aria-labelledby={group.category} className="grid gap-4 md:grid-cols-[12rem_1fr] md:gap-10">
            <h2 id={group.category} className="text-step-0 text-muted">
              {group.category}
            </h2>
            <ul className="divide-y divide-border border-y border-border">
              {group.items.map((item) => (
                <li key={item.name} className="py-4">
                  <p className="font-medium">
                    {item.url ? (
                      <a className="link" href={item.url} target="_blank" rel="noopener noreferrer">
                        {item.name}
                      </a>
                    ) : (
                      item.name
                    )}
                  </p>
                  <p className="mt-1 text-muted">{item.description}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Container>
  );
}
