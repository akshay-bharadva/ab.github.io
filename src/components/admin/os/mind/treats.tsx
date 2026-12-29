"use client";

import { Gift, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { deleteRow, insertRow, insertRows, listAll, OsSetupError } from "@/lib/os/db";
import { dayKey } from "@/lib/os/mind";
import { COST, EFFORT, filterTreats, hardWeek, minutesLabel, pick, STARTER_TREATS, type Treat, type TreatFilter, type TreatLog } from "@/lib/os/self";
import { Button, Card, cx, Field, IconButton, Input, Select, Skeleton } from "../../admin-ui";
import { useToast } from "../../toast";
import { OsProblem } from "../shared";
import { fmtWhen, MindPage, useRows } from "./shared";

export function TreatsScreen() {
  return (
    <MindPage title="Treats" description="Little kindnesses to yourself, ready for when you need one. Not a reward you have to earn.">
      {() => <Treats />}
    </MindPage>
  );
}

const TIMES = [
  { label: "Any time", max: undefined },
  { label: "15 min", max: 15 },
  { label: "1 hour", max: 60 },
];

function Treats() {
  const { toast } = useToast();
  const [treats, setTreats] = useState<Treat[] | null>(null);
  const [logs, setLogs, logError] = useRows("treat_logs", true);
  const [checkins] = useRows("checkins", true);
  const [error, setError] = useState<unknown>(null);
  const [filter, setFilter] = useState<TreatFilter>({});
  const [today] = useState(() => dayKey(new Date()));

  useEffect(() => {
    let live = true;
    listAll("treats").then(
      (t) => live && setTreats(t.sort((a, b) => a.minutes - b.minutes || a.name.localeCompare(b.name))),
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, []);

  const shown = filterTreats(treats ?? [], filter);
  const month = today.slice(0, 7);
  const thisMonth = (logs ?? []).filter((l) => l.day.startsWith(month));
  // checkins fails quietly if the Mind tables aren't there: the nudge just doesn't show.
  const nudge = treats && treats.length > 0 && checkins && hardWeek(checkins, today) ? pick(filterTreats(treats, { easyOnly: true }).length ? filterTreats(treats, { easyOnly: true }) : treats, today, 3) : [];

  const had = async (t: Treat) => {
    try {
      const log = (await insertRow("treat_logs", { treat_id: t.id, name: t.name, day: today })) as TreatLog;
      setLogs((xs) => [log, ...(xs ?? [])]);
      toast({ tone: "ok", title: "Enjoy it", body: `${t.name}. You deserve it.` });
    } catch (e) {
      setError(e);
    }
  };

  const addStarters = async () => {
    try {
      const rows = (await insertRows("treats", STARTER_TREATS)) as Treat[];
      setTreats((xs) => [...(xs ?? []), ...rows].sort((a, b) => a.minutes - b.minutes || a.name.localeCompare(b.name)));
    } catch (e) {
      setError(e);
    }
  };

  return (
    <div className="space-y-4">
      <OsProblem error={error ?? (logError instanceof OsSetupError ? null : logError)} />

      {nudge.length > 0 && (
        <div className="a-pop rounded-xl border border-a-accent/40 bg-a-accent-soft/40 p-4" data-testid="treat-nudge">
          <p className="text-[13.5px] font-medium">It’s been a hard week. How about something kind for yourself?</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {nudge.map((t) => (
              <Button key={t.id} size="sm" variant="secondary" icon={<Gift className="size-3.5" />} onClick={() => had(t)}>
                {t.name}
              </Button>
            ))}
          </div>
        </div>
      )}

      <Card title="Your treat menu" description="Pick by how much time, money and energy you have right now.">
        <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter treats">
          {TIMES.map((t) => (
            <Chip key={t.label} on={filter.maxMinutes === t.max} onClick={() => setFilter((f) => ({ ...f, maxMinutes: t.max }))}>
              {t.label}
            </Chip>
          ))}
          <Chip on={!!filter.freeOnly} onClick={() => setFilter((f) => ({ ...f, freeOnly: !f.freeOnly }))}>
            Free
          </Chip>
          <Chip on={!!filter.easyOnly} onClick={() => setFilter((f) => ({ ...f, easyOnly: !f.easyOnly }))}>
            Low energy
          </Chip>
        </div>

        {treats === null ? (
          <Skeleton className="h-24" />
        ) : treats.length === 0 ? (
          <div className="rounded-lg bg-a-sunken p-4 text-[13px]">
            <p className="mb-2">Your menu is empty. Start with a few ideas, then make it yours.</p>
            <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={addStarters}>
              Add {STARTER_TREATS.length} ideas
            </Button>
          </div>
        ) : shown.length === 0 ? (
          <p className="text-[13px] text-a-muted">Nothing on the menu fits that. Try fewer filters, or add something small below.</p>
        ) : (
          <ul className="divide-y divide-a-line" data-testid="treats">
            {shown.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2" data-treat={t.name}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px]">{t.name}</p>
                  <p className="text-[12px] text-a-muted">
                    {minutesLabel(t.minutes)} · {COST[t.cost]} · {EFFORT[t.energy]}
                  </p>
                </div>
                <Button size="sm" variant="secondary" icon={<Gift className="size-3.5" />} onClick={() => had(t)}>
                  Had it
                </Button>
                <IconButton
                  label={`Remove ${t.name}`}
                  onClick={async () => {
                    setTreats((xs) => xs?.filter((x) => x.id !== t.id) ?? null);
                    try {
                      await deleteRow("treats", t.id);
                    } catch (e) {
                      setTreats((xs) => [...(xs ?? []), t]);
                      setError(e);
                    }
                  }}
                >
                  <Trash2 className="size-3.5" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        {treats !== null && <AddTreat onAdd={(t) => setTreats((xs) => [...(xs ?? []), t].sort((a, b) => a.minutes - b.minutes || a.name.localeCompare(b.name)))} onError={setError} />}
      </Card>

      <Card title={`This month: ${thisMonth.length} treat${thisMonth.length === 1 ? "" : "s"}`}>
        {thisMonth.length === 0 ? (
          <p className="text-[13px] text-a-muted">None yet. When did you last do something just because it’s nice?</p>
        ) : (
          <ul className="space-y-1 text-[13px]" data-testid="treat-log">
            {thisMonth.map((l) => (
              <li key={l.id} className="flex gap-2">
                <span className="w-24 shrink-0 text-a-faint">{fmtWhen(`${l.day}T12:00`)}</span>
                <span>{l.name}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx("h-8 rounded-full border px-3 text-[12.5px] pointer-coarse:h-10", on ? "border-a-text bg-a-text text-a-bg" : "border-a-line text-a-muted hover:bg-a-hover")}
    >
      {children}
    </button>
  );
}

function AddTreat({ onAdd, onError }: { onAdd: (t: Treat) => void; onError: (e: unknown) => void }) {
  const [name, setName] = useState("");
  const [minutes, setMinutes] = useState(15);
  const [cost, setCost] = useState<0 | 1 | 2>(0);
  const [energy, setEnergy] = useState<1 | 2 | 3>(1);
  return (
    <form
      className="mt-4 flex flex-wrap items-end gap-2 border-t border-a-line pt-4"
      aria-label="Add a treat"
      onSubmit={async (e) => {
        e.preventDefault();
        const n = name.trim();
        if (!n) return;
        setName("");
        try {
          onAdd((await insertRow("treats", { name: n, minutes, cost, energy })) as Treat);
        } catch (err) {
          setName(n);
          onError(err);
        }
      }}
    >
      <div className="min-w-48 flex-1">
        <Field id="t-name" label="Add a treat">
          <Input id="t-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Fresh flowers for the desk" />
        </Field>
      </div>
      <Field id="t-min" label="Time">
        <Select id="t-min" value={String(minutes)} onChange={(e) => setMinutes(Number(e.target.value))} className="w-28">
          {[5, 10, 15, 30, 45, 60, 90, 120, 180, 240].map((m) => (
            <option key={m} value={m}>
              {minutesLabel(m)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="t-cost" label="Cost">
        <Select id="t-cost" value={String(cost)} onChange={(e) => setCost(Number(e.target.value) as 0 | 1 | 2)} className="w-32">
          {COST.map((c, i) => (
            <option key={c} value={i}>
              {c}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="t-energy" label="Effort">
        <Select id="t-energy" value={String(energy)} onChange={(e) => setEnergy(Number(e.target.value) as 1 | 2 | 3)} className="w-36">
          {[1, 2, 3].map((i) => (
            <option key={i} value={i}>
              {EFFORT[i]}
            </option>
          ))}
        </Select>
      </Field>
      <Button type="submit" variant="secondary" disabled={!name.trim()} reason="Name the treat first" icon={<Plus className="size-3.5" />}>
        Add
      </Button>
    </form>
  );
}
