"use client";

import type { Now } from "@/lib/content/schemas";
import { useLive } from "@/components/live-site";
import { Container } from "@/components/site-chrome";
import { PageHeader, Rail } from "@/components/ui";
import { formatDate } from "@/lib/site-url";

const KIND: Record<string, string> = {
  note: "Note",
  shipped: "Shipped",
  reading: "Reading",
  learning: "Learning",
  life: "Life",
};

export function NowView({ built }: { built: { now: Now } }) {
  const now = useLive("now", built.now);

  const byMonth = new Map<string, typeof now.updates>();
  for (const u of now.updates) {
    const key = u.date.slice(0, 7);
    byMonth.set(key, [...(byMonth.get(key) ?? []), u]);
  }

  return (
    <Container>
      <PageHeader eyebrow="Now" title="What I'm doing now" />
      <Rail index="01" label="In short">
        <p className="type-h3 max-w-[var(--measure)]">{now.intro}</p>
        <p className="type-small mt-4 text-muted">
          Updated {formatDate(now.updatedAt)}
        </p>
      </Rail>

      <Rail index="02" label="Updates">
        <div className="space-y-12">
          {[...byMonth].map(([month, list]) => (
            <div key={month} className="cols-9 gap-y-4">
              <h3 className="tabular type-small col-span-9 font-normal text-muted md:col-span-2">
                {formatDate(month)}
              </h3>
              <ol className="col-span-9 space-y-5 border-l border-border pl-6 md:col-span-7">
                {list.map((u) => (
                  <li key={u.date + u.body} className="relative">
                    <span
                      className="absolute -left-[1.72rem] top-2.5 size-2 rounded-full bg-accent"
                      aria-hidden
                    />
                    <p className="type-small text-muted">
                      <time dateTime={u.date}>{formatDate(u.date)}</time> ·{" "}
                      {KIND[u.kind]}
                    </p>
                    <p className="mt-1 max-w-[var(--measure)]">
                      {u.body}
                      {u.link && (
                        <>
                          {" "}
                          <a
                            className="link"
                            href={u.link}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Link ↗
                          </a>
                        </>
                      )}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </Rail>
    </Container>
  );
}
