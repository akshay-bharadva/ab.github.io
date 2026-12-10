"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  emptyPost,
  emptyProject,
  explainDbError,
  formToPost,
  formToProject,
  postToForm,
  projectToForm,
  PROJECT_KINDS,
  slugify,
  type Errors,
  type PostForm,
  type ProjectForm,
  type Status,
} from "@/lib/admin/content-forms";
import { ConflictError, deleteItem, getItem, listItems, saveItem, type Kind, type ListRow } from "@/lib/admin/content";
import { basePath, formatDate } from "@/lib/site-url";
import { Shell } from "./admin-shell";
import { Button, ErrorText, Loading } from "./admin-ui";
import { GateNotice } from "./screens";
import { useAdminGate } from "./use-admin-gate";

const LABEL: Record<Kind, { one: string; many: string; base: string; publicBase: string }> = {
  post: { one: "post", many: "Posts", base: "/admin/posts/", publicBase: "/blog/" },
  project: { one: "project", many: "Work", base: "/admin/work/", publicBase: "/work/" },
};

function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "published"
      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
      : status === "archived"
        ? "border-border text-muted"
        : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300";
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-step--1 capitalize ${tone}`}>{status}</span>;
}

// ── List ─────────────────────────────────────────────────────────────────────
export function ContentList({ kind }: { kind: Kind }) {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [rows, setRows] = useState<ListRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | Status>("all");
  const [query, setQuery] = useState("");
  const l = LABEL[kind];

  useEffect(() => {
    if (screen !== "ready") return;
    listItems(kind).then(setRows, (e) => setError(explainDbError(e)));
  }, [screen, kind]);

  const shown = useMemo(
    () =>
      (rows ?? []).filter(
        (r) => (filter === "all" || r.status === filter) && (r.title + " " + r.slug).toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [rows, filter, query],
  );

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;
  const count = (s: Status) => rows?.filter((r) => r.status === s).length ?? 0;

  return (
    <Shell
      title={l.many}
      actions={
        <Link href={`${l.base}edit/`} className="inline-flex h-11 items-center rounded-[var(--radius-sm)] bg-text px-4 font-medium text-bg hover:opacity-90">
          New {l.one}
        </Link>
      }
    >
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Filter by status" className="inline-flex rounded-[var(--radius-sm)] border border-border p-0.5 text-step--1">
          {(["all", "draft", "published", "archived"] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className="rounded-[calc(var(--radius-sm)-2px)] px-3 py-1.5 capitalize text-muted aria-pressed:bg-surface-2 aria-pressed:text-text"
            >
              {f === "all" ? `All ${rows?.length ?? 0}` : `${f} ${count(f)}`}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search titles"
          aria-label="Search titles"
          className="h-9 min-w-48 flex-1 rounded-[var(--radius-sm)] border border-border bg-surface px-3 text-step--1 sm:flex-none"
        />
      </div>

      {!rows && !error && <Loading label="Loading…" />}
      {rows && rows.length === 0 && (
        <div className="mt-8 rounded-[var(--radius-md)] border border-dashed border-border p-10 text-center">
          <p className="font-medium">No {l.one}s in the database yet.</p>
          <p className="mt-1 text-step--1 text-muted">
            The site shows your <code>content/</code> files until there are some. Run <code>npm run seed:supabase</code> to copy them in, or write a new one.
          </p>
        </div>
      )}
      {rows && rows.length > 0 && (
        <table className="mt-6 w-full border-collapse text-left">
          <thead className="text-step--1 text-muted">
            <tr className="border-b border-border">
              <th className="py-2 font-normal">Title</th>
              <th className="py-2 font-normal">Status</th>
              <th className="hidden py-2 font-normal sm:table-cell">Published</th>
              <th className="hidden py-2 font-normal md:table-cell">Edited</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="border-b border-border">
                <td className="py-3 pr-4">
                  <Link href={`${l.base}edit/?id=${r.id}`} className="font-medium hover:text-accent">
                    {r.title}
                  </Link>
                  <span className="block text-step--1 text-muted">/{r.slug}</span>
                </td>
                <td className="py-3 pr-4">
                  <StatusBadge status={r.status} />
                </td>
                <td className="tabular hidden py-3 pr-4 text-step--1 text-muted sm:table-cell">{r.published_at ? formatDate(r.published_at.slice(0, 10)) : "—"}</td>
                <td className="tabular hidden py-3 text-step--1 text-muted md:table-cell">{formatDate(r.updated_at.slice(0, 10))}</td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={4} className="py-8 text-center text-muted">
                  Nothing matches.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </Shell>
  );
}

// ── Form controls ────────────────────────────────────────────────────────────
const inputCls =
  "mt-1.5 block w-full rounded-[var(--radius-sm)] border bg-surface px-3 text-text outline-none transition-colors focus:border-accent focus-visible:ring-2 focus-visible:ring-accent/40 aria-[invalid=true]:border-red-500";

function Label({ id, label, hint, error, children }: { id: string; label: string; hint?: React.ReactNode; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-step--1 font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-step--1 text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1 text-step--1 text-muted">{hint}</p>
      )}
    </div>
  );
}

type Bind = (key: string) => {
  id: string;
  name: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  "aria-invalid": boolean;
  "aria-describedby"?: string;
};

function Text({ bind, k, label, hint, error, ...rest }: { bind: Bind; k: string; label: string; hint?: React.ReactNode; error?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const b = bind(k);
  return (
    <Label id={b.id} label={label} hint={hint} error={error}>
      <input {...rest} {...b} className={`${inputCls} h-10 border-border`} />
    </Label>
  );
}

function Area({ bind, k, label, hint, error, rows = 3, counter }: { bind: Bind; k: string; label: string; hint?: React.ReactNode; error?: string; rows?: number; counter?: number }) {
  const b = bind(k);
  return (
    <Label id={b.id} label={label} hint={counter ? <>{hint} {b.value.trim().length}/{counter}</> : hint} error={error}>
      <textarea {...b} rows={rows} className={`${inputCls} border-border py-2`} />
    </Label>
  );
}

function Check({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex items-start gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-4 accent-[var(--color-accent)]" />
      <span>
        <span className="text-step--1 font-medium">{label}</span>
        {hint && <span className="block text-step--1 text-muted">{hint}</span>}
      </span>
    </label>
  );
}

// ── Markdown body with preview ───────────────────────────────────────────────
function BodyEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [html, setHtml] = useState<string>("");
  useEffect(() => {
    if (tab !== "preview") return;
    let cancelled = false;
    // Same pipeline and sanitising as the public site uses for database content.
    import("@/lib/content/markdown").then(({ renderMarkdown }) =>
      renderMarkdown(value || "_Nothing written yet._", { basePath, trusted: false }).then((r) => !cancelled && setHtml(r.html)),
    );
    return () => {
      cancelled = true;
    };
  }, [tab, value]);

  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="text-step--1 font-medium" id="body-label">
          Body
        </span>
        <div role="tablist" aria-label="Body editor" className="inline-flex rounded-[var(--radius-sm)] border border-border p-0.5 text-step--1">
          {(["write", "preview"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              type="button"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className="rounded-[calc(var(--radius-sm)-2px)] px-3 py-1 text-muted aria-selected:bg-surface-2 aria-selected:text-text"
            >
              {t === "write" ? "Write" : "Preview"}
            </button>
          ))}
        </div>
      </div>
      {tab === "write" ? (
        <textarea
          aria-labelledby="body-label"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={22}
          spellCheck
          className={`${inputCls} border-border py-3 font-mono text-step--1 leading-relaxed`}
          placeholder={"## A heading\n\nWrite in Markdown. Code blocks, tables and links work like on GitHub."}
        />
      ) : (
        <div className="mt-1.5 min-h-[20rem] rounded-[var(--radius-sm)] border border-border p-5" data-testid="preview">
          {html ? <div className="prose" dangerouslySetInnerHTML={{ __html: html }} /> : <Loading label="Rendering…" />}
        </div>
      )}
      <p className="mt-1 text-step--1 text-muted">Markdown. Images: upload to <code>public/media/</code> in the repo and link as <code>/media/name.png</code>.</p>
    </div>
  );
}

// ── Editor ───────────────────────────────────────────────────────────────────
const noSubscribe = () => () => {};
const useQueryId = () =>
  useSyncExternalStore(
    noSubscribe,
    () => new URLSearchParams(location.search).get("id"),
    () => null,
  );

type AnyForm = PostForm | ProjectForm;

export function ContentEditor({ kind }: { kind: Kind }) {
  const router = useRouter();
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const id = useQueryId();
  const l = LABEL[kind];
  const toForm = (kind === "post" ? postToForm : projectToForm) as (r: Record<string, unknown>) => AnyForm;
  const toRow = (kind === "post" ? formToPost : formToProject) as (f: AnyForm) => { row: Record<string, unknown>; errors: Errors };

  const [form, setForm] = useState<AnyForm | null>(null);
  const [saved, setSaved] = useState<string>(""); // JSON of the last saved form, for "unsaved changes"
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [savedStatus, setSavedStatus] = useState<Status>("draft");
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: React.ReactNode } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [missing, setMissing] = useState(false);

  // Load (or start a new one).
  useEffect(() => {
    if (screen !== "ready") return;
    let cancelled = false;
    (async () => {
      if (!id) {
        const f = kind === "post" ? emptyPost() : emptyProject();
        setForm(f);
        setSaved(JSON.stringify(f));
        return;
      }
      try {
        const row = await getItem(kind, id);
        if (cancelled) return;
        if (!row) return setMissing(true);
        const f = toForm(row);
        setForm(f);
        setSaved(JSON.stringify(f));
        setLoadedAt(row.updated_at as string);
        setSavedStatus(f.status);
        setSlugTouched(true);
      } catch (e) {
        setNotice({ tone: "error", text: explainDbError(e as { code?: string; message?: string }) });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toForm is derived from kind
  }, [screen, id, kind]);

  const dirty = form !== null && JSON.stringify(form) !== saved;

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = useCallback(
    (key: string, value: unknown) =>
      setForm((f) => {
        if (!f) return f;
        const next = { ...f, [key]: value } as AnyForm;
        if (key === "title" && !slugTouched) next.slug = slugify(String(value));
        if (key === "slug") setSlugTouched(true);
        return next;
      }),
    [slugTouched],
  );

  const bind: Bind = (key) => ({
    id: `f-${key}`,
    name: key,
    value: String((form as Record<string, unknown> | null)?.[key] ?? ""),
    onChange: (e) => set(key, e.target.value),
    "aria-invalid": Boolean(errors[key]),
    "aria-describedby": errors[key] ? `f-${key}-error` : undefined,
  });

  const save = useCallback(
    async (status: Status, label: string) => {
      if (!form) return;
      const next = { ...form, status } as AnyForm;
      const { row, errors } = toRow(next);
      setErrors(errors);
      setConfirmDelete(false);
      if (Object.keys(errors).length) {
        setNotice({ tone: "error", text: "Fix the highlighted fields first." });
        requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
        return;
      }
      setBusy(label);
      setNotice(null);
      try {
        const res = await saveItem(kind, id, row, loadedAt);
        const settled = { ...next, publishedOn: String(row.published_at ?? "").slice(0, 10) } as AnyForm;
        setForm(settled);
        setSaved(JSON.stringify(settled));
        setLoadedAt(res.updated_at);
        setSavedStatus(status);
        setNotice({
          tone: "ok",
          text:
            status === "published" ? (
              <>
                Published. Visitors see it now; the static page catches up on the next deploy.{" "}
                <a className="link" href={`${basePath}${l.publicBase}${settled.slug}/`} target="_blank" rel="noopener noreferrer">
                  View on site ↗
                </a>
              </>
            ) : status === "archived" ? (
              "Archived. It’s hidden from the site."
            ) : (
              "Saved as a draft. Only you can see it."
            ),
        });
        if (!id) router.replace(`${l.base}edit/?id=${res.id}`);
      } catch (e) {
        setNotice({
          tone: "error",
          text:
            e instanceof ConflictError ? (
              <>
                {e.message} Copy anything you need, then{" "}
                <button type="button" className="link" onClick={() => location.reload()}>
                  reload the latest version
                </button>
                .
              </>
            ) : (
              explainDbError(e as { code?: string; message?: string })
            ),
        });
      } finally {
        setBusy(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toRow is derived from kind
    [form, kind, id, loadedAt, router, l],
  );

  // Ctrl/Cmd+S saves with the current status.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!busy) save(savedStatus, "save");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, savedStatus, busy]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;
  if (missing)
    return (
      <Shell title={`${l.one[0].toUpperCase()}${l.one.slice(1)} not found`}>
        <p className="text-muted">It may have been deleted.</p>
        <Link className="link mt-4 inline-block" href={l.base}>
          Back to {l.many}
        </Link>
      </Shell>
    );
  if (!form) return <Loading label="Loading…" />;

  const isNew = !id;
  const live = savedStatus === "published";
  const p = form as PostForm;
  const w = form as ProjectForm;

  return (
    <Shell
      title={
        <span className="flex flex-wrap items-center gap-3">
          {isNew ? `New ${l.one}` : form.title || "Untitled"}
          {!isNew && <StatusBadge status={savedStatus} />}
        </span>
      }
      actions={
        <Link href={l.base} className="text-step--1 text-muted hover:text-text">
          ← All {l.many.toLowerCase()}
        </Link>
      }
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save(savedStatus, "save");
        }}
        className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]"
      >
        <div className="space-y-6">
          <Text bind={bind} k="title" label="Title" error={errors.title} autoFocus={isNew} />
          <Text
            bind={bind}
            k="slug"
            label="URL"
            error={errors.slug}
            hint={
              <>
                {l.publicBase}
                <strong>{form.slug || "…"}</strong>/{live && form.slug !== (JSON.parse(saved) as AnyForm).slug && " Changing this breaks links people already have."}
              </>
            }
          />
          <Text bind={bind} k="subtitle" label="Subtitle (optional)" />
          {kind === "post" ? (
            <Area bind={bind} k="excerpt" label="Excerpt" hint="Shown in lists, RSS and link previews." error={errors.excerpt} counter={240} />
          ) : (
            <Area bind={bind} k="summary" label="Summary" hint="One line, shown on cards." error={errors.summary} counter={200} rows={2} />
          )}
          <BodyEditor value={form.body} onChange={(v) => set("body", v)} />
        </div>

        <aside className="space-y-6">
          <div className="card space-y-4 p-5">
            {notice && (
              <p
                role={notice.tone === "error" ? "alert" : "status"}
                className={`rounded-[var(--radius-sm)] px-3 py-2 text-step--1 ${notice.tone === "error" ? "bg-red-500/10 text-red-700 dark:text-red-300" : "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"}`}
              >
                {notice.text}
              </p>
            )}
            <p className="text-step--1 text-muted" aria-live="polite">
              {dirty ? "Unsaved changes" : isNew ? "Not saved yet" : "All changes saved"} · Ctrl/⌘ S
            </p>
            <div className="flex flex-col gap-2">
              {savedStatus === "published" ? (
                <>
                  <Button busy={busy === "update"} onClick={() => save("published", "update")} type="button">
                    Update
                  </Button>
                  <Button variant="quiet" busy={busy === "unpublish"} onClick={() => save("draft", "unpublish")} type="button">
                    Unpublish
                  </Button>
                </>
              ) : (
                <>
                  <Button busy={busy === "publish"} onClick={() => save("published", "publish")} type="button">
                    Publish
                  </Button>
                  <Button variant="quiet" busy={busy === "draft"} onClick={() => save("draft", "draft")} type="button">
                    {savedStatus === "archived" ? "Restore as draft" : "Save draft"}
                  </Button>
                </>
              )}
            </div>
            <Text bind={bind} k="publishedOn" label="Publish date" type="date" error={errors.publishedOn} hint="Empty means today, when you publish." />
          </div>

          <div className="space-y-4">
            {kind === "post" ? (
              <>
                <Text bind={bind} k="tags" label="Tags" hint="Comma-separated." />
                <Text bind={bind} k="updatedOn" label="Content last updated (optional)" type="date" error={errors.updatedOn} hint="Shown as “Updated …” for big revisions." />
                <Text bind={bind} k="canonicalUrl" label="Canonical link (optional)" error={errors.canonicalUrl} hint="If it was first published elsewhere." />
                <Check checked={p.featured} onChange={(v) => set("featured", v)} label="Featured" />
              </>
            ) : (
              <>
                <Label id="f-kind" label="Type">
                  <select {...bind("kind")} className={`${inputCls} h-10 border-border`}>
                    {PROJECT_KINDS.map((k) => (
                      <option key={k.value} value={k.value}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                </Label>
                <Text bind={bind} k="role" label="Your role" error={errors.role} placeholder="Lead engineer" />
                <Text bind={bind} k="company" label="Company (optional)" />
                <div className="grid grid-cols-2 gap-3">
                  <Text bind={bind} k="start" label="Started" error={errors.start} placeholder="2025-03" />
                  <Text bind={bind} k="end" label="Ended" error={errors.end} placeholder="ongoing" />
                </div>
                <Text bind={bind} k="teamSize" label="Team size (optional)" error={errors.teamSize} inputMode="numeric" />
                <Text bind={bind} k="stack" label="Stack" hint="Comma-separated: React, Postgres, …" />
                <Text bind={bind} k="tags" label="Tags" hint="Comma-separated." />
                <Area bind={bind} k="metrics" label="Results (up to 3)" error={errors.metrics} hint="One per line: value | label, e.g. −38% | checkout time" />
                <Text bind={bind} k="liveUrl" label="Live link (optional)" error={errors.liveUrl} />
                <Text bind={bind} k="repoUrl" label="Source link (optional)" error={errors.repoUrl} />
                <Text bind={bind} k="cover" label="Cover image (optional)" hint="/media/name.png" />
                <Text bind={bind} k="coverAlt" label="Cover description" error={errors.coverAlt} />
                <Text bind={bind} k="order" label="Order" error={errors.order} inputMode="numeric" hint="Lower shows first." />
                <Check checked={w.featured} onChange={(v) => set("featured", v)} label="Featured on the home page" />
              </>
            )}
            <Check checked={form.toc} onChange={(v) => set("toc", v)} label="Table of contents" hint="For long pieces with several headings." />
          </div>

          {!isNew && (
            <div className="space-y-2 border-t border-border pt-5">
              {savedStatus !== "archived" && (
                <Button variant="quiet" busy={busy === "archive"} onClick={() => save("archived", "archive")} type="button" className="w-full">
                  Archive
                </Button>
              )}
              {confirmDelete ? (
                <div className="space-y-2" role="group" aria-label="Confirm delete">
                  <p className="text-step--1">Delete permanently? This can’t be undone.</p>
                  <div className="flex gap-2">
                    <Button
                      variant="danger"
                      busy={busy === "delete"}
                      type="button"
                      onClick={async () => {
                        setBusy("delete");
                        try {
                          await deleteItem(kind, id!);
                          setSaved(JSON.stringify(form)); // nothing left to lose
                          router.replace(l.base);
                        } catch (e) {
                          setNotice({ tone: "error", text: explainDbError(e as { code?: string; message?: string }) });
                          setBusy(null);
                        }
                      }}
                    >
                      Yes, delete
                    </Button>
                    <Button variant="quiet" type="button" onClick={() => setConfirmDelete(false)}>
                      Keep it
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="danger" type="button" onClick={() => setConfirmDelete(true)} className="w-full">
                  Delete…
                </Button>
              )}
            </div>
          )}
        </aside>
      </form>
    </Shell>
  );
}
