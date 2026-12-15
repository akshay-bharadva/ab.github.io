// The blocks a page offers: the "/" menu, the block menu's "Turn into", and
// the selection toolbar all draw from this one list.
import type { Editor } from "@tiptap/core";
import { Selection } from "@tiptap/pm/state";

export type BlockId = "text" | "h1" | "h2" | "h3" | "bullet" | "numbered" | "todo" | "quote" | "code" | "divider" | "table" | "image" | "note";

export type BlockItem = {
  id: BlockId;
  label: string;
  hint: string;
  /** Other words people search for. */
  keywords: string;
  /** Markdown-style shortcut shown in the menu, when there is one. */
  shortcut?: string;
  /** Can an existing block become this one (Turn into)? */
  convertible: boolean;
};

export const BLOCKS: BlockItem[] = [
  { id: "text", label: "Text", hint: "Plain writing", keywords: "paragraph plain body", convertible: true },
  { id: "h1", label: "Heading 1", hint: "Big section heading", keywords: "title h1 large", shortcut: "#", convertible: true },
  { id: "h2", label: "Heading 2", hint: "Medium section heading", keywords: "subtitle h2", shortcut: "##", convertible: true },
  { id: "h3", label: "Heading 3", hint: "Small section heading", keywords: "h3 small", shortcut: "###", convertible: true },
  { id: "bullet", label: "Bulleted list", hint: "A simple list", keywords: "ul unordered points", shortcut: "-", convertible: true },
  { id: "numbered", label: "Numbered list", hint: "A list in order", keywords: "ol ordered steps 1.", shortcut: "1.", convertible: true },
  { id: "todo", label: "To-do list", hint: "Things to tick off", keywords: "checkbox task check", shortcut: "[]", convertible: true },
  { id: "quote", label: "Quote", hint: "Set a passage apart", keywords: "blockquote citation", shortcut: ">", convertible: true },
  { id: "code", label: "Code", hint: "A block of code", keywords: "snippet pre monospace", shortcut: "```", convertible: true },
  { id: "divider", label: "Divider", hint: "A line between sections", keywords: "hr rule separator line", shortcut: "---", convertible: false },
  { id: "table", label: "Table", hint: "Rows and columns", keywords: "grid columns rows", convertible: false },
  { id: "image", label: "Image", hint: "A picture from a link", keywords: "picture photo img", convertible: false },
  { id: "note", label: "Link to note", hint: "Point to another note", keywords: "wiki link page reference [[", shortcut: "[[", convertible: false },
];

/** Best matches first: label starts, then word starts, then anywhere. */
export function filterBlocks(items: BlockItem[], query: string): BlockItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  const score = (b: BlockItem) => {
    const label = b.label.toLowerCase();
    if (label.startsWith(q)) return 0;
    const words = `${label} ${b.keywords}`.toLowerCase().split(/\s+/);
    if (words.some((w) => w.startsWith(q))) return 1;
    if (`${label} ${b.keywords}`.toLowerCase().includes(q)) return 2;
    return 3;
  };
  return items
    .map((b, i) => ({ b, i, s: score(b) }))
    .filter((x) => x.s < 3)
    .sort((a, z) => a.s - z.s || a.i - z.i)
    .map((x) => x.b);
}

/** Makes the block at the cursor into `id` (or inserts it, for dividers, tables…). */
export function applyBlock(editor: Editor, id: BlockId, extra?: { src?: string }): boolean {
  const c = editor.chain().focus();
  switch (id) {
    case "text":
      return c.clearNodes().setParagraph().run();
    case "h1":
    case "h2":
    case "h3":
      return c.clearNodes().setHeading({ level: Number(id[1]) as 1 | 2 | 3 }).run();
    case "bullet":
      return c.clearNodes().toggleBulletList().run();
    case "numbered":
      return c.clearNodes().toggleOrderedList().run();
    case "todo":
      return c.clearNodes().toggleTaskList().run();
    case "quote":
      return c.clearNodes().setParagraph().setBlockquote().run();
    case "code":
      return c.clearNodes().setCodeBlock().run();
    case "divider":
      return c.setHorizontalRule().run();
    case "table":
      return c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    case "image":
      return extra?.src ? c.setImage({ src: extra.src }).run() : false;
    case "note":
      return c.insertContent("[[").run();
  }
}

/** Which block the cursor is in, for showing the current choice in "Turn into". */
export function currentBlock(editor: Editor): BlockId {
  if (editor.isActive("taskList")) return "todo";
  if (editor.isActive("bulletList")) return "bullet";
  if (editor.isActive("orderedList")) return "numbered";
  if (editor.isActive("blockquote")) return "quote";
  if (editor.isActive("codeBlock")) return "code";
  for (const level of [1, 2, 3] as const) if (editor.isActive("heading", { level })) return `h${level}`;
  return "text";
}

/** Swaps the top-level block at `pos` with its neighbour. Returns the block's new position, or null at an edge. */
export function moveBlock(editor: Editor, pos: number, dir: -1 | 1): number | null {
  const { state } = editor;
  const doc = state.doc;
  const index = doc.resolve(pos).index(0);
  const target = index + dir;
  if (target < 0 || target >= doc.childCount) return null;
  const node = doc.child(index);
  const other = doc.child(target);
  const to = dir < 0 ? pos - other.nodeSize : pos + other.nodeSize;
  const { from } = state.selection;
  const inside = from >= pos && from <= pos + node.nodeSize;
  const tr = state.tr.delete(pos, pos + node.nodeSize).insert(to, node);
  // Keep the cursor where it was inside the block.
  if (inside) tr.setSelection(Selection.near(tr.doc.resolve(Math.min(to + (from - pos), tr.doc.content.size))));
  editor.view.dispatch(tr.scrollIntoView());
  return to;
}

/** Start position of the top-level block holding `pos`. */
export function blockStart(doc: Editor["state"]["doc"], pos: number): number {
  const index = doc.resolve(Math.min(pos, doc.content.size)).index(0);
  let at = 0;
  for (let i = 0; i < index; i++) at += doc.child(i).nodeSize;
  return at;
}
