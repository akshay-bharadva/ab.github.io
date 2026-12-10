import type { Metadata } from "next";
import { Container } from "@/components/site-chrome";
import { PageHeader } from "@/components/ui";
import { getRepo } from "@/lib/content";
import { formatDate } from "@/lib/site-url";

export const metadata: Metadata = {
  title: "Now",
  description: "What I'm focused on at the moment, plus short updates.",
};

const KIND: Record<string, string> = {
  note: "Note",
  shipped: "Shipped",
  reading: "Reading",
  learning: "Learning",
  life: "Life",
};

export default async function NowPage() {
  const now = await getRepo().now();

  const byMonth = new Map<string, typeof now.updates>();
  for (const u of now.updates) {
    const key = u.date.slice(0, 7);
    byMonth.set(key, [...(byMonth.get(key) ?? []), u]);
  }

  return (
    <Container>
      <PageHeader eyebrow="Now" title="What I'm doing now" />
      <section className="max-w-[var(--measure)] pb-14">
        <p className="text-step-1 leading-snug">{now.intro}</p>
        <p className="mt-4 text-step--1 text-muted">Updated {formatDate(now.updatedAt)}</p>
      </section>

      <section aria-labelledby="updates" className="border-t border-border pt-12">
        <h2 id="updates" className="mb-8 text-step-2">
          Updates
        </h2>
        <div className="space-y-10">
          {[...byMonth].map(([month, list]) => (
            <div key={month} className="grid gap-4 md:grid-cols-[10rem_1fr] md:gap-10">
              <h3 className="tabular text-step--1 font-normal text-muted">{formatDate(month)}</h3>
              <ol className="space-y-5 border-l border-border pl-6">
                {list.map((u) => (
                  <li key={u.date + u.body} className="relative">
                    <span className="absolute -left-[1.72rem] top-2.5 size-2 rounded-full bg-accent" aria-hidden />
                    <p className="text-step--1 text-muted">
                      <time dateTime={u.date}>{formatDate(u.date)}</time> · {KIND[u.kind]}
                    </p>
                    <p className="mt-1">
                      {u.body}
                      {u.link && (
                        <>
                          {" "}
                          <a className="link" href={u.link} target="_blank" rel="noopener noreferrer">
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
      </section>
    </Container>
  );
}
