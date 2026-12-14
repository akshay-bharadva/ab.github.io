"use client";

import { LifeBuoy, Phone, Plus, Trash2, Waves } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { deleteRow, insertRow, listAll, updateRow } from "@/lib/os/db";
import { formatDay } from "@/lib/os/memories";
import { contactHref, dayKey, PATTERNS, phaseAt } from "@/lib/os/mind";
import { daysFree, insights, localDay, promptAt, STARTER_PLANS, type Urge, type UrgeGoal, type UrgeLog, type UrgePlan } from "@/lib/os/urges";
import { Button, Card, cx, Field, Input, Select, Skeleton, Textarea } from "../../admin-ui";
import { useToast } from "../../toast";
import { OsProblem } from "../shared";
import { MindPage, reducedMotion, useRows } from "./shared";

export function UrgesScreen() {
  return (
    <MindPage title="Urges" description="For anything you want to stop or cut down. Urges rise, peak and pass, usually within minutes. Ride them out, plan for the hard moments, and see what works for you.">
      {() => <Urges />}
    </MindPage>
  );
}

const SUGGESTED = ["Scrolling", "Spending", "Alcohol", "Smoking", "Sugar", "Gaming"];
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function Urges() {
  const [urges, setUrges] = useState<Urge[] | null>(null);
  const [plans, setPlans, planError] = useRows("urge_plans", true);
  const [logs, setLogs, logError] = useRows("urge_logs", true);
  const [contacts] = useRows("support_contacts", true);
  const [error, setError] = useState<unknown>(null);
  const [today] = useState(() => dayKey(new Date()));
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [surfing, setSurfing] = useState(false);
  const [card, setCard] = useState(false);

  useEffect(() => {
    let live = true;
    listAll("urges").then((u) => live && setUrges(u), (e) => live && setError(e));
    return () => {
      live = false;
    };
  }, []);

  if (urges === null || plans === null || logs === null) return error || planError || logError ? <OsProblem error={error ?? planError ?? logError} /> : <Skeleton className="h-60" />;

  const sorted = [...urges].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  const urge = sorted.find((u) => u.id === selected) ?? sorted[0];
  const add = async (row: Pick<Urge, "name" | "goal" | "started_on">) => {
    try {
      const u = (await insertRow("urges", { ...row, sort_order: sorted.length })) as Urge;
      setUrges((xs) => [...(xs ?? []), u]);
      setSelected(u.id);
      setAdding(false);
    } catch (e) {
      setError(e);
    }
  };

  if (!urge || adding) {
    return (
      <div className="space-y-4">
        <OsProblem error={error} />
        <NewUrge today={today} onAdd={add} onCancel={urge ? () => setAdding(false) : undefined} />
      </div>
    );
  }

  const mine = logs.filter((l) => l.urge_id === urge.id).sort((a, b) => b.at.localeCompare(a.at));
  const myPlans = plans.filter((p) => p.urge_id === urge.id).sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  const free = daysFree(urge.started_on, mine.filter((l) => l.acted).map((l) => localDay(l.at)), today);
  const found = insights(mine);

  return (
    <div className="space-y-4">
      <OsProblem error={error} />
      {(
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Urges">
          {sorted.map((u) => (
            <button
              key={u.id}
              type="button"
              role="tab"
              aria-selected={u.id === urge.id}
              onClick={() => {
                setSelected(u.id);
                setSurfing(false);
                setCard(false);
              }}
              className={cx("h-8 rounded-full border px-3 text-[13px] pointer-coarse:h-10", u.id === urge.id ? "border-a-accent bg-a-accent-soft font-medium text-a-accent" : "border-a-line hover:bg-a-hover")}
            >
              {u.name}
            </button>
          ))}
          <button type="button" onClick={() => setAdding(true)} className="h-8 rounded-full border border-dashed border-a-line px-3 text-[12.5px] text-a-muted hover:text-a-text pointer-coarse:h-10">
            + Add
          </button>
        </div>
      )}

      {surfing ? (
        <Surf
          urge={urge}
          plans={myPlans}
          pastTriggers={[...new Set(mine.map((l) => l.trigger.trim()).filter(Boolean))].slice(0, 8)}
          pastHelps={[...new Set([...myPlans.map((p) => p.then_text), ...mine.map((l) => l.helped.trim())].filter(Boolean))].slice(0, 8)}
          thisYear={free.thisYear}
          onCancel={() => setSurfing(false)}
          onSaved={(l) => {
            setLogs((xs) => [l, ...(xs ?? [])]);
            setSurfing(false);
          }}
          onError={setError}
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Button icon={<Waves className="size-4" />} onClick={() => setSurfing(true)}>
              I’m feeling the urge
            </Button>
            <Button variant="secondary" icon={<LifeBuoy className="size-4" />} aria-expanded={card} onClick={() => setCard((c) => !c)}>
              Emergency card
            </Button>
          </div>
          {card && <EmergencyCard urge={urge} plans={myPlans} contacts={contacts ?? []} onSaved={(u) => setUrges((xs) => xs?.map((x) => (x.id === u.id ? u : x)) ?? null)} onError={setError} />}

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Card title={urge.goal === "quit" ? "Days free" : "Days without a slip"}>
              <div className="flex flex-wrap items-end gap-x-8 gap-y-3" data-testid="days-free">
                <p>
                  <span className="block text-[40px] leading-none font-semibold tabular-nums">{free.current}</span>
                  <span className="text-[12.5px] text-a-muted">{free.current === 1 ? "day" : "days"} in a row</span>
                </p>
                <p>
                  <span className="block text-[22px] leading-none font-semibold tabular-nums">{free.thisYear}</span>
                  <span className="text-[12.5px] text-a-muted">free this year</span>
                </p>
                <p>
                  <span className="block text-[22px] leading-none font-semibold tabular-nums">{free.longest}</span>
                  <span className="text-[12.5px] text-a-muted">longest run</span>
                </p>
              </div>
              <p className="mt-3 text-[12.5px] text-a-muted">
                Since {formatDay(urge.started_on, today)}. A slip starts a new run but never takes away the days you’ve had.
              </p>
            </Card>

            <PlansCard urge={urge} plans={myPlans} onAdded={(p) => setPlans((xs) => [...(xs ?? []), p])} onRemoved={(id) => setPlans((xs) => xs?.filter((x) => x.id !== id) ?? null)} onError={setError} />
          </div>

          <Card title="What your log shows" description={found ? `From ${found.count} urges.` : undefined}>
            {found ? (
              <ul className="space-y-1.5 text-[13.5px]" data-testid="insights">
                <li>
                  You rode out <span className="font-semibold">{found.held}</span> of {found.count} without acting on them.
                  {found.drop !== null && found.drop > 0 && ` On average they eased by ${found.drop} points.`}
                </li>
                {(found.riskyPart || found.riskyDay) && <li>They come most often {[found.riskyPart, found.riskyDay && `on ${found.riskyDay}`].filter(Boolean).join(", ")}. Worth a plan for then.</li>}
                {found.triggers.length > 0 && <li>Common triggers: {found.triggers.map((t) => `${t.label} (${t.n})`).join(", ")}.</li>}
                {found.helps.length > 0 && (
                  <li>
                    What helps: {found.helps.map((h) => `${h.label} (held ${h.held} of ${h.used})`).join(", ")}.
                  </li>
                )}
                <li className="text-[12px] text-a-faint">Patterns, not proof. They point at where a plan might help.</li>
              </ul>
            ) : (
              <p className="text-[13px] text-a-muted">After five logged urges you’ll see your riskiest times, common triggers and what helps you most.</p>
            )}
          </Card>

          {mine.length > 0 && (
            <Card title="Log">
              <ul className="divide-y divide-a-line" data-testid="urge-log">
                {mine.slice(0, 30).map((l) => (
                  <li key={l.id} className="group flex items-start gap-3 py-2 text-[13px]">
                    <span className="w-28 shrink-0 text-[12px] text-a-muted">
                      {formatDay(localDay(l.at), today)} {new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="tabular-nums">
                        {l.before}
                        {l.after !== null && ` → ${l.after}`}
                      </span>
                      {l.surfed_seconds ? <span className="text-a-muted"> · rode it out {fmtTime(l.surfed_seconds)}</span> : null}
                      {l.acted && <span className="text-a-muted"> · acted on it</span>}
                      {(l.trigger || l.helped) && <span className="block text-[12px] text-a-muted">{[l.trigger && `Trigger: ${l.trigger}`, l.helped && `Helped: ${l.helped}`].filter(Boolean).join(" · ")}</span>}
                    </span>
                    <button
                      type="button"
                      aria-label="Delete entry"
                      onClick={async () => {
                        try {
                          await deleteRow("urge_logs", l.id);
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
                ))}
              </ul>
            </Card>
          )}

          <Settings
            key={urge.id}
            urge={urge}
            today={today}
            onSaved={(u) => setUrges((xs) => xs?.map((x) => (x.id === u.id ? u : x)) ?? null)}
            onRemoved={(id) => {
              setUrges((xs) => xs?.filter((x) => x.id !== id) ?? null);
              setLogs((xs) => xs?.filter((x) => x.urge_id !== id) ?? null);
              setPlans((xs) => xs?.filter((x) => x.urge_id !== id) ?? null);
              setSelected(null);
            }}
            onError={setError}
          />
        </>
      )}
    </div>
  );
}

function NewUrge({ today, onAdd, onCancel }: { today: string; onAdd: (row: Pick<Urge, "name" | "goal" | "started_on">) => void; onCancel?: () => void }) {
  const [name, setName] = useState("");
  const [goal, setGoal] = useState<UrgeGoal>("quit");
  const [start, setStart] = useState(today);
  return (
    <Card title="What would you like to change?" description="One at a time is plenty. Everything here stays private." actions={onCancel && <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>}>
      <form
        aria-label="Add an urge"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onAdd({ name: name.trim(), goal, started_on: start });
        }}
      >
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTED.map((s) => (
            <button key={s} type="button" aria-pressed={name === s} onClick={() => setName(s)} className={cx("h-8 rounded-full border px-3 text-[12.5px] pointer-coarse:h-10", name === s ? "border-a-accent bg-a-accent-soft text-a-accent" : "border-a-line hover:bg-a-hover")}>
              {s}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_11rem_10rem]">
          <Field id="u-name" label="Name">
            <Input id="u-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Late-night scrolling" />
          </Field>
          <Field id="u-goal" label="Goal">
            <Select id="u-goal" value={goal} onChange={(e) => setGoal(e.target.value as UrgeGoal)}>
              <option value="quit">Stop completely</option>
              <option value="cut_down">Cut down</option>
            </Select>
          </Field>
          <Field id="u-start" label="Counting from">
            <Input id="u-start" type="date" value={start} max={today} onChange={(e) => setStart(e.target.value || today)} />
          </Field>
        </div>
        <Button type="submit" disabled={!name.trim()} icon={<Plus className="size-3.5" />}>
          Start
        </Button>
      </form>
    </Card>
  );
}

function Scale({ label, value, onChange }: { label: string; value: number | null; onChange: (n: number) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {Array.from({ length: 11 }, (_, n) => (
        <button
          key={n}
          type="button"
          aria-label={String(n)}
          aria-pressed={value === n}
          onClick={() => onChange(n)}
          className={cx("grid size-9 place-items-center rounded-lg border text-[13px] tabular-nums pointer-coarse:size-11", value === n ? "border-a-accent bg-a-accent text-white" : "border-a-line hover:bg-a-hover")}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

type SurfProps = {
  urge: Urge;
  plans: UrgePlan[];
  pastTriggers: string[];
  pastHelps: string[];
  thisYear: number;
  onCancel: () => void;
  onSaved: (l: UrgeLog) => void;
  onError: (e: unknown) => void;
};

function Surf({ urge, plans, pastTriggers, pastHelps, thisYear, onCancel, onSaved, onError }: SurfProps) {
  const { toast } = useToast();
  const [step, setStep] = useState<"rate" | "ride" | "after">("rate");
  const [before, setBefore] = useState<number | null>(null);
  const [after, setAfter] = useState<number | null>(null);
  const [trigger, setTrigger] = useState("");
  const [place, setPlace] = useState("");
  const [feeling, setFeeling] = useState("");
  const [acted, setActed] = useState<boolean | null>(null);
  const [helped, setHelped] = useState("");
  const [planId, setPlanId] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (before === null) return;
    setBusy(true);
    try {
      const l = (await insertRow("urge_logs", {
        urge_id: urge.id,
        at: new Date().toISOString(),
        before,
        after,
        acted: acted ?? false,
        trigger: trigger.trim(),
        place: place.trim(),
        feeling: feeling.trim(),
        helped: helped.trim(),
        surfed_seconds: seconds || null,
        plan_id: planId || null,
      })) as UrgeLog;
      onSaved(l);
      toast(
        acted
          ? { tone: "info", title: "Logged. Be kind to yourself.", body: `A slip is information, not failure. Your ${thisYear} days this year still count.` }
          : { tone: "ok", title: after !== null && after < before ? `You rode it out: ${before} → ${after}` : "You didn’t act on it", body: seconds >= 60 ? `${Math.round(seconds / 60)} minute${seconds >= 90 ? "s" : ""} of surfing. That’s the skill.` : undefined },
      );
    } catch (e) {
      onError(e);
      setBusy(false);
    }
  };

  return (
    <Card title={step === "rate" ? `Feeling the pull of ${urge.name.toLowerCase()}?` : step === "ride" ? "Ride it out" : "How is it now?"} actions={<Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>}>
      <div data-testid="surf" data-step={step}>
        {step === "rate" && (
          <div className="space-y-4">
            <div>
              <p className="mb-1.5 text-[13px] font-medium">How strong is it right now? (0 none, 10 overwhelming)</p>
              <Scale label="Strength now" value={before} onChange={setBefore} />
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <Input aria-label="Trigger" placeholder="What set it off? (optional)" list="u-triggers" maxLength={300} value={trigger} onChange={(e) => setTrigger(e.target.value)} />
              <Input aria-label="Where" placeholder="Where are you? (optional)" maxLength={120} value={place} onChange={(e) => setPlace(e.target.value)} />
              <Input aria-label="Feeling" placeholder="How do you feel? (optional)" maxLength={120} value={feeling} onChange={(e) => setFeeling(e.target.value)} />
              <datalist id="u-triggers">
                {pastTriggers.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={before === null} icon={<Waves className="size-4" />} onClick={() => setStep("ride")}>
                Ride it out
              </Button>
              <Button variant="secondary" disabled={before === null} onClick={() => setStep("after")}>
                Just log it
              </Button>
            </div>
          </div>
        )}
        {step === "ride" && (
          <Ride
            urge={urge}
            plans={plans}
            onDone={(s) => {
              setSeconds(s);
              setStep("after");
            }}
          />
        )}
        {step === "after" && (
          <div className="space-y-4">
            <div>
              <p className="mb-1.5 text-[13px] font-medium">How strong is it now?</p>
              <Scale label="Strength now, after" value={after} onChange={setAfter} />
              {before !== null && after !== null && after < before && <p className="mt-1.5 text-[12.5px] text-a-ok">Down from {before}. It passed a little, on its own.</p>}
            </div>
            <div>
              <p className="mb-1.5 text-[13px] font-medium">Did you act on it?</p>
              <div role="group" aria-label="Did you act on it?" className="flex flex-wrap gap-1.5">
                {[
                  { v: false, label: "No" },
                  { v: true, label: "Yes, I slipped" },
                ].map((o) => (
                  <button key={o.label} type="button" aria-pressed={acted === o.v} onClick={() => setActed(o.v)} className={cx("h-8 rounded-full border px-3 text-[12.5px] pointer-coarse:h-10", acted === o.v ? "border-a-accent bg-a-accent-soft text-a-accent" : "border-a-line hover:bg-a-hover")}>
                    {o.label}
                  </button>
                ))}
              </div>
              {acted && <p className="mt-1.5 text-[12.5px] text-a-muted">That’s all right. Noticing and logging it is part of changing it. What would you try next time?</p>}
            </div>
            <div className="space-y-1.5">
              <Input aria-label="What helped" placeholder={acted ? "What might help next time?" : "What helped?"} maxLength={300} value={helped} onChange={(e) => setHelped(e.target.value)} />
              {pastHelps.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {pastHelps.map((h) => (
                    <button key={h} type="button" onClick={() => setHelped(h)} className="rounded-full border border-dashed border-a-line px-2.5 py-0.5 text-[12px] hover:border-a-accent hover:text-a-accent">
                      {h}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {plans.length > 0 && (
              <Select aria-label="Plan used" value={planId} onChange={(e) => setPlanId(e.target.value)}>
                <option value="">Used one of your plans? (optional)</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    If {p.if_text}, then {p.then_text}
                  </option>
                ))}
              </Select>
            )}
            <Button onClick={save} busy={busy} disabled={acted === null}>
              Save
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function Ride({ urge, plans, onDone }: { urge: Urge; plans: UrgePlan[]; onDone: (seconds: number) => void }) {
  const [startedAt] = useState(() => performance.now());
  const [elapsed, setElapsed] = useState(0);
  const reduced = useSyncExternalStore(reducedMotion.subscribe, reducedMotion.get, () => false);
  const phases = PATTERNS.slow.phases;
  const raf = useRef(0);

  useEffect(() => {
    const tick = () => {
      setElapsed(performance.now() - startedAt);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [startedAt]);

  const p = phaseAt(phases, elapsed);
  const seconds = Math.floor(elapsed / 1000);

  return (
    <div className="grid items-center gap-6 md:grid-cols-[auto_1fr]">
      <div className="grid place-items-center">
        <div className="relative grid size-52 place-items-center" data-testid="urge-pacer">
          <div className="absolute inset-0 rounded-full bg-a-accent-soft" aria-hidden />
          <div className="absolute inset-0 rounded-full bg-a-accent/25 ring-2 ring-a-accent/40" style={reduced ? { opacity: 0.3 + 0.7 * p.size } : { transform: `scale(${0.5 + 0.5 * p.size})` }} aria-hidden />
          <p className="relative text-center">
            <span className="block text-[16px] font-semibold">{p.kind === "in" ? "Breathe in" : "Breathe out"}</span>
            <span className="block text-[13px] text-a-muted tabular-nums" role="timer">
              {fmtTime(seconds)}
            </span>
          </p>
        </div>
      </div>
      <div className="space-y-3">
        <p className="text-[15px] leading-relaxed" aria-live="polite" data-testid="surf-prompt">
          {promptAt(seconds)}
        </p>
        {urge.reasons && (
          <div className="rounded-lg bg-a-sunken px-3 py-2 text-[13px]">
            <p className="text-[11.5px] font-semibold tracking-wide text-a-muted uppercase">Your reasons</p>
            <p className="whitespace-pre-wrap">{urge.reasons}</p>
          </div>
        )}
        {plans.length > 0 && (
          <ul className="space-y-1 text-[13px]">
            {plans.map((pl) => (
              <li key={pl.id}>
                If {pl.if_text}, <span className="font-medium">then {pl.then_text}</span>.
              </li>
            ))}
          </ul>
        )}
        <Button onClick={() => onDone(seconds)}>It’s eased, rate it again</Button>
      </div>
    </div>
  );
}

function EmergencyCard({ urge, plans, contacts, onSaved, onError }: { urge: Urge; plans: UrgePlan[]; contacts: { id: string; name: string; detail: string }[]; onSaved: (u: Urge) => void; onError: (e: unknown) => void }) {
  const [reasons, setReasons] = useState(urge.reasons);
  const [plan, setPlan] = useState(urge.plan);
  const save = async (patch: Partial<Urge>) => {
    try {
      onSaved((await updateRow("urges", urge.id, patch)) as Urge);
    } catch (e) {
      onError(e);
    }
  };
  return (
    <section aria-label="Emergency card" className="a-pop grid gap-4 rounded-xl border border-a-accent/40 bg-a-accent-soft/30 p-4 lg:grid-cols-3" data-testid="emergency-card">
      <Field id="e-reasons" label="Why I’m doing this" hint="In your own words, for the moment you forget.">
        <Textarea id="e-reasons" rows={4} maxLength={2000} value={reasons} onChange={(e) => setReasons(e.target.value)} onBlur={(e) => e.currentTarget.value.trim() !== urge.reasons && save({ reasons: e.currentTarget.value.trim() })} />
      </Field>
      <Field id="e-plan" label="My plan when it’s strong" hint="The first three things you’ll do.">
        <Textarea id="e-plan" rows={4} maxLength={2000} value={plan} onChange={(e) => setPlan(e.target.value)} onBlur={(e) => e.currentTarget.value.trim() !== urge.plan && save({ plan: e.currentTarget.value.trim() })} />
      </Field>
      <div className="space-y-2 text-[13px]">
        <p className="text-[12.5px] font-medium">People to call</p>
        {contacts.length ? (
          <ul className="space-y-1">
            {contacts.map((c) => {
              const href = contactHref(c.detail);
              return (
                <li key={c.id} className="flex items-center gap-2">
                  <Phone className="size-3.5 text-a-accent" aria-hidden />
                  {href ? (
                    <a href={href} className="text-a-accent underline underline-offset-2">
                      {c.name}
                    </a>
                  ) : (
                    c.name
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-a-muted">Add people under “Need help now?” at the top of this page.</p>
        )}
        {plans.length > 0 && (
          <>
            <p className="pt-1 text-[12.5px] font-medium">If-then</p>
            <ul className="space-y-1">
              {plans.map((p) => (
                <li key={p.id}>
                  If {p.if_text}, then {p.then_text}.
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

function PlansCard({ urge, plans, onAdded, onRemoved, onError }: { urge: Urge; plans: UrgePlan[]; onAdded: (p: UrgePlan) => void; onRemoved: (id: string) => void; onError: (e: unknown) => void }) {
  const [ifText, setIf] = useState("");
  const [thenText, setThen] = useState("");
  const add = async (if_text: string, then_text: string) => {
    try {
      onAdded((await insertRow("urge_plans", { urge_id: urge.id, if_text, then_text, sort_order: plans.length })) as UrgePlan);
      return true;
    } catch (e) {
      onError(e);
      return false;
    }
  };
  return (
    <Card title="If-then plans" description="Decide now what you’ll do in the moment, so you don’t have to decide then.">
      <ul className="space-y-1.5" data-testid="plans">
        {plans.map((p) => (
          <li key={p.id} className="group flex items-start gap-2 text-[13.5px]">
            <span className="min-w-0 flex-1">
              <span className="text-a-muted">If</span> {p.if_text}, <span className="text-a-muted">then</span> <span className="font-medium">{p.then_text}</span>
            </span>
            <button
              type="button"
              aria-label="Delete plan"
              onClick={async () => {
                try {
                  await deleteRow("urge_plans", p.id);
                  onRemoved(p.id);
                } catch (e) {
                  onError(e);
                }
              }}
              className="grid size-7 place-items-center rounded-md text-a-faint opacity-0 group-hover:opacity-100 hover:bg-a-hover focus:opacity-100 pointer-coarse:opacity-100"
            >
              <Trash2 className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <form
        aria-label="Add a plan"
        className="mt-3 space-y-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ifText.trim() || !thenText.trim()) return;
          if (await add(ifText.trim(), thenText.trim())) {
            setIf("");
            setThen("");
          }
        }}
      >
        <Input aria-label="If" placeholder="If… (when, where, what you feel)" maxLength={300} value={ifText} onChange={(e) => setIf(e.target.value)} />
        <div className="flex gap-2">
          <Input aria-label="Then" placeholder="then I…" maxLength={300} value={thenText} onChange={(e) => setThen(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={!ifText.trim() || !thenText.trim()} icon={<Plus className="size-3.5" />}>
            Add
          </Button>
        </div>
      </form>
      {plans.length < 2 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {STARTER_PLANS.filter((s) => !plans.some((p) => p.if_text === s.if_text)).map((s) => (
            <button key={s.if_text} type="button" onClick={() => add(s.if_text, s.then_text)} className="rounded-full border border-dashed border-a-line px-2.5 py-1 text-left text-[12px] hover:border-a-accent hover:text-a-accent">
              + If {s.if_text}…
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

function Settings({ urge, today, onSaved, onRemoved, onError }: { urge: Urge; today: string; onSaved: (u: Urge) => void; onRemoved: (id: string) => void; onError: (e: unknown) => void }) {
  const [confirm, setConfirm] = useState(false);
  const save = async (patch: Partial<Urge>) => {
    try {
      onSaved((await updateRow("urges", urge.id, patch)) as Urge);
    } catch (e) {
      onError(e);
    }
  };
  return (
    <details className="rounded-xl border border-a-line bg-a-panel px-4 py-3 text-[13px]">
      <summary className="cursor-pointer text-a-muted">Settings for {urge.name}</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_11rem_10rem]">
        <Field id="s-name" label="Name">
          <Input id="s-name" defaultValue={urge.name} maxLength={80} onBlur={(e) => e.currentTarget.value.trim() && e.currentTarget.value.trim() !== urge.name && save({ name: e.currentTarget.value.trim() })} />
        </Field>
        <Field id="s-goal" label="Goal">
          <Select id="s-goal" value={urge.goal} onChange={(e) => save({ goal: e.target.value as UrgeGoal })}>
            <option value="quit">Stop completely</option>
            <option value="cut_down">Cut down</option>
          </Select>
        </Field>
        <Field id="s-start" label="Counting from">
          <Input id="s-start" type="date" defaultValue={urge.started_on} max={today} onBlur={(e) => e.currentTarget.value && e.currentTarget.value !== urge.started_on && save({ started_on: e.currentTarget.value })} />
        </Field>
      </div>
      <div className="mt-3">
        {confirm ? (
          <div className="flex flex-wrap items-center gap-2">
            <span>Delete {urge.name}, its plans and its whole log? This can’t be undone.</span>
            <Button
              size="sm"
              variant="danger"
              onClick={async () => {
                try {
                  await deleteRow("urges", urge.id);
                  onRemoved(urge.id);
                } catch (e) {
                  onError(e);
                }
              }}
            >
              Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              Keep
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm(true)}>
            Delete {urge.name}
          </Button>
        )}
      </div>
    </details>
  );
}
