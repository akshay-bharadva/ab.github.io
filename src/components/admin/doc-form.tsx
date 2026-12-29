"use client";

import { ArrowDown, ArrowUp, ChevronRight, Plus, Trash2 } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { errorsUnder, getAt, pathKey, type Errors, type FieldSpec, type Option, type Path, type Section } from "@/lib/admin/doc-form";
import { Badge, Button, cx, Field, IconButton, Input, Select, Textarea, Toggle } from "./admin-ui";

type FormCtx = {
  value: Record<string, unknown>;
  set: (path: Path, next: unknown) => void;
  errors: Errors;
  choices: { projects: Option[] };
};
const Ctx = createContext<FormCtx | null>(null);
const useForm = () => useContext(Ctx)!;

const idOf = (path: Path) => `d-${pathKey(path).replace(/\./g, "-")}`;
const pathOf = (base: Path, key: string): Path => [...base, ...key.split(".")];

export function DocForm({ sections, ...ctx }: FormCtx & { sections: Section[] }) {
  return (
    <Ctx.Provider value={ctx}>
      <div className="space-y-5">
        {sections.map((s) => (
          <section key={s.title} id={`s-${s.title.toLowerCase().replace(/\W+/g, "-")}`} className="scroll-mt-20 a-card shadow-a">
            <header className="border-b border-a-line px-5 py-3">
              <h2 className="a-title">{s.title}</h2>
              {s.description && <p className="mt-0.5 text-[12.5px] text-a-muted">{s.description}</p>}
            </header>
            <div className="p-5">
              <Fields fields={s.fields} base={[]} />
            </div>
          </section>
        ))}
      </div>
    </Ctx.Provider>
  );
}

function Fields({ fields, base }: { fields: FieldSpec[]; base: Path }) {
  return (
    <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
      {fields.map((f) => (
        <div key={f.key} className={cx((f.kind === "list" || f.kind === "group" || f.kind === "picker" || ("wide" in f && f.wide) || f.kind === "toggle") && "sm:col-span-2")}>
          <FieldView spec={f} path={pathOf(base, f.key)} />
        </div>
      ))}
    </div>
  );
}

function FieldView({ spec, path }: { spec: FieldSpec; path: Path }) {
  const { value, set, errors } = useForm();
  const id = idOf(path);
  const v = getAt(value, path);
  const error = errors[pathKey(path)];
  const aria = { id, name: pathKey(path), "aria-invalid": Boolean(error), "aria-describedby": error ? `${id}-error` : undefined };

  switch (spec.kind) {
    case "text": {
      const text = typeof v === "string" ? v : "";
      const props = { ...aria, value: text, placeholder: spec.placeholder, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(path, e.target.value) };
      return (
        <Field id={id} label={spec.label} hint={spec.hint} error={error} aside={spec.max ? `${text.length}/${spec.max}` : undefined}>
          {spec.multiline ? <Textarea {...props} rows={spec.multiline} /> : <Input {...props} />}
        </Field>
      );
    }
    case "number":
      return (
        <Field id={id} label={spec.label} hint={spec.hint} error={error}>
          <Input {...aria} type="number" min={spec.min} max={spec.max} value={typeof v === "number" ? v : ""} onChange={(e) => set(path, e.target.value === "" ? undefined : Number(e.target.value))} className="w-32" />
        </Field>
      );
    case "select":
      return (
        <Field id={id} label={spec.label} hint={spec.hint} error={error}>
          <Select {...aria} value={typeof v === "string" ? v : ""} onChange={(e) => set(path, e.target.value)}>
            {spec.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
      );
    case "toggle":
      return <Toggle id={id} checked={Boolean(v)} onChange={(c) => set(path, c)} label={spec.label} hint={spec.hint} />;
    case "strings":
      return <StringsField spec={spec} path={path} id={id} error={error} />;
    case "picker":
      return <PickerField spec={spec} path={path} id={id} error={error} />;
    case "group":
      return (
        <fieldset className="rounded-lg border border-a-line p-4" aria-describedby={spec.hint ? `${id}-hint` : undefined}>
          <legend className="px-1 text-[12.5px] font-medium">{spec.label}</legend>
          {spec.hint && (
            <p id={`${id}-hint`} className="-mt-1 mb-3 text-[12px] text-a-muted">
              {spec.hint}
            </p>
          )}
          <Fields fields={spec.fields} base={path} />
        </fieldset>
      );
    case "list":
      return <ListField spec={spec} path={path} />;
  }
}

/** string[] as free text; keeps what you type (trailing commas, blank lines) until you leave the field. */
function StringsField({ spec, path, id, error }: { spec: Extract<FieldSpec, { kind: "strings" }>; path: Path; id: string; error?: string }) {
  const { value, set } = useForm();
  const list = (getAt(value, path) as string[] | undefined) ?? [];
  const join = spec.separator === "line" ? "\n" : ", ";
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? list.join(join);
  const parse = (t: string) =>
    t
      .split(spec.separator === "line" ? /\n/ : /,/)
      .map((s) => s.trim())
      .filter(Boolean);
  const props = {
    id,
    name: pathKey(path),
    value: shown,
    placeholder: spec.placeholder,
    "aria-invalid": Boolean(error),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setDraft(e.target.value);
      set(path, parse(e.target.value));
    },
    onBlur: () => setDraft(null),
  };
  return (
    <Field id={id} label={spec.label} hint={spec.hint} error={error} aside={list.length ? `${list.length}` : undefined}>
      {spec.separator === "line" ? <Textarea {...props} rows={Math.max(3, list.length + 1)} /> : <Input {...props} />}
    </Field>
  );
}

