"use client";
// The visual page editor: type and see the result, "/" for blocks, a handle
// beside each block to drag it or change it, a toolbar over selected text, and
// [[ to link a note. Loaded only when an editor opens; it reads and writes Markdown.
import { Extension, type Editor } from "@tiptap/core";
import { Placeholder } from "@tiptap/extensions";
import { NodeSelection, PluginKey } from "@tiptap/pm/state";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from "@tiptap/suggestion";
import { ArrowDown, ArrowUp, Bold, Code, CopyPlus, FileText, GripVertical, Heading1, Heading2, Heading3, Image as ImageIcon, Italic, Link2, List, ListChecks, ListOrdered, Minus, Plus, Quote, SquareCode, Strikethrough, Table, Trash2, Type } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cx } from "../admin-ui";
import { applyBlock, BLOCKS, blockStart, currentBlock, filterBlocks, moveBlock, type BlockId } from "./blocks";
import { baseExtensions, safeHref, tidy, type EditorKind } from "./extensions";

export { fitsVisual } from "./extensions";

const ICONS: Record<BlockId, typeof Type> = {
  text: Type,
  h1: Heading1,
  h2: Heading2,
  h3: Heading3,
  bullet: List,
  numbered: ListOrdered,
  todo: ListChecks,
  quote: Quote,
  code: SquareCode,
  divider: Minus,
  table: Table,
  image: ImageIcon,
  note: FileText,
};

// ── A tiny store, so the editor's plugins can drive React popups ─────────────
type Store<T> = { get: () => T; set: (v: T) => void; subscribe: (f: () => void) => () => void };
function createStore<T>(initial: T): Store<T> {
  let v = initial;
  const subs = new Set<() => void>();
  return {
    get: () => v,
    set(n) {
      v = n;
      subs.forEach((f) => f());
    },
    subscribe(f) {
      subs.add(f);
      return () => subs.delete(f);
    },
  };
}

type Option = { id: string; label: string; hint?: string; shortcut?: string; block?: BlockId };
type Popup = { kind: "slash" | "note"; el: HTMLElement; items: Option[]; index: number; pick: (o: Option) => void };
type Ask = { purpose: "link" | "image"; x: number; y: number; initial: string };

/** Suggestion popups: the plugin positions the element, React fills it. */
function popupRender(store: Store<Popup | null>, kind: Popup["kind"]) {
  return () => {
    let unmount: (() => void) | undefined;
    let el: HTMLElement | null = null;
    const show = (p: SuggestionProps<Option, Option>) => el && store.set({ kind, el, items: p.items, index: 0, pick: (o) => p.command(o) });
    return {
      onStart(p: SuggestionProps<Option, Option>) {
        el = document.createElement("div");
        el.style.zIndex = "60";
        unmount = p.mount(el);
        show(p);
      },
      onUpdate: show,
      onKeyDown({ event }: SuggestionKeyDownProps) {
        const s = store.get();
        if (!s || !s.items.length) return false;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          const n = s.items.length;
          store.set({ ...s, index: (s.index + (event.key === "ArrowDown" ? 1 : n - 1)) % n });
          return true;
        }
        if (event.key === "Enter" || event.key === "Tab") {
          s.pick(s.items[s.index]);
          return true;
        }
        return false;
      },
      onExit() {
        unmount?.();
        el = null;
        store.set(null);
      },
    };
  };
}

const SlashMenu = Extension.create<{ store: Store<Popup | null>; kind: EditorKind; onImage: () => void }>({
  name: "slashMenu",
  addOptions: () => ({ store: createStore<Popup | null>(null), kind: "post", onImage: () => {} }),
  addProseMirrorPlugins() {
    const { store, kind, onImage } = this.options;
    const offered = BLOCKS.filter((b) => kind === "note" || b.id !== "note");
    return [
      Suggestion<Option, Option>({
        editor: this.editor,
        char: "/",
        pluginKey: new PluginKey("slashMenu"),
        container: ".admin-app", // inside the admin theme, for its colours
        allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
        items: ({ query }) => filterBlocks(offered, query).map((b) => ({ id: b.id, label: b.label, hint: b.hint, shortcut: b.shortcut, block: b.id })),
        command: ({ editor, range, props }) => {
          editor.chain().focus().deleteRange(range).run();
          if (props.block === "image") onImage();
          else if (props.block) applyBlock(editor, props.block);
        },
        render: popupRender(store, "slash"),
      }),
    ];
  },
});

