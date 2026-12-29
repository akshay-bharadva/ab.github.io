"use client";

import { Bell, BellOff, BellRing, Laptop, Plus, Send, Trash2 } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { deleteRow, insertRow, listRows, saveDevice, updateRow } from "@/lib/os/db";
import { currentSubscription, DAY_LABELS, describeSchedule, deviceLabel, nextFire, pushSupport, subscribeThisDevice, SUGGESTIONS, whenLabel, type PushDevice, type PushSupport, type Reminder } from "@/lib/os/reminders";
import { Shell } from "../admin-shell";
import { Button, Card, cx, EmptyState, Field, IconButton, Input, Notice, PageHead, SectionHead, Select, Skeleton } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { OsProblem } from "./shared";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

/** Where tapping a notification goes. */
const PAGES = [
  { url: "/admin/", label: "Today" },
  { url: "/admin/tasks/", label: "Tasks" },
  { url: "/admin/calendar/", label: "Calendar" },
  { url: "/admin/focus/", label: "Focus" },
  { url: "/admin/habits/", label: "Habits" },
  { url: "/admin/review/", label: "Weekly review" },
  { url: "/admin/notes/", label: "Notes" },
  { url: "/admin/mind/", label: "Mind check-in" },
  { url: "/admin/mind/worry/", label: "Worry time" },
  { url: "/admin/mind/ground/", label: "Ground me" },
  { url: "/admin/mind/good/", label: "Good things" },
  { url: "/admin/mind/kind/", label: "Kind self-talk" },
  { url: "/admin/money/", label: "Money" },
  { url: "/admin/learning/", label: "Learning" },
  { url: "/admin/library/", label: "Library" },
];

// Ticks once a minute so "Next: …" stays current without a setState in an effect.
const minute = {
  subscribe(cb: () => void) {
    const t = setInterval(cb, 30_000);
    return () => clearInterval(t);
  },
  get: () => Math.floor(Date.now() / 60_000) * 60_000,
};

const localTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function RemindersScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const { toast } = useToast();
  const [reminders, setReminders] = useState<Reminder[] | null>(null);
  const [devices, setDevices] = useState<PushDevice[]>([]);
  const [error, setError] = useState<unknown>(null);
  const now = useSyncExternalStore(minute.subscribe, minute.get, () => 0);

  useEffect(() => {
    if (screen !== "ready") return;
    let live = true;
    Promise.all([listRows("reminders"), listRows("push_subscriptions")]).then(([r, d]) => {
      if (!live) return;
      setReminders(r.sort((a, b) => a.created_at.localeCompare(b.created_at)));
      setDevices(d.sort((a, b) => a.created_at.localeCompare(b.created_at)));
    }, (e) => live && setError(e));
    return () => {
      live = false;
    };
  }, [screen]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  const add = async (row: Partial<Reminder>) => {
    try {
      const created = (await insertRow("reminders", { tz: localTz(), ...row })) as Reminder;
      setReminders((xs) => [...(xs ?? []), created]);
      return created;
    } catch (e) {
      setError(e);
      return null;
    }
  };
  const patch = async (r: Reminder, p: Partial<Reminder>) => {
    try {
      const saved = (await updateRow("reminders", r.id, p)) as Reminder;
      setReminders((xs) => xs?.map((x) => (x.id === saved.id ? saved : x)) ?? null);
    } catch (e) {
      setError(e);
    }
  };
  const remove = async (r: Reminder) => {
    setReminders((xs) => xs?.filter((x) => x.id !== r.id) ?? null);
    try {
      await deleteRow("reminders", r.id);
    } catch (e) {
      setReminders((xs) => [...(xs ?? []), r]);
      setError(e);
    }
  };

  const testFromServer = async () => {
    const created = await add({ title: "Test reminder", body: "If you can read this, reminders reach this device.", url: "/admin/reminders/", days: [], once_at: new Date().toISOString(), tz: localTz() });
    if (created) toast({ tone: "info", title: "Test queued", body: "It should arrive within a minute on every device with notifications on." });
  };

  return (
    <Shell title="Reminders" crumbs={[{ label: "Settings" }]}>
      <PageHead title="Reminders" lede="Gentle nudges, sent as notifications to the devices you choose, even when the admin is closed." />
      <OsProblem error={error} />


      <section aria-labelledby="reminders-h" className="space-y-3">
        <SectionHead id="reminders-h">Your reminders</SectionHead>
        <AddReminder onAdd={add} />
        {reminders === null ? (
          <Skeleton className="h-24" />
        ) : reminders.length === 0 ? (
          <EmptyState icon={<Bell className="size-5" />} title="No reminders yet">
            <p className="mb-3">Start with one of these, or write your own above.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <Button key={s.title} variant="secondary" size="sm" icon={<Plus className="size-3.5" />} onClick={() => add(s)}>
                  {s.title}
                </Button>
              ))}
            </div>
          </EmptyState>
        ) : (
          <ul className="space-y-2" data-testid="reminders">
            {reminders.map((r) => {
              const next = now ? nextFire(r, now) : null;
              return (
                <li key={r.id} className={cx("flex items-start gap-3 a-card p-3", !r.enabled && "opacity-60")} data-testid="reminder">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={r.enabled}
                    aria-label={`${r.enabled ? "Pause" : "Resume"} ${r.title}`}
                    onClick={() => patch(r, { enabled: !r.enabled })}
                    className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg text-a-muted hover:bg-a-hover aria-checked:text-a-accent pointer-coarse:size-10"
                  >
                    {r.enabled ? <BellRing className="size-4" /> : <BellOff className="size-4" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-medium">{r.title}</p>
                    {r.body && <p className="text-[12.5px] text-a-muted">{r.body}</p>}
                    <p className="mt-1 text-[12px] text-a-faint">
                      {describeSchedule(r)}
                      {r.tz !== localTz() && ` (${r.tz})`}
                      {" · "}
                      <span data-testid="next">{!r.enabled ? "Paused" : next ? `Next: ${whenLabel(next, now)}` : r.once_at ? (r.last_sent_at ? "Sent" : "Missed") : "Not scheduled"}</span>
                    </p>
                  </div>
                  <IconButton label={`Delete ${r.title}`} onClick={() => remove(r)}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="devices-h" className="mt-10">
        <SectionHead id="devices-h" className="mb-3">
          Where they arrive
        </SectionHead>
        <div className="grid items-start gap-4 lg:grid-cols-2 [&_.a-card]:mb-0">
          <ThisDevice devices={devices} onSaved={(d) => setDevices((xs) => [...xs.filter((x) => x.endpoint !== d.endpoint), d])} onError={setError} onTestFromServer={testFromServer} />

          <Card title="Devices" description="Notifications go to every device listed here. Remove one you no longer use." className="mb-4">
            {devices.length === 0 ? (
              <p className="text-[13px] text-a-muted" data-testid="no-devices">
                No devices yet. Turn notifications on above, on each device you want reminders on.
              </p>
            ) : (
              <ul className="divide-y divide-a-line" data-testid="devices">
                {devices.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 py-2">
                    <Laptop className="size-4 shrink-0 text-a-faint" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">{d.label || "Device"}</p>
                      <p className="text-[12px] text-a-muted">
                        Added {new Date(d.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                        {d.last_sent_at && now > 0 && ` · last reached ${whenLabel(Date.parse(d.last_sent_at), now)}`}
                        {d.failures > 0 && ` · ${d.failures} failed`}
                      </p>
                    </div>
                    <IconButton
                      label={`Remove ${d.label || "device"}`}
                      onClick={async () => {
                        setDevices((xs) => xs.filter((x) => x.id !== d.id));
                        try {
                          await deleteRow("push_subscriptions", d.id);
                        } catch (e) {
                          setDevices((xs) => [...xs, d]);
                          setError(e);
                        }
                      }}
                    >
                      <Trash2 className="size-4" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>
            </div>
      </section>
    </Shell>
  );
}

// ── This device: permission and subscription ────────────────────────────────

const noop = () => () => {};
function ThisDevice({ devices, onSaved, onError, onTestFromServer }: { devices: PushDevice[]; onSaved: (d: PushDevice) => void; onError: (e: unknown) => void; onTestFromServer: () => void }) {
  const { toast } = useToast();
  // Browser capabilities: read on the client only (null while rendering on the server).
  const support = useSyncExternalStore<PushSupport | null>(noop, pushSupportCached, () => null);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (support?.state !== "ready" || !("serviceWorker" in navigator)) return;
    let live = true;
    currentSubscription().then((s) => live && setEndpoint(s?.endpoint ?? null), () => {});
    return () => {
      live = false;
    };
  }, [support]);

  const on = endpoint !== null && devices.some((d) => d.endpoint === endpoint);

  const enable = async () => {
    setBusy(true);
    try {
      const sub = await subscribeThisDevice(VAPID);
      const saved = await saveDevice({ ...sub, label: deviceLabel(navigator.userAgent) });
      setEndpoint(sub.endpoint);
      onSaved(saved);
      toast({ tone: "ok", title: "Notifications are on for this device" });
    } catch (e) {
      if (e instanceof Error && !("code" in e)) toast({ tone: "bad", title: "Couldn’t turn notifications on", body: e.message });
      else onError(e);
    } finally {
      setBusy(false);
    }
  };

  const testHere = async () => {
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification("Test notification", { body: "Notifications work on this device.", tag: "local-test", icon: new URL("icon-192.png", reg.scope).href, data: { url: reg.scope } });
    } catch (e) {
      toast({ tone: "bad", title: "Couldn’t show a notification", body: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <Card title="This device" className="mb-4">
      <div data-testid="this-device">
        {support === null ? (
          <Skeleton className="h-9 w-48" />
        ) : !VAPID ? (
          <Notice tone="warn" title="Notifications aren’t set up yet">
            Reminders need a one-time setup: a key pair, a small server function and a schedule. See docs/REMINDERS.md, then add NEXT_PUBLIC_VAPID_PUBLIC_KEY to the site’s build settings.
          </Notice>
        ) : support.state === "install-first" ? (
          <Notice tone="note" title="Add the admin to your Home Screen first">
            On iPhone and iPad, notifications only work from the installed app. In Safari, tap Share, then “Add to Home Screen”, open the admin from there, and come back to this page.
          </Notice>
        ) : support.state === "unsupported" ? (
          <Notice tone="warn" title="This browser can’t receive notifications">Try a current version of Chrome, Edge, Firefox or Safari.</Notice>
        ) : support.permission === "denied" && !on ? (
          <Notice tone="warn" title="Notifications are blocked for this site">Allow them in this browser’s site settings, then reload this page.</Notice>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {on ? (
              <p className="mr-auto flex items-center gap-2 text-[13px] text-a-ok" data-testid="device-on">
                <BellRing className="size-4" aria-hidden /> Notifications are on for this device.
              </p>
            ) : (
              <Button busy={busy} icon={<Bell className="size-4" />} onClick={enable} className="mr-auto">
                Turn on notifications here
              </Button>
            )}
            {on && (
              <>
                <Button variant="secondary" size="sm" onClick={testHere}>
                  Show a test here
                </Button>
                <Button variant="secondary" size="sm" icon={<Send className="size-3.5" />} onClick={onTestFromServer}>
                  Send a test from the server
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

// pushSupport() builds a fresh object each call; useSyncExternalStore needs a stable value.
let supportCache: PushSupport | null = null;
function pushSupportCached() {
  supportCache ??= pushSupport();
  return supportCache;
}

// ── Adding a reminder ────────────────────────────────────────────────────────

function AddReminder({ onAdd }: { onAdd: (row: Partial<Reminder>) => Promise<Reminder | null> }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("/admin/");
  const [time, setTime] = useState("09:00");
  const [days, setDays] = useState<number[]>(ALL_DAYS);
  const [once, setOnce] = useState(false);
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setProblem("Give it a title.");
    if (once && !date) return setProblem("Pick a date.");
    if (!once && days.length === 0) return setProblem("Pick at least one day.");
    let onceAt: string | null = null;
    if (once) {
      const at = new Date(`${date}T${time}`);
      if (at.getTime() <= Date.now()) return setProblem("That time has already passed.");
      onceAt = at.toISOString();
    }
    setProblem("");
    setBusy(true);
    const created = await onAdd({ title: title.trim(), body: body.trim(), url, time, days: once ? [] : [...days].sort(), once_at: onceAt });
    setBusy(false);
    if (created) {
      setTitle("");
      setBody("");
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 a-card p-3" aria-label="New reminder">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="r-title" label="Remind me to">
          <Input id="r-title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Drink water" />
        </Field>
        <Field id="r-body" label="Note" aside="Optional">
          <Input id="r-body" value={body} maxLength={300} onChange={(e) => setBody(e.target.value)} placeholder="A kind word to yourself" />
        </Field>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field id="r-when" label="Repeat">
          <Select id="r-when" value={once ? "once" : "repeat"} onChange={(e) => setOnce(e.target.value === "once")} className="w-36">
            <option value="repeat">On these days</option>
            <option value="once">Once</option>
          </Select>
        </Field>
        {once ? (
          <Field id="r-date" label="Date">
            <Input id="r-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
          </Field>
        ) : (
          <div role="group" aria-label="Days" className="grid max-w-80 grid-cols-7 gap-1">
            {DAY_LABELS.map((label, i) => {
              const d = i + 1;
              const on = days.includes(d);
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDays((xs) => (on ? xs.filter((x) => x !== d) : [...xs, d]))}
                  className="h-9 min-w-0 rounded-lg border border-a-line text-[12px] font-medium text-a-muted aria-pressed:border-a-text aria-pressed:bg-a-sunken aria-pressed:text-a-text pointer-coarse:h-10"
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
        <Field id="r-time" label="Time">
          <Input id="r-time" type="time" value={time} required onChange={(e) => setTime(e.target.value)} className="w-36" />
        </Field>
        <Field id="r-url" label="Opens">
          <Select id="r-url" value={url} onChange={(e) => setUrl(e.target.value)} className="w-40">
            {PAGES.map((p) => (
              <option key={p.url} value={p.url}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" busy={busy} icon={<Plus className="size-4" />}>
          Add
        </Button>
      </div>
      {problem && (
        <p role="alert" className="text-[12px] text-a-bad">
          {problem}
        </p>
      )}
    </form>
  );
}
