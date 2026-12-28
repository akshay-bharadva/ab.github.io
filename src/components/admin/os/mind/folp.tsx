"use client";

import { Hourglass, MessageCircleHeart, NotebookPen, Trash2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { deleteRow, insertRow, updateRow } from "@/lib/os/db";
import { addTask } from "@/lib/os/task-automation";
import { useRuleNotice } from "../rule-notice";
import { folpStats, needsFollowUp, type MindEntry, type Outcome } from "@/lib/os/mind";
import { Button, Card, cx, Field, IconButton, Input, Skeleton, Textarea } from "../../admin-ui";
import { useToast } from "../../toast";
import { OsProblem } from "../shared";
import { fmtWhen, MindPage, Rating, Shift, useRows, WrapUp } from "./shared";

export function FolpScreen() {
  return (
    <MindPage
      title="Fear of losing someone"
      description="When the worry “they’re drifting away” or “they’ll leave” shows up, check it against what has actually happened, then choose one caring step that doesn’t come from panic."
    >
      {() => <Folp />}
    </MindPage>
  );
}

type Action = "reach-out" | "park" | "note";
type FolpData = { who: string; facts: string; kind: string; action: Action; outcome?: Outcome };
const ACTIONS: { value: Action; label: string; hint: string; icon: typeof Hourglass }[] = [
  { value: "reach-out", label: "Reach out kindly", hint: "A warm message or a plan to meet: added to your tasks.", icon: MessageCircleHeart },
  { value: "park", label: "Park it for Worry time", hint: "It can wait. Look at it later, with a clearer head.", icon: Hourglass },
  { value: "note", label: "Just note it", hint: "Writing it down was the step.", icon: NotebookPen },
];

const clock = {
  subscribe(cb: () => void) {
    const t = setInterval(cb, 60 * 60_000);
    return () => clearInterval(t);
  },
  get: () => Math.floor(Date.now() / 3_600_000) * 3_600_000,
};

function Folp() {
  const { toast } = useToast();
  const notice = useRuleNotice();
  const [entries, setEntries, loadError] = useRows("mind_entries", true);
  const [error, setError] = useState<unknown>(null);
  const [who, setWho] = useState("");
  const [fear, setFear] = useState("");
  const [facts, setFacts] = useState("");
  const [kind, setKind] = useState("");
  const [before, setBefore] = useState(70);
  const [after, setAfter] = useState(50);
  const [action, setAction] = useState<Action>("reach-out");
  const [busy, setBusy] = useState(false);
  const now = useSyncExternalStore(clock.subscribe, clock.get, () => 0);
  const past = (entries ?? []).filter((e) => e.kind === "folp");
  // The entry just saved: its wrap-up shows until "Do another".
  const [done, setDone] = useState<MindEntry | null>(null);
  const due = now ? past.filter((e) => needsFollowUp(e, now)) : [];
  const stats = folpStats(past);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!who.trim() || !fear.trim()) return;
    setBusy(true);
    try {
      const data: FolpData = { who: who.trim().slice(0, 80), facts: facts.trim().slice(0, 2000), kind: kind.trim().slice(0, 2000), action };
      if (action === "reach-out") notice((await addTask({ title: `Reach out to ${data.who}`.slice(0, 200), priority: 2 })).ran);
      if (action === "park") await insertRow("worries", { text: `${data.who}: ${fear.trim()}`.slice(0, 500) });
      const row = (await insertRow("mind_entries", { kind: "folp", thought: fear.trim(), before, after, data })) as MindEntry;
      setEntries((xs) => [row, ...(xs ?? [])]);
      setDone(row);
      toast({ tone: "ok", title: "Saved", body: action === "reach-out" ? "Added “Reach out” to your tasks." : action === "park" ? "Parked for Worry time." : "In two weeks you can look back on it." });
      setWho("");
      setFear("");
      setFacts("");
      setKind("");
      setBefore(70);
      setAfter(50);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const answer = async (e: MindEntry, outcome: Outcome) => {
    try {
      const saved = (await updateRow("mind_entries", e.id, { data: { ...e.data, outcome } })) as MindEntry;
      setEntries((xs) => xs?.map((x) => (x.id === saved.id ? saved : x)) ?? null);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div className="space-y-4">
      <OsProblem error={error ?? loadError} />

      {due.map((e) => (
        <div key={e.id} className="a-pop rounded-xl border border-a-accent/40 bg-a-accent-soft/40 p-4" data-testid="follow-up">
          <p className="text-[13px]">
            Two weeks ago you feared, about <span className="font-medium">{String(e.data.who ?? "someone")}</span>: “{e.thought}”. Did it happen?
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => answer(e, "didnt")}>
              No, it didn’t
            </Button>
            <Button size="sm" variant="secondary" onClick={() => answer(e, "happened")}>
              Yes, it did
            </Button>
            <Button size="sm" variant="ghost" onClick={() => answer(e, "unsure")}>
              Not sure
            </Button>
          </div>
        </div>
      ))}

      <Card>
        {done ? (
          <WrapUp entry={done} past={past.filter((e) => e.id !== done.id)} measure="How likely it feels" onAgain={() => setDone(null)} />
        ) : (
          <>
        <form onSubmit={save} className="space-y-4" aria-label="Check the fear">
          <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
            <Field id="f-who" label="Who is it about?">
              <Input id="f-who" value={who} maxLength={80} onChange={(e) => setWho(e.target.value)} placeholder="A name" />
            </Field>
            <Field id="f-fear" label="What are you afraid of?">
              <Input id="f-fear" value={fear} maxLength={2000} onChange={(e) => setFear(e.target.value)} placeholder="They’re pulling away from me." />
            </Field>
          </div>
          <Rating id="f-before" label="How likely does it feel?" value={before} onChange={setBefore} low="Not likely" high="Certain" />
          <div className="grid gap-3 md:grid-cols-2">
            <Field id="f-facts" label="What has actually happened?" hint="When did you last talk? Is there another reason they might be quiet (busy, tired, their own worries)?">
              <Textarea id="f-facts" rows={3} maxLength={2000} value={facts} onChange={(e) => setFacts(e.target.value)} />
            </Field>
            <Field id="f-kind" label="Recent kind moments between you" hint="Things they said or did that showed they care.">
              <Textarea id="f-kind" rows={3} maxLength={2000} value={kind} onChange={(e) => setKind(e.target.value)} />
            </Field>
          </div>
          <Rating id="f-after" label="Looking at that, how likely does it feel now?" value={after} onChange={setAfter} low="Not likely" high="Certain" />
          <div>
            <p className="mb-1.5 text-[12.5px] font-medium" id="f-action-l">
              One caring next step
            </p>
            <div role="radiogroup" aria-labelledby="f-action-l" className="grid gap-2 sm:grid-cols-3">
              {ACTIONS.map((a) => (
                <button
                  key={a.value}
                  type="button"
                  role="radio"
                  aria-checked={action === a.value}
                  onClick={() => setAction(a.value)}
                  className="flex gap-2.5 rounded-xl border border-a-line p-3 text-left hover:bg-a-hover aria-checked:border-a-accent aria-checked:bg-a-accent-soft"
                >
                  <a.icon className="mt-0.5 size-4 shrink-0 text-a-accent" aria-hidden />
                  <span>
                    <span className="block text-[13px] font-medium">{a.label}</span>
                    <span className="block text-[12px] text-a-muted">{a.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <Button type="submit" busy={busy} disabled={!who.trim() || !fear.trim()}>
            Save
          </Button>
        </form>
          </>
        )}
      </Card>

      <section aria-labelledby="f-h">
        <h2 id="f-h" className="mb-1 a-h2">
          Looking back
        </h2>
        {stats.checked > 0 && (
          <p className="mb-2 text-[12.5px] text-a-muted" data-testid="folp-stats">
            Of {stats.checked} fear{stats.checked === 1 ? "" : "s"} you looked back on, {stats.happened} came true.
            {stats.happened < stats.checked / 2 && " Your mind is trying to protect you, but it often expects the worst."}
          </p>
        )}
        {entries === null ? (
          <Skeleton className="h-16" />
        ) : past.length === 0 ? (
          <p className="text-[13px] text-a-muted">Nothing yet. After two weeks, each fear comes back with one question: did it happen?</p>
        ) : (
          <ul className="divide-y divide-a-line a-card" data-testid="folp-history">
            {past.map((e) => {
              const o = e.data.outcome as Outcome | undefined;
              return (
                <li key={e.id} className="flex items-center gap-3 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px]">
                      <span className="font-medium">{String(e.data.who ?? "")}</span>: {e.thought}
                    </p>
                    <p className="text-[12px] text-a-muted">
                      {fmtWhen(e.created_at)} · likelihood <Shift before={e.before} after={e.after} />
                      {o && (
                        <>
                          {" · "}
                          <span className={cx(o === "didnt" && "text-a-ok")}>{o === "didnt" ? "didn’t happen" : o === "happened" ? "happened" : "not sure"}</span>
                        </>
                      )}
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
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
