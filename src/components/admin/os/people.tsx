"use client";

import { Cake, Mail, MessageCircle, Phone, Plus, Search, Trash2, UserPlus, Users, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { deleteRow, insertRow, listAll, listRows, updateRow } from "@/lib/os/db";
import { daysBetween, formatDay, fromNow } from "@/lib/os/memories";
import { contactHref, dayKey, type MindEntry } from "@/lib/os/mind";
import { dueToReach, energy, ENERGY_LABEL, FEELINGS, KINDS, lastContact, mutuality, MUTUAL_LABEL, nextBirthday, REACH_OPTIONS, upcomingBirthdays, type Initiated, type Interaction, type InteractionKind, type Person } from "@/lib/os/people";
import { Shell } from "../admin-shell";
import { Button, Card, cx, Drawer, EmptyState, Field, focusField, IconButton, Input, PageHead, SaveState, Select, Skeleton, Textarea, useSaveStatus } from "../admin-ui";
import { GateNotice } from "../screens";
import { useAdminGate } from "../use-admin-gate";
import { QuickLog } from "./reach";
import { OsProblem } from "./shared";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function PeopleScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [log, setLog] = useState<Interaction[]>([]);
  const [folp, setFolp] = useState<MindEntry[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [today] = useState(() => dayKey(new Date()));
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [name, setName] = useState("");

  useEffect(() => {
    if (screen !== "ready") return;
    let live = true;
    Promise.all([listAll("people"), listRows("interactions")]).then(([p, i]) => {
      if (!live) return;
      setPeople(p);
      setLog(i);
    }, (e) => live && setError(e));
    // Fear-of-losing checks, matched to people by name. Optional: Mind may not be set up.
    listRows("mind_entries").then((m) => live && setFolp(m.filter((e) => e.kind === "folp")), () => {});
    return () => {
      live = false;
    };
  }, [screen]);

  const last = useMemo(() => lastContact(log), [log]);
  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  const all = (people ?? []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const q = query.trim().toLowerCase();
  const shown = q ? all.filter((p) => `${p.name} ${p.relation} ${p.notes}`.toLowerCase().includes(q)) : all;
  const due = dueToReach(all, last, today);
  const birthdays = upcomingBirthdays(all, today, 30);
  const open = all.find((p) => p.id === openId) ?? null;

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const p = (await insertRow("people", { name: name.trim() })) as Person;
      setPeople((xs) => [...(xs ?? []), p]);
      setName("");
      setOpenId(p.id);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <Shell title="People" crumbs={[{ label: "Life" }]} wide>
      <div className={"grid items-start gap-6"}>
        <div className="min-w-0 space-y-4">
          <PageHead
            className="mb-2"
            title="People"
            lede="The people who matter: when you last talked, birthdays, and where your energy goes. Private, like everything here."
            actions={
              <div className="relative w-64 max-w-full">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-a-faint" />
                <Input aria-label="Search people" placeholder="Search people" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
              </div>
            }
          />
          <OsProblem error={error} />

          {people === null ? (
            <Skeleton className="h-60" />
          ) : (
            <>
              {(due.length > 0 || birthdays.length > 0) && !q && (
                <div className="grid gap-4 lg:grid-cols-2">
                  {due.length > 0 && (
                    <Card title="You’d like to hear from" description="Past the rhythm you chose. One message is enough, and a tap logs it.">
                      <ul className="space-y-1" data-testid="due">
                        {due.slice(0, 6).map(({ person: p, days, never }) => (
                          <li key={p.id} className="flex items-center gap-1 rounded-lg hover:bg-a-hover" data-due-person={p.name}>
                            <button type="button" onClick={() => setOpenId(p.id)} className="flex min-w-0 flex-1 items-center justify-between gap-3 px-2 py-1.5 text-left text-[13px]">
                              <span className="truncate font-medium">{p.name}</span>
                              <span className="shrink-0 text-[12px] text-a-muted">{never ? "not logged yet" : `last ${fromNow(-days)}`}</span>
                            </button>
                            <QuickLog person={p} today={today} onLogged={(i) => setLog((xs) => [i, ...xs])} onUnlogged={(id) => setLog((xs) => xs.filter((x) => x.id !== id))} onError={setError} />
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}
                  {birthdays.length > 0 && (
                    <Card title="Birthdays soon">
                      <ul className="space-y-1" data-testid="birthdays">
                        {birthdays.map(({ person: p, day, days, turns }) => (
                          <li key={p.id}>
                            <button type="button" onClick={() => setOpenId(p.id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-a-hover">
                              <Cake className={cx("size-3.5 shrink-0", days <= 7 ? "text-a-accent" : "text-a-faint")} aria-hidden />
                              <span className="flex-1 font-medium">{p.name}</span>
                              <span className={cx("text-[12px]", days <= 7 ? "font-medium text-a-accent" : "text-a-muted")}>
                                {days === 0 ? "today" : `${formatDay(day, today, false)} · ${fromNow(days)}`}
                                {turns !== null && ` · turns ${turns}`}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}
                </div>
              )}

              <form onSubmit={add} className="flex max-w-md gap-2" aria-label="Add a person">
                <Input aria-label="Name" placeholder="Add someone: name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
                <Button type="submit" variant="secondary" disabled={!name.trim()} reason="Type their name first" icon={<UserPlus className="size-3.5" />}>
                  Add
                </Button>
              </form>

              {shown.length === 0 ? (
                <EmptyState
                  icon={<Users className="size-5" />}
                  title={q ? "Nobody matches" : "No one here yet"}
                  action={
                    q ? (
                      <Button size="sm" variant="secondary" onClick={() => setQuery("")}>
                        Clear the search
                      </Button>
                    ) : (
                      <Button size="sm" variant="secondary" onClick={() => focusField('[aria-label="Name"]')}>
                        Add someone
                      </Button>
                    )
                  }
                >
                  {!q && "Start with the few people you most want to stay close to."}
                </EmptyState>
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3" data-testid="people">
                  {shown.map((p) => {
                    const l = last.get(p.id);
                    return (
                      <li key={p.id} data-person={p.name}>
                        <button
                          type="button"
                          onClick={() => setOpenId(p.id)}
                          aria-pressed={openId === p.id}
                          className="flex w-full items-center gap-3 a-card px-3 py-2.5 text-left hover:border-a-line-strong aria-pressed:border-a-accent"
                        >
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-a-accent-soft text-[13px] font-semibold text-a-accent" aria-hidden>
                            {initials(p.name)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13.5px] font-medium">{p.name}</span>
                            <span className="block truncate text-[12px] text-a-muted">
                              {[p.relation, l ? `last in touch ${fromNow(daysBetween(today, l))}` : "not logged yet"].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>

        {open && (
          <PersonPanel
            key={open.id}
            person={open}
            log={log.filter((i) => i.person_id === open.id)}
            folp={folp.filter((e) => String(e.data.who ?? "").trim().toLowerCase() === open.name.trim().toLowerCase())}
            today={today}
            onClose={() => setOpenId(null)}
            onSaved={(p) => setPeople((xs) => xs?.map((x) => (x.id === p.id ? p : x)) ?? null)}
            onRemoved={(id) => {
              setOpenId(null);
              setPeople((xs) => xs?.filter((x) => x.id !== id) ?? null);
              setLog((xs) => xs.filter((x) => x.person_id !== id));
            }}
            onLogged={(i) => setLog((xs) => [i, ...xs])}
            onUnlogged={(id) => setLog((xs) => xs.filter((x) => x.id !== id))}
            onError={setError}
          />
        )}
      </div>
    </Shell>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

type PanelProps = {
  person: Person;
  log: Interaction[];
  folp: MindEntry[];
  today: string;
  onClose: () => void;
  onSaved: (p: Person) => void;
  onRemoved: (id: string) => void;
  onLogged: (i: Interaction) => void;
  onUnlogged: (id: string) => void;
  onError: (e: unknown) => void;
};

function PersonPanel({ person: p, log, folp, today, onClose, onSaved, onRemoved, onLogged, onUnlogged, onError }: PanelProps) {
  const [draft, setDraft] = useState(p);
  const [confirm, setConfirm] = useState(false);
  const href = contactHref(p.contact);
  const e = energy(log);
  const m = mutuality(log);
  const birthday = nextBirthday(p, today);
  const happened = folp.filter((x) => x.data.outcome === "happened").length;
  const answered = folp.filter((x) => x.data.outcome === "happened" || x.data.outcome === "didnt").length;
  const sorted = [...log].sort((a, b) => b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at));

  const { status, track } = useSaveStatus(p.id);
  const save = (patch: Partial<Person>) =>
    track(
      (async () => {
        try {
          onSaved((await updateRow("people", p.id, patch)) as Person);
          return true;
        } catch (err) {
          setDraft(p);
          onError(err);
          return false;
        }
      })(),
    );
  // Reads the field itself: state from the last keystroke may not have rendered yet.
  const saveText = (k: "name" | "relation" | "contact" | "notes") => (ev: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const v = ev.currentTarget.value.trim();
    if (v === p[k] || (k === "name" && !v)) return setDraft((d) => ({ ...d, [k]: p[k] }));
    save({ [k]: v });
  };

  return (
    <Drawer label={`${p.name}`} onClose={onClose} testId="person-panel" status={status}>
      <div className="flex items-center justify-between gap-2 border-b border-a-line px-4 py-2">
        <p className="truncate text-[14px] font-semibold">{p.name}</p>
        <div className="flex shrink-0 items-center gap-1">
          <SaveState />
          <IconButton label="Close" onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        </div>
      </div>
      <div className="space-y-5 p-4">
        {(href || birthday) && (
          <div className="flex flex-wrap gap-2 text-[12.5px]">
            {href && (
              <a href={href} {...(href.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-a-line px-3 font-medium hover:bg-a-hover pointer-coarse:h-10">
                {href.startsWith("tel:") ? <Phone className="size-3.5" /> : href.startsWith("mailto:") ? <Mail className="size-3.5" /> : <MessageCircle className="size-3.5" />}
                {p.contact}
              </a>
            )}
            {birthday && (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-a-sunken px-3 text-a-muted">
                <Cake className="size-3.5" /> {birthday.days === 0 ? "Birthday today" : `Birthday ${fromNow(birthday.days)}`}
                {birthday.turns !== null && ` (${birthday.turns})`}
              </span>
            )}
          </div>
        )}

        <LogForm person={p} today={today} onLogged={onLogged} onError={onError} />

        {(e.lean || m.lean || folp.length > 0) && (
          <section aria-label="Patterns" className="space-y-1.5 rounded-lg bg-a-sunken px-3 py-2.5 text-[12.5px]" data-testid="patterns">
            {e.lean && (
              <p>
                {ENERGY_LABEL[e.lean]} <span className="text-a-muted">({e.energised} energised, {e.neutral} neutral, {e.drained} drained)</span>
              </p>
            )}
            {m.lean && <p>{MUTUAL_LABEL[m.lean]}</p>}
            {folp.length > 0 && (
              <p>
                You feared losing {p.name} {folp.length === 1 ? "once" : `${folp.length} times`}
                {answered > 0 && `; it happened ${happened === 0 ? "none" : happened} of the ${answered} times you checked`}.
              </p>
            )}
            <p className="text-[11.5px] text-a-faint">Patterns, not verdicts: they show where your energy goes.</p>
          </section>
        )}

        {sorted.length > 0 && (
          <section aria-label="History">
            <h3 className="mb-1.5 text-[12px] font-semibold tracking-wide text-a-muted uppercase">History</h3>
            <ul className="space-y-1" data-testid="history">
              {sorted.slice(0, 30).map((i) => (
                <li key={i.id} className="group flex items-start gap-2 text-[12.5px]">
                  <span className="w-24 shrink-0 text-a-muted">{formatDay(i.day, today)}</span>
                  <span className="min-w-0 flex-1">
                    {KINDS.find((k) => k.value === i.kind)?.label}
                    {i.feeling !== null && <span className="text-a-muted"> · {FEELINGS.find((f) => f.value === i.feeling)?.label.toLowerCase()}</span>}
                    {i.note && <span className="block text-a-muted">{i.note}</span>}
                  </span>
                  <button
                    type="button"
                    aria-label="Delete entry"
                    onClick={async () => {
                      try {
                        await deleteRow("interactions", i.id);
                        onUnlogged(i.id);
                      } catch (err) {
                        onError(err);
                      }
                    }}
                    className="grid size-6 place-items-center rounded text-a-faint opacity-0 group-hover:opacity-100 hover:bg-a-hover focus:opacity-100 pointer-coarse:opacity-100"
                  >
                    <Trash2 className="size-3" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-label="Details" className="space-y-3 border-t border-a-line pt-4">
          <div className="grid grid-cols-2 gap-2">
            <Field id="p-name" label="Name">
              <Input id="p-name" value={draft.name} maxLength={120} onChange={(ev) => setDraft({ ...draft, name: ev.target.value })} onBlur={saveText("name")} />
            </Field>
            <Field id="p-relation" label="Who they are">
              <Input id="p-relation" value={draft.relation} maxLength={60} placeholder="Friend, sister, mentor…" onChange={(ev) => setDraft({ ...draft, relation: ev.target.value })} onBlur={saveText("relation")} />
            </Field>
          </div>
          <Field id="p-contact" label="Phone, email or link">
            <Input id="p-contact" value={draft.contact} maxLength={200} onChange={(ev) => setDraft({ ...draft, contact: ev.target.value })} onBlur={saveText("contact")} />
          </Field>
          <Field id="p-reach" label="Stay in touch" hint="You’ll see them under “You’d like to hear from” once it’s been longer.">
            <Select id="p-reach" value={p.reach_every_days ?? ""} onChange={(ev) => save({ reach_every_days: ev.target.value ? Number(ev.target.value) : null })}>
              <option value="">No nudge</option>
              {REACH_OPTIONS.map((o) => (
                <option key={o.days} value={o.days}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-[12.5px] font-medium">Birthday</legend>
            <div className="grid grid-cols-[1fr_4.5rem_5.5rem] gap-2">
              <Select aria-label="Birthday month" value={p.birth_month ?? ""} onChange={(ev) => (ev.target.value ? save({ birth_month: Number(ev.target.value), birth_day: Math.min(p.birth_day ?? 1, [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][Number(ev.target.value) - 1]) }) : save({ birth_month: null, birth_day: null, birth_year: null }))}>
                <option value="">Not set</option>
                {MONTHS.map((mo, i) => (
                  <option key={mo} value={i + 1}>
                    {mo}
                  </option>
                ))}
              </Select>
              <Select aria-label="Birthday day" value={p.birth_day ?? ""} disabled={!p.birth_month} onChange={(ev) => save({ birth_day: Number(ev.target.value) })}>
                {Array.from({ length: p.birth_month ? [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][p.birth_month - 1] : 31 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </Select>
              <Input
                aria-label="Birth year (optional)"
                inputMode="numeric"
                placeholder="Year"
                disabled={!p.birth_month}
                defaultValue={p.birth_year ?? ""}
                onBlur={(ev) => {
                  const y = ev.target.value.trim() ? Number(ev.target.value) : null;
                  if (y === p.birth_year || (y !== null && !(y >= 1900 && y <= Number(today.slice(0, 4))))) return void (ev.target.value = String(p.birth_year ?? ""));
                  save({ birth_year: y });
                }}
              />
            </div>
          </fieldset>
          <Field id="p-notes" label="Notes" hint="Their kids’ names, what they’re going through, what to ask next time.">
            <Textarea id="p-notes" rows={3} maxLength={5000} value={draft.notes} onChange={(ev) => setDraft({ ...draft, notes: ev.target.value })} onBlur={saveText("notes")} />
          </Field>
        </section>

        <div className="border-t border-a-line pt-3">
          {confirm ? (
            <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
              <span>Delete {p.name} and their history? This can’t be undone.</span>
              <Button
                size="sm"
                variant="danger"
                onClick={async () => {
                  try {
                    await deleteRow("people", p.id);
                    onRemoved(p.id);
                  } catch (err) {
                    onError(err);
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
              Delete person
            </Button>
          )}
        </div>
      </div>
    </Drawer>
  );
}

function Choice<T extends string | number>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T | null; onChange: (v: T | null) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(value === o.value ? null : o.value)}
          className={cx("h-7 rounded-full border px-2.5 text-[12px] pointer-coarse:h-9", value === o.value ? "border-a-text bg-a-text text-a-bg" : "border-a-line hover:bg-a-hover")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const WHO: { value: Initiated; label: string }[] = [
  { value: "me", label: "I did" },
  { value: "them", label: "They did" },
  { value: "both", label: "Both / planned" },
];

function LogForm({ person, today, onLogged, onError }: { person: Person; today: string; onLogged: (i: Interaction) => void; onError: (e: unknown) => void }) {
  const [kind, setKind] = useState<InteractionKind | null>("met");
  const [day, setDay] = useState(today);
  const [feeling, setFeeling] = useState<-1 | 0 | 1 | null>(null);
  const [initiated, setInitiated] = useState<Initiated | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      aria-label={`Log time with ${person.name}`}
      className="space-y-2.5 rounded-lg border border-a-line p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          onLogged((await insertRow("interactions", { person_id: person.id, day, kind: kind ?? "other", feeling, initiated, note: note.trim() })) as Interaction);
          setNote("");
          setFeeling(null);
          setInitiated(null);
          setDay(today);
        } catch (err) {
          onError(err);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-[13px] font-medium">Log time together</p>
      <Choice label="How" options={KINDS} value={kind} onChange={setKind} />
      <div className="grid gap-2 sm:grid-cols-[9.5rem_1fr]">
        <Input type="date" aria-label="When" value={day} max={today} onChange={(e) => setDay(e.target.value || today)} />
        <Input aria-label="Note" placeholder="A line to remember (optional)" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="space-y-1">
        <p className="text-[12px] text-a-muted">How did you feel after?</p>
        <Choice label="How did you feel after?" options={FEELINGS} value={feeling} onChange={setFeeling} />
      </div>
      <div className="space-y-1">
        <p className="text-[12px] text-a-muted">Who reached out?</p>
        <Choice label="Who reached out?" options={WHO} value={initiated} onChange={setInitiated} />
      </div>
      <Button type="submit" size="sm" busy={busy} icon={<Plus className="size-3.5" />}>
        Log it
      </Button>
    </form>
  );
}