const NoteMenu = Extension.create<{ store: Store<Popup | null>; titles: () => string[] }>({
  name: "noteMenu",
  addOptions: () => ({ store: createStore<Popup | null>(null), titles: () => [] }),
  addProseMirrorPlugins() {
    const { store, titles } = this.options;
    return [
      Suggestion<Option, Option>({
        editor: this.editor,
        char: "[[",
        allowSpaces: true,
        pluginKey: new PluginKey("noteMenu"),
        container: ".admin-app",
        allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
        items: ({ query }) => {
          const q = query.trim().toLowerCase();
          const hits = titles()
            .filter((t) => t && t.toLowerCase().includes(q))
            .sort((a, b) => Number(!a.toLowerCase().startsWith(q)) - Number(!b.toLowerCase().startsWith(q)) || a.localeCompare(b))
            .slice(0, 8)
            .map((t): Option => ({ id: t, label: t }));
          if (q && !hits.some((h) => h.label.toLowerCase() === q)) hits.push({ id: query.trim(), label: query.trim(), hint: "Link a new note" });
          return hits;
        },
        command: ({ editor, range, props }) =>
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .insertContent([
              { type: "wikiLink", attrs: { title: props.id } },
              { type: "text", text: " " },
            ])
            .run(),
        render: popupRender(store, "note"),
      }),
    ];
  },
});

/** Ctrl+Shift+↑/↓ moves the block you're in, like Notion. */
const BlockKeys = Extension.create({
  name: "blockKeys",
  addKeyboardShortcuts() {
    const move = (dir: -1 | 1) => () => {
      moveBlock(this.editor, blockStart(this.editor.state.doc, this.editor.state.selection.from), dir);
      return true;
    };
    return { "Mod-Shift-ArrowUp": move(-1), "Mod-Shift-ArrowDown": move(1) };
  },
});

/**
 * What the editor's plugins call back into. It outlives renders (the editor is
 * built once), and is brought up to date after each render.
 */
class Bridge {
  onChange: (md: string) => void = () => {};
  onFollow?: (title: string) => void;
  titles: string[] = [];
  editor: Editor | null = null;
  ask: (purpose: Ask["purpose"]) => void = () => {};
  update(next: Partial<Bridge>) {
    Object.assign(this, next);
  }
}

/** Starts a block drag that ProseMirror finishes itself when it's dropped in the page. */
function startDrag(view: Editor["view"], pos: number, e: React.DragEvent) {
  const sel = NodeSelection.create(view.state.doc, pos);
  view.dispatch(view.state.tr.setSelection(sel));
  view.dragging = { slice: sel.content(), move: true } as typeof view.dragging;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", sel.node.textContent);
  const dom = view.nodeDOM(pos);
  if (dom instanceof HTMLElement) e.dataTransfer.setDragImage(dom, 0, 0);
}

