"use client";

import { Bell, Pin, PinOff, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteRow, insertRow, OsSetupError, updateRow } from "@/lib/os/db";
import { KIND_PROMPTS, type SelfTalk } from "@/lib/os/self";
import { Button, Card, cx, Field, IconButton, Skeleton, Textarea } from "../../admin-ui";
import { useToast } from "../../toast";
import { OsProblem } from "../shared";
import { MindPage, useRows } from "./shared";

export function KindScreen() {
  return (
    <MindPage title="Kind self-talk" description="We say things to ourselves we’d never say to a friend. Catch the harsh voice, then answer it the way you’d talk to someone you care about. Your own words work best.">
      {() => <Kind />}
    </MindPage>
  );
}

function Kind() {
  const { toast } = useToast();
  const [rows, setRows, loadError] = useRows("self_talk", true);
  const [error, setError] = useState<unknown>(null);
  const [harsh, setHarsh] = useState("");
  const [kind, setKind] = useState("");
  const [busy, setBusy] = useState(false);
  const phrases = [...(rows ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kind.trim()) return;
    setBusy(true);
    try {
      const row = (await insertRow("self_talk", { harsh: harsh.trim(), kind: kind.trim() })) as SelfTalk;
      setRows((xs) => [row, ...(xs ?? [])]);
      setHarsh("");
      setKind("");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const remind = async (p: SelfTalk) => {
    try {
      await insertRow("reminders", { title: "A kind word", body: p.kind.slice(0, 300), url: "/admin/mind/kind/", time: "12:30", days: [1, 2, 3, 4, 5, 6, 7], tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
      toast({ tone: "ok", title: "You’ll hear this every day at 12:30", body: "Change the time in Reminders." });
    } catch (err) {
      toast({ tone: "bad", title: "Couldn’t add the reminder", body: err instanceof OsSetupError ? "Reminders aren’t set up in the database yet." : err instanceof Error ? err.message : "Try again." });
    }
  };

  return (
    <div className="space-y-4">
      <OsProblem error={error ?? loadError} />
      <Card>
        <form onSubmit={save} className="space-y-4" aria-label="Answer the harsh voice">
          <div className="grid gap-3 md:grid-cols-2">
            <Field id="k-harsh" label="What did you say to yourself?" aside="Optional">
              <Textarea id="k-harsh" rows={3} maxLength={1000} value={harsh} onChange={(e) => setHarsh(e.target.value)} placeholder="You always mess things up." />
            </Field>
            <Field id="k-kind" label="What would you say to a friend who felt this way?">
              <Textarea id="k-kind" rows={3} maxLength={300} value={kind} onChange={(e) => setKind(e.target.value)} placeholder="You made one mistake on a hard day. You’re allowed to be human." />
            </Field>
          </div>
          <div className="rounded-lg bg-a-sunken px-3 py-2.5 text-[12.5px]">
            <p className="mb-1 font-medium">If you’re stuck, a kind answer often has three parts:</p>
            <ul className="space-y-0.5 text-a-muted">
              {KIND_PROMPTS.map((p) => (
                <li key={p.label}>
                  <span className="font-medium text-a-text">{p.label}:</span> “{p.example}”
                </li>
              ))}
            </ul>
          </div>
          <Button type="submit" busy={busy} disabled={!kind.trim()}>
            Keep this
          </Button>
        </form>
      </Card>

      <section aria-labelledby="k-h">
        <h2 id="k-h" className="mb-1 text-[15px] font-semibold">
          Your kind words
        </h2>
        <p className="mb-2 text-[12.5px] text-a-muted">Pinned ones come back to you on hard days, on the Mind page.</p>
        {rows === null ? (
          <Skeleton className="h-16" />
        ) : phrases.length === 0 ? (
          <p className="text-[13px] text-a-muted">None yet.</p>
        ) : (
          <ul className="space-y-2" data-testid="phrases">
            {phrases.map((p) => (
              <li key={p.id} className={cx("flex items-start gap-3 rounded-xl border bg-a-panel p-3", p.pinned ? "border-a-accent/50" : "border-a-line")} data-pinned={p.pinned}>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px]">{p.kind}</p>
                  {p.harsh && <p className="mt-0.5 text-[12px] text-a-faint">Instead of: {p.harsh}</p>}
                </div>
                <div className="flex shrink-0">
                  <IconButton
                    label={p.pinned ? "Unpin" : "Pin"}
                    onClick={async () => {
                      try {
                        const saved = (await updateRow("self_talk", p.id, { pinned: !p.pinned })) as SelfTalk;
                        setRows((xs) => xs?.map((x) => (x.id === saved.id ? saved : x)) ?? null);
                      } catch (err) {
                        setError(err);
                      }
                    }}
                  >
                    {p.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
                  </IconButton>
                  <IconButton label="Remind me daily" onClick={() => remind(p)}>
                    <Bell className="size-3.5" />
                  </IconButton>
                  <IconButton
                    label="Delete"
                    onClick={async () => {
                      setRows((xs) => xs?.filter((x) => x.id !== p.id) ?? null);
                      try {
                        await deleteRow("self_talk", p.id);
                      } catch (err) {
                        setRows((xs) => [p, ...(xs ?? [])]);
                        setError(err);
                      }
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
