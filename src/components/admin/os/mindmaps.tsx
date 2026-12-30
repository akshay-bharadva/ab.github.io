"use client";

import "@xyflow/react/dist/style.css";
import { Background, Controls, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type Node, type NodeChangeset, type NodeProps } from "@xyflow/react";
import { ArrowLeft, CheckSquare, ChevronsDownUp, CornerDownRight, FileText, ListTree, Network, Plus, Redo2, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createContext, memo, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ConflictError } from "@/lib/admin/content";
import { dropKept, keepUnsaved, peekKept } from "@/lib/admin/kept";
import { deleteRow, getRow, insertRow, listTitles, updateRow } from "@/lib/os/db";
import { addTask } from "@/lib/os/task-automation";
import { useRuleNotice } from "./rule-notice";
import { formatDay } from "@/lib/os/memories";
import { dayKey } from "@/lib/os/mind";
import { addChild, addSibling, childrenOf, descendantCounts, kidsIndex, layout, MAX_NODES, neighbour, nodeWidth, outline, remove, reparent, repair, rootOf, shift, update, visible, type MapNode, type MindMap, type Placed, type Side } from "@/lib/os/mindmap";
import { Shell } from "../admin-shell";
import { Button, cx, EmptyState, focusField, IconButton, Input, Notice, PageHead, Skeleton, useUnsavedGuard } from "../admin-ui";
import { GateNotice } from "../screens";
import { useAdminGate } from "../use-admin-gate";
import { OsProblem } from "./shared";

export function MindMapsScreen() {
  return (
    <Suspense fallback={<Skeleton className="h-60" />}>
      <MindMaps />
    </Suspense>
  );
}

function MindMaps() {
  const { screen, error } = useAdminGate(["ready"]);
  const id = useSearchParams().get("id");
  if (screen !== "ready") return <GateNotice screen={screen} error={error} />;
  return id ? (
    <ReactFlowProvider>
      <Editor key={id} id={id} />
    </ReactFlowProvider>
  ) : (
    <Maps />
  );
}

