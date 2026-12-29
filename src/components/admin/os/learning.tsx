"use client";

import {
  Brain,
  Check,
  Clock,
  Eye,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dayRun } from "@/lib/os/cheer";
import { todayIso } from "@/lib/os/dates";
import {
  COLORS,
  deleteRow,
  insertRow,
  listAll,
  listRows,
  updateRow,
} from "@/lib/os/db";
import {
  dueQueue,
  GRADES,
  minutesThisWeek,
  nextLabel,
  retention,
  schedule,
  shortInterval,
  type Grade,
  type Review,
  type StudySession,
  type Subject,
  type Topic,
  type TopicStatus,
  reviewDays,
  sessionWrap,
} from "@/lib/os/learning";
import { Shell } from "../admin-shell";
import { Button, cx, Drawer, DrawerActions, DrawerHead, EmptyState, Field, focusField, IconButton, Input, PageHead, Select, Skeleton, Textarea } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { Burst } from "./cheer";
import { COLOR_CLASS, MarkdownView, OsProblem, useMarkdown } from "./shared";

type Data = {
  subjects: Subject[];
  topics: Topic[];
  reviews: Review[];
  sessions: StudySession[];
};
const STATUS_LABEL: Record<TopicStatus, string> = {
  learning: "Learning",
  paused: "Paused",
  mastered: "Mastered",
};
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