function PickerField({ spec, path, id, error }: { spec: Extract<FieldSpec, { kind: "picker" }>; path: Path; id: string; error?: string }) {
  const { value, set, choices } = useForm();
  const picked = (getAt(value, path) as string[] | undefined) ?? [];
  const options = choices[spec.choices];
  const full = spec.max !== undefined && picked.length >= spec.max;
  const label = (slug: string) => options.find((o) => o.value === slug)?.label ?? slug;
  return (
    <Field id={id} label={spec.label} hint={spec.hint} error={error} aside={spec.max ? `${picked.length}/${spec.max}` : undefined}>
      <div id={id} role="group" aria-label={spec.label} className="space-y-2">
        {picked.length > 0 && (
          <ol className="space-y-1">
            {picked.map((slug, i) => (
              <li key={slug} className="flex items-center gap-2 rounded-md border border-a-line bg-a-sunken px-2.5 py-1.5 text-[13px]">
                <span className="w-4 text-a-faint tabular-nums">{i + 1}</span>
                <span className="flex-1 truncate">{label(slug)}</span>
                <IconButton label={`Move ${label(slug)} up`} disabled={i === 0} className="size-6" onClick={() => set(path, swap(picked, i, i - 1))}>
                  <ArrowUp className="size-3.5" />
                </IconButton>
                <IconButton label={`Remove ${label(slug)}`} className="size-6" onClick={() => set(path, picked.filter((s) => s !== slug))}>
                  <Trash2 className="size-3.5" />
                </IconButton>
              </li>
            ))}
          </ol>
        )}
        <div className="flex flex-wrap gap-1.5">
          {options
            .filter((o) => !picked.includes(o.value))
            .map((o) => (
              <button
                key={o.value}
                type="button"
                disabled={full}
                onClick={() => set(path, [...picked, o.value])}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-a-line px-2.5 text-[12.5px] text-a-muted hover:border-a-line-strong hover:text-a-text disabled:opacity-40"
              >
                <Plus className="size-3" /> {o.label}
              </button>
            ))}
          {options.length === 0 && <p className="text-[12.5px] text-a-faint">No projects yet.</p>}
        </div>
      </div>
    </Field>
  );
}