// ── The editor ────────────────────────────────────────────────────────────────
export function VisualEditor({
  value,
  onChange,
  kind,
  label,
  placeholder,
  titles,
  onFollow,
  autoFocus,
}: {
  value: string;
  onChange: (md: string) => void;
  kind: EditorKind;
  label: string;
  placeholder: string;
  titles?: string[];
  onFollow?: (title: string) => void;
  autoFocus?: boolean;
}) {
  const [popups] = useState(() => createStore<Popup | null>(null));
  const [ask, setAsk] = useState<Ask | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [bridge] = useState(() => new Bridge());

  /** Opens the link or image box at the cursor. */
  const openAsk = useCallback(
    (purpose: Ask["purpose"]) => {
      const ed = bridge.editor;
      if (!ed) return;
      const at = ed.view.coordsAtPos(ed.state.selection.from);
      setAsk({ purpose, x: at.left, y: at.bottom + 6, initial: purpose === "link" ? ((ed.getAttributes("link").href as string | undefined) ?? "") : "" });
    },
    [bridge],
  );
  // The editor is built once; what it calls back into stays current.
  useEffect(() => {
    bridge.update({ onChange, onFollow, titles: titles ?? [], ask: openAsk });
  });

  const [initial] = useState(value);
  const editor = useEditor({
    immediatelyRender: false,
    autofocus: autoFocus ? "end" : false,
    content: initial,
    contentType: "markdown",
    extensions: [
      ...baseExtensions(kind),
      Placeholder.configure({
        showOnlyCurrent: true,
        placeholder: ({ node, editor: ed }) => (node.type.name === "heading" ? `Heading ${node.attrs.level}` : ed.isEmpty ? placeholder : kind === "note" ? "Type / for blocks, [[ to link a note" : "Type / for blocks"),
      }),
      SlashMenu.configure({ store: popups, kind, onImage: () => bridge.ask("image") }),
      ...(kind === "note" ? [NoteMenu.configure({ store: popups, titles: () => bridge.titles })] : []),
      BlockKeys,
    ],
    editorProps: {
      attributes: { class: "page-editor-content", "aria-label": label, "aria-multiline": "true", role: "textbox", spellcheck: "true", "data-testid": "page-editor" },
      handleKeyDown: (_view, event) => {
        // Ctrl+K here means "link", not the command palette.
        if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === "k") {
          event.preventDefault();
          event.stopPropagation();
          bridge.ask("link");
          return true;
        }
        return false;
      },
      handleDOMEvents: {
        click: (_view, event) => {
          const a = (event.target as HTMLElement).closest("a");
          if (!a) return false;
          event.preventDefault();
          const wiki = a.getAttribute("data-wiki");
          if (wiki !== null) {
            bridge.onFollow?.(wiki);
            return true;
          }
          // Ctrl/⌘-click opens a link; a plain click just puts the cursor there.
          const href = a.getAttribute("href") ?? "";
          if ((event.metaKey || event.ctrlKey) && safeHref(href)) window.open(href, "_blank", "noopener,noreferrer");
          return false;
        },
      },
    },
    onUpdate: ({ editor: ed }) => bridge.onChange(tidy(ed.getMarkdown())),
  });
  useEffect(() => {
    bridge.update({ editor });
  }, [bridge, editor]);

  return (
    <div ref={wrap} className="page-editor relative pl-0 sm:pl-12" data-kind={kind}>
      {editor && <BlockHandle editor={editor} wrap={wrap} onImage={() => openAsk("image")} />}
      <EditorContent editor={editor} />
      {editor && <SelectionBar editor={editor} onLink={() => openAsk("link")} />}
      <SuggestionPopup store={popups} />
      {editor && ask && <AskBox editor={editor} ask={ask} onClose={() => setAsk(null)} />}
    </div>
  );
}

// ── "/" and "[[" popups ───────────────────────────────────────────────────────
function SuggestionPopup({ store }: { store: Store<Popup | null> }) {
  const p = useSyncExternalStore(store.subscribe, store.get, () => null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [p?.index]);
  if (!p) return null;
  return createPortal(
    <div ref={list} role="listbox" aria-label={p.kind === "slash" ? "Blocks" : "Notes"} data-testid={`${p.kind}-menu`} className="max-h-80 w-72 overflow-y-auto rounded-lg border border-a-line bg-a-panel p-1 text-[13px] text-a-text shadow-lg">
      {p.items.length === 0 ? (
        <p className="px-2.5 py-2 text-a-faint">{p.kind === "slash" ? "No matching blocks" : "Type a note’s title"}</p>
      ) : (
        p.items.map((o, i) => {
          const Icon = o.block ? ICONS[o.block] : FileText;
          return (
            <button
              key={`${o.id}-${i}`}
              type="button"
              role="option"
              aria-selected={i === p.index}
              data-option={o.id}
              onMouseDown={(e) => e.preventDefault()} // keep the editor's selection
              onClick={() => p.pick(o)}
              onMouseEnter={() => store.set({ ...p, index: i })}
              className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left aria-selected:bg-a-hover"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-md border border-a-line bg-a-panel text-a-muted">
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{o.label}</span>
                {o.hint && <span className="block truncate text-[12px] text-a-muted">{o.hint}</span>}
              </span>
              {o.shortcut && <kbd className="font-mono text-[11px] text-a-faint">{o.shortcut}</kbd>}
            </button>
          );
        })
      )}
    </div>,
    p.el,
  );
}

