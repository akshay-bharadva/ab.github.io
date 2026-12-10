"use client";

import { useEffect, useState } from "react";
import { deleteMessage, listMessages, setMessageStatus, type Message, type MessageStatus } from "@/lib/admin/content";
import { explainDbError } from "@/lib/admin/content-forms";
import { Shell } from "./admin-shell";
import { Button, ErrorText, Loading } from "./admin-ui";
import { GateNotice } from "./screens";
import { useAdminGate } from "./use-admin-gate";

const REASON: Record<string, string> = { job: "Role", freelance: "Project", collab: "Collaboration", speaking: "Speaking", other: "Hello" };
const VIEWS: { key: string; label: string; match: (m: Message) => boolean }[] = [
  { key: "inbox", label: "Inbox", match: (m) => m.status === "new" || m.status === "read" },
  { key: "replied", label: "Replied", match: (m) => m.status === "replied" },
  { key: "archived", label: "Archived", match: (m) => m.status === "archived" },
  { key: "spam", label: "Spam", match: (m) => m.status === "spam" },
];

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function MessagesScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [items, setItems] = useState<Message[] | null>(null);
  const [view, setView] = useState("inbox");
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  useEffect(() => {
    if (screen !== "ready") return;
    listMessages().then(setItems, (e) => setError(explainDbError(e)));
  }, [screen]);

  async function update(m: Message, status: MessageStatus) {
    setError(null);
    const before = items;
    setItems((xs) => xs?.map((x) => (x.id === m.id ? { ...x, status } : x)) ?? null); // optimistic
    try {
      await setMessageStatus(m.id, status);
    } catch (e) {
      setItems(before);
      setError(explainDbError(e as { code?: string; message?: string }));
    }
  }

  async function toggle(m: Message) {
    const next = open === m.id ? null : m.id;
    setOpen(next);
    setConfirm(null);
    if (next && m.status === "new") await update(m, "read");
  }

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;
  const current = VIEWS.find((v) => v.key === view)!;
  const shown = (items ?? []).filter(current.match);
  const unread = (items ?? []).filter((m) => m.status === "new").length;

  return (
    <Shell title="Messages">
      <ErrorText>{error}</ErrorText>
      <div role="group" aria-label="Folders" className="inline-flex rounded-[var(--radius-sm)] border border-border p-0.5 text-step--1">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            aria-pressed={view === v.key}
            onClick={() => setView(v.key)}
            className="rounded-[calc(var(--radius-sm)-2px)] px-3 py-1.5 text-muted aria-pressed:bg-surface-2 aria-pressed:text-text"
          >
            {v.label}
            {v.key === "inbox" && unread > 0 && <span className="ml-1.5 rounded-full bg-accent px-1.5 text-bg">{unread}</span>}
          </button>
        ))}
      </div>

      {!items && !error && <Loading label="Loading…" />}
      {items && shown.length === 0 && <p className="mt-10 text-center text-muted">Nothing here.</p>}
      <ul className="mt-6 divide-y divide-border rounded-[var(--radius-md)] border border-border">
        {shown.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              aria-expanded={open === m.id}
              onClick={() => toggle(m)}
              className="grid w-full grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 p-4 text-left hover:bg-surface-2"
            >
              <span className={m.status === "new" ? "font-semibold" : ""}>
                {m.status === "new" && <span className="mr-2 inline-block size-2 rounded-full bg-accent" aria-label="Unread" />}
                {m.name} <span className="font-normal text-muted">· {REASON[m.reason] ?? m.reason}</span>
              </span>
              <span className="tabular text-step--1 text-muted">{when(m.created_at)}</span>
              <span className="col-span-2 truncate text-step--1 text-muted">{m.body}</span>
            </button>
            {open === m.id && (
              <div className="space-y-4 border-t border-border bg-surface px-4 py-5">
                <p className="text-step--1 text-muted">{m.email}</p>
                <p className="whitespace-pre-wrap">{m.body}</p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: your message`)}`}
                    onClick={() => update(m, "replied")}
                    className="inline-flex h-11 items-center rounded-[var(--radius-sm)] bg-text px-4 font-medium text-bg hover:opacity-90"
                  >
                    Reply by email
                  </a>
                  {m.status !== "archived" && (
                    <Button variant="quiet" onClick={() => update(m, "archived")}>
                      Archive
                    </Button>
                  )}
                  {m.status !== "spam" ? (
                    <Button variant="quiet" onClick={() => update(m, "spam")}>
                      Spam
                    </Button>
                  ) : (
                    <Button variant="quiet" onClick={() => update(m, "read")}>
                      Not spam
                    </Button>
                  )}
                  {confirm === m.id ? (
                    <Button
                      variant="danger"
                      onClick={async () => {
                        try {
                          await deleteMessage(m.id);
                          setItems((xs) => xs?.filter((x) => x.id !== m.id) ?? null);
                        } catch (e) {
                          setError(explainDbError(e as { code?: string; message?: string }));
                        }
                      }}
                    >
                      Yes, delete forever
                    </Button>
                  ) : (
                    <Button variant="danger" onClick={() => setConfirm(m.id)}>
                      Delete…
                    </Button>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Shell>
  );
}
