"use client";

import { Bell, Check, Feather, ListChecks, Play, Square } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { insertRow, listRows, OsSetupError, updateRow } from "@/lib/os/db";
import { addTask } from "@/lib/os/task-automation";
import { useRuleNotice } from "../rule-notice";
import type { Worry, WorryStatus } from "@/lib/os/mind";
import type { Reminder } from "@/lib/os/reminders";
import { describeSchedule } from "@/lib/os/reminders";
import { Button, Card, Input, Skeleton } from "../../admin-ui";
import { useToast } from "../../toast";
import { OsProblem } from "../shared";
import { fmtWhen, MindPage, useRows } from "./shared";

const SESSION_MIN = 15;
const WORRY_URL = "/admin/mind/worry/";

export function WorryScreen() {
  return (
    <MindPage title="Worry time" description="Worries can wait. Park one here in a second and get on with your day; then give them 15 focused minutes at a set time, and decide what to do with each.">
      {() => <WorryTime />}
    </MindPage>
  );
}

function WorryTime() {
  const { toast } = useToast();
  const notice = useRuleNotice();
  const [worries, setWorries, loadError] = useRows("worries", true);
  const [error, setError] = useState<unknown>(null);
  const [text, setText] = useState("");
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const parked = (worries ?? []).filter((w) => w.status === "parked").sort((a, b) => a.created_at.localeCompare(b.created_at));
  const month = new Date().toISOString().slice(0, 7);
  const settled = (worries ?? []).filter((w) => w.status !== "parked" && (w.resolved_at ?? "").startsWith(month));

  const park = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    try {
      const w = (await insertRow("worries", { text: t })) as Worry;
      setWorries((xs) => [w, ...(xs ?? [])]);
      toast({ tone: "ok", title: "Parked", body: "It’ll be here at worry time. You can let it go for now." });
    } catch (err) {
      setText(t);
      setError(err);
    }
  };

  const settle = async (w: Worry, status: Exclude<WorryStatus, "parked">) => {
    try {
      let task_id: string | null = null;
      if (status === "kept") {
        const { task, ran } = await addTask({ title: w.text.slice(0, 200) });
        task_id = task.id;
        notice(ran);
      }
      const saved = (await updateRow("worries", w.id, { status, task_id, resolved_at: new Date().toISOString() })) as Worry;
      setWorries((xs) => xs?.map((x) => (x.id === saved.id ? saved : x)) ?? null);
      if (status === "kept") toast({ tone: "ok", title: "Added to Tasks", body: "Now it’s a step to take, not a loop to run." });
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div className="space-y-4">
      <OsProblem error={error ?? loadError} />
      <form onSubmit={park} className="flex gap-2" aria-label="Park a worry">
        <Input id="worry-text" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="What’s the worry? Park it here…" aria-label="Worry" />
        <Button type="submit" disabled={!text.trim()} reason="Write the worry first" className="shrink-0">
          Park it
        </Button>
      </form>

      <Slot />

      <Card
        title={`Parked (${parked.length})`}
        description={endsAt ? undefined : "At your worry time, go through them one by one. For each, ask: can I do something about this?"}
        actions={
          parked.length > 0 &&
          (endsAt ? (
            <Button size="sm" variant="secondary" icon={<Square className="size-3.5" />} onClick={() => setEndsAt(null)}>
              End
            </Button>
          ) : (
            <Button size="sm" icon={<Play className="size-3.5" />} onClick={() => setEndsAt(Date.now() + SESSION_MIN * 60_000)}>
              Start worry time
            </Button>
          ))
        }
      >
        {endsAt && <Countdown endsAt={endsAt} onDone={() => setEndsAt(null)} />}
        {worries === null ? (
          <Skeleton className="h-16" />
        ) : parked.length === 0 ? (
          <p className="text-[13px] text-a-muted" data-testid="no-worries">
            Nothing parked. When a worry shows up, write it above and carry on with your day.
          </p>
        ) : (
          <ul className="divide-y divide-a-line" data-testid="parked">
            {parked.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-2 py-2.5" data-worry={w.text}>
                <div className="min-w-48 flex-1">
                  <p className="text-[13.5px]">{w.text}</p>
                  <p className="text-[12px] text-a-faint">Parked {fmtWhen(w.created_at)}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="secondary" icon={<ListChecks className="size-3.5" />} onClick={() => settle(w, "kept")} title="I can do something: make it a task">
                    Make it a task
                  </Button>
                  <Button size="sm" variant="secondary" icon={<Feather className="size-3.5" />} onClick={() => settle(w, "let_go")} title="Not in my control, or not worth it: let it go">
                    Let it go
                  </Button>
                  <Button size="sm" variant="ghost" icon={<Check className="size-3.5" />} onClick={() => settle(w, "done")} title="Already sorted, or it didn’t happen">
                    Sorted
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {settled.length > 0 && (
        <p className="text-[12.5px] text-a-muted" data-testid="settled">
          This month: {settled.filter((w) => w.status === "kept").length} turned into tasks, {settled.filter((w) => w.status === "let_go").length} let go, {settled.filter((w) => w.status === "done").length} sorted.{" "}
          {settled.some((w) => w.task_id) && (
            <Link href="/admin/tasks/" className="underline underline-offset-2">
              See tasks
            </Link>
          )}
        </p>
      )}
    </div>
  );
}

function Countdown({ endsAt, onDone }: { endsAt: number; onDone: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= endsAt) onDone();
    }, 1000);
    return () => clearInterval(t);
  }, [endsAt, onDone]);
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  return (
    <p className="mb-3 rounded-lg bg-a-accent-soft px-3 py-2 text-[13px]" role="timer" aria-live="off" data-testid="countdown">
      <span className="font-semibold tabular-nums">
        {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
      </span>{" "}
      left. When the time is up, anything still here can wait until tomorrow.
    </p>
  );
}