// ── The toolbar over selected text ────────────────────────────────────────────
function SelectionBar({ editor, onLink }: { editor: Editor; onLink: () => void }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ bold: e.isActive("bold"), italic: e.isActive("italic"), strike: e.isActive("strike"), code: e.isActive("code"), link: e.isActive("link"), block: currentBlock(e) }),
  });
  const mark = (name: "bold" | "italic" | "strike" | "code", label: string, Icon: typeof Bold) => (
    <button type="button" aria-label={label} title={label} aria-pressed={s[name]} onClick={() => editor.chain().focus().toggleMark(name).run()} className="grid size-7 place-items-center rounded text-a-muted hover:bg-a-hover hover:text-a-text aria-pressed:text-a-accent">
      <Icon className="size-4" />
    </button>
  );
  return (
    <BubbleMenu
      editor={editor}
      shouldShow={({ editor: e, state }) => !state.selection.empty && !(state.selection instanceof NodeSelection) && !e.isActive("codeBlock") && e.isEditable}
      options={{ placement: "top-start", offset: 8 }}
      className="flex items-center gap-0.5 rounded-lg border border-a-line bg-a-panel p-1 shadow-lg"
      data-testid="selection-bar"
    >
      <label className="sr-only" htmlFor="turn-into">
        Turn into
      </label>
      <select
        id="turn-into"
        value={s.block}
        onChange={(e) => applyBlock(editor, e.target.value as BlockId)}
        className="h-7 rounded bg-transparent px-1.5 text-[12.5px] text-a-text hover:bg-a-hover focus:outline-none focus-visible:bg-a-hover focus-visible:ring-2 focus-visible:ring-a-accent"
      >
        {BLOCKS.filter((b) => b.convertible).map((b) => (
          <option key={b.id} value={b.id}>
            {b.label}
          </option>
        ))}
      </select>
      <span className="mx-0.5 h-5 w-px bg-a-line" aria-hidden />
      {mark("bold", "Bold (Ctrl+B)", Bold)}
      {mark("italic", "Italic (Ctrl+I)", Italic)}
      {mark("strike", "Strikethrough", Strikethrough)}
      {mark("code", "Code", Code)}
      <button type="button" aria-label="Link (Ctrl+K)" title="Link (Ctrl+K)" aria-pressed={s.link} onClick={onLink} className="grid size-7 place-items-center rounded text-a-muted hover:bg-a-hover hover:text-a-text aria-pressed:text-a-accent">
        <Link2 className="size-4" />
      </button>
    </BubbleMenu>
  );
}

// ── The link / image box ──────────────────────────────────────────────────────
/** "example.com" means https://example.com; only web, mail and site links are allowed. */
function normalizeUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "";
  const url = /^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith("/") || v.startsWith("#") ? v : `https://${v}`;
  return safeHref(url) ? url : null;
}