function Maps() {
  const router = useRouter();
  const [maps, setMaps] = useState<Awaited<ReturnType<typeof listTitles>> | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [today] = useState(() => dayKey(new Date()));

  useEffect(() => {
    let live = true;
    listTitles("mindmaps").then((m) => live && setMaps(m), (e) => live && setError(e));
    return () => {
      live = false;
    };
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = title.trim() || "Central idea";
    try {
      const m = (await insertRow("mindmaps", { title: t, nodes: [{ id: crypto.randomUUID(), text: t, parent: null, order: 0 }] })) as MindMap;
      router.push(`/admin/mindmaps/?id=${m.id}`);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <Shell title="Mind maps" crumbs={[{ label: "Grow" }]}>
      <PageHead title="Mind maps" lede="Branch out from one idea. Tab adds a child, Enter a sibling; drag a node onto another to move its branch. Any idea can become a task or a note." />
      <OsProblem error={error} />
      <form onSubmit={create} className="mb-5 flex max-w-md gap-2" aria-label="New mind map">
        <Input aria-label="Central idea" placeholder="Central idea, e.g. Next year" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
        <Button type="submit" icon={<Plus className="size-3.5" />}>
          New map
        </Button>
      </form>
      {maps === null ? (
        !error && <Skeleton className="h-40" />
      ) : maps.length === 0 ? (
        <EmptyState icon={<Network className="size-5" />} title="No maps yet" action={<Button size="sm" variant="secondary" onClick={() => focusField('[aria-label="Central idea"]')}>Start a map</Button>}>
          Start with a question you keep turning over, or a plan with many parts.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="maps">
          {[...maps]
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
            .map((m) => (
              <li key={m.id} data-map={m.title} className="group relative a-card hover:border-a-line-strong">
                <Link href={`/admin/mindmaps/?id=${m.id}`} className="block px-4 py-3.5">
                  <span className="block truncate text-[14px] font-medium">{m.title}</span>
                  <span className="block text-[12px] text-a-muted">Edited {formatDay(dayKey(new Date(m.updated_at)), today)}</span>
                </Link>
                {confirm === m.id ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-a-line px-4 py-2 text-[12px]">
                    <span>Delete this map? Tasks and notes made from it stay.</span>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={async () => {
                        try {
                          await deleteRow("mindmaps", m.id);
                          setMaps((xs) => xs?.filter((x) => x.id !== m.id) ?? null);
                        } catch (e) {
                          setError(e);
                        }
                      }}
                    >
                      Delete
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                      Keep
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-label={`Delete ${m.title}`}
                    onClick={() => setConfirm(m.id)}
                    className="absolute top-2.5 right-2.5 grid size-7 place-items-center rounded-md text-a-faint opacity-0 group-hover:opacity-100 hover:bg-a-hover focus:opacity-100 pointer-coarse:opacity-100"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </li>
            ))}
        </ul>
      )}
    </Shell>
  );
}

// ── Editor ───────────────────────────────────────────────────────────────
//
// Performance notes (maps can hold 2000 ideas):
// - Node objects are cached and reused when nothing about them changed, so
//   React Flow and the memoised <Idea> skip untouched nodes.
// - Measured sizes are fed back in; without them React Flow re-measures (and
//   briefly hides) every node on every change.
// - The edit context never changes identity, so typing in one idea doesn't
//   re-render the others.
// - Tree helpers share one child index per change (linear, not quadratic).

type IdeaData = { node: MapNode; hidden: number; editing: boolean; initial: string | null; root: boolean; side: Side; target: boolean };
type Ctx = { commit: (id: string, text: string, then?: "child" | "sibling") => void; cancel: () => void; startEdit: (id: string) => void };
const EditCtx = createContext<Ctx | null>(null);

const darkMode = {
  subscribe(cb: () => void) {
    window.addEventListener("admin-mode-change", cb);
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", cb);
    return () => {
      window.removeEventListener("admin-mode-change", cb);
      mq.removeEventListener("change", cb);
    };
  },
  get: () => document.querySelector<HTMLElement>(".admin-app")?.dataset.mode === "dark",
};

const HANDLE = "!pointer-events-none !opacity-0";

const Idea = memo(function Idea({ id, data, selected }: NodeProps<Node<IdeaData>>) {
  const ctx = useContext(EditCtx)!;
  const { node, hidden, editing, initial, root, target } = data;
  return (
    <div
      className={cx(
        "rounded-xl border px-3 py-2 text-[13px] leading-snug shadow-sm",
        root ? "border-a-text bg-a-text font-semibold text-a-bg" : "border-a-line bg-a-panel text-a-text",
        selected && !root && "border-a-accent ring-2 ring-a-accent/40",
        selected && root && "ring-2 ring-a-accent/40 ring-offset-2 ring-offset-a-bg",
        target && "ring-2 ring-a-ok ring-offset-2 ring-offset-a-bg",
      )}
      style={{ width: nodeWidth(node.text) + (editing ? 40 : 0) }}
      data-idea={node.text}
      onDoubleClick={() => ctx.startEdit(id)}
    >
      <Handle id="l" type="target" position={Position.Left} isConnectable={false} className={HANDLE} />
      <Handle id="r" type="target" position={Position.Right} isConnectable={false} className={HANDLE} />
      <Handle id="sl" type="source" position={Position.Left} isConnectable={false} className={HANDLE} />
      <Handle id="sr" type="source" position={Position.Right} isConnectable={false} className={HANDLE} />
      {editing ? (
        <EditBox id={id} initial={initial ?? node.text} replace={initial !== null} ctx={ctx} />
      ) : (
        <span className="flex items-center gap-1.5">
          <span className="min-w-0 flex-1 break-words">{node.text || <span className="opacity-50">…</span>}</span>
          {node.task_id && <CheckSquare className="size-3.5 shrink-0 opacity-70" aria-label="Has a task" />}
          {node.note_id && <FileText className="size-3.5 shrink-0 opacity-70" aria-label="Has a note" />}
          {hidden > 0 && <span className={cx("shrink-0 rounded-full px-1.5 text-[11px]", root ? "bg-white/20" : "bg-a-sunken text-a-muted")}>+{hidden}</span>}
        </span>
      )}
    </div>
  );
});
const nodeTypes = { idea: Idea };

/** Mounted fresh each time editing starts. Typing on a selected idea starts here with that letter. */
function EditBox({ id, initial, replace, ctx }: { id: string; initial: string; replace: boolean; ctx: Ctx }) {
  const [text, setText] = useState(initial);
  const done = useRef(false);
  const ref = useRef<HTMLInputElement>(null);
  // React Flow keeps a new node hidden until it has measured it, and a hidden
  // input can't take focus. Focus once it shows, just after a frame is painted:
  // focusing earlier forces the browser to lay out the whole map there and then.
  // Letters typed in the meantime are kept, so fast typing loses nothing.
  useEffect(() => {
    let tries = 0;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const typedEarly = (e: KeyboardEvent) => {
      const el = ref.current;
      if (!el || document.activeElement === el || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      setText((t) => (replace || t !== initial ? t + e.key : e.key));
    };
    window.addEventListener("keydown", typedEarly, true);
    const tryFocus = () => {
      const el = ref.current;
      if (!el || document.activeElement === el) return;
      if (el.closest<HTMLElement>(".react-flow__node")?.style.visibility === "hidden") {
        if (tries++ < 60) frame = requestAnimationFrame(tryFocus);
        return;
      }
      timer = setTimeout(() => {
        el.focus({ preventScroll: true });
        if (replace || el.value !== initial) el.setSelectionRange(el.value.length, el.value.length);
        else el.select();
        window.removeEventListener("keydown", typedEarly, true);
      });
    };
    frame = requestAnimationFrame(tryFocus);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener("keydown", typedEarly, true);
    };
  }, [replace, initial]);
  const commit = (then?: "child" | "sibling") => {
    if (done.current) return; // Enter commits, then the blur that follows must not commit again
    done.current = true;
    ctx.commit(id, text, then);
  };
  return (
    <input
      ref={ref}
      aria-label="Idea"
      value={text}
      maxLength={500}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => commit()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") commit();
        else if (e.key === "Tab") {
          e.preventDefault();
          commit("child");
        } else if (e.key === "Escape") {
          done.current = true;
          ctx.cancel();
        }
      }}
      className="nodrag w-full bg-transparent outline-none a-bare"
    />
  );
}

type Status = "saved" | "saving" | "unsaved" | "failed" | "conflict";
type Editing = { id: string; initial: string | null } | null;

/**
 * React Flow node objects, reused while nothing about an idea changed, so
 * untouched ideas skip re-rendering. Keyed by the idea object itself: every
 * edit makes a new one, and old entries are garbage-collected.
 */
const CONTAIN = { contain: "layout style" } as const;
const nodeCache = new WeakMap<MapNode, { key: string; measured: unknown; node: Node<IdeaData> }>();
function flowNode(n: MapNode, x: number, y: number, data: Omit<IdeaData, "node">, selected: boolean, measured: { width: number; height: number } | undefined): Node<IdeaData> {
  const key = `${x}|${y}|${selected}|${data.hidden}|${data.editing}|${data.initial}|${data.side}|${data.target}`;
  const hit = nodeCache.get(n);
  if (hit && hit.key === key && hit.measured === measured) return hit.node;
  // contain: changes inside one idea never make the browser re-lay-out the others.
  const node: Node<IdeaData> = { id: n.id, type: "idea", position: { x, y }, data: { node: n, ...data }, selected, draggable: n.parent !== null && !data.editing, measured, style: CONTAIN };
  nodeCache.set(n, { key, measured, node });
  return node;
}

function Editor({ id }: { id: string }) {
  const notice = useRuleNotice();
  const dark = useSyncExternalStore(darkMode.subscribe, darkMode.get, () => false);
  const flow = useReactFlow<Node<IdeaData>>();
  const [map, setMap] = useState<MindMap | null>(null);
  const [nodes, setNodes] = useState<MapNode[]>([]);
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; target: string | null } | null>(null);
  const [measured, setMeasured] = useState<Map<string, { width: number; height: number }>>(() => new Map());
  const [error, setError] = useState<unknown>(null);
  const [status, setStatus] = useState<Status>("saved");
  const [restored, setRestored] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const past = useRef<MapNode[][]>([]);
  const future = useRef<MapNode[][]>([]);
  const updatedAt = useRef("");
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<{ nodes: MapNode[]; title: string }>({ nodes: [], title: "" });
  const statusRef = useRef<Status>("saved");
  const wrap = useRef<HTMLDivElement>(null);

  const setStatusOnce = useCallback((s: Status) => {
    if (statusRef.current === s || statusRef.current === "conflict") return;
    statusRef.current = s;
    setStatus(s);
  }, []);

  useEffect(() => {
    let live = true;
    getRow("mindmaps", id).then((m) => {
      if (!live) return;
      if (!m) return setError(new Error("That map isn’t there any more."));
      // Changes that couldn't be saved when this map was last left come back.
      const kept = peekKept<{ nodes: MapNode[]; title: string }>(`map:${id}`);
      dropKept(`map:${id}`);
      const fixed = kept?.nodes ?? repair(Array.isArray(m.nodes) ? m.nodes : [], m.title);
      updatedAt.current = m.updated_at;
      latest.current = { nodes: fixed, title: kept?.title ?? m.title };
      setMap(m);
      setNodes(fixed);
      setTitle(latest.current.title);
      setSelected(rootOf(fixed).id);
      if (kept) setRestored(true);
    }, (e) => live && setError(e));
    return () => {
      live = false;
    };
  }, [id]);

  // One save at a time: each needs the updated_at the previous one returned,
  // or the database takes it for a change from another device.
  const inFlight = useRef(false);
  const again = useRef(false);
  const save = useCallback(async (): Promise<void> => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    if (inFlight.current) {
      again.current = true; // picked up when the current save returns
      return;
    }
    inFlight.current = true;
    try {
      for (;;) {
        if ((statusRef.current as Status) === "conflict") return;
        setStatusOnce("saving");
        const sent = latest.current;
        try {
          const row = (await updateRow("mindmaps", id, { nodes: sent.nodes, title: sent.title }, updatedAt.current)) as MindMap;
          updatedAt.current = row.updated_at;
          setError(null);
        } catch (e) {
          if (e instanceof ConflictError) setStatusOnce("conflict");
          else {
            setStatusOnce("failed"); // Try again, the next change, coming back online or leaving tries again
            setError(e);
          }
          return;
        }
        // Anything that changed while that save was on its way goes next.
        const more = again.current || latest.current !== sent;
        again.current = false;
        if (!more || pending.current) {
          setStatusOnce(pending.current ? "unsaved" : "saved");
          return;
        }
      }
    } finally {
      inFlight.current = false;
    }
  }, [id, setStatusOnce]);

  const schedule = useCallback(() => {
    setStatusOnce("unsaved");
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void save(), 800);
  }, [save, setStatusOnce]);

  const retry = useCallback(() => void save(), [save]);
  useUnsavedGuard(status === "unsaved" || status === "saving" || status === "failed", retry);
  useEffect(() => {
    if (restored) schedule();
  }, [restored, schedule]);

  // Save before the page goes away. Leaving the map with changes that still
  // won't save holds them for this tab (see kept.ts).
  useEffect(() => {
    const flush = () => {
      if (pending.current) void save();
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      const s = statusRef.current as Status;
      if (!pending.current && s !== "unsaved" && s !== "failed") return;
      const held = async () => {
        await save();
        return (statusRef.current as Status) === "saved";
      };
      void held().then((ok) => !ok && (statusRef.current as Status) !== "conflict" && keepUnsaved(`map:${id}`, latest.current, held));
    };
  }, [save, id]);

  /** Every change goes through here: undo history, autosave. */
  const change = (next: MapNode[] | null, select?: string | null) => {
    if (!next || statusRef.current === "conflict") return;
    if (next.length > MAX_NODES) return setNote(`A map holds up to ${MAX_NODES} ideas.`);
    past.current = [...past.current.slice(-99), latest.current.nodes];
    future.current = [];
    latest.current = { ...latest.current, nodes: next };
    setNodes(next);
    if (select !== undefined) setSelected(select);
    setNote(null);
    schedule();
  };
  const travel = (from: MapNode[][], to: MapNode[][]) => {
    const prev = from.pop();
    if (!prev) return;
    to.push(latest.current.nodes);
    latest.current = { ...latest.current, nodes: prev };
    setNodes(prev);
    if (selected && !prev.some((n) => n.id === selected)) setSelected(rootOf(prev).id);
    schedule();
  };
  const undo = () => travel(past.current, future.current);
  const redo = () => travel(future.current, past.current);

  const add = (kind: "child" | "sibling", from = selected) => {
    if (!from) return;
    const nid = crypto.randomUUID();
    change(kind === "child" ? addChild(latest.current.nodes, from, nid) : addSibling(latest.current.nodes, from, nid), nid);
    setEditing({ id: nid, initial: null });
  };
  const removeSelected = () => {
    const node = nodes.find((n) => n.id === selected);
    if (!node || node.parent === null) return;
    const siblings = childrenOf(nodes, node.parent);
    const i = siblings.findIndex((s) => s.id === node.id);
    change(remove(nodes, node.id), siblings[i + 1]?.id ?? siblings[i - 1]?.id ?? node.parent);
  };

  // Handlers read the latest render through a ref, so the context object
  // passed to every idea never changes identity.
  const actions = useRef<Ctx | null>(null);
  const handlers: Ctx = {
    commit: (nid, text, then) => {
      setEditing(null);
      const node = latest.current.nodes.find((n) => n.id === nid);
      if (node && node.text !== text.trim()) change(update(latest.current.nodes, nid, { text: text.trim() }));
      if (then) add(then, nid);
      else wrap.current?.focus();
    },
    cancel: () => {
      setEditing(null);
      wrap.current?.focus();
    },
    startEdit: (nid) => {
      setSelected(nid);
      setEditing({ id: nid, initial: null });
    },
  };
  useEffect(() => {
    actions.current = handlers;
  });
  const ctx = useMemo<Ctx>(() => ({ commit: (...a) => actions.current?.commit(...a), cancel: () => actions.current?.cancel(), startEdit: (n) => actions.current?.startEdit(n) }), []);

  const kids = useMemo(() => kidsIndex(nodes), [nodes]);
  const shown = useMemo(() => (nodes.length ? visible(nodes, kids) : []), [nodes, kids]);
  const counts = useMemo(() => descendantCounts(nodes, kids), [nodes, kids]);
  const positions = useMemo(() => (nodes.length ? layout(nodes) : new Map<string, Placed>()), [nodes]);

  const makeTask = async () => {
    const node = nodes.find((n) => n.id === selected);
    if (!node?.text || node.task_id) return;
    try {
      const { task: t, ran } = await addTask({ title: node.text.slice(0, 300) });
      notice(ran);
      change(update(latest.current.nodes, node.id, { task_id: t.id }));
      setNote(`Added “${node.text}” to Tasks.`);
    } catch (e) {
      setError(e);
    }
  };
  const makeNote = async () => {
    const node = nodes.find((n) => n.id === selected);
    if (!node?.text || node.note_id) return;
    try {
      const n = (await insertRow("notes", { title: node.text.slice(0, 200), body_md: outline(nodes, node.id) })) as { id: string };
      change(update(latest.current.nodes, node.id, { note_id: n.id }));
      setNote(`Saved “${node.text}”${kids.get(node.id)?.length ? " and its branch" : ""} as a note.`);
    } catch (e) {
      setError(e);
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (editing || !selected || e.target !== e.currentTarget) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      return e.shiftKey ? redo() : undo();
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      return redo();
    }
    if (e.key === "Tab") {
      e.preventDefault();
      add("child");
    } else if (e.key === "Enter") {
      e.preventDefault();
      add("sibling");
    } else if (e.key === "F2") {
      e.preventDefault();
      setEditing({ id: selected, initial: null });
    } else if (e.key.length === 1 && !mod && !e.altKey && e.key !== " ") {
      // Typing on a selected idea replaces its text, starting with this letter.
      e.preventDefault();
      setEditing({ id: selected, initial: e.key });
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      removeSelected();
    } else if (e.key === " ") {
      e.preventDefault();
      const n = nodes.find((x) => x.id === selected);
      if (n && kids.get(n.id)?.length) change(update(nodes, n.id, { collapsed: !n.collapsed }));
    } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      change(shift(nodes, selected, e.key === "ArrowUp" ? -1 : 1));
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const next = neighbour(shown, selected, e.key as "ArrowLeft", positions);
      if (next) setSelected(next);
    }
  };

  const flowNodes = useMemo(
    () =>
      shown.flatMap((n) => {
        const p = positions.get(n.id);
        if (!p) return [];
        const isEditing = editing?.id === n.id;
        const at = drag?.id === n.id ? drag : p;
        return [
          flowNode(
            n,
            at.x,
            at.y,
            { hidden: n.collapsed ? (counts.get(n.id) ?? 0) : 0, editing: isEditing, initial: isEditing ? editing!.initial : null, root: n.parent === null, side: p.side, target: drag?.target === n.id },
            selected === n.id,
            measured.get(n.id),
          ),
        ];
      }),
    [shown, positions, drag, editing, selected, counts, measured],
  );

  const flowEdges: Edge[] = useMemo(
    () =>
      shown.flatMap((n) => {
        const p = positions.get(n.id);
        if (!n.parent || !p) return [];
        const right = p.side === "right";
        return [{ id: `${n.parent}-${n.id}`, source: n.parent, target: n.id, sourceHandle: right ? "sr" : "sl", targetHandle: right ? "l" : "r", type: "smoothstep" }];
      }),
    [shown, positions],
  );

  const onNodesChange = (changes: NodeChangeset<Node<IdeaData>>) => {
    const sizes: [string, { width: number; height: number }][] = [];
    for (const c of changes.toArray()) {
      if (c.type === "dimensions" && c.dimensions) sizes.push([c.id, c.dimensions]);
      else if (c.type === "position" && c.position && c.dragging) {
        // Where would it land? Highlight the idea under it.
        const dragged = flow.getNode(c.id);
        const hit = dragged ? flow.getIntersectingNodes({ ...dragged, position: c.position }).find((x) => x.id !== c.id) : undefined;
        setDrag({ id: c.id, ...c.position, target: hit?.id ?? null });
      } else if (c.type === "select" && c.selected) setSelected(c.id);
    }
    // Functional update: React Flow can report sizes in several batches
    // before a re-render, and none may be lost (a node handed back without
    // its size counts as unmeasured and can't be dragged).
    if (sizes.length)
      setMeasured((prev) => {
        let next: typeof prev | null = null;
        for (const [id, d] of sizes) {
          const old = prev.get(id);
          if (old?.width !== d.width || old?.height !== d.height) (next ??= new Map(prev)).set(id, d);
        }
        return next ?? prev;
      });
  };


  // The map's size, tracked rather than measured on demand (measuring forces a layout).
  const size = useRef({ width: 0, height: 0 });
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => (size.current = { width: e.contentRect.width, height: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [map]);

  // Keep the selected idea on screen (new ideas, arrow keys), without changing the zoom.
  useEffect(() => {
    const p = selected ? positions.get(selected) : undefined;
    const box = size.current;
    if (!p || !box.width) return;
    const { x: vx, y: vy, zoom } = flow.getViewport();
    const w = (measured.get(selected!)?.width ?? 120) * zoom;
    const sx = p.x * zoom + vx;
    const sy = p.y * zoom + vy;
    const margin = 40;
    if (sx < margin || sy < margin || sx + w > box.width - margin || sy + 40 * zoom > box.height - margin) {
      void flow.setCenter(p.x + (measured.get(selected!)?.width ?? 120) / 2, p.y + 20, { zoom, duration: 200 });
    }
  }, [selected, positions, flow, measured]);

  if (error && !map) return <OsProblem error={error} />;
  if (!map) return <Skeleton className="h-[70vh]" />;
  const sel = nodes.find((n) => n.id === selected);

  return (
    <Shell title={title || "Mind map"} crumbs={[{ label: "Grow" }, { label: "Mind maps", href: "/admin/mindmaps/" }]} wide>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link href="/admin/mindmaps/" className="grid size-8 place-items-center rounded-lg text-a-muted hover:bg-a-hover hover:text-a-text" aria-label="All maps">
          <ArrowLeft className="size-4" />
        </Link>
        <Input
          aria-label="Map title"
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={(e) => {
            const t = e.currentTarget.value.trim() || "Untitled map";
            setTitle(t);
            if (t !== latest.current.title) {
              latest.current = { ...latest.current, title: t };
              schedule();
            }
          }}
          className="max-w-xs font-medium"
        />
        <div role="toolbar" aria-label="Map tools" className="flex flex-wrap items-center gap-1">
          <IconButton label="Add child (Tab)" onClick={() => add("child")} disabled={!sel} reason="Select an idea first">
            <CornerDownRight className="size-4" />
          </IconButton>
          <IconButton label="Add sibling (Enter)" onClick={() => add("sibling")} disabled={!sel} reason="Select an idea first">
            <Plus className="size-4" />
          </IconButton>
          <IconButton label="Collapse or expand (Space)" onClick={() => sel && change(update(nodes, sel.id, { collapsed: !sel.collapsed }))} disabled={!sel || !kids.get(sel.id)?.length} reason="Select an idea with ideas under it">
            <ChevronsDownUp className="size-4" />
          </IconButton>
          <IconButton label="Delete branch (Delete)" onClick={removeSelected} disabled={!sel || sel.parent === null} reason="Select an idea that isn’t the centre">
            <Trash2 className="size-4" />
          </IconButton>
          <span className="mx-1 h-5 w-px bg-a-line" aria-hidden />
          <IconButton label="Undo" onClick={undo}>
            <Undo2 className="size-4" />
          </IconButton>
          <IconButton label="Redo" onClick={redo}>
            <Redo2 className="size-4" />
          </IconButton>
          <IconButton label="Fit to screen" onClick={() => flow.fitView({ padding: 0.2, duration: 300 })}>
            <ListTree className="size-4" />
          </IconButton>
          <span className="mx-1 h-5 w-px bg-a-line" aria-hidden />
          <Button size="sm" variant="secondary" icon={<CheckSquare className="size-3.5" />} onClick={makeTask} disabled={!sel?.text || Boolean(sel?.task_id)} reason="Select an idea with text that isn’t a task yet">
            {sel?.task_id ? "Is a task" : "Make task"}
          </Button>
          <Button size="sm" variant="secondary" icon={<FileText className="size-3.5" />} onClick={makeNote} disabled={!sel?.text || Boolean(sel?.note_id)} reason="Select an idea with text that isn’t a note yet">
            {sel?.note_id ? "Is a note" : "Make note"}
          </Button>
        </div>
        <span className={cx("ml-auto text-[12px]", status === "failed" ? "font-medium text-a-bad" : "text-a-muted")} aria-live="polite" data-testid="map-status" data-status={status}>
          {status === "saved" ? "Saved" : status === "saving" ? "Saving…" : status === "unsaved" ? "Not saved yet" : status === "failed" ? "Not saved" : ""}
        </span>
        {status === "failed" && (
          <Button size="sm" variant="secondary" onClick={retry}>
            Try again
          </Button>
        )}
      </div>
      {status === "conflict" && (
        <div className="mb-3">
          <Notice tone="warn">This map was changed in another tab or device, so saving here stopped. Reload the page to get the latest version.</Notice>
        </div>
      )}
      {note && (
        <p className="mb-2 text-[12.5px] text-a-muted" data-testid="map-note">
          {note}{" "}
          {note.includes("Tasks") && (
            <Link href="/admin/tasks/" className="text-a-accent underline">
              Open Tasks
            </Link>
          )}
          {note.includes("note") && (
            <Link href="/admin/notes/" className="text-a-accent underline">
              Open Notes
            </Link>
          )}
        </p>
      )}
      <OsProblem error={error} />
      <EditCtx.Provider value={ctx}>
        <div ref={wrap} tabIndex={0} onKeyDown={onKey} aria-label="Mind map. Arrow keys move, Tab adds a child, Enter a sibling, typing edits, Delete removes, Space collapses." className="h-[calc(100dvh-13.5rem)] min-h-[420px] overflow-hidden rounded-xl border border-a-line bg-a-bg outline-none focus-visible:ring-2 focus-visible:ring-a-accent/40" data-testid="map">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            forceColorMode={dark ? "dark" : "light"}
            onNodesChange={onNodesChange}
            onNodeClick={(_, n) => {
              setSelected(n.id);
              if (!editing) wrap.current?.focus();
            }}
            onPaneClick={() => wrap.current?.focus()}
            onNodeDragStop={(_, n) => {
              const target = drag?.target;
              setDrag(null);
              if (!target) return;
              const moved = reparent(latest.current.nodes, n.id, target);
              if (moved) change(moved, n.id);
              else setNote("A branch can’t go inside itself.");
            }}
            nodesConnectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            deleteKeyCode={null}
            selectionKeyCode={null}
            multiSelectionKeyCode={null}
            zoomOnDoubleClick={false}
            onlyRenderVisibleElements
            fitView
            fitViewOptions={{ padding: 0.2, maxZoom: 1.2, minZoom: 0.6 }}
            minZoom={0.15}
          >
            <Background gap={24} size={1} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
      </EditCtx.Provider>
      <p className="mt-2 text-[12px] text-a-faint">Tab: child · Enter: sibling · type or F2: edit · Arrows: move · Alt+↑↓: reorder · Space: collapse · Delete: remove · Ctrl+Z: undo · Drag onto another idea to move a branch.</p>
    </Shell>
  );
}