function swap<T>(list: T[], a: number, b: number): T[] {
  const next = [...list];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

function ListField({ spec, path }: { spec: Extract<FieldSpec, { kind: "list" }>; path: Path }) {
  const { value, set, errors } = useForm();
  const items = (getAt(value, path) as Record<string, unknown>[] | undefined) ?? [];
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const error = errors[pathKey(path)];
  const full = spec.max !== undefined && items.length >= spec.max;
  const nested = path.some((p) => typeof p === "number");

  const toggle = (i: number) => setOpen((o) => (o.has(i) ? new Set([...o].filter((x) => x !== i)) : new Set(o).add(i)));
  const move = (i: number, j: number) => {
    set(path, swap(items, i, j));
    setOpen((o) => new Set([...o].map((x) => (x === i ? j : x === j ? i : x))));
  };
  const remove = (i: number) => {
    set(
      path,
      items.filter((_, k) => k !== i),
    );
    setOpen((o) => new Set([...o].filter((x) => x !== i).map((x) => (x > i ? x - 1 : x))));
  };
  const add = () => {
    const at = spec.addToTop ? 0 : items.length;
    set(path, spec.addToTop ? [spec.empty(), ...items] : [...items, spec.empty()]);
    setOpen((o) => new Set([...[...o].map((x) => (spec.addToTop ? x + 1 : x)), at]));
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`#${idOf([...path, at])} input, #${idOf([...path, at])} textarea, #${idOf([...path, at])} select`)?.focus());
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-[12.5px] font-medium">
          {spec.label} <span className="font-normal text-a-faint tabular-nums">{items.length}{spec.max ? `/${spec.max}` : ""}</span>
        </p>
        {spec.addToTop && (
          <Button type="button" variant="secondary" size="sm" icon={<Plus className="size-3.5" />} disabled={full} reason="That’s the most this list holds" onClick={add}>
            Add {spec.itemName}
          </Button>
        )}
      </div>
      {spec.hint && <p className="-mt-1 mb-2 text-[12px] text-a-muted">{spec.hint}</p>}
      {error && <p className="mb-2 text-[12px] text-a-bad">{error}</p>}
      <ol className={cx("space-y-2", nested && "rounded-lg bg-a-sunken p-2")}>
        {items.map((item, i) => {
          const itemPath = [...path, i];
          const bad = errorsUnder(errors, itemPath);
          const isOpen = open.has(i) || bad > 0;
          const summary = spec.summary(item);
          return (
            <li key={i} id={idOf(itemPath)} className={cx("rounded-lg border bg-a-panel", bad ? "border-a-bad/50" : "border-a-line")}>
              <div className="flex items-center gap-1 py-1 pr-1 pl-1.5">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggle(i)}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left text-[13px] hover:bg-a-hover"
                >
                  <ChevronRight className={cx("size-3.5 shrink-0 text-a-faint transition-transform", isOpen && "rotate-90")} />
                  <span className="truncate">{summary}</span>
                </button>
                {bad > 0 && (
                  <Badge tone="bad">
                    {bad} to fix
                  </Badge>
                )}
                <IconButton label={`Move ${spec.itemName} ${i + 1} up`} className="size-7" disabled={i === 0} onClick={() => move(i, i - 1)}>
                  <ArrowUp className="size-3.5" />
                </IconButton>
                <IconButton label={`Move ${spec.itemName} ${i + 1} down`} className="size-7" disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>
                  <ArrowDown className="size-3.5" />
                </IconButton>
                <IconButton
                  label={`Remove ${spec.itemName} ${i + 1}`}
                  className="size-7 hover:text-a-bad"
                  disabled={spec.min !== undefined && items.length <= spec.min} reason="This list needs at least this many"
                  onClick={() => remove(i)}
                >
                  <Trash2 className="size-3.5" />
                </IconButton>
              </div>
              {isOpen && (
                <div className="border-t border-a-line p-4">
                  <Fields fields={spec.fields} base={itemPath} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {!spec.addToTop && (
        <button
          type="button"
          disabled={full}
          onClick={add}
          className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-a-line text-[12.5px] text-a-muted transition-colors hover:border-a-line-strong hover:text-a-text disabled:opacity-40"
        >
          <Plus className="size-3.5" /> {full ? `Up to ${spec.max} ${spec.itemName}s` : `Add ${spec.itemName}`}
        </button>
      )}
    </div>
  );
}
