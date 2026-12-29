"use client";

import { Copy, Plus, Shield, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { deleteRow, insertRow, listAll, updateRow } from "@/lib/os/db";
import { formatDay } from "@/lib/os/memories";
import { dayKey } from "@/lib/os/mind";
import { boundaryStats, RESPONSE_LABEL, STARTER_BOUNDARIES, type Boundary, type BoundaryLog, type BoundaryResponse, type Person } from "@/lib/os/people";
import { Button, Card, cx, Field, Input, Select, Skeleton, Textarea } from "../../admin-ui";
import { useToast } from "../../toast";
import { OsProblem } from "../shared";
import { MindPage, useRows } from "./shared";

export function BoundariesScreen() {
  return (
    <MindPage title="Boundaries" description="What you will and won’t do, and the words to say it. When one is tested, log what happened: it’s practice, not a test you pass or fail.">
      {() => <Boundaries />}
    </MindPage>
  );
}

function Boundaries() {
  const [boundaries, setBoundaries] = useState<Boundary[] | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [logs, setLogs, logError] = useRows("boundary_logs", true);
  const [error, setError] = useState<unknown>(null);
  const [today] = useState(() => dayKey(new Date()));

  useEffect(() => {
    let live = true;
    listAll("boundaries").then((b) => live && setBoundaries(b), (e) => live && setError(e));
    listAll("people").then((p) => live && setPeople(p), () => {}); // People is optional here
    return () => {
      live = false;
    };
  }, []);

  if (boundaries === null || logs === null) return error || logError ? <OsProblem error={error ?? logError} /> : <Skeleton className="h-60" />;

  const sorted = [...boundaries].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  const stats = boundaryStats(logs);
  const add = async (row: Pick<Boundary, "title" | "script" | "why">) => {
    try {
      const b = (await insertRow("boundaries", { ...row, sort_order: sorted.length })) as Boundary;
      setBoundaries((xs) => [...(xs ?? []), b]);
      return true;
    } catch (e) {
      setError(e);
      return false;
    }
  };

  return (
    <div className="space-y-4">
      <OsProblem error={error ?? logError} />
      <div className={cx("grid items-start gap-4", sorted.length > 0 && "lg:grid-cols-[minmax(0,1fr)_380px]")}>
        <div className="min-w-0 space-y-4">
          <Card title="Your boundaries" description="Keep the words short and kind. You don’t owe a long explanation.">
            {sorted.length === 0 && <p className="mb-3 text-[13px] text-a-muted">None yet. Write your own, or start from one below.</p>}
            <ul className="space-y-2.5" data-testid="boundaries">
              {sorted.map((b) => (
                <BoundaryItem
                  key={b.id}
                  boundary={b}
                  logs={logs.filter((l) => l.boundary_id === b.id)}
                  onSaved={(x) => setBoundaries((xs) => xs?.map((y) => (y.id === x.id ? x : y)) ?? null)}
                  onRemoved={(id) => {
                    setBoundaries((xs) => xs?.filter((y) => y.id !== id) ?? null);
                    setLogs((xs) => xs?.map((l) => (l.boundary_id === id ? { ...l, boundary_id: null } : l)) ?? null);
                  }}
                  onError={setError}
                />
              ))}
            </ul>
            <NewBoundary onAdd={add} />
            {sorted.length < 3 && (
              <div className="mt-4 border-t border-a-line pt-3">
                <p className="mb-2 text-[12.5px] text-a-muted">Common ones, to adapt:</p>
                <div className="flex flex-wrap gap-1.5">
                  {STARTER_BOUNDARIES.filter((s) => !sorted.some((b) => b.title === s.title)).map((s) => (
                    <button key={s.title} type="button" onClick={() => add({ title: s.title, script: s.script, why: "" })} className="rounded-full border border-dashed border-a-line px-2.5 py-1 text-[12px] hover:border-a-accent hover:text-a-accent">
                      + {s.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-16">
          <LogMoment boundaries={sorted} people={people} today={today} onLogged={(l) => setLogs((xs) => [l, ...(xs ?? [])])} onError={setError} />
          {stats.total > 0 && (
            <Card title="Practice">
              <p className="text-[13.5px]" data-testid="boundary-stats">
                {stats.total === 1 ? (
                  stats.held ? "You held it the one time it was tested." : "Tested once so far. Each time is practice."
                ) : (
                  <>
                    You held it <span className="font-semibold">{stats.held}</span> of the last {stats.total} times{stats.partly > 0 && `, and partly ${stats.partly}`}.
                  </>
                )}
              </p>
              {stats.easier && (
                <p className="mt-1 text-[12.5px] text-a-muted">
                  {stats.easier === "easier" ? "It’s been feeling better afterwards lately." : stats.easier === "harder" ? "It’s felt harder lately. That’s normal when you’re practising something new." : "How it feels afterwards has held steady."}
                </p>
              )}
            </Card>
          )}
        </div>
      </div>

      {logs.length > 0 && (
        <Card title="Moments">
          <ul className="divide-y divide-a-line" data-testid="moments">
            {logs
              .slice()
              .sort((a, b) => b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at))
              .slice(0, 40)
              .map((l) => {
                const who = people.find((p) => p.id === l.person_id)?.name;
                return (
                  <li key={l.id} className="group flex items-start gap-3 py-2.5 text-[13px]">
                    <span className={cx("mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-medium", l.response === "held" ? "bg-a-ok-soft text-a-ok" : l.response === "partly" ? "bg-a-warn-soft text-a-warn" : "bg-a-sunken text-a-muted")}>{RESPONSE_LABEL[l.response]}</span>
                    <div className="min-w-0 flex-1">
                      <p>
                        <span className="font-medium">{l.title}</span>
                        <span className="text-a-muted">
                          {" "}
                          · {formatDay(l.day, today)}
                          {who && ` · with ${who}`}
                        </span>
                      </p>
                      {l.what_happened && <p className="text-a-muted">{l.what_happened}</p>}
                      {l.next_time && <p className="text-[12.5px]">Next time: {l.next_time}</p>}
                    </div>
                    <button
                      type="button"
                      aria-label="Delete moment"
                      onClick={async () => {
                        try {
                          await deleteRow("boundary_logs", l.id);
                          setLogs((xs) => xs?.filter((x) => x.id !== l.id) ?? null);
                        } catch (e) {
                          setError(e);
                        }
                      }}
                      className="grid size-7 place-items-center rounded-md text-a-faint opacity-0 group-hover:opacity-100 hover:bg-a-hover focus:opacity-100 pointer-coarse:opacity-100"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                );
              })}
          </ul>
        </Card>
      )}
    </div>
  );
}

function NewBoundary({ onAdd }: { onAdd: (row: Pick<Boundary, "title" | "script" | "why">) => Promise<boolean> }) {
  const [title, setTitle] = useState("");
  const [script, setScript] = useState("");
  return (
    <form
      className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
      aria-label="Add a boundary"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim()) return;
        if (await onAdd({ title: title.trim(), script: script.trim(), why: "" })) {
          setTitle("");
          setScript("");
        }
      }}
    >
      <Input aria-label="Boundary" placeholder="My boundary" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      <Input aria-label="What I'll say" placeholder="What I’ll say" value={script} maxLength={1000} onChange={(e) => setScript(e.target.value)} />
      <Button type="submit" variant="secondary" disabled={!title.trim()} reason="Write the boundary first" icon={<Plus className="size-3.5" />}>
        Add
      </Button>
    </form>
  );
}

function BoundaryItem({ boundary: b, logs, onSaved, onRemoved, onError }: { boundary: Boundary; logs: BoundaryLog[]; onSaved: (b: Boundary) => void; onRemoved: (id: string) => void; onError: (e: unknown) => void }) {
  const { toast } = useToast();
  const [script, setScript] = useState(b.script);
  const [why, setWhy] = useState(b.why);
  const [open, setOpen] = useState(false);
  const held = logs.filter((l) => l.response === "held").length;
  const save = async (patch: Partial<Boundary>) => {
    try {
      onSaved((await updateRow("boundaries", b.id, patch)) as Boundary);
    } catch (e) {
      onError(e);
    }
  };
  return (
    <li className="rounded-lg border border-a-line px-3 py-2.5" data-boundary={b.title}>
      <div className="flex items-start gap-2.5">
        <Shield className="mt-0.5 size-4 shrink-0 text-a-muted" aria-hidden />
        <div className="min-w-0 flex-1">
          <button type="button" className="text-left text-[13.5px] font-medium hover:underline" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {b.title}
          </button>
          {b.script && !open && <p className="mt-0.5 text-[13px] text-a-muted italic">“{b.script}”</p>}
          {logs.length > 0 && !open && (
            <p className="mt-0.5 text-[11.5px] text-a-faint">
              Tested {logs.length === 1 ? "once" : `${logs.length} times`}, held {held}
            </p>
          )}
        </div>
        {b.script && (
          <button
            type="button"
            aria-label={`Copy the words for ${b.title}`}
            onClick={async () => {
              await navigator.clipboard?.writeText(b.script).catch(() => {});
              toast({ tone: "ok", title: "Copied" });
            }}
            className="grid size-7 place-items-center rounded-md text-a-faint hover:bg-a-hover hover:text-a-text pointer-coarse:size-9"
          >
            <Copy className="size-3.5" />
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2 space-y-2 pl-6.5">
          <Field id={`b-script-${b.id}`} label="What I’ll say">
            <Textarea id={`b-script-${b.id}`} rows={2} maxLength={1000} value={script} onChange={(e) => setScript(e.target.value)} onBlur={() => script.trim() !== b.script && save({ script: script.trim() })} />
          </Field>
          <Field id={`b-why-${b.id}`} label="Why it matters to me" hint="For the moments you doubt it.">
            <Textarea id={`b-why-${b.id}`} rows={2} maxLength={2000} value={why} onChange={(e) => setWhy(e.target.value)} onBlur={() => why.trim() !== b.why && save({ why: why.trim() })} />
          </Field>
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 className="size-3.5" />}
            onClick={async () => {
              try {
                await deleteRow("boundaries", b.id);
                onRemoved(b.id);
              } catch (e) {
                onError(e);
              }
            }}
          >
            Delete boundary (its moments stay)
          </Button>
        </div>
      )}
    </li>
  );
}

const RESPONSES: BoundaryResponse[] = ["held", "partly", "not_this_time"];

function LogMoment({ boundaries, people, today, onLogged, onError }: { boundaries: Boundary[]; people: Person[]; today: string; onLogged: (l: BoundaryLog) => void; onError: (e: unknown) => void }) {
  const [boundaryId, setBoundaryId] = useState("");
  const [personId, setPersonId] = useState("");
  const [what, setWhat] = useState("");
  const [response, setResponse] = useState<BoundaryResponse | null>(null);
  const [feeling, setFeeling] = useState<number | null>(null);
  const [next, setNext] = useState("");
  const boundary = boundaries.find((b) => b.id === boundaryId);
  if (!boundaries.length) return null;

  return (
    <Card title="When one was tested" description="Write it down once, then let it go.">
      <form
        className="space-y-3"
        aria-label="Log a moment"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!boundary || !response) return;
          try {
            onLogged((await insertRow("boundary_logs", { boundary_id: boundary.id, title: boundary.title, person_id: personId || null, day: today, what_happened: what.trim(), response, feeling, next_time: next.trim() })) as BoundaryLog);
            setWhat("");
            setNext("");
            setResponse(null);
            setFeeling(null);
            setPersonId("");
          } catch (err) {
            onError(err);
          }
        }}
      >
        <Select aria-label="Which boundary" value={boundaryId} onChange={(e) => setBoundaryId(e.target.value)}>
          <option value="">Which boundary?</option>
          {boundaries.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
        </Select>
        {people.length > 0 && (
          <Select aria-label="With whom (optional)" value={personId} onChange={(e) => setPersonId(e.target.value)}>
            <option value="">With whom? (optional)</option>
            {[...people]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </Select>
        )}
        <Textarea aria-label="What happened" rows={2} maxLength={2000} placeholder="What happened" value={what} onChange={(e) => setWhat(e.target.value)} />
        <div role="group" aria-label="What I did" className="flex flex-wrap gap-1.5">
          {RESPONSES.map((r) => (
            <button key={r} type="button" aria-pressed={response === r} onClick={() => setResponse(r)} className={cx("h-8 rounded-full border px-3 text-[12.5px] pointer-coarse:h-10", response === r ? "border-a-text bg-a-text text-a-bg" : "border-a-line hover:bg-a-hover")}>
              {RESPONSE_LABEL[r]}
            </button>
          ))}
        </div>
        {response === "not_this_time" && <p className="text-[12.5px] text-a-muted">That’s all right. Noticing it is the first step; next time is another go.</p>}
        <div>
          <p className="mb-1 text-[12px] text-a-muted">How do you feel about it now?</p>
          <div role="group" aria-label="How do you feel about it now?" className="flex items-center gap-1.5 text-[11.5px] text-a-faint">
            <span>Awful</span>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" aria-label={String(n)} aria-pressed={feeling === n} onClick={() => setFeeling(feeling === n ? null : n)} className={cx("grid size-8 place-items-center rounded-full border text-[12.5px] pointer-coarse:size-10", feeling === n ? "border-a-text bg-a-text text-a-bg" : "border-a-line text-a-text hover:bg-a-hover")}>
                {n}
              </button>
            ))}
            <span>Good</span>
          </div>
        </div>
        <Input aria-label="Next time I’ll" placeholder="Next time I’ll… (optional)" maxLength={1000} value={next} onChange={(e) => setNext(e.target.value)} />
        <Button type="submit" disabled={!boundary || !response} reason="Pick the boundary and how it went first">
          Log it
        </Button>
      </form>
    </Card>
  );
}
