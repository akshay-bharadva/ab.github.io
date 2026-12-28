"use client";

import type { Uses } from "@/lib/content/schemas";
import { useLive } from "@/components/live-site";
import { Container } from "@/components/site-chrome";
import { PageHeader, Rail } from "@/components/ui";

export function UsesView({ built }: { built: { uses: Uses } }) {
  const uses = useLive("uses", built.uses);
  return (
    <Container>
      <PageHeader
        eyebrow="Uses"
        title="What I work with"
        lead="Tools, hardware and services, and why."
      />
      {uses.map((group, i) => (
        <Rail
          key={group.category}
          index={String(i + 1).padStart(2, "0")}
          label={group.category}
        >
          <ul className="divide-y divide-border border-y border-border">
            {group.items.map((item) => (
              <li key={item.name} className="cols-9 gap-y-1 py-5">
                <p className="col-span-9 font-medium md:col-span-3">
                  {item.url ? (
                    <a
                      className="link"
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {item.name}
                    </a>
                  ) : (
                    item.name
                  )}
                </p>
                <p className="col-span-9 text-muted md:col-span-6">
                  {item.description}
                </p>
              </li>
            ))}
          </ul>
        </Rail>
      ))}
    </Container>
  );
}
