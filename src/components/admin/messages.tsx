"use client";

import { Archive, ArrowLeft, Inbox, Mail, OctagonAlert, Reply, Trash2, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { deleteMessage, listMessages, setMessageStatus, type Message, type MessageStatus } from "@/lib/admin/content";
import { explainDbError } from "@/lib/admin/content-forms";
import { timeAgo } from "@/lib/admin/time";
import { PageTitle, refreshUnread, Shell } from "./admin-shell";
import { Badge, Button, buttonClass, cx, EmptyState, Notice, Skeleton } from "./admin-ui";
import { GateNotice } from "./screens";
import { useToast } from "./toast";
import { useAdminGate } from "./use-admin-gate";

const REASON: Record<string, string> = { job: "Role", freelance: "Project", collab: "Collaboration", speaking: "Speaking", other: "Hello" };
const FOLDERS: { key: string; label: string; match: (m: Message) => boolean }[] = [
  { key: "inbox", label: "Inbox", match: (m) => m.status === "new" || m.status === "read" },
  { key: "replied", label: "Replied", match: (m) => m.status === "replied" },
  { key: "archived", label: "Archived", match: (m) => m.status === "archived" },
  { key: "spam", label: "Spam", match: (m) => m.status === "spam" },
];

const fullDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const noSubscribe = () => () => {};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "?";

/** One message in a list: who, why, when and the start of it. Used here and on Site overview. */
export function MessageRow({ m }: { m: Message }) {
  const unread = m.status === "new";
  return (
    <span className="flex gap-3">
      <span aria-hidden className="relative mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-a-sunken text-[11.5px] font-semibold text-a-muted">
        {initials(m.name)}
        {unread && <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-a-panel bg-a-accent" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cx("min-w-0 flex-1 truncate text-[13.5px]", unread ? "font-semibold" : "font-medium")}>
            {m.name}
            {unread && <span className="sr-only">, unread</span>}
          </span>
          <span className="shrink-0 text-[11.5px] text-a-faint tabular-nums">{timeAgo(m.created_at)}</span>
        </span>
        <span className="mt-1 flex min-w-0 items-start gap-2">
          <span className="shrink-0 rounded-md bg-a-sunken px-1.5 py-px text-[11px] font-medium text-a-muted">{REASON[m.reason] ?? m.reason}</span>
          <span className="line-clamp-2 min-w-0 text-[12.5px] leading-snug text-a-muted [overflow-wrap:anywhere]">{m.body}</span>
        </span>
      </span>
    </span>
  );
}

export function MessagesScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const { toast } = useToast();
  const deepLink = useSyncExternalStore(noSubscribe, () => new URLSearchParams(location.search).get("id"), () => null);
  const [items, setItems] = useState<Message[] | null>(null);
  const [folder, setFolder] = useState("inbox");
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    if (screen !== "ready") return;
    listMessages().then((list) => {
      setItems(list);
      if (deepLink && list.some((m) => m.id === deepLink)) select(list.find((m) => m.id === deepLink)!);
    }, (e) => setError(explainDbError(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per session state
  }, [screen]);

  const current = FOLDERS.find((f) => f.key === folder)!;
  const shown = useMemo(() => (items ?? []).filter(current.match), [items, current]);
  const open = items?.find((m) => m.id === openId) ?? null;
  const unread = (items ?? []).filter((m) => m.status === "new").length;

  async function update(m: Message, status: MessageStatus, note?: string) {
    setError(null);
    const before = items;
    setItems((xs) => xs?.map((x) => (x.id === m.id ? { ...x, status } : x)) ?? null); // optimistic
    try {
      await setMessageStatus(m.id, status);
      refreshUnread().catch(() => {});
      if (note) toast({ tone: "ok", title: note });
    } catch (e) {
      setItems(before);
      setError(explainDbError(e as { code?: string; message?: string }));
    }
  }

  function select(m: Message) {
    setOpenId(m.id);
    setConfirm(false);
    if (m.status === "new") update(m, "read");
  }

  // j / k to move through the list, like most mail apps.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
      if (e.key !== "j" && e.key !== "k") return;
      const i = shown.findIndex((m) => m.id === openId);
      const next = shown[e.key === "j" ? Math.min(i + 1, shown.length - 1) : Math.max(i - 1, 0)];
      if (next) select(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  return (
    <Shell title="Messages" wide>
      <PageTitle description="From your site’s contact form. Only you can read these.">Messages</PageTitle>
      <Notice tone="bad">{error}</Notice>

      <div className="grid min-h-[60vh] overflow-hidden a-card shadow-a md:grid-cols-[360px_1fr]">
        {/* List */}
        <div className={cx("flex min-w-0 flex-col border-a-line md:border-r", open && "hidden md:flex")}>
          <div role="group" aria-label="Folders" className="flex gap-0.5 border-b border-a-line p-2 text-[12.5px]">
            {FOLDERS.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={folder === f.key}
                onClick={() => {
                  setFolder(f.key);
                  setOpenId(null);
                }}
                className="flex h-7 items-center gap-1.5 rounded-md px-2.5 text-a-muted hover:bg-a-hover hover:text-a-text aria-pressed:bg-a-hover aria-pressed:font-medium aria-pressed:text-a-text"
              >
                {f.label}
                {f.key === "inbox" && unread > 0 && <span className="rounded-full bg-a-accent px-1.5 text-[11px] font-semibold text-a-on-accent tabular-nums">{unread}</span>}
              </button>
            ))}
          </div>
          {!items && !error && (
            <div className="space-y-3 p-3">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          )}
          {items && shown.length === 0 && (
            <EmptyState icon={<Inbox className="size-5" />} title={folder === "inbox" ? "Inbox zero" : "Nothing here"}>
              {folder === "inbox" ? "New messages from your contact form appear here." : undefined}
            </EmptyState>
          )}
          <ul className="flex-1 divide-y divide-a-line overflow-y-auto">
            {shown.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  data-message={m.id}
                  aria-current={m.id === openId ? "true" : undefined}
                  onClick={() => select(m)}
                  className="block w-full px-4 py-3 text-left transition-colors hover:bg-a-hover aria-[current=true]:bg-a-accent-soft/60"
                >
                  <MessageRow m={m} />
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Reading pane */}
        <div className={cx("min-w-0 flex-col", open ? "flex" : "hidden md:flex")}>
          {!open ? (
            <div className="flex flex-1 flex-col justify-center px-8 py-10 md:px-12">
              {shown.length === 0 ? (
                <EmptyState icon={<Mail className="size-5" />} title={folder === "inbox" ? "Nothing to read" : "Nothing in this folder"}>
                  Messages from your contact form land in the inbox.
                </EmptyState>
              ) : (
                <div className="max-w-md">
                  <Mail className="size-5 text-a-faint" aria-hidden />
                  <h2 className="a-h2 mt-3">
                    {folder === "inbox" ? (unread ? `${unread} unread` : "All read") : `${shown.length} in ${current.label}`}
                  </h2>
                  <p className="mt-1.5 text-[13.5px] text-a-muted">
                    Newest from {shown[0].name}, {timeAgo(shown[0].created_at)}.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <Button onClick={() => select(shown[0])}>Read it</Button>
                    <span className="text-[12.5px] text-a-faint pointer-coarse:hidden">j and k move through the list</span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <article className="flex flex-1 flex-col">
              <header className="flex flex-wrap items-center gap-2 border-b border-a-line px-4 py-2">
                <button type="button" onClick={() => setOpenId(null)} className={cx(buttonClass("ghost", "sm"), "md:hidden")}>
                  <ArrowLeft className="size-3.5" /> Back
                </button>
                <a href={`mailto:${open.email}?subject=${encodeURIComponent("Re: your message")}`} onClick={() => update(open, "replied")} className={buttonClass("primary", "sm")}>
                  <Reply className="size-3.5" /> Reply by email
                </a>
                {open.status !== "archived" ? (
                  <Button variant="secondary" size="sm" icon={<Archive className="size-3.5" />} onClick={() => update(open, "archived", "Archived")}>
                    Archive
                  </Button>
                ) : (
                  <Button variant="secondary" size="sm" icon={<Undo2 className="size-3.5" />} onClick={() => update(open, "read", "Moved to inbox")}>
                    Move to inbox
                  </Button>
                )}
                {open.status !== "spam" ? (
                  <Button variant="ghost" size="sm" icon={<OctagonAlert className="size-3.5" />} onClick={() => update(open, "spam", "Marked as spam")}>
                    Spam
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" icon={<Undo2 className="size-3.5" />} onClick={() => update(open, "read", "Moved to inbox")}>
                    Not spam
                  </Button>
                )}
                <div className="ml-auto">
                  {confirm ? (
                    <span className="flex items-center gap-2 text-[12.5px] text-a-bad">
                      Delete forever?
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={async () => {
                          try {
                            await deleteMessage(open.id);
                            setItems((xs) => xs?.filter((x) => x.id !== open.id) ?? null);
                            setOpenId(null);
                            toast({ tone: "ok", title: "Message deleted" });
                            refreshUnread().catch(() => {});
                          } catch (e) {
                            setError(explainDbError(e as { code?: string; message?: string }));
                          }
                        }}
                      >
                        Yes, delete forever
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
                        Cancel
                      </Button>
                    </span>
                  ) : (
                    <Button variant="ghost" size="sm" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm(true)}>
                      Delete…
                    </Button>
                  )}
                </div>
              </header>
              <div className="flex-1 overflow-y-auto px-6 py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="a-h2">{open.name}</h2>
                    <a href={`mailto:${open.email}`} className="text-[13px] text-a-muted hover:text-a-text">
                      {open.email}
                    </a>
                  </div>
                  <div className="text-right">
                    <Badge tone="accent">{REASON[open.reason] ?? open.reason}</Badge>
                    <p className="mt-1 text-[12px] text-a-faint">{fullDate(open.created_at)}</p>
                  </div>
                </div>
                <p className="mt-6 max-w-[65ch] text-[14px] leading-relaxed whitespace-pre-wrap">{open.body}</p>
              </div>
            </article>
          )}
        </div>
      </div>
    </Shell>
  );
}
