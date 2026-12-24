"use client";

import { ArrowLeft, ExternalLink, LifeBuoy, Phone, Plus, RotateCcw, Trash2, Wind, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { deleteRow, insertRow, listRows, OsSetupError } from "@/lib/os/db";
import { contactHref, HELPLINE_DIRECTORY, wrapUp, type ContactKind, type MindEntry, type SupportContact } from "@/lib/os/mind";
import { Shell } from "../../admin-shell";
import { Button, cx, Field, IconButton, Input, Select } from "../../admin-ui";
import { GateNotice } from "../../screens";
import { useAdminGate } from "../../use-admin-gate";
import { OsProblem } from "../shared";

type Loadable = Parameters<typeof listRows>[0];

/** Loads whole tables once the admin is ready. `null` while loading. */
export function useRows<N extends Loadable>(name: N, ready: boolean) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listRows<N>>> | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    listRows(name).then(
      (r) => live && setRows(r.sort((a, b) => String((b as { created_at: string }).created_at).localeCompare(String((a as { created_at: string }).created_at)))),
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [name, ready]);
  return [rows, setRows, error, setError] as const;
}

/**
 * Every Mind screen: the admin gate, the page frame, and "Need help now?"
 * always one tap away.
 */
export function MindPage({ title, description, hub, children }: { title: string; description: string; hub?: boolean; children: (ready: true) => React.ReactNode }) {
  const { screen, error } = useAdminGate(["ready"]);
  const [help, setHelp] = useState(false);
  if (screen !== "ready") return <GateNotice screen={screen} error={error} />;
  return (
    <Shell title={title} crumbs={hub ? [{ label: "Mind" }] : [{ label: "Mind", href: "/admin/mind/" }]}>
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{title}</h1>
          <p className="mt-0.5 max-w-2xl text-[13px] text-a-muted">{description}</p>
        </div>
        <Button variant="secondary" size="sm" icon={<LifeBuoy className="size-3.5" />} aria-expanded={help} onClick={() => setHelp((h) => !h)}>
          Need help now?
        </Button>
      </header>
      {help && <HelpPanel onClose={() => setHelp(false)} />}
      {children(true)}
    </Shell>
  );
}

const KINDS: { value: ContactKind; label: string }[] = [
  { value: "crisis", label: "Helpline" },
  { value: "friend", label: "Friend or family" },
  { value: "professional", label: "Therapist or doctor" },
  { value: "other", label: "Other" },
];

function HelpPanel({ onClose }: { onClose: () => void }) {
  const [contacts, setContacts, loadError] = useRows("support_contacts", true);
  const [error, setError] = useState<unknown>(null);
  const [name, setName] = useState("");
  const [detail, setDetail] = useState("");
  const [kind, setKind] = useState<ContactKind>("friend");
  const missing = loadError instanceof OsSetupError;
  const sorted = [...(contacts ?? [])].sort((a, b) => KINDS.findIndex((k) => k.value === a.kind) - KINDS.findIndex((k) => k.value === b.kind) || a.created_at.localeCompare(b.created_at));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const c = (await insertRow("support_contacts", { name: name.trim(), detail: detail.trim(), kind })) as SupportContact;
      setContacts((xs) => [...(xs ?? []), c]);
      setName("");
      setDetail("");
    } catch (err) {
      setError(err);
    }
  };

  return (
    <section role="region" aria-label="Need help now?" className="a-pop mb-5 rounded-xl border border-a-accent/40 bg-a-accent-soft/40 p-4" data-testid="help-panel">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">You don’t have to handle this alone</h2>
          <p className="mt-1 max-w-2xl text-[13px] text-a-text">
            If you’re in danger or might act on thoughts of hurting yourself, call your local emergency number now. Otherwise, reach out to someone below, or to a free, confidential helpline.
          </p>
        </div>
        <IconButton label="Close help" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </div>

      <ul className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="contacts">
        {sorted.map((c) => {
          const href = contactHref(c.detail);
          return (
            <li key={c.id} className="flex items-center gap-3 rounded-lg border border-a-line bg-a-panel px-3 py-2">
              <Phone className="size-4 shrink-0 text-a-accent" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium">{c.name}</p>
                <p className="truncate text-[12px] text-a-muted">
                  {href ? (
                    <a href={href} className="text-a-accent underline underline-offset-2" {...(href.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                      {c.detail}
                    </a>
                  ) : (
                    c.detail || KINDS.find((k) => k.value === c.kind)?.label
                  )}
                </p>
              </div>
              <IconButton
                label={`Remove ${c.name}`}
                onClick={async () => {
                  setContacts((xs) => xs?.filter((x) => x.id !== c.id) ?? null);
                  try {
                    await deleteRow("support_contacts", c.id);
                  } catch (err) {
                    setContacts((xs) => [...(xs ?? []), c]);
                    setError(err);
                  }
                }}
              >
                <Trash2 className="size-3.5" />
              </IconButton>
            </li>
          );
        })}
        <li className="flex items-center gap-3 rounded-lg border border-a-line bg-a-panel px-3 py-2">
          <ExternalLink className="size-4 shrink-0 text-a-accent" aria-hidden />
          <div className="min-w-0 flex-1">
            <a href={HELPLINE_DIRECTORY} target="_blank" rel="noopener noreferrer" className="text-[13px] font-medium text-a-accent underline underline-offset-2">
              Find a helpline in your country
            </a>
            <p className="text-[12px] text-a-muted">Free and confidential: phone, text or chat</p>
          </div>
        </li>
        <li className="flex items-center gap-3 rounded-lg border border-a-line bg-a-panel px-3 py-2">
          <Wind className="size-4 shrink-0 text-a-accent" aria-hidden />
          <div className="min-w-0 flex-1">
            <Link href="/admin/mind/ground/" className="text-[13px] font-medium text-a-accent underline underline-offset-2">
              Breathe with a pacer
            </Link>
            <p className="text-[12px] text-a-muted">A minute of slow breathing, right now</p>
          </div>
        </li>
      </ul>

      {missing ? (
        <p className="mt-3 text-[12px] text-a-muted">To save your own contacts here, run the Mind migration (the Site overview shows the schema version).</p>
      ) : (
        <form onSubmit={add} className="mt-3 flex flex-wrap items-end gap-2" aria-label="Add a contact">
          <Field id="hc-name" label="Add someone to reach">
            <Input id="hc-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Name" className="w-44" />
          </Field>
          <Field id="hc-detail" label="Phone or link" aside="Optional">
            <Input id="hc-detail" value={detail} maxLength={200} onChange={(e) => setDetail(e.target.value)} placeholder="+44 7700 900123" className="w-48" />
          </Field>
          <Field id="hc-kind" label="Who">
            <Select id="hc-kind" value={kind} onChange={(e) => setKind(e.target.value as ContactKind)} className="w-44">
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" variant="secondary" icon={<Plus className="size-3.5" />}>
            Add
          </Button>
        </form>
      )}
      <div className="mt-2">
        <OsProblem error={error ?? (missing ? null : loadError)} />
      </div>
    </section>
  );
}

/** A 0–100 rating, e.g. "How much do you believe it?". */
export function Rating({ id, label, value, onChange, low = "Not at all", high = "Completely" }: { id: string; label: string; value: number; onChange: (v: number) => void; low?: string; high?: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[12.5px] font-medium">
          {label}
        </label>
        <span className="text-[13px] font-semibold tabular-nums" aria-hidden>
          {value}
        </span>
      </div>
      <input id={id} type="range" min={0} max={100} step={5} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--a-accent)] pointer-coarse:h-8" />
      <div className="flex justify-between text-[11.5px] text-a-faint">
        <span>{low}</span>
        <span>{high}</span>
      </div>
    </div>
  );
}

