"use client";

import { Archive, Bold, Code, Columns2, ExternalLink, FileText, Heading2, Italic, Link2, List, Plus, Quote, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ConflictError, deleteItem, getItem, listItems, saveItem, type Kind, type ListRow } from "@/lib/admin/content";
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
import { timeAgo } from "@/lib/admin/time";
import { basePath, formatDate } from "@/lib/site-url";
import { PageTitle, Shell } from "./admin-shell";
import { Button, buttonClass, Card, cx, EmptyState, Field, Input, inputClass, Loading, Notice, Select, Skeleton, Spinner, StatusBadge, Textarea, Toggle } from "./admin-ui";
import { GateNotice } from "./screens";
import { useToast } from "./toast";
import { useAdminGate } from "./use-admin-gate";

const LABEL: Record<Kind, { one: string; many: string; base: string; publicBase: string }> = {
  post: { one: "post", many: "Posts", base: "/admin/posts/", publicBase: "/blog/" },
  project: { one: "project", many: "Work", base: "/admin/work/", publicBase: "/work/" },
};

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
    () => (rows ?? []).filter((r) => (filter === "all" || r.status === filter) && `${r.title} ${r.slug}`.toLowerCase().includes(query.trim().toLowerCase())),
    [rows, filter, query],
  );

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;
  const count = (s: Status) => rows?.filter((r) => r.status === s).length ?? 0;
  const newHref = `${l.base}edit/`;

  return (
    <Shell title={l.many}>
      <PageTitle
        description={rows ? `${count("published")} published · ${count("draft")} ${count("draft") === 1 ? "draft" : "drafts"}` : " "}
        actions={
          <Link href={newHref} className={buttonClass("primary")}>
            <Plus className="size-3.5" /> New {l.one}
          </Link>
        }
      >
        {l.many}
      </PageTitle>
      <Notice tone="bad">{error}</Notice>

      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-a-line p-2">
          <div role="group" aria-label="Filter by status" className="flex rounded-md bg-a-sunken p-0.5 text-[12.5px]">
            {(["all", "draft", "published", "archived"] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className="flex h-7 items-center gap-1.5 rounded px-2.5 text-a-muted transition-colors hover:text-a-text aria-pressed:bg-a-panel aria-pressed:text-a-text aria-pressed:shadow-sm"
              >
                {f === "all" ? "All" : f[0].toUpperCase() + f.slice(1)}
                <span className="text-a-faint tabular-nums">{f === "all" ? (rows?.length ?? 0) : count(f)}</span>
              </button>
            ))}
          </div>
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-a-faint" aria-hidden />
            <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search titles" aria-label="Search titles" className="pl-8" />
          </div>
        </div>

        {!rows && !error && (
          <div className="space-y-3 p-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-6" />
            ))}
          </div>
        )}
        {rows && rows.length === 0 && (
          <EmptyState
            icon={<FileText className="size-5" />}
            title={`No ${l.one}s in the database yet`}
            action={
              <Link href={newHref} className={buttonClass("secondary")}>
                <Plus className="size-3.5" /> Write your first {l.one}
              </Link>
            }
          >
            The site shows your <code>content/</code> files until there are some. Run <code>npm run supabase:seed</code> to copy them in.
          </EmptyState>
        )}
        {rows && rows.length > 0 && (
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-a-line text-[12px] text-a-faint">
                <th className="px-4 py-2 font-medium">Title</th>
                <th className="w-28 px-2 py-2 font-medium">Status</th>
                <th className="hidden w-32 px-2 py-2 font-medium sm:table-cell">Published</th>
                <th className="hidden w-32 px-4 py-2 text-right font-medium md:table-cell">Edited</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-a-line">
              {shown.map((r) => (
                <tr key={r.id} className="group relative transition-colors hover:bg-a-hover">
                  <td className="px-4 py-2.5">
                    <Link href={`${l.base}edit/?id=${r.id}`} className="font-medium after:absolute after:inset-0 group-hover:text-a-accent">
                      {r.title}
                    </Link>
                    <span className="block text-[12px] text-a-faint">{l.publicBase + r.slug}</span>
                  </td>
                  <td className="px-2 py-2.5">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="hidden px-2 py-2.5 text-a-muted tabular-nums sm:table-cell">{r.published_at ? formatDate(r.published_at.slice(0, 10)) : "—"}</td>
                  <td className="hidden px-4 py-2.5 text-right text-a-muted tabular-nums md:table-cell">{timeAgo(r.updated_at)}</td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-a-muted">
                    Nothing matches.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </Card>
    </Shell>
  );
}

// ── Markdown editor ──────────────────────────────────────────────────────────
type Mode = "write" | "split" | "preview";

function usePreview(source: string, enabled: boolean) {
  const [html, setHtml] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const t = setTimeout(() => {
      // Same pipeline and sanitising the public site uses for database content.
      import("@/lib/content/markdown").then(({ renderMarkdown }) =>
        renderMarkdown(source || "_Nothing written yet._", { basePath, trusted: false }).then((r) => !cancelled && setHtml(r.html)),
      );
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [source, enabled]);
  return html;
}

const TOOLS = [
  { key: "heading", label: "Heading", icon: Heading2 },
  { key: "bold", label: "Bold (Ctrl+B)", icon: Bold },
  { key: "italic", label: "Italic (Ctrl+I)", icon: Italic },
  { key: "link", label: "Link (Ctrl+K)", icon: Link2 },
  { key: "code", label: "Code", icon: Code },
  { key: "quote", label: "Quote", icon: Quote },
  { key: "list", label: "List", icon: List },
] as const;
type ToolKey = (typeof TOOLS)[number]["key"];

function BodyEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [mode, setMode] = useState<Mode>("write");
  const ref = useRef<HTMLTextAreaElement>(null);
  const html = usePreview(value, mode !== "write");

  /** Wrap the selection (or a placeholder) and keep it selected. */
  const wrap = (before: string, after = before, placeholder = "text") => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const picked = value.slice(s, e) || placeholder;
    onChange(value.slice(0, s) + before + picked + after + value.slice(e));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + before.length, s + before.length + picked.length);
    });
  };
  /** Prefix every selected line (headings, lists, quotes). */
  const prefix = (p: string) => {
    const el = ref.current;
    if (!el) return;
    const s = value.lastIndexOf("\n", el.selectionStart - 1) + 1;
    const e = el.selectionEnd;
    onChange(value.slice(0, s) + value.slice(s, e).replace(/^/gm, p) + value.slice(e));
    requestAnimationFrame(() => el.focus());
  };
  const apply = (tool: ToolKey) => {
    if (tool === "heading") prefix("## ");
    else if (tool === "bold") wrap("**");
    else if (tool === "italic") wrap("_");
    else if (tool === "link") wrap("[", "](https://)", "link text");
    else if (tool === "code") wrap("`");
    else if (tool === "quote") prefix("> ");
    else prefix("- ");
  };

  const editor = (
    <textarea
      ref={ref}
      aria-labelledby="body-label"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (!(e.metaKey || e.ctrlKey)) return;
        const tool = ({ b: "bold", i: "italic", k: "link" } as const)[e.key.toLowerCase() as "b" | "i" | "k"];
        if (!tool) return;
        e.preventDefault();
        e.stopPropagation(); // Ctrl+K here means "link", not the command menu
        apply(tool);
      }}
      spellCheck
      placeholder={"Start writing…\n\n## Headings, **bold**, `code`, lists and tables work like on GitHub."}
      className="block min-h-[55vh] w-full resize-none bg-transparent font-mono text-[13.5px] leading-[1.75] text-a-text outline-none placeholder:text-a-faint [field-sizing:content]"
    />
  );
  const preview = (
    <div data-testid="preview" className="min-h-[55vh]">
      {html ? <div className="prose max-w-none" dangerouslySetInnerHTML={{ __html: html }} /> : <Spinner label="Rendering…" />}
    </div>
  );

  return (
    <div className="rounded-xl border border-a-line bg-a-panel shadow-a">
      <div className="sticky top-12 z-10 flex items-center gap-1 rounded-t-xl border-b border-a-line bg-a-panel/95 px-2 py-1.5 backdrop-blur">
        <span id="body-label" className="sr-only">
          Body
        </span>
        <div className={cx("flex items-center gap-0.5", mode === "preview" && "invisible")}>
          {TOOLS.map((t) => (
            <button key={t.key} type="button" title={t.label} aria-label={t.label} onClick={() => apply(t.key)} className="flex size-7 items-center justify-center rounded text-a-muted hover:bg-a-hover hover:text-a-text">
              <t.icon className="size-4" />
            </button>
          ))}
        </div>
        <div role="tablist" aria-label="Editor view" className="ml-auto flex rounded-md bg-a-sunken p-0.5 text-[12.5px]">
          {(
            [
              ["write", "Write"],
              ["split", "Split"],
              ["preview", "Preview"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              role="tab"
              type="button"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={cx("h-6 items-center gap-1 rounded px-2.5 text-a-muted aria-selected:bg-a-panel aria-selected:text-a-text aria-selected:shadow-sm", m === "split" ? "hidden lg:flex" : "flex")}
            >
              {m === "split" && <Columns2 className="size-3.5" />}
              {label}
            </button>
          ))}
        </div>
      </div>
      {mode === "write" && <div className="px-5 py-4">{editor}</div>}
      {mode === "preview" && <div className="px-6 py-5">{preview}</div>}
      {mode === "split" && (
        <div className="grid grid-cols-2 divide-x divide-a-line">
          <div className="px-5 py-4">{editor}</div>
          <div className="px-6 py-5">{preview}</div>
        </div>
      )}
      <p className="border-t border-a-line px-4 py-2 text-[12px] text-a-faint">
        Markdown · {value.trim() ? value.trim().split(/\s+/).length : 0} words · Images: add to <code>public/media/</code> and use <code>/media/name.png</code>
      </p>
    </div>
  );
}

