"use client";

import { Flame, Plus, Shuffle, Trash2, Trophy } from "lucide-react";
import { useState } from "react";
import { deleteRow, insertRow } from "@/lib/os/db";
import { dayKey } from "@/lib/os/mind";
import { dayRun, streakCheer } from "@/lib/os/cheer";
import { goodStreak, pick, type GoodKind, type GoodThing } from "@/lib/os/self";
import { Button, Card, Input, Skeleton } from "../../admin-ui";
import { OsProblem } from "../shared";
import { fmtWhen, MindPage, useRows } from "./shared";
import { useCheer } from "../cheer";

export function GoodScreen() {
  return (
    <MindPage title="Good things" description="Minds hold on to the bad and let the good slip away. Catch the good on purpose: three small things each evening, your wins, and the kind things people say to you.">
      {() => <Good />}
    </MindPage>
  );
}

function AddLine({ id, label, placeholder, withSource, onAdd }: { id: string; label: string; placeholder: string; withSource?: boolean; onAdd: (text: string, source: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  return (
    <form
      className="flex flex-wrap gap-2"
      aria-label={label}
      onSubmit={async (e) => {
        e.preventDefault();
        const t = text.trim();
        if (!t) return;
        setText("");
        if (!(await onAdd(t, source.trim()))) setText(t);
        else setSource("");
      }}
    >
      <Input id={id} aria-label={label} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="min-w-56 flex-1" />
      {withSource && <Input id={`${id}-from`} aria-label="Who said it" value={source} maxLength={120} onChange={(e) => setSource(e.target.value)} placeholder="Who said it" className="w-40" />}
      <Button type="submit" variant="secondary" disabled={!text.trim()} reason="Write the good thing first" icon={<Plus className="size-3.5" />}>
        Add
      </Button>
    </form>
  );
}

function Good() {
  const [rows, setRows, loadError] = useRows("good_things", true);
  const [error, setError] = useState<unknown>(null);
  const [today] = useState(() => dayKey(new Date()));
  const [shuffle, setShuffle] = useState<number | null>(null);
  const cheer = useCheer();
  const all = rows ?? [];
  const tonight = all.filter((g) => g.kind === "good" && g.day === today).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const earlier = all.filter((g) => g.kind === "good" && g.day !== today).slice(0, 12);
  const wins = all.filter((g) => g.kind === "win");
  const words = all.filter((g) => g.kind === "kind_words");
  const streak = goodStreak(all, today);
  const evidence = shuffle === null ? [] : pick([...wins, ...words], `${today}-${shuffle}`, 4);

  const add = (kind: GoodKind) => async (text: string, source: string) => {
    try {
      const row = (await insertRow("good_things", { kind, text, source, day: today })) as GoodThing;
      if (kind === "good") {
        const days = all.filter((g) => g.kind === "good").map((g) => g.day);
        cheer(streakCheer("good things", dayRun(days, today), dayRun([...days, today], today)));
      }
      setRows((xs) => [row, ...(xs ?? [])]);
      return true;
    } catch (e) {
      setError(e);
      return false;
    }
  };
  const remove = async (g: GoodThing) => {
    setRows((xs) => xs?.filter((x) => x.id !== g.id) ?? null);
    try {
      await deleteRow("good_things", g.id);
    } catch (e) {
      setRows((xs) => [g, ...(xs ?? [])]);
      setError(e);
    }
  };

  if (rows === null) return <Skeleton className="h-60" />;

  return (
    <div className="space-y-4">
      <OsProblem error={error ?? loadError} />

      <Card title="Three good things today" description={streak > 1 ? undefined : "Small counts: a good coffee, a kind message, the light at 4 pm."} actions={streak > 1 && <span className="flex items-center gap-1 text-[12.5px] text-a-muted" data-testid="good-streak"><Flame className="size-3.5 text-amber-500" aria-hidden /> {streak} days in a row</span>}>
        <ol className="mb-3 space-y-1.5" data-testid="tonight">
          {tonight.map((g, i) => (
            <li key={g.id} className="flex items-center gap-3 text-[13.5px]">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-a-ok-soft text-[11.5px] font-semibold text-a-ok">{i + 1}</span>
              <span className="min-w-0 flex-1">{g.text}</span>
              <IconDelete onClick={() => remove(g)} />
            </li>
          ))}
        </ol>
        {tonight.length < 3 ? (
          <AddLine id="g-good" label="A good thing" placeholder={["What went well today?", "Something that made you smile?", "One more, however small?"][tonight.length]} onAdd={add("good")} />
        ) : (
          <div className="space-y-2">
            <p className="text-[13px] text-a-ok" data-testid="three-done">
              Three good things. Notice how it feels to remember them.
            </p>
            <AddLine id="g-good" label="A good thing" placeholder="Another one?" onAdd={add("good")} />
          </div>
        )}
        {earlier.length > 0 && (
          <details className="mt-3 text-[12.5px]">
            <summary className="cursor-pointer text-a-muted">Earlier days</summary>
            <ul className="mt-2 space-y-1">
              {earlier.map((g) => (
                <li key={g.id} className="flex gap-2">
                  <span className="w-24 shrink-0 text-a-faint">{fmtWhen(`${g.day}T12:00`)}</span>
                  <span>{g.text}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Wins" description="Big or small: done, faced, finished, tried.">
          <AddLine id="g-win" label="A win" placeholder="Finally made that phone call" onAdd={add("win")} />
          <ul className="mt-3 space-y-1.5" data-testid="wins">
            {wins.map((g) => (
              <li key={g.id} className="flex items-start gap-2 text-[13px]">
                <Trophy className="mt-0.5 size-3.5 shrink-0 text-amber-500" aria-hidden />
                <span className="min-w-0 flex-1">
                  {g.text} <span className="text-[12px] text-a-faint">· {fmtWhen(`${g.day}T12:00`)}</span>
                </span>
                <IconDelete onClick={() => remove(g)} />
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Kind words from others" description="Things people said that you want to remember. Your evidence for the days you doubt yourself.">
          <AddLine id="g-words" label="Kind words" placeholder="“You made that so much easier”" withSource onAdd={add("kind_words")} />
          <ul className="mt-3 space-y-2" data-testid="kind-words">
            {words.map((g) => (
              <li key={g.id} className="flex items-start gap-2 text-[13px]">
                <blockquote className="min-w-0 flex-1 border-l-2 border-a-accent/40 pl-2.5">
                  {g.text}
                  {g.source && <footer className="text-[12px] text-a-muted">— {g.source}</footer>}
                </blockquote>
                <IconDelete onClick={() => remove(g)} />
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {wins.length + words.length > 0 && (
        <Card title="On a low day" description="Pull a few things out of your evidence file.">
          <Button variant="secondary" icon={<Shuffle className="size-3.5" />} onClick={() => setShuffle((n) => (n ?? 0) + 1)}>
            {shuffle === null ? "Show me" : "Show me others"}
          </Button>
          {evidence.length > 0 && (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="evidence">
              {evidence.map((g) => (
                <li key={g.id} className="a-pop rounded-lg bg-a-sunken px-3 py-2.5 text-[13.5px]">
                  {g.text}
                  {g.source && <span className="block text-[12px] text-a-muted">— {g.source}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

function IconDelete({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" aria-label="Delete" onClick={onClick} className="grid size-7 shrink-0 place-items-center rounded-md text-a-faint hover:bg-a-hover hover:text-a-text pointer-coarse:size-9">
      <Trash2 className="size-3.5" />
    </button>
  );
}
