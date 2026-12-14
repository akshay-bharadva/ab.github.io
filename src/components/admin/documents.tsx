"use client";

import { ChevronRight, Database, ExternalLink, FileCode2, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ConflictError, deleteDocument, getDocument, listDocuments, listItems } from "@/lib/admin/content";
import { saveDocument } from "@/lib/admin/content";
import { explainDbError } from "@/lib/admin/content-forms";
import { formOf, setAt, validate, type Errors, type Option, type Path } from "@/lib/admin/doc-form";
import { DOCS, docConfig } from "@/lib/admin/doc-specs";
import { timeAgo } from "@/lib/admin/time";
import { basePath } from "@/lib/site-url";
import { PageTitle, Shell } from "./admin-shell";
import { Badge, Button, buttonClass, Card, cx, Loading, Notice, Skeleton } from "./admin-ui";
import { DocForm } from "./doc-form";
import { GateNotice } from "./screens";
import { useToast } from "./toast";
import { useAdminGate } from "./use-admin-gate";

type Err = { code?: string; message?: string };

// ── /admin/pages ─────────────────────────────────────────────────────────────
export function DocumentsList() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [rows, setRows] = useState<{ key: string; updated_at: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (screen !== "ready") return;
    listDocuments().then(setRows, (e) => setError(explainDbError(e)));
  }, [screen]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;
  return (
    <Shell title="Pages">
      <PageTitle description="Everything on the site that isn’t a post or a project. Changes show to visitors as soon as you save.">Pages</PageTitle>
      <Notice tone="bad">{error}</Notice>
      <Card padded={false}>
        <ul className="divide-y divide-a-line">
          {DOCS.map((d) => {
            const row = rows?.find((r) => r.key === d.key);
            return (
              <li key={d.key}>
                <Link href={`/admin/pages/${d.key}/`} className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-a-hover">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-medium">{d.title}</p>
                    <p className="mt-0.5 truncate text-[12.5px] text-a-muted">{d.description}</p>
                  </div>
                  {!rows ? (
                    <Skeleton className="h-5 w-28" />
                  ) : row ? (
                    <span className="hidden items-center gap-2 text-[12px] text-a-muted sm:flex">
                      <Badge tone="ok" dot>
                        Database
                      </Badge>
                      edited {timeAgo(row.updated_at)}
                    </span>
                  ) : (
                    <span className="hidden sm:block">
                      <Badge>Repo file</Badge>
                    </span>
                  )}
                  <ChevronRight className="size-4 text-a-faint" />
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>
      <p className="mt-3 text-[12.5px] text-a-faint">
        <span className="font-medium text-a-muted">Repo file</span> means the site uses the file in <code>content/</code>. Saving here copies it into the database, and the site uses that from then on.
      </p>
    </Shell>
  );
}

// ── /admin/pages/<doc> ───────────────────────────────────────────────────────
export function DocumentEditor({ docKey, fileValue, fileProjects }: { docKey: string; fileValue: unknown; fileProjects: Option[] }) {
  const config = docConfig(docKey)!;
  const { toast } = useToast();
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [form, setForm] = useState<Record<string, unknown> | null>(null);
  const [saved, setSaved] = useState("");
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [problem, setProblem] = useState<React.ReactNode>(null);
  const [busy, setBusy] = useState<"save" | "reset" | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [projects, setProjects] = useState<Option[]>(fileProjects);

  const load = useCallback(async () => {
    try {
      const row = await getDocument(config.key);
      const f = formOf(config, row ? row.data : fileValue);
      setForm(f);
      setSaved(JSON.stringify(f));
      setLoadedAt(row?.updated_at ?? null);
      setErrors({});
      setProblem(null);
    } catch (e) {
      setProblem(explainDbError(e as Err));
    }
  }, [config, fileValue]);

  useEffect(() => {
    if (screen !== "ready") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading from the database is the effect
    load();
    if (config.key === "home")
      listItems("project").then(
        (rows) => {
          const db = rows.filter((r) => r.status === "published").map((r) => ({ value: r.slug, label: r.title }));
          setProjects([...db, ...fileProjects.filter((f) => !db.some((d) => d.value === f.value))]);
        },
        () => {},
      );
  }, [screen, load, config.key, fileProjects]);

  const dirty = form !== null && JSON.stringify(form) !== saved;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = useCallback((path: Path, next: unknown) => setForm((f) => (f ? setAt(f, path, next) : f)), []);

  const save = useCallback(async () => {
    if (!form || busy) return;
    const r = validate(config, form);
    if (!r.ok) {
      setErrors(r.errors);
      const n = Object.keys(r.errors).length;
      setProblem(`Fix ${n} ${n === 1 ? "field" : "fields"} first. They’re marked in red.`);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"], li.border-a-bad\\/50')?.scrollIntoView({ block: "center", behavior: "smooth" }));
      return;
    }
    setErrors({});
    setProblem(null);
    setBusy("save");
    try {
      const at = await saveDocument(config.key, r.stored, loadedAt);
      setLoadedAt(at);
      setSaved(JSON.stringify(form));
      toast({
        tone: "ok",
        title: "Saved. Visitors see it now",
        body: (
          <>
            The static pages catch up on the next deploy.{" "}
            <a className="font-medium text-a-text underline underline-offset-2" href={`${basePath}${config.publicPath}`} target="_blank" rel="noopener noreferrer">
              View on site
            </a>
          </>
        ),
      });
    } catch (e) {
      setProblem(
        e instanceof ConflictError ? (
          <>
            This page was saved in another tab or device since you opened it. Copy anything you need, then{" "}
            <button type="button" className="font-medium underline underline-offset-2" onClick={() => load()}>
              load the latest version
            </button>
            .
          </>
        ) : (
          explainDbError(e as Err)
        ),
      );
    } finally {
      setBusy(null);
    }
  }, [form, busy, config, loadedAt, toast, load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  const choices = useMemo(() => ({ projects }), [projects]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;
  const crumbs = [{ label: "Pages", href: "/admin/pages/" }];
  if (!form)
    return (
      <Shell title={config.title} crumbs={crumbs}>
        {problem ? <Notice tone="bad">{problem}</Notice> : <Loading />}
      </Shell>
    );

  const actions = (
    <>
      <span className="mr-1 hidden text-[12px] text-a-faint md:inline" aria-live="polite">
        {dirty ? "Unsaved changes" : loadedAt ? "All changes saved" : "Not in the database yet"}
      </span>
      {dirty && (
        <Button variant="ghost" type="button" onClick={() => setForm(JSON.parse(saved))}>
          Discard
        </Button>
      )}
      <Button type="button" busy={busy === "save"} disabled={!dirty && Boolean(loadedAt)} onClick={save}>
        Save
      </Button>
    </>
  );

  return (
    <Shell title={config.title} crumbs={crumbs} actions={actions} wide>
      <div className="grid items-start gap-8 lg:grid-cols-[180px_minmax(0,1fr)]">
        <nav aria-label="Sections" className="hidden lg:sticky lg:top-16 lg:block">
          <ul className="space-y-px text-[13px]">
            {config.sections.map((s) => (
              <li key={s.title}>
                <a href={`#s-${s.title.toLowerCase().replace(/\W+/g, "-")}`} className="block rounded-md px-2 py-1.5 text-a-muted hover:bg-a-hover hover:text-a-text">
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="max-w-3xl min-w-0 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{config.title}</h1>
              <p className="mt-1 text-[13px] text-a-muted">{config.description}</p>
            </div>
            <a href={`${basePath}${config.publicPath}`} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>
              View on site <ExternalLink className="size-3.5" />
            </a>
          </div>

          {loadedAt ? (
            <p className="flex items-center gap-2 text-[12.5px] text-a-muted">
              <Database className="size-3.5" /> From the database · saved {timeAgo(loadedAt)}
            </p>
          ) : (
            <Notice tone="accent" title={`Showing ${config.file}`}>
              This page isn’t in the database yet, so the site uses the repo file. Saving copies it into the database, and the site uses that from then on.
            </Notice>
          )}
          {problem && <Notice tone="bad">{problem}</Notice>}

          <DocForm sections={config.sections} value={form} set={set} errors={errors} choices={choices} />

          {loadedAt && (
            <Card title="Use the repo file instead" description={`Removes the database copy. The site goes back to ${config.file} (on the next page load, and in the next build).`}>
              {confirmReset ? (
                <div className={cx("flex flex-wrap items-center gap-2 rounded-lg bg-a-bad-soft p-3 text-[13px] text-a-bad")} role="group" aria-label="Confirm reset">
                  Remove the database copy? Edits made here are lost.
                  <Button
                    variant="danger"
                    size="sm"
                    busy={busy === "reset"}
                    onClick={async () => {
                      setBusy("reset");
                      try {
                        await deleteDocument(config.key);
                        setConfirmReset(false);
                        await load();
                        toast({ tone: "ok", title: `Using ${config.file} again` });
                      } catch (e) {
                        setProblem(explainDbError(e as Err));
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    Yes, remove it
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                    Keep it
                  </Button>
                </div>
              ) : (
                <Button variant="danger" size="sm" icon={<RotateCcw className="size-3.5" />} onClick={() => setConfirmReset(true)}>
                  Use the repo file…
                </Button>
              )}
            </Card>
          )}
          <p className="flex items-center gap-1.5 pb-8 text-[12px] text-a-faint pointer-coarse:hidden">
            <FileCode2 className="size-3.5" /> Ctrl+S saves.
          </p>
        </div>
      </div>
    </Shell>
  );
}
