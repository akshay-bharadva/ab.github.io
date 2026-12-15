"use client";

import { Leaf, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteRow, insertRow } from "@/lib/os/db";
import { defusionSteps, type MindEntry } from "@/lib/os/mind";
import { Button, Card, Field, IconButton, Skeleton, Textarea } from "../../admin-ui";
import { OsProblem } from "../shared";
import { fmtWhen, MindPage, Rating, Shift, useRows, WrapUp } from "./shared";

export function PassScreen() {
  return (
    <MindPage title="Let it pass" description="Thoughts aren’t facts or orders. Notice the thought, give it some distance, and let it drift by like a leaf on a stream.">
      {() => <Pass />}
    </MindPage>
  );
}

type Stage = "write" | "steps" | "drift" | "after";

function Pass() {
  const [entries, setEntries, loadError] = useRows("mind_entries", true);
  const [error, setError] = useState<unknown>(null);
  const [thought, setThought] = useState("");
  const [before, setBefore] = useState(70);
  const [after, setAfter] = useState(70);
  const [stage, setStage] = useState<Stage>("write");
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const steps = defusionSteps(thought);
  const past = (entries ?? []).filter((e) => e.kind === "pass");
  // The entry just saved: its wrap-up shows until "Do another".
  const [done, setDone] = useState<MindEntry | null>(null);

  const reset = () => {
    setThought("");
    setStage("write");
    setStep(0);
    setBefore(70);
    setAfter(70);
  };

  const save = async () => {
    setBusy(true);
    try {
      const e = (await insertRow("mind_entries", { kind: "pass", thought: thought.trim(), before, after })) as MindEntry;
      setEntries((xs) => [e, ...(xs ?? [])]);
      setDone(e);
      reset();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <OsProblem error={error ?? loadError} />
      <Card>
        {done ? (
          <WrapUp entry={done} past={past.filter((e) => e.id !== done.id)} measure="How much you believe the thought" onAgain={() => setDone(null)} />
        ) : (
          <>
        {stage === "write" && (
          <form
            className="space-y-4"
            aria-label="The thought"
            onSubmit={(e) => {
              e.preventDefault();
              if (!steps.length) return;
              setAfter(before);
              setStage("steps");
            }}
          >
            <Field id="pass-thought" label="What’s the thought?" hint="Write it just as your mind says it.">
              <Textarea id="pass-thought" rows={3} maxLength={2000} value={thought} onChange={(e) => setThought(e.target.value)} placeholder="I’m going to mess this up." />
            </Field>
            <Rating id="pass-before" label="How much do you believe it right now?" value={before} onChange={setBefore} />
            <Button type="submit" disabled={!steps.length} icon={<Leaf className="size-4" />}>
              Begin
            </Button>
          </form>
        )}

        {stage === "steps" && (
          <div className="space-y-4" data-testid="pass-steps">
            <p className="text-[12.5px] text-a-muted">Read each one slowly, out loud if you can. Notice how each step puts a little more space between you and the thought.</p>
            <ol className="space-y-2">
              {steps.slice(0, step + 1).map((s, i) => (
                <li key={i} className="a-pop rounded-lg bg-a-sunken px-4 py-3 text-[15px]" style={{ paddingLeft: `${1 + i * 1.25}rem` }}>
                  {s}
                </li>
              ))}
            </ol>
            {step < steps.length - 1 ? (
              <Button onClick={() => setStep(step + 1)}>Next</Button>
            ) : (
              <Button icon={<Leaf className="size-4" />} onClick={() => setStage("drift")}>
                Put it on a leaf
              </Button>
            )}
          </div>
        )}

        {stage === "drift" && (
          <div className="space-y-4">
            <p className="text-[12.5px] text-a-muted">Watch it float downstream. You don’t have to push it away or hold on to it. It can come back, and that’s fine too: just put it on another leaf.</p>
            <div className="relative h-28 overflow-hidden rounded-xl bg-gradient-to-b from-a-accent-soft/30 to-a-accent-soft" aria-hidden>
              <div className="a-drift absolute top-8 left-4 flex max-w-[70%] items-center gap-2 rounded-full bg-a-panel px-3 py-1.5 text-[12.5px] shadow-a" onAnimationEnd={() => setStage("after")}>
                <Leaf className="size-4 shrink-0 text-a-ok" />
                <span className="truncate">{thought.trim()}</span>
              </div>
            </div>
            <Button variant="secondary" onClick={() => setStage("after")}>
              Continue
            </Button>
          </div>
        )}

        {stage === "after" && (
          <div className="space-y-4">
            <Rating id="pass-after" label="How much do you believe it now?" value={after} onChange={setAfter} />
            <p className="text-[12.5px] text-a-muted">Whatever the number, you made room for it without arguing with it. That’s the skill, and it grows with practice.</p>
            <div className="flex gap-2">
              <Button busy={busy} onClick={save}>
                Save
              </Button>
              <Button variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={reset}>
                Start over without saving
              </Button>
            </div>
          </div>
        )}
          </>
        )}
      </Card>

      <section aria-labelledby="pass-h">
        <h2 id="pass-h" className="mb-2 text-[15px] font-semibold">
          Thoughts you’ve let pass
        </h2>
        {entries === null ? (
          <Skeleton className="h-16" />
        ) : past.length === 0 ? (
          <p className="text-[13px] text-a-muted">None yet.</p>
        ) : (
          <ul className="divide-y divide-a-line rounded-xl border border-a-line bg-a-panel" data-testid="pass-history">
            {past.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px]">{e.thought}</p>
                  <p className="text-[12px] text-a-muted">
                    {fmtWhen(e.created_at)} · belief <Shift before={e.before} after={e.after} />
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
