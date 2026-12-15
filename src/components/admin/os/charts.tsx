"use client";

// Small, dependency-free charts for the admin. One series each, in the
// accent colour; thin marks rounded at the data end; a recessive grid; a
// tooltip on hover; and every chart has a table view for screen readers and
// anyone who'd rather read numbers.
import { useLayoutEffect, useRef, useState } from "react";
import { cx } from "../admin-ui";

export const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

export type Column = { key: string; label: string; value: number; tip: string };

/** Vertical columns over categories or days. Labels under the first, middle and last (or all when few). */
export function Columns({ data, title, height = 140, valueHeader = "Value" }: { data: Column[]; title: string; height?: number; valueHeader?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const few = data.length <= 12;
  const labelled = new Set(few ? data.map((d) => d.key) : [data[0]?.key, data[Math.floor(data.length / 2)]?.key, data.at(-1)?.key]);
  return (
    <figure className="m-0">
      <div className="relative" style={{ height }} role="img" aria-label={`${title}: highest ${max}`}>
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-a-line" aria-hidden />
        <span className="pointer-events-none absolute -top-2 right-0 bg-a-panel pl-1 text-[11px] text-a-faint tabular-nums" aria-hidden>
          {max}
        </span>
        <div className="absolute inset-0 flex items-end gap-[2px] border-b border-a-line-strong">
          {data.map((d, i) => (
            <div key={d.key} className="group relative flex h-full min-w-0 flex-1 items-end hover:bg-a-hover/60">
              {d.value > 0 && <div className="w-full rounded-t-[4px] bg-a-accent" style={{ height: `${Math.max(1.5, (d.value / max) * 100)}%` }} />}
              <div
                className={cx(
                  "pointer-events-none invisible absolute bottom-full z-10 mb-1.5 rounded-md border border-a-line bg-a-panel px-2 py-1 text-[11.5px] whitespace-nowrap shadow-a group-hover:visible",
                  i < data.length / 3 ? "left-0" : i > (data.length * 2) / 3 ? "right-0" : "left-1/2 -translate-x-1/2",
                )}
                role="tooltip"
              >
                {d.tip}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1 flex gap-[2px] text-[11px] text-a-muted" aria-hidden>
        {data.map((d) => (
          <span key={d.key} className={cx("min-w-0 flex-1 text-center", !few && "overflow-visible whitespace-nowrap")}>
            {labelled.has(d.key) ? d.label : ""}
          </span>
        ))}
      </div>
      <TableView caption={title} head={["", valueHeader]} rows={data.map((d) => [d.label, String(d.value)])} />
    </figure>
  );
}

export function TableView({ caption, head, rows }: { caption: string; head: string[]; rows: string[][] }) {
  return (
    <details className="mt-2 text-[12px] text-a-muted">
      <summary className="w-fit cursor-pointer select-none hover:text-a-text">Show as a table</summary>
      <div className="mt-2 max-h-64 overflow-auto rounded-md border border-a-line">
        <table className="w-full text-left text-[12px]">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-a-sunken text-a-text">
            <tr>
              {head.map((h) => (
                <th key={h} scope="col" className="px-2 py-1 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.join("|")} className="border-t border-a-line">
                {r.map((c, i) => (
                  <td key={i} className={cx("px-2 py-1", i > 0 && "tabular-nums")}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** A ranked list with a thin bar showing each share of the top value. */
export function Ranking({ items, empty, format = (k) => k }: { items: { key: string; views: number }[]; empty: string; format?: (key: string) => React.ReactNode }) {
  if (!items.length) return <p className="px-4 py-6 text-center text-[12.5px] text-a-muted">{empty}</p>;
  const max = items[0].views;
  return (
    <ol className="divide-y divide-a-line">
      {items.map((i) => (
        <li key={i.key} className="px-4 py-2" data-rank={i.key}>
          <div className="flex items-baseline gap-3 text-[13px]">
            <span className="min-w-0 flex-1 truncate">{format(i.key)}</span>
            <span className="text-a-muted tabular-nums">{i.views.toLocaleString()}</span>
          </div>
          <div className="mt-1 h-1 rounded-full bg-a-sunken" aria-hidden>
            <div className="h-1 rounded-full bg-a-accent/70" style={{ width: `${(i.views / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export type TrendPoint = { day: string; value: number | null; avg: number | null };

/**
 * Daily values as small dots and their 7-day average as a line, on a fixed
 * 1–5 scale. Hover anywhere for that day.
 */
export function Trend({ data, title, scale, height = 180 }: { data: TrendPoint[]; title: string; scale: readonly string[]; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const left = 64;
  const right = 8;
  const top = 8;
  const bottom = 22;
  const w = Math.max(0, width - left - right);
  const h = height - top - bottom;
  const x = (i: number) => left + (data.length <= 1 ? w / 2 : (i / (data.length - 1)) * w);
  const y = (v: number) => top + (1 - (v - 1) / (scale.length - 1)) * h;
  const segments: string[] = [];
  let cur = "";
  data.forEach((d, i) => {
    if (d.avg === null) {
      if (cur) segments.push(cur);
      cur = "";
      return;
    }
    cur += `${cur ? "L" : "M"}${x(i).toFixed(1)},${y(d.avg).toFixed(1)}`;
  });
  if (cur) segments.push(cur);
  const h0 = hover === null ? null : data[hover];
  const ticks = [0, Math.floor((data.length - 1) / 2), data.length - 1];

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (px < left - 4 || !w) return setHover(null);
    setHover(Math.max(0, Math.min(data.length - 1, Math.round(((px - left) / w) * (data.length - 1)))));
  };

  return (
    <figure className="m-0">
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={title} onPointerMove={onMove} onPointerLeave={() => setHover(null)} className="block touch-pan-y">
            {scale.map((label, i) => (
              <g key={label}>
                <line x1={left} x2={width - right} y1={y(i + 1)} y2={y(i + 1)} className="stroke-a-line" strokeDasharray={i === 0 ? undefined : "3 3"} />
                <text x={left - 8} y={y(i + 1)} dy="0.32em" textAnchor="end" className="fill-a-muted text-[11px]">
                  {label}
                </text>
              </g>
            ))}
            {ticks.map((i) =>
              data[i] ? (
                <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} className="fill-a-muted text-[11px]">
                  {shortDay(data[i].day)}
                </text>
              ) : null,
            )}
            {data.map((d, i) => (d.value === null ? null : <circle key={d.day} cx={x(i)} cy={y(d.value)} r={2.5} className="fill-a-faint" />))}
            {segments.map((s) => (
              <path key={s} d={s} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-a-accent" />
            ))}
            {h0 && hover !== null && (
              <g pointerEvents="none">
                <line x1={x(hover)} x2={x(hover)} y1={top} y2={top + h} className="stroke-a-line-strong" />
                {h0.avg !== null && <circle cx={x(hover)} cy={y(h0.avg)} r={4} strokeWidth={2} className="fill-a-accent stroke-a-panel" />}
              </g>
            )}
          </svg>
        )}
        {h0 && hover !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-md border border-a-line bg-a-panel px-2 py-1 text-[11.5px] whitespace-nowrap shadow-a"
            style={{ left: Math.min(Math.max(0, x(hover) - 70), Math.max(0, width - 150)) }}
            role="tooltip"
          >
            <span className="font-medium">{shortDay(h0.day)}</span>
            {" · "}
            {h0.value === null ? "no check-in" : `${scale[h0.value - 1]} (${h0.value})`}
            {h0.avg !== null && ` · week ${h0.avg}`}
          </div>
        )}
      </div>
      <p className="mt-1 flex items-center gap-3 text-[11.5px] text-a-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-a-accent" aria-hidden /> 7-day average
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-1.5 rounded-full bg-a-faint" aria-hidden /> each check-in
        </span>
      </p>
      <TableView caption={title} head={["Day", "Mood", "7-day average"]} rows={data.filter((d) => d.value !== null || d.avg !== null).map((d) => [shortDay(d.day), d.value === null ? "–" : String(d.value), d.avg === null ? "–" : String(d.avg)])} />
    </figure>
  );
}

export type LinePoint = { key: string; label: string; value: number };

/**
 * One series as a line over time, on its own scale (a zero line when it
 * crosses zero). `projected` draws it dashed: a forecast, not history.
 * Hover anywhere for that point.
 */
export function LineChart({ data, title, format, projected = false, height = 180, valueHeader = "Value" }: { data: LinePoint[]; title: string; format: (v: number) => string; projected?: boolean; height?: number; valueHeader?: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const left = 8;
  const right = 8;
  const top = 18;
  const bottom = 22;
  const values = data.map((d) => d.value);
  // The data's own range (balances needn't start at zero), a little padded.
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi === lo) [lo, hi] = [lo - 1, hi + 1];
  const pad = (hi - lo) * 0.08;
  lo -= pad;
  hi += pad;
  const w = Math.max(0, width - left - right);
  const h = height - top - bottom;
  const x = (i: number) => left + (data.length <= 1 ? w / 2 : (i / (data.length - 1)) * w);
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * h;
  const path = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join("");
  const crosses = lo < 0 && hi > 0;
  const ticks = [0, Math.floor((data.length - 1) / 2), data.length - 1];
  const maxI = values.indexOf(Math.max(...values));
  const minI = values.indexOf(Math.min(...values));
  const h0 = hover === null ? null : data[hover];

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!w) return;
    setHover(Math.max(0, Math.min(data.length - 1, Math.round(((e.clientX - r.left - left) / w) * (data.length - 1)))));
  };

  return (
    <figure className="m-0">
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && data.length > 0 && (
          <svg width={width} height={height} role="img" aria-label={`${title}: from ${format(data[0].value)} to ${format(data.at(-1)!.value)}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)} className="block touch-pan-y">
            <line x1={left} x2={width - right} y1={top + h} y2={top + h} className="stroke-a-line" />
            {crosses && <line x1={left} x2={width - right} y1={y(0)} y2={y(0)} className="stroke-a-line-strong" strokeDasharray="3 3" />}
            {ticks.map((i) =>
              data[i] ? (
                <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} className="fill-a-muted text-[11px]">
                  {data[i].label}
                </text>
              ) : null,
            )}
            <path d={path} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={projected ? "5 4" : undefined} className="stroke-a-accent" />
            {/* Selective labels: the highest and lowest points only. */}
            {[...new Set([maxI, minI])].map((i) => (
              <text key={i} x={Math.min(Math.max(x(i), left + 30), width - right - 30)} y={y(data[i].value) + (i === maxI ? -7 : 14)} textAnchor="middle" className="fill-a-muted text-[11px] tabular-nums">
                {format(data[i].value)}
              </text>
            ))}
            {h0 && hover !== null && (
              <g pointerEvents="none">
                <line x1={x(hover)} x2={x(hover)} y1={top} y2={top + h} className="stroke-a-line-strong" />
                <circle cx={x(hover)} cy={y(h0.value)} r={4} strokeWidth={2} className="fill-a-accent stroke-a-panel" />
              </g>
            )}
          </svg>
        )}
        {h0 && hover !== null && (
          <div className="pointer-events-none absolute top-0 z-10 rounded-md border border-a-line bg-a-panel px-2 py-1 text-[11.5px] whitespace-nowrap shadow-a" style={{ left: Math.min(Math.max(0, x(hover) - 70), Math.max(0, width - 160)) }} role="tooltip">
            <span className="font-medium">{h0.label}</span> · <span className="tabular-nums">{format(h0.value)}</span>
          </div>
        )}
      </div>
      <TableView caption={title} head={["", valueHeader]} rows={data.map((d) => [d.label, format(d.value)])} />
    </figure>
  );
}

export type PairColumn = { key: string; label: string; a: number; b: number };

/** Two series side by side per period (e.g. money in and out), with a legend. */
export function PairColumns({ data, title, names, format, height = 160 }: { data: PairColumn[]; title: string; names: [string, string]; format: (v: number) => string; height?: number }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b]));
  return (
    <figure className="m-0">
      <p className="mb-2 flex items-center gap-3 text-[11.5px] text-a-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-[3px] bg-a-accent" aria-hidden /> {names[0]}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-[3px] bg-a-series-2" aria-hidden /> {names[1]}
        </span>
      </p>
      <div className="relative" style={{ height }} role="img" aria-label={`${title}: highest ${format(max)}`}>
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-a-line" aria-hidden />
        <span className="pointer-events-none absolute -top-2 right-0 bg-a-panel pl-1 text-[11px] text-a-faint tabular-nums" aria-hidden>
          {format(max)}
        </span>
        <div className="absolute inset-0 flex items-end gap-1.5 border-b border-a-line-strong">
          {data.map((d, i) => (
            <div key={d.key} className="group relative flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] hover:bg-a-hover/60">
              {(
                [
                  [d.a, "bg-a-accent"],
                  [d.b, "bg-a-series-2"],
                ] as const
              ).map(([v, c], j) => (
                <div key={j} className="flex h-full max-w-5 min-w-0 flex-1 items-end">
                  {v > 0 && <div className={cx("w-full rounded-t-[4px]", c)} style={{ height: `${Math.max(1.5, (v / max) * 100)}%` }} />}
                </div>
              ))}
              <div className={cx("pointer-events-none invisible absolute bottom-full z-10 mb-1.5 rounded-md border border-a-line bg-a-panel px-2 py-1 text-[11.5px] whitespace-nowrap shadow-a group-hover:visible", i < data.length / 3 ? "left-0" : i > (data.length * 2) / 3 ? "right-0" : "left-1/2 -translate-x-1/2")} role="tooltip">
                <span className="font-medium">{d.label}</span> · {names[0]} {format(d.a)} · {names[1]} {format(d.b)}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1 flex gap-1.5 text-[11px] text-a-muted" aria-hidden>
        {data.map((d) => (
          <span key={d.key} className="min-w-0 flex-1 text-center">
            {d.label}
          </span>
        ))}
      </div>
      <TableView caption={title} head={["", ...names]} rows={data.map((d) => [d.label, format(d.a), format(d.b)])} />
    </figure>
  );
}