export function LearningScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [subjectId, setSubjectId] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [queue, setQueue] = useState<string[] | null>(null);
  const today = todayIso();

  useEffect(() => {
    if (screen !== "ready") return;
    Promise.all([
      listAll("subjects"),
      listAll("topics"),
      listRows("reviews"),
      listRows("study_sessions"),
    ]).then(([subjects, topics, reviews, sessions]) => {
      setData({
        subjects: subjects.sort(
          (a, b) =>
            a.sort_order - b.sort_order ||
            a.created_at.localeCompare(b.created_at),
        ),
        topics,
        reviews,
        sessions,
      });
    }, setError);
  }, [screen]);

  const due = useMemo(
    () => (data ? dueQueue(data.topics, today, subjectId || undefined) : []),
    [data, today, subjectId],
  );
  const update = useCallback(
    (f: (d: Data) => Data) => setData((d) => (d ? f(d) : d)),
    [],
  );

  if (screen !== "ready")
    return <GateNotice screen={screen} error={gateError} />;

  const subjectOf = (id: string) => data?.subjects.find((s) => s.id === id);
  const topics = (data?.topics ?? [])
    .filter((t) => !subjectId || t.subject_id === subjectId)
    .sort(
      (a, b) =>
        Number(a.status !== "learning") - Number(b.status !== "learning") ||
        a.due_on.localeCompare(b.due_on) ||
        a.title.localeCompare(b.title),
    );
  const open = data?.topics.find((t) => t.id === openId) ?? null;
  const rate = data ? retention(data.reviews) : null;
  const nextUp = data
    ? data.topics
        .filter(
          (t) =>
            t.status === "learning" &&
            t.due_on > today &&
            (!subjectId || t.subject_id === subjectId),
        )
        .sort((a, b) => a.due_on.localeCompare(b.due_on))[0]
    : undefined;

  return (
    <Shell title="Learning" crumbs={[{ label: "Grow" }]} wide>
      <div
        className="grid items-start gap-6 lg:grid-cols-[200px_minmax(0,1fr)]"
      >
        <SubjectList
          data={data}
          subjectId={subjectId}
          today={today}
          onPick={setSubjectId}
          update={update}
          onError={setError}
        />

        <div className="min-w-0 space-y-4">
          <PageHead
            className="mb-2"
            title={subjectId ? subjectOf(subjectId)?.name : "Learning"}
            lede={
              subjectId
                ? undefined
                : "Subjects and topics, reviewed just before you’d forget them."
            }
          >
            {data && (
              <p
                className="mt-6 flex flex-wrap items-baseline gap-x-5 gap-y-2 border-y border-a-line py-3 text-[12.5px] text-a-muted"
                data-testid="learning-stats"
              >
                <span>
                  <span className="a-serif text-[30px] leading-none text-a-text tabular-nums">
                    {due.length}
                  </span>{" "}
                  due today ·
                </span>
                <span>
                  <span className="a-serif text-[30px] leading-none text-a-text tabular-nums">
                    {minutesThisWeek(data.sessions, today)}
                  </span>{" "}
                  min studied this week
                </span>
                {rate !== null && (
                  <span>
                    · remembered {Math.round(rate * 100)}% of reviews in the
                    last 30 days
                  </span>
                )}
              </p>
            )}
          </PageHead>
          <OsProblem error={error} />

          {!data ? (
            <Skeleton className="h-40 rounded-xl" />
          ) : queue ? (
            <ReviewSession
              data={data}
              queue={queue}
              today={today}
              onGrade={async (t, grade) => {
                const next = schedule(t, grade, today);
                const saved = (await updateRow(
                  "topics",
                  t.id,
                  next,
                  t.updated_at,
                )) as Topic;
                const review = (await insertRow("reviews", {
                  topic_id: t.id,
                  grade,
                  interval_days: next.interval_days,
                })) as Review;
                update((d) => ({
                  ...d,
                  topics: d.topics.map((x) => (x.id === saved.id ? saved : x)),
                  reviews: [...d.reviews, review],
                }));
              }}
              onError={setError}
              onDone={() => setQueue(null)}
            />
          ) : (
            <>
              <section
                className="flex flex-wrap items-center gap-4 a-card p-5 shadow-a"
                aria-label="Review queue"
              >
                <Brain className="size-6 text-a-accent" />
                <div className="min-w-0 flex-1">
                  {due.length ? (
                    <>
                      <p className="text-[15px] font-semibold">
                        {due.length} topic{due.length === 1 ? "" : "s"} to
                        review
                      </p>
                      <p className="text-[13px] text-a-muted">
                        Recall each one before you look at your notes, then say
                        how it went.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-[15px] font-semibold">
                        Nothing to review today
                      </p>
                      <p className="text-[13px] text-a-muted">
                        {nextUp
                          ? `Next: “${nextUp.title}”, ${nextLabel(nextUp, today).toLowerCase()}.`
                          : "Add a topic below and it’s due right away."}
                      </p>
                    </>
                  )}
                </div>
                {due.length > 0 && (
                  <Button
                    onClick={() => {
                      setOpenId(null);
                      setQueue(due.map((t) => t.id));
                    }}
                  >
                    Start review
                  </Button>
                )}
              </section>

              <AddTopic
                subjects={data.subjects}
                subjectId={subjectId}
                onAdd={async (row) => {
                  try {
                    const created = (await insertRow("topics", row)) as Topic;
                    update((d) => ({ ...d, topics: [...d.topics, created] }));
                    return true;
                  } catch (e) {
                    setError(e);
                    return false;
                  }
                }}
              />

              {topics.length === 0 ? (
                <EmptyState
                  icon={<Brain className="size-5" />}
                  title={
                    data.subjects.length
                      ? "No topics yet"
                      : "Start with a subject"
                  }
                  action={
                    <Button size="sm" variant="secondary" onClick={() => focusField(data.subjects.length ? "#new-topic" : "#new-subject")}>
                      {data.subjects.length ? "Add a topic" : "Add a subject"}
                    </Button>
                  }
                >
                  {data.subjects.length
                    ? "A topic is something you want to remember: a grammar rule, an algorithm, a formula."
                    : "A language, a course, an exam: whatever the topics belong to."}
                </EmptyState>
              ) : (
                <ul className="divide-y divide-a-line overflow-hidden a-card shadow-a">
                  {topics.map((t) => {
                    const subject = subjectOf(t.subject_id);
                    const minutes = data.sessions
                      .filter((s) => s.topic_id === t.id)
                      .reduce((n, s) => n + s.minutes, 0);
                    const isDue = t.status === "learning" && t.due_on <= today;
                    return (
                      <li key={t.id} data-topic={t.title}>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenId(t.id === openId ? null : t.id)
                          }
                          aria-expanded={t.id === openId}
                          className={cx(
                            "flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-a-hover",
                            t.id === openId && "bg-a-sunken",
                          )}
                        >
                          {!subjectId && subject && (
                            <span
                              className={cx(
                                "size-2 shrink-0 rounded-full",
                                COLOR_CLASS[subject.color],
                              )}
                              title={subject.name}
                            />
                          )}
                          <span className="min-w-0 flex-1">
                            <span
                              className={cx(
                                "block truncate text-[14px] font-medium",
                                t.status !== "learning" && "text-a-muted",
                              )}
                            >
                              {t.title}
                            </span>
                            <span className="text-[12px] text-a-muted">
                              {t.reps > 0 ? `${t.reps} in a row` : "New"}
                              {t.lapses > 0 && ` · forgotten ${t.lapses}×`}
                              {minutes > 0 && ` · ${minutes} min studied`}
                            </span>
                          </span>
                          {t.confidence && (
                            <span
                              className="flex gap-0.5"
                              aria-label={`Confidence ${t.confidence} of 5`}
                            >
                              {Array.from({ length: 5 }, (_, i) => (
                                <span
                                  key={i}
                                  className={cx(
                                    "size-1.5 rounded-full",
                                    i < t.confidence!
                                      ? "bg-a-accent"
                                      : "bg-a-line-strong",
                                  )}
                                />
                              ))}
                            </span>
                          )}
                          <span
                            className={cx(
                              "w-32 text-right text-[12.5px] tabular-nums",
                              isDue
                                ? "font-medium text-a-accent"
                                : "text-a-muted",
                            )}
                            data-next
                          >
                            {nextLabel(t, today)}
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

        {open && !queue && data && (
          <TopicPanel
            key={open.id + open.updated_at}
            topic={open}
            data={data}
            today={today}
            update={update}
            onClose={() => setOpenId(null)}
            onError={setError}
            onReview={() => setQueue([open.id])}
          />
        )}
      </div>
    </Shell>
  );
}

function SubjectList({
  data,
  subjectId,
  today,
  onPick,
  update,
  onError,
}: {
  data: Data | null;
  subjectId: string;
  today: string;
  onPick: (id: string) => void;
  update: (f: (d: Data) => Data) => void;
  onError: (e: unknown) => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const item = (
    id: string,
    label: React.ReactNode,
    count: number,
    color?: string,
  ) => (
    <button
      type="button"
      onClick={() => onPick(id)}
      aria-current={subjectId === id ? "true" : undefined}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-a-hover aria-[current=true]:bg-a-hover aria-[current=true]:font-medium"
    >
      {color && (
        <span
          className={cx("size-2 shrink-0 rounded-full", COLOR_CLASS[color])}
        />
      )}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count > 0 && (
        <span className="rounded-full bg-a-accent px-1.5 text-[10.5px] font-semibold text-a-on-accent tabular-nums">
          {count}
        </span>
      )}
    </button>
  );
  return (
    <aside aria-label="Subjects" className="space-y-1">
      {!data ? (
        <Skeleton className="h-24" />
      ) : (
        <>
          {item("", "All subjects", dueQueue(data.topics, today).length)}
          <p className="px-2 pt-3 pb-1 text-[11px] font-semibold tracking-wide text-a-faint uppercase">
            Subjects
          </p>
          {data.subjects.map((s) => (
            <div key={s.id} className="group relative" data-subject={s.name}>
              {item(
                s.id,
                s.name,
                dueQueue(data.topics, today, s.id).length,
                s.color,
              )}
              {subjectId === s.id &&
                (confirm === s.id ? (
                  <button
                    type="button"
                    className="mt-0.5 ml-6 text-[11.5px] font-medium text-a-bad"
                    onClick={async () => {
                      try {
                        await deleteRow("subjects", s.id);
                        const gone = new Set(
                          data.topics
                            .filter((t) => t.subject_id === s.id)
                            .map((t) => t.id),
                        );
                        update((d) => ({
                          ...d,
                          subjects: d.subjects.filter((x) => x.id !== s.id),
                          topics: d.topics.filter((t) => !gone.has(t.id)),
                          reviews: d.reviews.filter(
                            (r) => !gone.has(r.topic_id),
                          ),
                          sessions: d.sessions.filter(
                            (x) => !gone.has(x.topic_id),
                          ),
                        }));
                        onPick("");
                        toast({
                          tone: "ok",
                          title: `“${s.name}” deleted, with ${gone.size} topic${gone.size === 1 ? "" : "s"}`,
                        });
                      } catch (e) {
                        onError(e);
                      }
                    }}
                  >
                    Delete with its{" "}
                    {data.topics.filter((t) => t.subject_id === s.id).length}{" "}
                    topics
                  </button>
                ) : (
                  <button
                    type="button"
                    className="mt-0.5 ml-6 text-[11.5px] text-a-faint hover:text-a-bad"
                    onClick={() => setConfirm(s.id)}
                  >
                    Delete subject…
                  </button>
                ))}
            </div>
          ))}
          <form
            className="flex gap-1 pt-1"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!name.trim()) return;
              try {
                const created = (await insertRow("subjects", {
                  name: name.trim(),
                  color: COLORS[(data.subjects.length * 2 + 6) % COLORS.length],
                  sort_order: data.subjects.length,
                })) as Subject;
                update((d) => ({ ...d, subjects: [...d.subjects, created] }));
                setName("");
                onPick(created.id);
              } catch (err) {
                onError(err);
              }
            }}
          >
            <Input
              id="new-subject"
              aria-label="New subject"
              placeholder="New subject"
              className="h-7 text-[12.5px]"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
            />
            <IconButton
              label="Add subject"
              type="submit"
              disabled={!name.trim()} reason="Type a subject name first"
            >
              <Plus className="size-4" />
            </IconButton>
          </form>
        </>
      )}
    </aside>
  );
}

function AddTopic({
  subjects,
  subjectId,
  onAdd,
}: {
  subjects: Subject[];
  subjectId: string;
  onAdd: (row: Partial<Topic>) => Promise<boolean>;
}) {
  const [title, setTitle] = useState("");
  const [pick, setPick] = useState(subjectId || subjects[0]?.id || "");
  const target = subjectId || pick || subjects[0]?.id || "";
  if (!subjects.length) return null;
  return (
    <form
      aria-label="Add a topic"
      className="flex flex-wrap gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const t = title.trim();
        if (!t || !target) return;
        setTitle("");
        if (!(await onAdd({ title: t, subject_id: target }))) setTitle(t);
      }}
    >
      <Input
        id="new-topic"
        aria-label="New topic"
        placeholder="A topic to learn, e.g. “Past subjunctive”"
        className="min-w-48 flex-1"
        value={title}
        maxLength={200}
        onChange={(e) => setTitle(e.target.value)}
      />
      {!subjectId && (
        <Select
          id="new-topic-subject"
          aria-label="Subject"
          className="w-auto"
          value={target}
          onChange={(e) => setPick(e.target.value)}
        >
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      )}
      <Button
        type="submit"
        variant="secondary"
        icon={<Plus className="size-3.5" />}
        disabled={!title.trim()} reason="Type a topic first"
      >
        Add topic
      </Button>
    </form>
  );
}

function ReviewSession({
  data,
  queue,
  today,
  onGrade,
  onError,
  onDone,
}: {
  data: Data;
  queue: string[];
  today: string;
  onGrade: (t: Topic, g: Grade) => Promise<void>;
  onError: (e: unknown) => void;
  onDone: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [grades, setGrades] = useState<Grade[]>([]);
  const topic = data.topics.find((t) => t.id === queue[index]);
  const html = useMarkdown(
    topic?.notes_md ?? "",
    shown && Boolean(topic?.notes_md),
  );
  const finished = index >= queue.length || !topic;

  const grade = useCallback(
    async (g: Grade) => {
      if (!topic || busy) return;
      setBusy(true);
      try {
        await onGrade(topic, g);
        setGrades((x) => [...x, g]);
        setIndex((i) => i + 1);
        setShown(false);
      } catch (e) {
        onError(e);
      }
      setBusy(false);
    },
    [topic, busy, onGrade, onError],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey || finished)
        return;
      if (!shown && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setShown(true);
      } else if (shown && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        grade((Number(e.key) - 1) as Grade);
      } else if (e.key === "Escape") onDone();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, grade, finished, onDone]);

  if (finished) {
    // `data` already holds this session's reviews and new due dates.
    const w = sessionWrap(grades, dueQueue(data.topics, today).length, dayRun(reviewDays(data.reviews), today));
    return (
      <section
        className="a-pop a-card p-8 text-center shadow-a"
        data-testid="review-done"
        data-clear={w.clear || undefined}
      >
        <span className="relative mx-auto mb-2 flex size-10 items-center justify-center rounded-full bg-a-ok/15 text-a-ok">
          <Check className="a-tick size-6" />
          {grades.length > 0 && <Burst className="text-a-ok" dots={8} />}
        </span>
        <p className="text-[16px] font-semibold">{w.title}</p>
        {w.lines.map((l) => (
          <p key={l} className="mt-1 text-[13px] text-a-muted">
            {l}
          </p>
        ))}
        <Button className="mt-4" onClick={onDone}>
          Done
        </Button>
      </section>
    );
  }

  const subject = data.subjects.find((s) => s.id === topic.subject_id);
  return (
    <section
      aria-label="Review"
      className="a-card shadow-a"
      data-testid="review"
    >
      <div className="flex items-center justify-between border-b border-a-line px-5 py-2.5 text-[12.5px] text-a-muted">
        <span className="tabular-nums">
          {index + 1} of {queue.length}
        </span>
        <span className="flex items-center gap-1.5">
          {subject && (
            <span
              className={cx("size-2 rounded-full", COLOR_CLASS[subject.color])}
            />
          )}
          {subject?.name}
        </span>
        <IconButton label="Stop reviewing" onClick={onDone}>
          <X className="size-4" />
        </IconButton>
      </div>
      <div className="px-6 py-10 text-center">
        <h2
          className="text-[24px] font-semibold tracking-[-0.02em]"
          data-testid="review-title"
        >
          {topic.title}
        </h2>
        {!shown && (
          <p className="mt-2 text-[13px] text-a-muted">
            Say or write down what you remember, then check.
          </p>
        )}
      </div>
      {shown ? (
        <>
          <div className="border-t border-a-line px-6 py-4">
            {topic.notes_md ? (
              <MarkdownView html={html} empty="" />
            ) : (
              <p className="text-center text-[13px] text-a-muted">
                No notes for this topic yet. Add some after the review.
              </p>
            )}
          </div>
          <div
            className="grid grid-cols-4 gap-2 border-t border-a-line p-4"
            role="group"
            aria-label="How did it go?"
          >
            {GRADES.map((g) => (
              <Button
                key={g.grade}
                variant={
                  g.grade === 0
                    ? "danger"
                    : g.grade === 2
                      ? "primary"
                      : "secondary"
                }
                disabled={busy}
                onClick={() => grade(g.grade)}
                aria-label={`${g.label}, next in ${shortInterval(schedule(topic, g.grade, today).interval_days)}`}
              >
                <span className="flex flex-col items-center leading-tight">
                  <span>{g.label}</span>
                  <span className="text-[11px] opacity-70">
                    {shortInterval(
                      schedule(topic, g.grade, today).interval_days,
                    )}
                    <span className="pointer-coarse:hidden"> · {g.key}</span>
                  </span>
                </span>
              </Button>
            ))}
          </div>
        </>
      ) : (
        <div className="border-t border-a-line p-4 text-center">
          <Button
            icon={<Eye className="size-3.5" />}
            onClick={() => setShown(true)}
          >
            Check my notes{" "}
            <span className="ml-1 text-[11px] opacity-70 pointer-coarse:hidden">
              Space
            </span>
          </Button>
        </div>
      )}
    </section>
  );
}

