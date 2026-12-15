"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteRow, insertRow } from "@/lib/os/db";
import type { MindEntry } from "@/lib/os/mind";
import { Button, Card, Field, IconButton, Input, Skeleton, Textarea } from "../../admin-ui";
import { OsProblem } from "../shared";
import { fmtWhen, MindPage, Rating, Shift, useRows, WrapUp } from "./shared";

export function FomoScreen() {
  return (
    <MindPage title="FOMO check" description="Feeling like everyone else is somewhere better? Every yes is a no to something else. Remember what you’re choosing, and why it matters to you.">
      {() => <Fomo />}
    </MindPage>
  );
}

function Fomo() {
  const [entries, setEntries, loadError] = useRows("mind_entries", true);
  const [error, setError] = useState<unknown>(null);
  const [missing, setMissing] = useState("");
  const [instead, setInstead] = useState("");
  const [why, setWhy] = useState("");
  const [before, setBefore] = useState(60);
  const [after, setAfter] = useState(40);
  const [busy, setBusy] = useState(false);
  const past = (entries ?? []).filter((e) => e.kind === "fomo");
  // The entry just saved: its wrap-up shows until "Do another".
  const [done, setDone] = useState<MindEntry | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!missing.trim() || !instead.trim()) return;
    setBusy(true);
    try {
      const row = (await insertRow("mind_entries", { kind: "fomo", thought: missing.trim(), before, after, data: { instead: instead.trim().slice(0, 1000), why: why.trim().slice(0, 1000) } })) as MindEntry;
      setEntries((xs) => [row, ...(xs ?? [])]);
      setDone(row);
      setMissing("");
      setInstead("");
      setWhy("");
      setBefore(60);
      setAfter(40);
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
          <WrapUp entry={done} past={past.filter((e) => e.id !== done.id)} measure="How strong the pull is" onAgain={() => setDone(null)} />
        ) : (
          <>
        <form onSubmit={save} className="space-y-4" aria-label="FOMO check">
          <Field id="fo-missing" label="What do you feel you’re missing?">
            <Input id="fo-missing" value={missing} maxLength={2000} onChange={(e) => setMissing(e.target.value)} placeholder="Friends are all at the party" />
          </Field>
          <Rating id="fo-before" label="How strong is the pull?" value={before} onChange={setBefore} low="Barely" high="Very strong" />
          <div className="grid gap-3 md:grid-cols-2">
            <Field id="fo-instead" label="What are you choosing instead?">
              <Textarea id="fo-instead" rows={2} maxLength={1000} value={instead} onChange={(e) => setInstead(e.target.value)} placeholder="A quiet night and an early start" />
            </Field>
            <Field id="fo-why" label="Why does that matter to you?" aside="Optional">
              <Textarea id="fo-why" rows={2} maxLength={1000} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="I want to feel rested for tomorrow’s run" />
            </Field>
          </div>
          <Rating id="fo-after" label="And now?" value={after} onChange={setAfter} low="Barely" high="Very strong" />
          <Button type="submit" busy={busy} disabled={!missing.trim() || !instead.trim()}>
            Save
          </Button>
        </form>
          </>
        )}
      </Card>

      <section aria-labelledby="fo-h">
        <h2 id="fo-h" className="mb-2 text-[15px] font-semibold">
          Joy of missing out
        </h2>
        {entries === null ? (
          <Skeleton className="h-16" />
        ) : past.length === 0 ? (
          <p className="text-[13px] text-a-muted">Your choices will collect here: a record of what you said yes to.</p>
        ) : (
          <ul className="divide-y divide-a-line rounded-xl border border-a-line bg-a-panel" data-testid="fomo-history">
            {past.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px]">
                    Chose <span className="font-medium">{String(e.data.instead ?? "")}</span> over {e.thought}
                  </p>
                  <p className="text-[12px] text-a-muted">
                    {fmtWhen(e.created_at)}
                    {e.data.why ? ` · ${String(e.data.why)}` : ""} · pull <Shift before={e.before} after={e.after} />
                  </p>
                </div>
                <IconButton
                  label="Delete"
                  onClick={async () => {
                    setEntries((xs) => xs?.filter((x) => x.id !== e.id) ?? null);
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
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