function AskBox({ editor, ask, onClose }: { editor: Editor; ask: Ask; onClose: () => void }) {
  const [text, setText] = useState(ask.initial);
  const [bad, setBad] = useState(false);
  const close = () => {
    onClose();
    editor.commands.focus();
  };
  const submit = () => {
    const url = normalizeUrl(text);
    if (url === null) return setBad(true);
    const c = editor.chain().focus();
    if (ask.purpose === "image") {
      if (url) c.setImage({ src: url }).run();
    } else if (!url) c.extendMarkRange("link").unsetLink().run();
    else if (editor.state.selection.empty && !editor.isActive("link")) c.insertContent({ type: "text", text: url, marks: [{ type: "link", attrs: { href: url } }] }).run();
    else c.extendMarkRange("link").setLink({ href: url }).run();
    onClose();
  };
  return createPortal(
    <form
      data-testid="ask-url"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      style={{ left: Math.max(8, Math.min(ask.x, innerWidth - 328)), top: Math.min(ask.y, innerHeight - 60) }}
      className="fixed z-[70] flex w-80 items-center gap-1.5 rounded-lg border border-a-line bg-a-panel p-1.5 shadow-lg"
    >
      <input
        autoFocus
        value={text}
        aria-label={ask.purpose === "image" ? "Image link" : "Link"}
        aria-invalid={bad}
        placeholder={ask.purpose === "image" ? "Paste an image link, or /media/name.png" : "Paste or type a link"}
        onChange={(e) => {
          setText(e.target.value);
          setBad(false);
        }}
        onKeyDown={(e) => e.key === "Escape" && (e.preventDefault(), close())}
        onBlur={(e) => !e.currentTarget.form?.contains(e.relatedTarget as Node | null) && onClose()}
        className="h-8 min-w-0 flex-1 rounded-md border border-a-line bg-a-sunken px-2 text-[13px] text-a-text outline-none focus:border-a-accent aria-invalid:border-a-bad"
      />
      <button type="submit" className="h-8 rounded-md bg-a-accent px-2.5 text-[12.5px] font-medium text-a-on-accent">
        {ask.purpose === "image" ? "Add" : ask.initial ? "Update" : "Link"}
      </button>
    </form>,
    document.querySelector(".admin-app") ?? document.body,
  );
}

// ── The handle beside each block ──────────────────────────────────────────────
type At = { pos: number; top: number };