function TopicPanel({
  topic,
  data,
  today,
  update,
  onClose,
  onError,
  onReview,
}: {
  topic: Topic;
  data: Data;
  today: string;
  update: (f: (d: Data) => Data) => void;
  onClose: () => void;
  onError: (e: unknown) => void;
  onReview: () => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState(topic.title);
  const [notes, setNotes] = useState(topic.notes_md);
  const [status, setStatus] = useState<TopicStatus>(topic.status);
  const [confidence, setConfidence] = useState<number | null>(topic.confidence);
  const [busy, setBusy] = useState(false);
  const [minutes, setMinutes] = useState("");
  const [sessionNote, setSessionNote] = useState("");
  const [confirm, setConfirm] = useState(false);
  const sessions = data.sessions
    .filter((s) => s.topic_id === topic.id)
    .sort(
      (a, b) =>
        b.studied_on.localeCompare(a.studied_on) ||
        b.created_at.localeCompare(a.created_at),
    );
  const reviews = data.reviews
    .filter((r) => r.topic_id === topic.id)
    .sort((a, b) => b.reviewed_at.localeCompare(a.reviewed_at));

  const save = async (patch: Partial<Topic>, message?: string) => {
    setBusy(true);
    try {
      const saved = (await updateRow(
        "topics",
        topic.id,
        patch,
        topic.updated_at,
      )) as Topic;
      update((d) => ({
        ...d,
        topics: d.topics.map((t) => (t.id === saved.id ? saved : t)),
      }));
      if (message) toast({ tone: "ok", title: message });
    } catch (e) {
      onError(e);
    }
    setBusy(false);
  };

  const dirty = !busy && (title.trim() !== topic.title || notes !== topic.notes_md || status !== topic.status || confidence !== topic.confidence);

  return (
    <Drawer label={`${topic.title} details`} onClose={onClose} dirty={dirty}>
      <DrawerHead title={topic.title} closeLabel="Close details" onClose={onClose} />
      <form
        className="space-y-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim())
            save(
              { title: title.trim(), notes_md: notes, status, confidence },
              "Saved",
            );
        }}
      >
        <Field id="topic-title" label="Topic">
          <Input
            id="topic-title"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field
          id="topic-notes"
          label="Notes"
          hint="What you want to remember. Shown after you try to recall it."
        >
          <Textarea
            id="topic-notes"
            rows={6}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="topic-status" label="Status">
            <Select
              id="topic-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as TopicStatus)}
            >
              {(Object.keys(STATUS_LABEL) as TopicStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="space-y-1.5">
            <p className="text-[12.5px] font-medium">How confident?</p>
            <div
              role="radiogroup"
              aria-label="Confidence"
              className="flex gap-1"
            >
              {[1, 2, 3, 4, 5].map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={confidence === c}
                  onClick={() => setConfidence(confidence === c ? null : c)}
                  className="size-7 rounded-md border border-a-line text-[12px] tabular-nums aria-checked:border-transparent aria-checked:bg-a-text aria-checked:text-a-bg"
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="text-[12px] text-a-muted">
          {nextLabel(topic, today)} · every {topic.interval_days || 0} day
          {topic.interval_days === 1 ? "" : "s"} · ease{" "}
          {Number(topic.ease).toFixed(2)}
        </p>
        <DrawerActions dirty={dirty}>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          {topic.status === "learning" && (
            <Button type="button" variant="secondary" onClick={onReview}>
              Review now
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            icon={<RotateCcw className="size-3.5" />}
            onClick={() =>
              save(
                { due_on: today, interval_days: 0, ease: 2.5, reps: 0 },
                "Schedule reset: due today",
              )
            }
          >
            Reset schedule
          </Button>
        </DrawerActions>
      </form>

      <section
        aria-label="Study time"
        className="space-y-2 border-t border-a-line p-4"
      >
        <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
          <Clock className="size-3.5" /> Study time
        </h3>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const m = Math.round(Number(minutes));
            if (!(m >= 1 && m <= 1440)) return;
            try {
              const created = (await insertRow("study_sessions", {
                topic_id: topic.id,
                minutes: m,
                note: sessionNote.trim(),
                studied_on: today,
              })) as StudySession;
              update((d) => ({ ...d, sessions: [...d.sessions, created] }));
              setMinutes("");
              setSessionNote("");
            } catch (err) {
              onError(err);
            }
          }}
        >
          <Input
            id="study-minutes"
            aria-label="Minutes"
            type="number"
            min={1}
            max={1440}
            placeholder="min"
            className="w-20"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
          <Input
            id="study-note"
            aria-label="What you did"
            placeholder="What you did (optional)"
            className="min-w-0 flex-1"
            value={sessionNote}
            maxLength={2000}
            onChange={(e) => setSessionNote(e.target.value)}
          />
          <Button
            type="submit"
            variant="secondary"
            disabled={!(Number(minutes) >= 1)} reason="Enter the minutes you studied first"
          >
            Log
          </Button>
        </form>
        {sessions.length > 0 && (
          <ul className="space-y-1 text-[12.5px]">
            {sessions.slice(0, 6).map((s) => (
              <li key={s.id} className="flex gap-2" data-study>
                <span className="w-20 shrink-0 text-a-muted tabular-nums">
                  {new Date(`${s.studied_on}T00:00`).toLocaleDateString(
                    "en-GB",
                    { day: "numeric", month: "short" },
                  )}
                </span>
                <span className="w-14 shrink-0 tabular-nums">
                  {s.minutes} min
                </span>
                <span className="truncate text-a-muted">{s.note}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {reviews.length > 0 && (
        <section
          aria-label="Review history"
          className="border-t border-a-line p-4"
        >
          <h3 className="mb-2 text-[13.5px] font-semibold">Recent reviews</h3>
          <ol className="flex flex-wrap gap-1">
            {reviews.slice(0, 20).map((r) => (
              <li
                key={r.id}
                title={`${new Date(r.reviewed_at).toLocaleDateString("en-GB")}: ${GRADES[r.grade].label}`}
                className={cx(
                  "rounded px-1.5 py-0.5 text-[11px]",
                  r.grade === 0
                    ? "bg-a-bad-soft text-a-bad"
                    : r.grade === 1
                      ? "bg-a-warn-soft text-a-warn"
                      : "bg-a-ok-soft text-a-ok",
                )}
              >
                {GRADES[r.grade].label}
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="border-t border-a-line px-4 py-3">
        {confirm ? (
          <div className="flex gap-2">
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                try {
                  await deleteRow("topics", topic.id);
                  update((d) => ({
                    ...d,
                    topics: d.topics.filter((t) => t.id !== topic.id),
                    reviews: d.reviews.filter((r) => r.topic_id !== topic.id),
                    sessions: d.sessions.filter((s) => s.topic_id !== topic.id),
                  }));
                  onClose();
                } catch (e) {
                  onError(e);
                }
              }}
            >
              Delete topic and its history
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
              Keep
            </Button>
          </div>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            icon={<Trash2 className="size-3.5" />}
            onClick={() => setConfirm(true)}
          >
            Delete…
          </Button>
        )}
      </div>
    </Drawer>
  );
}
