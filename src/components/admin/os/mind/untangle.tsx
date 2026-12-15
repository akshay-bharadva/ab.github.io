"use client";

import { ChevronDown, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteRow, insertRow } from "@/lib/os/db";
import { cleanUntangle, TRAPS, type MindEntry, type UntangleData } from "@/lib/os/mind";
import { Button, Card, cx, Field, IconButton, Input, Skeleton, Textarea } from "../../admin-ui";
import { OsProblem } from "../shared";
import { fmtWhen, MindPage, Rating, Shift, useRows, WrapUp } from "./shared";

export function UntangleScreen() {
  return (
    <MindPage title="Untangle a thought" description="When a thought has you in knots, slow it down: what happened, what you told yourself, and what the evidence really says. You’re looking for a fairer view, not a forced positive one.">
      {() => <Untangle />}
    </MindPage>
  );
}

const EMPTY: UntangleData = { situation: "", feeling: "", traps: [], evidenceFor: "", evidenceAgainst: "", balanced: "" };

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-3 border-t border-a-line pt-4 first:border-0 first:pt-0 sm:grid-cols-[2rem_1fr]">
      <span className="grid size-7 place-items-center rounded-full bg-a-accent-soft text-[12px] font-semibold text-a-accent" aria-hidden>
        {n}
      </span>
      <div className="min-w-0 space-y-3">
        <legend className="text-[13.5px] font-semibold">{title}</legend>
        {children}
      </div>
    </fieldset>
  );
}