function BlockHandle({ editor, wrap, onImage }: { editor: Editor; wrap: React.RefObject<HTMLDivElement | null>; onImage: () => void }) {
  const [at, setAt] = useState<At | null>(null);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuOpen = useRef(false);
  useEffect(() => {
    menuOpen.current = menu;
  }, [menu]);

  useEffect(() => {
    const box = wrap.current;
    if (!box) return;
    /** Where to draw the handle for a top-level block's element. */
    const locate = (dom: HTMLElement): At | null => {
      try {
        const view = editor.view;
        const pos = blockStart(view.state.doc, view.posAtDOM(dom, 0));
        const first = dom.querySelector<HTMLElement>("p, h1, h2, h3, h4, h5, h6, li, pre, th, td") ?? dom;
        const line = parseFloat(getComputedStyle(first).lineHeight) || 24;
        const top = first.getBoundingClientRect().top - box.getBoundingClientRect().top + Math.max(0, (Math.min(line, 40) - 24) / 2);
        return { pos, top };
      } catch {
        return null;
      }
    };
    const onMove = (e: MouseEvent) => {
      if (menuOpen.current) return;
      const blocks = Array.from(editor.view.dom.children) as HTMLElement[];
      const hit = blocks.find((b) => {
        const r = b.getBoundingClientRect();
        return e.clientY >= r.top - 6 && e.clientY <= r.bottom + 6;
      });
      if (hit) setAt(locate(hit));
    };
    const onLeave = () => !menuOpen.current && setAt(null);
    // Typing hides it, as in Notion; it comes back with the mouse.
    const onType = () => !menuOpen.current && setAt(null);
    box.addEventListener("mousemove", onMove);
    box.addEventListener("mouseleave", onLeave);
    editor.on("update", onType);
    return () => {
      box.removeEventListener("mousemove", onMove);
      box.removeEventListener("mouseleave", onLeave);
      editor.off("update", onType);
    };
  }, [editor, wrap]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenu(false);
      editor.commands.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    menuRef.current?.querySelector<HTMLElement>("button")?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu, editor]);

  if (!at) return null;
  const node = editor.state.doc.nodeAt(at.pos);
  if (!node) return null;

  const add = () => {
    const empty = node.type.name === "paragraph" && node.content.size === 0;
    const c = editor.chain().focus();
    if (empty) c.setTextSelection(at.pos + 1).insertContent("/").run();
    else {
      const after = at.pos + node.nodeSize;
      c.insertContentAt(after, { type: "paragraph" }).setTextSelection(after + 1).insertContent("/").run();
    }
  };
  const act = (fn: () => void) => {
    fn();
    setMenu(false);
    setAt(null);
  };
  const turnInto = (id: BlockId) => act(() => (editor.chain().focus().setTextSelection(at.pos + 1).run(), applyBlock(editor, id)));
  const convertible = node.isTextblock || ["bulletList", "orderedList", "taskList", "blockquote"].includes(node.type.name);

  return (
    <>
      <div className="absolute left-0 z-10 hidden items-center gap-0.5 sm:flex pointer-coarse:hidden" style={{ top: at.top }} data-testid="block-handle">
        <button type="button" aria-label="Add a block below" title="Add a block below" onClick={add} className="grid size-6 place-items-center rounded text-a-faint hover:bg-a-hover hover:text-a-text">
          <Plus className="size-4" />
        </button>
        <button
          type="button"
          draggable
          aria-label="Drag to move, click for options"
          title="Drag to move · click for options"
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu((m) => !m)}
          onDragStart={(e) => startDrag(editor.view, at.pos, e)}
          onDragEnd={() => setAt(null)}
          className="grid h-6 w-5 cursor-grab place-items-center rounded text-a-faint hover:bg-a-hover hover:text-a-text active:cursor-grabbing"
        >
          <GripVertical className="size-4" />
        </button>
      </div>
      {menu && (
        <div ref={menuRef} role="menu" aria-label="Block" data-testid="block-menu" className="absolute left-0 z-20 w-56 rounded-lg border border-a-line bg-a-panel p-1 text-[13px] shadow-lg" style={{ top: at.top + 28 }}>
          {convertible && (
            <>
              <p className="px-2 pt-1 pb-0.5 text-[11px] font-medium text-a-faint">Turn into</p>
              {BLOCKS.filter((b) => b.convertible).map((b) => (
                <MenuItem key={b.id} icon={ICONS[b.id]} onClick={() => turnInto(b.id)}>
                  {b.label}
                </MenuItem>
              ))}
              <div className="my-1 h-px bg-a-line" />
            </>
          )}
          <MenuItem icon={ArrowUp} hint="Ctrl ⇧ ↑" onClick={() => act(() => moveBlock(editor, at.pos, -1))}>
            Move up
          </MenuItem>
          <MenuItem icon={ArrowDown} hint="Ctrl ⇧ ↓" onClick={() => act(() => moveBlock(editor, at.pos, 1))}>
            Move down
          </MenuItem>
          <MenuItem icon={CopyPlus} onClick={() => act(() => editor.chain().focus().insertContentAt(at.pos + node.nodeSize, node.toJSON()).run())}>
            Duplicate
          </MenuItem>
          <MenuItem icon={ImageIcon} onClick={() => act(() => (editor.chain().focus().setTextSelection(at.pos + node.nodeSize - 1).run(), onImage()))}>
            Add an image below
          </MenuItem>
          <MenuItem icon={Trash2} danger onClick={() => act(() => editor.chain().focus().deleteRange({ from: at.pos, to: at.pos + node.nodeSize }).run())}>
            Delete
          </MenuItem>
        </div>
      )}
    </>
  );
}

function MenuItem({ icon: Icon, children, hint, danger, onClick }: { icon: typeof Type; children: ReactNode; hint?: string; danger?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={cx("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-a-hover focus:bg-a-hover focus:outline-none", danger ? "text-a-bad" : "text-a-text")}>
      <Icon className="size-4 text-a-muted" />
      <span className="flex-1">{children}</span>
      {hint && <span className="text-[11px] text-a-faint">{hint}</span>}
    </button>
  );
}
