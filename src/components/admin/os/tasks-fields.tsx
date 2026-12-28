"use client";
// Your own fields on a task: one editor per kind, used by the task panel and
// the table, and small chips for the list and board.
import type { FieldValue, Task, TaskField } from "@/lib/os/db";
import { fieldValue, showValue } from "@/lib/os/task-query";
import { cx, Input, Select } from "../admin-ui";

/** Edits one field's value; an empty value clears it (onChange(null)). */
export function FieldInput({ field, value, onChange, compact, id }: { field: TaskField; value: FieldValue | undefined; onChange: (v: FieldValue | null) => void; compact?: boolean; id?: string }) {
  const size = compact ? "h-7 text-[12.5px]" : "";
  const label = field.name;
  switch (field.kind) {
    case "checkbox":
      return <input id={id} type="checkbox" aria-label={label} checked={value === true} onChange={(e) => onChange(e.target.checked ? true : null)} className="size-4 accent-[var(--a-accent)]" />;
    case "select":
      return (
        <Select id={id} aria-label={label} value={value === undefined ? "" : String(value)} onChange={(e) => onChange(e.target.value || null)} className={cx("w-auto min-w-28", size)}>
          <option value="">—</option>
          {[...field.options, ...(value !== undefined && !field.options.includes(String(value)) ? [String(value)] : [])].map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </Select>
      );
    case "date":
      return <Input id={id} type="date" aria-label={label} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || null)} className={cx("w-40", size)} />;
    case "number":
      return (
        <Input
          id={id}
          key={String(value ?? "")}
          type="number"
          step="any"
          aria-label={label}
          defaultValue={typeof value === "number" ? value : ""}
          onBlur={(e) => {
            const v = e.target.value.trim();
            const next = v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
            if (next !== (value ?? null)) onChange(next);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className={cx("w-24", size)}
        />
      );
    case "text":
      return (
        <Input
          id={id}
          key={String(value ?? "")}
          aria-label={label}
          maxLength={200}
          defaultValue={typeof value === "string" ? value : ""}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v !== (value ?? "")) onChange(v || null);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className={cx("min-w-0", compact ? "w-36" : "w-full", size)}
        />
      );
  }
}

/** The fields a task has set, as quiet chips: "Stage: Review", "Billable". */
export function FieldChips({ task, fields }: { task: Task; fields: TaskField[] }) {
  const set = fields.map((f) => [f, fieldValue(task, f)] as const).filter(([f, v]) => v !== undefined && !(f.kind === "checkbox" && v !== true));
  if (!set.length) return null;
  return (
    <>
      {set.map(([f, v]) => (
        <span key={f.id} className="inline-flex items-center rounded-full border border-a-line px-1.5 text-[11.5px] leading-[18px] text-a-muted" data-field={f.name}>
          {f.kind === "checkbox" ? f.name : `${f.name}: ${showValue(f, v)}`}
        </span>
      ))}
    </>
  );
}
