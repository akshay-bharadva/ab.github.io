"use client";

import { Lock, Mail, MailOpen, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { deleteRow, listLetters, openLetter, sealLetter } from "@/lib/os/db";
import { daysBetween, formatDay, fromNow, LETTER_PROMPTS, letterState, openOptions, type FutureLetter } from "@/lib/os/memories";
import { dayKey } from "@/lib/os/mind";
import { Button, Card, cx, Field, Input, Skeleton, Textarea } from "../../admin-ui";
import { OsProblem } from "../shared";
import { MindPage } from "./shared";

export function LettersScreen() {
  return (
    <MindPage title="Letters to future you" description="Write to the person you’ll be. Each letter is sealed until the day you choose: you can’t read or change it before then.">
      {() => <Letters />}
    </MindPage>
  );
}


function Letters() {
  const [letters, setLetters] = useState<FutureLetter[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [today] = useState(() => dayKey(new Date()));
  const [reading, setReading] = useState<{ id: string; body: string } | null>(null);

  useEffect(() => {
    let live = true;
    listLetters().then((l) => live && setLetters(l), (e) => live && setError(e));
    return () => {
      live = false;
    };
  }, []);

  if (letters === null) return error ? <OsProblem error={error} /> : <Skeleton className="h-60" />;

  const withState = letters.map((l) => ({ ...l, s: letterState(l, today) }));
  const ready = withState.filter((l) => l.s.state === "ready").sort((a, b) => a.open_on.localeCompare(b.open_on));
  const sealed = withState.filter((l) => l.s.state === "sealed").sort((a, b) => a.open_on.localeCompare(b.open_on));
  const opened = withState.filter((l) => l.s.state === "open").sort((a, b) => (b.opened_at ?? "").localeCompare(a.opened_at ?? ""));

  const open = async (l: FutureLetter) => {
    if (reading?.id === l.id) return setReading(null);
    try {
      const { letter, body } = await openLetter(l.id, Boolean(l.opened_at));
      setLetters((xs) => xs?.map((x) => (x.id === letter.id ? letter : x)) ?? null);
      setReading({ id: l.id, body });
    } catch (e) {
      setError(e);
    }
  };
  const remove = async (l: FutureLetter) => {
    setLetters((xs) => xs?.filter((x) => x.id !== l.id) ?? null);
    try {
      await deleteRow("future_letters", l.id);
    } catch (e) {
      setLetters((xs) => [...(xs ?? []), l]);
      setError(e);
    }
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <OsProblem error={error} />
        {ready.map((l) => (
          <section key={l.id} className="a-pop rounded-xl border border-a-accent/50 bg-a-accent-soft/50 p-4" data-testid="ready-letter">
            <p className="flex items-center gap-2 text-[12px] font-semibold tracking-wide text-a-accent uppercase">
              <Mail className="size-3.5" aria-hidden /> A letter is ready
            </p>
            <p className="mt-1 text-[15px] font-semibold">{l.subject}</p>
            <p className="text-[12.5px] text-a-muted">You wrote this {fromNow(daysBetween(today, l.written_on))}, on {formatDay(l.written_on, today)}.</p>
            <Button className="mt-3" icon={<MailOpen className="size-3.5" />} onClick={() => open(l)}>
              Open it
            </Button>
          </section>
        ))}

        <Write today={today} onSealed={(l) => setLetters((xs) => [...(xs ?? []), l])} onError={setError} />

        {opened.length > 0 && (
          <Card title="Opened letters">
            <ul className="divide-y divide-a-line" data-testid="opened-letters">
              {opened.map((l) => (
                <li key={l.id} className="py-2.5">
                  <button type="button" onClick={() => open(l)} aria-expanded={reading?.id === l.id} className="flex w-full items-baseline justify-between gap-3 text-left">
                    <span className="text-[13.5px] font-medium">{l.subject}</span>
                    <span className="shrink-0 text-[12px] text-a-muted">written {formatDay(l.written_on, today)}</span>
                  </button>
                  {reading?.id === l.id && (
                    <div className="a-pop mt-2 rounded-lg bg-a-sunken px-4 py-3">
                      <p className="font-serif text-[15px] leading-relaxed whitespace-pre-wrap" data-testid="letter-body">
                        {reading.body}
                      </p>
                      <p className="mt-3 text-[12px] text-a-muted">
                        Written {formatDay(l.written_on, today)}, opened {formatDay(dayKey(new Date(l.opened_at!)), today)}.
                      </p>
                      <button type="button" onClick={() => remove(l)} className="mt-2 flex items-center gap-1 text-[12px] text-a-faint hover:text-a-bad">
                        <Trash2 className="size-3" /> Delete this letter
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      <Card title="Sealed" description={sealed.length ? "Waiting for their day." : "Letters you seal wait here."} className="lg:sticky lg:top-16">
        <ul className="space-y-2" data-testid="sealed-letters">
          {sealed.map((l) => (
            <SealedRow key={l.id} letter={l} days={l.s.state === "sealed" ? l.s.days : 0} today={today} onRemove={() => remove(l)} />
          ))}
        </ul>
      </Card>
    </div>
  );
}

function SealedRow({ letter: l, days, today, onRemove }: { letter: FutureLetter; days: number; today: string; onRemove: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <li className="rounded-lg bg-a-sunken px-3 py-2.5" data-letter={l.subject}>
      <div className="flex items-start gap-2.5">
        <Lock className="mt-0.5 size-3.5 shrink-0 text-a-faint" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{l.subject}</p>
          <p className="text-[12px] text-a-muted">
            Opens {fromNow(days)} · {formatDay(l.open_on, today)}
          </p>
        </div>
        <button type="button" aria-label={`Throw away ${l.subject}`} onClick={() => setConfirm(true)} className="grid size-6 place-items-center rounded-md text-a-faint hover:bg-a-hover pointer-coarse:size-8">
          <Trash2 className="size-3.5" />
        </button>
      </div>
      {confirm && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
          <span>Throw it away unread? This can’t be undone.</span>
          <Button size="sm" variant="danger" onClick={onRemove}>
            Throw away
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
            Keep
          </Button>
        </div>
      )}
    </li>
  );
}

function Write({ today, onSealed, onError }: { today: string; onSealed: (l: FutureLetter) => void; onError: (e: unknown) => void }) {
  const options = openOptions(today);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [openOn, setOpenOn] = useState(options[2].day);
  const [busy, setBusy] = useState(false);
  const [prompt] = useState(() => LETTER_PROMPTS[Number(today.replaceAll("-", "")) % LETTER_PROMPTS.length]);
  const valid = subject.trim() && body.trim() && openOn > today;

  return (
    <Card title="Write a letter" description={prompt}>
      <form
        className="space-y-3"
        aria-label="Write a letter"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid) return;
          setBusy(true);
          try {
            onSealed(await sealLetter({ subject: subject.trim(), body: body.trim(), open_on: openOn, written_on: today }));
            setSubject("");
            setBody("");
          } catch (err) {
            onError(err);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field id="l-subject" label="Subject" hint="The only part you’ll see until it opens.">
          <Input id="l-subject" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} placeholder="For when the move is done" />
        </Field>
        <Field id="l-body" label="Letter">
          <Textarea id="l-body" rows={8} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Dear future me," className="font-serif text-[15px] leading-relaxed" />
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-[12.5px] font-medium">Open it</legend>
          <div className="flex flex-wrap items-center gap-2">
            {options.map((o) => (
              <button
                key={o.label}
                type="button"
                aria-pressed={openOn === o.day}
                onClick={() => setOpenOn(o.day)}
                className={cx("h-8 rounded-full border px-3 text-[12.5px] pointer-coarse:h-10", openOn === o.day ? "border-a-accent bg-a-accent-soft text-a-accent" : "border-a-line hover:bg-a-hover")}
              >
                {o.label}
              </button>
            ))}
            <Input type="date" aria-label="Open on" value={openOn} min={nextDay(today)} onChange={(e) => e.target.value && setOpenOn(e.target.value)} className="w-40" />
          </div>
          <p className="mt-1.5 text-[12px] text-a-muted">Opens {fromNow(daysBetween(today, openOn))}, on {formatDay(openOn, today)}.</p>
        </fieldset>
        <Button type="submit" disabled={!valid} busy={busy} icon={<Lock className="size-3.5" />}>
          Seal the letter
        </Button>
      </form>
    </Card>
  );
}

function nextDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}