// ── Editor ───────────────────────────────────────────────────────────────────
const noSubscribe = () => () => {};
const useQueryId = () => useSyncExternalStore(noSubscribe, () => new URLSearchParams(location.search).get("id"), () => null);

type AnyForm = PostForm | ProjectForm;
type Bind = (key: string) => {
  id: string;
  name: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  "aria-invalid": boolean;
  "aria-describedby"?: string;
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-b border-a-line px-4 py-4 last:border-b-0">
      <h3 className="text-[11.5px] font-medium tracking-wide text-a-faint uppercase">{title}</h3>
      {children}
    </section>
  );
}

export function ContentEditor({ kind }: { kind: Kind }) {
  const router = useRouter();
  const { toast } = useToast();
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
  const [problem, setProblem] = useState<React.ReactNode>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [missing, setMissing] = useState(false);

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
        setProblem(explainDbError(e as { code?: string; message?: string }));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toForm is derived from kind
  }, [screen, id, kind]);

  const dirty = form !== null && JSON.stringify(form) !== saved;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = useCallback(
    (key: string, value: unknown) => {
      if (key === "slug") setSlugTouched(true);
      setForm((f) => {
        if (!f) return f;
        const next = { ...f, [key]: value } as AnyForm;
        if (key === "title" && !slugTouched) next.slug = slugify(String(value));
        return next;
      });
    },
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
        setProblem(`Fix the highlighted fields first (${Object.keys(errors).length}).`);
        requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
        return;
      }
      setBusy(label);
      setProblem(null);
      try {
        const res = await saveItem(kind, id, row, loadedAt);
        const settled = { ...next, publishedOn: String(row.published_at ?? "").slice(0, 10) } as AnyForm;
        setForm(settled);
        setSaved(JSON.stringify(settled));
        setLoadedAt(res.updated_at);
        setSavedStatus(status);
        if (status === "published")
          toast({
            tone: "ok",
            title: "Published. Visitors see it now",
            body: (
              <>
                The static page catches up on the next deploy.{" "}
                <a className="font-medium text-a-text underline underline-offset-2" href={`${basePath}${l.publicBase}${settled.slug}/`} target="_blank" rel="noopener noreferrer">
                  View on site
                </a>
              </>
            ),
          });
        else if (status === "archived") toast({ tone: "ok", title: "Archived", body: "It’s hidden from the site." });
        else toast({ tone: "ok", title: "Saved as a draft", body: "Only you can see it." });
        if (!id) router.replace(`${l.base}edit/?id=${res.id}`);
      } catch (e) {
        setProblem(
          e instanceof ConflictError ? (
            <>
              {e.message} Copy anything you need, then{" "}
              <button type="button" className="font-medium underline underline-offset-2" onClick={() => location.reload()}>
                reload the latest version
              </button>
              .
            </>
          ) : (
            explainDbError(e as { code?: string; message?: string })
          ),
        );
      } finally {
        setBusy(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toRow is derived from kind
    [form, kind, id, loadedAt, router, l, toast],
  );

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
  const crumbs = [{ label: l.many, href: l.base }];
  if (missing)
    return (
      <Shell title="Not found" crumbs={crumbs}>
        <EmptyState
          title={`This ${l.one} doesn’t exist`}
          action={
            <Link href={l.base} className={buttonClass("secondary")}>
              Back to {l.many}
            </Link>
          }
        >
          It may have been deleted.
        </EmptyState>
      </Shell>
    );
  if (!form)
    return (
      <Shell title="Loading…" crumbs={crumbs}>
        <Loading />
      </Shell>
    );

  const isNew = !id;
  const live = savedStatus === "published";
  const p = form as PostForm;
  const w = form as ProjectForm;
  const savedSlug = (JSON.parse(saved) as AnyForm).slug;
  const textLen = (k: string) => String((form as Record<string, unknown>)[k] ?? "").trim().length;

  const actions = (
    <>
      <span className="mr-1 hidden text-[12px] text-a-faint md:inline" aria-live="polite">
        {dirty ? "Unsaved changes" : isNew ? "Not saved yet" : "All changes saved"}
      </span>
      {live ? (
        <>
          <Button variant="secondary" busy={busy === "unpublish"} onClick={() => save("draft", "unpublish")} type="button">
            Unpublish
          </Button>
          <Button busy={busy === "update"} onClick={() => save("published", "update")} type="button">
            Update
          </Button>
        </>
      ) : (
        <>
          <Button variant="secondary" busy={busy === "draft"} onClick={() => save("draft", "draft")} type="button">
            {savedStatus === "archived" ? "Restore as draft" : "Save draft"}
          </Button>
          <Button busy={busy === "publish"} onClick={() => save("published", "publish")} type="button">
            Publish
          </Button>
        </>
      )}
    </>
  );

  return (
    <Shell title={isNew ? `New ${l.one}` : form.title || "Untitled"} crumbs={crumbs} actions={actions} wide>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save(savedStatus, "save");
        }}
        className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px] 2xl:grid-cols-[minmax(0,1fr)_340px]"
      >
        <div className="min-w-0 space-y-4">
          {problem && <Notice tone="bad">{problem}</Notice>}
          <div className="flex items-center gap-2 text-[12.5px] text-a-muted">
            {isNew ? <span>Draft · not saved yet</span> : <StatusBadge status={savedStatus} />}
            {!isNew && loadedAt && <span>· edited {timeAgo(loadedAt)}</span>}
            <span className="md:hidden">· {dirty ? "Unsaved changes" : "All changes saved"}</span>
            {live && (
              <a href={`${basePath}${l.publicBase}${savedSlug}/`} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1 hover:text-a-text">
                View on site <ExternalLink className="size-3.5" />
              </a>
            )}
          </div>
          <div>
            <label htmlFor="f-title" className="sr-only">
              Title
            </label>
            <textarea
              {...bind("title")}
              rows={1}
              autoFocus={isNew}
              placeholder={`${l.one[0].toUpperCase() + l.one.slice(1)} title`}
              className="block w-full resize-none bg-transparent text-[30px] leading-tight font-semibold tracking-[-0.025em] outline-none placeholder:text-a-faint aria-[invalid=true]:underline aria-[invalid=true]:decoration-a-bad [field-sizing:content]"
            />
            {errors.title && (
              <p id="f-title-error" className="mt-1 text-[12px] text-a-bad">
                {errors.title}
              </p>
            )}
            <label htmlFor="f-subtitle" className="sr-only">
              Subtitle
            </label>
            <input {...bind("subtitle")} placeholder="Add a subtitle (optional)" className="mt-1 block w-full bg-transparent text-[16px] text-a-muted outline-none placeholder:text-a-faint" />
          </div>
          <BodyEditor value={form.body} onChange={(v) => set("body", v)} />
        </div>

        <aside className="overflow-hidden rounded-xl border border-a-line bg-a-panel shadow-a lg:sticky lg:top-16 lg:max-h-[calc(100dvh-5rem)] lg:overflow-y-auto">
          <Section title="Publishing">
            <Field
              id="f-slug"
              label="URL"
              error={errors.slug}
              hint={live && form.slug !== savedSlug ? <span className="text-a-warn">Changing the URL breaks links people already have.</span> : undefined}
            >
              <div className={cx(inputClass, "flex h-8 w-full items-center p-0 focus-within:border-a-accent focus-within:ring-3 focus-within:ring-a-accent/15")}>
                <span className="pl-2.5 text-a-faint">{l.publicBase}</span>
                <input {...bind("slug")} className="h-full min-w-0 flex-1 bg-transparent pr-2.5 outline-none" />
              </div>
            </Field>
            <Field id="f-publishedOn" label="Publish date" error={errors.publishedOn} hint="Empty means today, when you publish.">
              <Input {...bind("publishedOn")} type="date" />
            </Field>
          </Section>

          <Section title="Summary">
            {kind === "post" ? (
              <Field id="f-excerpt" label="Excerpt" aside={`${textLen("excerpt")}/240`} error={errors.excerpt} hint="Shown in lists, RSS and link previews.">
                <Textarea {...bind("excerpt")} rows={3} />
              </Field>
            ) : (
              <Field id="f-summary" label="Summary" aside={`${textLen("summary")}/200`} error={errors.summary} hint="One line, shown on cards.">
                <Textarea {...bind("summary")} rows={2} />
              </Field>
            )}
          </Section>

          {kind === "project" && (
            <>
              <Section title="Project">
                <Field id="f-kind" label="Type">
                  <Select {...bind("kind")}>
                    {PROJECT_KINDS.map((k) => (
                      <option key={k.value} value={k.value}>
                        {k.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field id="f-role" label="Your role" error={errors.role}>
                    <Input {...bind("role")} placeholder="Lead engineer" />
                  </Field>
                  <Field id="f-company" label="Company">
                    <Input {...bind("company")} placeholder="Optional" />
                  </Field>
                  <Field id="f-start" label="Started" error={errors.start}>
                    <Input {...bind("start")} placeholder="2025-03" />
                  </Field>
                  <Field id="f-end" label="Ended" error={errors.end}>
                    <Input {...bind("end")} placeholder="Ongoing" />
                  </Field>
                </div>
                <Field id="f-teamSize" label="Team size" error={errors.teamSize}>
                  <Input {...bind("teamSize")} inputMode="numeric" placeholder="Optional" />
                </Field>
                <Field id="f-stack" label="Stack" hint="Comma-separated.">
                  <Input {...bind("stack")} placeholder="React, Postgres" />
                </Field>
              </Section>
              <Section title="Results">
                <Field id="f-metrics" label="Up to three" error={errors.metrics} hint="One per line: value | label">
                  <Textarea {...bind("metrics")} rows={3} placeholder={"−38% | checkout time\n2× | conversion"} className="font-mono text-[12.5px]" />
                </Field>
              </Section>
              <Section title="Links and media">
                <Field id="f-liveUrl" label="Live link" error={errors.liveUrl}>
                  <Input {...bind("liveUrl")} placeholder="https://" />
                </Field>
                <Field id="f-repoUrl" label="Source link" error={errors.repoUrl}>
                  <Input {...bind("repoUrl")} placeholder="https://github.com/…" />
                </Field>
                <Field id="f-cover" label="Cover image">
                  <Input {...bind("cover")} placeholder="/media/name.png" />
                </Field>
                <Field id="f-coverAlt" label="Cover description" error={errors.coverAlt}>
                  <Input {...bind("coverAlt")} />
                </Field>
              </Section>
            </>
          )}

          <Section title="Organise">
            <Field id="f-tags" label="Tags" hint="Comma-separated.">
              <Input {...bind("tags")} />
            </Field>
            {kind === "post" && (
              <>
                <Field id="f-updatedOn" label="Content updated" error={errors.updatedOn} hint="Shown as “Updated …” for big revisions.">
                  <Input {...bind("updatedOn")} type="date" />
                </Field>
                <Field id="f-canonicalUrl" label="Canonical link" error={errors.canonicalUrl} hint="If it was first published elsewhere.">
                  <Input {...bind("canonicalUrl")} placeholder="https://" />
                </Field>
              </>
            )}
            {kind === "project" && (
              <Field id="f-order" label="Order" error={errors.order} hint="Lower shows first.">
                <Input {...bind("order")} inputMode="numeric" />
              </Field>
            )}
            <Toggle id="t-featured" checked={kind === "post" ? p.featured : w.featured} onChange={(v) => set("featured", v)} label="Featured" hint={kind === "project" ? "Shown on the home page." : undefined} />
            <Toggle id="t-toc" checked={form.toc} onChange={(v) => set("toc", v)} label="Table of contents" hint="For long pieces with several headings." />
          </Section>

          {!isNew && (
            <Section title="Danger zone">
              {confirmDelete ? (
                <div className="space-y-2 rounded-lg bg-a-bad-soft p-3" role="group" aria-label="Confirm delete">
                  <p className="text-[13px] text-a-bad">Delete permanently? This can’t be undone.</p>
                  <div className="flex gap-2">
                    <Button
                      variant="danger"
                      size="sm"
                      busy={busy === "delete"}
                      type="button"
                      onClick={async () => {
                        setBusy("delete");
                        try {
                          await deleteItem(kind, id!);
                          setSaved(JSON.stringify(form)); // nothing left to lose
                          toast({ tone: "ok", title: `Deleted “${form.title}”` });
                          router.replace(l.base);
                        } catch (e) {
                          setProblem(explainDbError(e as { code?: string; message?: string }));
                          setBusy(null);
                        }
                      }}
                    >
                      Yes, delete
                    </Button>
                    <Button variant="ghost" size="sm" type="button" onClick={() => setConfirmDelete(false)}>
                      Keep it
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  {savedStatus !== "archived" && (
                    <Button variant="secondary" size="sm" icon={<Archive className="size-3.5" />} busy={busy === "archive"} onClick={() => save("archived", "archive")} type="button">
                      Archive
                    </Button>
                  )}
                  <Button variant="danger" size="sm" icon={<Trash2 className="size-3.5" />} type="button" onClick={() => setConfirmDelete(true)}>
                    Delete…
                  </Button>
                </div>
              )}
            </Section>
          )}
        </aside>
      </form>
    </Shell>
  );
}