export const fmtWhen = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** A past entry's rating change, e.g. "80 → 40". */
export function Shift({ before, after }: { before: number | null; after: number | null }) {
  if (before === null || after === null) return null;
  const d = after - before;
  return (
    <span className={cx("tabular-nums", d < 0 ? "text-a-ok" : "text-a-muted")}>
      {before} → {after}
    </span>
  );
}

/** Whether the person asked for less motion (pacers fade instead of growing). For useSyncExternalStore. */
export const reducedMotion = {
  subscribe(cb: () => void) {
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    m.addEventListener("change", cb);
    return () => m.removeEventListener("change", cb);
  },
  get: () => matchMedia("(prefers-reduced-motion: reduce)").matches,
};

/**
 * Shown after a tool is saved: how the rating moved, said kindly whichever
 * way it went, and how practice adds up. `past` excludes this entry.
 */
export function WrapUp({ entry, past, measure, onAgain, againLabel = "Do another" }: { entry: Pick<MindEntry, "before" | "after">; past: Pick<MindEntry, "before" | "after">[]; measure: string; onAgain: () => void; againLabel?: string }) {
  const w = wrapUp(entry, past);
  const bar = (label: string, value: number | null, now: boolean) =>
    value === null ? null : (
      <div className="flex items-center gap-3 text-[12.5px]">
        <span className="w-12 shrink-0 text-a-muted">{label}</span>
        <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-a-sunken">
          <span className={cx("block h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none", now ? "bg-a-accent" : "bg-a-line-strong")} style={{ width: `${Math.max(2, value)}%` }} />
        </span>
        <span className="w-8 shrink-0 text-right font-medium tabular-nums">{value}</span>
      </div>
    );
  return (
    <div className="a-pop space-y-4" data-testid="wrap-up" data-change={w.change}>
      <div>
        <p className="text-[17px] font-semibold tracking-[-0.01em]">{w.title}</p>
        <p className="mt-1 text-[13px] text-a-muted">{w.body}</p>
      </div>
      <figure className="space-y-1.5" aria-label={`${measure}: ${entry.before ?? "?"} before, ${entry.after ?? "?"} now`}>
        <figcaption className="text-[12px] font-medium text-a-muted">{measure}</figcaption>
        {bar("Before", entry.before, false)}
        {bar("Now", entry.after, true)}
      </figure>
      <p className="text-[12.5px] text-a-faint">{w.practice}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" icon={<RotateCcw className="size-3.5" />} onClick={onAgain}>
          {againLabel}
        </Button>
        <Link href="/admin/mind/" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] text-a-muted hover:bg-a-hover hover:text-a-text">
          <ArrowLeft className="size-3.5" /> Back to Mind
        </Link>
      </div>
    </div>
  );
}