function Untangle() {
  const [entries, setEntries, loadError] = useRows("mind_entries", true);
  const [error, setError] = useState<unknown>(null);
  const [d, setD] = useState<UntangleData>(EMPTY);
  const [thought, setThought] = useState("");
  const [before, setBefore] = useState(70);
  const [after, setAfter] = useState(50);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const set = (p: Partial<UntangleData>) => setD((x) => ({ ...x, ...p }));
  const past = (entries ?? []).filter((e) => e.kind === "untangle");
  // The entry just saved: its wrap-up shows until "Do another".
  const [done, setDone] = useState<MindEntry | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thought.trim()) return setProblem("Write the thought in step 2.");
    if (!d.balanced.trim()) return setProblem("Try a more balanced thought in step 5, even a rough one.");
    setProblem("");
    setBusy(true);
    try {
      const row = (await insertRow("mind_entries", { kind: "untangle", thought: thought.trim(), before, after, data: cleanUntangle(d) })) as MindEntry;
      setEntries((xs) => [row, ...(xs ?? [])]);
      setDone(row);
      setD(EMPTY);
      setThought("");
      setBefore(70);
      setAfter(50);
      setOpen(row.id);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <OsProblem error={error ?? loadError} />
      <Card>
        {done ? (
          <WrapUp entry={done} past={past.filter((e) => e.id !== done.id)} measure="How much you believe the first thought" onAgain={() => setDone(null)} />
        ) : (
          <>
        <form onSubmit={save} className="space-y-4" aria-label="Untangle a thought">
          <Step n={1} title="What happened?">
            <Field id="u-situation" label="The situation, just the facts" hint="Where, when, who: as a camera would record it.">
              <Textarea id="u-situation" rows={2} maxLength={1000} value={d.situation} onChange={(e) => set({ situation: e.target.value })} />
            </Field>
          </Step>
          <Step n={2} title="What went through your mind?">
            <Field id="u-thought" label="The thought">
              <Textarea id="u-thought" rows={2} maxLength={2000} value={thought} onChange={(e) => setThought(e.target.value)} placeholder="They think I’m useless." />
            </Field>
            <Rating id="u-before" label="How much do you believe it?" value={before} onChange={setBefore} />
            <Field id="u-feeling" label="How did it make you feel?" aside="Optional">
              <Input id="u-feeling" maxLength={200} value={d.feeling} onChange={(e) => set({ feeling: e.target.value })} placeholder="Anxious, embarrassed" />
            </Field>
          </Step>
          <Step n={3} title="Any thinking traps?">
            <p className="text-[12.5px] text-a-muted">Minds take shortcuts, especially under stress. Tap any that fit.</p>
            <div className="flex flex-wrap gap-1.5" data-testid="traps">
              {TRAPS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={d.traps.includes(t.id)}
                  title={t.hint}
                  onClick={() => set({ traps: d.traps.includes(t.id) ? d.traps.filter((x) => x !== t.id) : [...d.traps, t.id] })}
                  className="h-8 rounded-full border border-a-line px-3 text-[12.5px] text-a-muted hover:bg-a-hover aria-pressed:border-a-accent aria-pressed:bg-a-accent-soft aria-pressed:text-a-accent pointer-coarse:h-10"
                >
                  {t.label}
                </button>
              ))}
            </div>
            {d.traps.length > 0 && (
              <ul className="space-y-0.5 text-[12px] text-a-muted">
                {TRAPS.filter((t) => d.traps.includes(t.id)).map((t) => (
                  <li key={t.id}>
                    <span className="font-medium text-a-text">{t.label}:</span> {t.hint}
                  </li>
                ))}
              </ul>
            )}
          </Step>
          <Step n={4} title="Weigh the evidence">
            <div className="grid gap-3 md:grid-cols-2">
              <Field id="u-for" label="What supports the thought?">
                <Textarea id="u-for" rows={3} maxLength={2000} value={d.evidenceFor} onChange={(e) => set({ evidenceFor: e.target.value })} />
              </Field>
              <Field id="u-against" label="What doesn’t fit it?" hint="What would a friend point out? Has it gone differently before?">
                <Textarea id="u-against" rows={3} maxLength={2000} value={d.evidenceAgainst} onChange={(e) => set({ evidenceAgainst: e.target.value })} />
              </Field>
            </div>
          </Step>
          <Step n={5} title="A more balanced thought">
            <Field id="u-balanced" label="Taking it all into account…" hint="Fair and believable beats cheerful.">
              <Textarea id="u-balanced" rows={2} maxLength={1000} value={d.balanced} onChange={(e) => set({ balanced: e.target.value })} placeholder="One comment doesn’t make me useless; I’ve had good feedback on this work before." />
            </Field>
            <Rating id="u-after" label="Now, how much do you believe the first thought?" value={after} onChange={setAfter} />
          </Step>
          {problem && (
            <p role="alert" className="text-[12px] text-a-bad">
              {problem}
            </p>
          )}
          <Button type="submit" busy={busy}>
            Save
          </Button>
        </form>
          </>
        )}
      </Card>

      <section aria-labelledby="u-h">
        <h2 id="u-h" className="mb-2 text-[15px] font-semibold">
          Untangled before
        </h2>
        {entries === null ? (
          <Skeleton className="h-16" />
        ) : past.length === 0 ? (
          <p className="text-[13px] text-a-muted">None yet.</p>
        ) : (
          <ul className="space-y-2" data-testid="untangle-history">
            {past.map((e) => {
              const x = cleanUntangle(e.data as Partial<UntangleData>);
              const isOpen = open === e.id;
              return (
                <li key={e.id} className="rounded-xl border border-a-line bg-a-panel">
                  <div className="flex items-center gap-2 px-3 py-2">
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <ChevronDown className={cx("size-4 shrink-0 text-a-faint transition-transform", !isOpen && "-rotate-90")} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px]">{e.thought}</span>
                        <span className="block text-[12px] text-a-muted">
                          {fmtWhen(e.created_at)} · belief <Shift before={e.before} after={e.after} />
                        </span>
                      </span>
                    </button>
                    <IconButton
                      label="Delete"
                      onClick={async () => {
                        setEntries((xs) => xs?.filter((y) => y.id !== e.id) ?? null);
                        try {
                          await deleteRow("mind_entries", e.id);
                        } catch (err) {
                          setEntries((xs) => [e, ...(xs ?? [])]);
                          setError(err);
                        }
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </IconButton>
                  </div>
                  {isOpen && (
                    <dl className="grid gap-x-4 gap-y-2 border-t border-a-line px-4 py-3 text-[12.5px] sm:grid-cols-[10rem_1fr]">
                      {(
                        [
                          ["Situation", x.situation],
                          ["Feeling", x.feeling],
                          ["Thinking traps", x.traps.map((id) => TRAPS.find((t) => t.id === id)?.label).join(", ")],
                          ["Supports it", x.evidenceFor],
                          ["Doesn’t fit", x.evidenceAgainst],
                          ["Balanced thought", x.balanced],
                        ] as const
                      )
                        .filter(([, v]) => v)
                        .map(([k, v]) => (
                          <div key={k} className="contents">
                            <dt className="text-a-muted">{k}</dt>
                            <dd className="whitespace-pre-wrap">{v}</dd>
                          </div>
                        ))}
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