/** The daily worry-time slot, kept as a reminder that opens this page. */
function Slot() {
  const { toast } = useToast();
  const [slot, setSlot] = useState<Reminder | null | undefined>(undefined);
  const [time, setTime] = useState("18:30");
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let live = true;
    listRows("reminders").then(
      (rs) => live && setSlot(rs.find((r) => r.url === WORRY_URL && r.enabled) ?? null),
      (e) => {
        if (!live) return;
        setSlot(null);
        if (e instanceof OsSetupError) setUnavailable(true);
      },
    );
    return () => {
      live = false;
    };
  }, []);

  if (slot === undefined || unavailable) return null;
  if (slot)
    return (
      <p className="flex items-center gap-2 text-[12.5px] text-a-muted" data-testid="slot">
        <Bell className="size-3.5" aria-hidden /> Worry time: {describeSchedule(slot).replace(/^Every day/, "every day")}, 15 minutes.{" "}
        <Link href="/admin/reminders/" className="underline underline-offset-2">
          Change
        </Link>
      </p>
    );
  return (
    <form
      className="flex flex-wrap items-center gap-2 text-[12.5px] text-a-muted"
      aria-label="Set a worry time"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const r = (await insertRow("reminders", { title: "Worry time", body: "15 minutes for your parked worries. Then let the rest wait.", url: WORRY_URL, time, days: [1, 2, 3, 4, 5, 6, 7], tz: Intl.DateTimeFormat().resolvedOptions().timeZone })) as Reminder;
          setSlot(r);
        } catch (err) {
          toast({ tone: "bad", title: "Couldn’t set worry time", body: err instanceof Error ? err.message : "Try again." });
        } finally {
          setBusy(false);
        }
      }}
    >
      <span>Pick a daily worry time, not too close to bed:</span>
      <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-36" aria-label="Worry time" required />
      <Button type="submit" size="sm" variant="secondary" busy={busy} icon={<Bell className="size-3.5" />}>
        Remind me
      </Button>
    </form>
  );
}
