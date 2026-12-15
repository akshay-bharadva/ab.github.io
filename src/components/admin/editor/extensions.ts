// The editor's document model: what a page can hold, and how each part reads
// and writes Markdown. Shared by the editor and its tests (no React here).
import { Editor, mergeAttributes, Node, nodeInputRule, type AnyExtension } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";

/** Links are followed only to these schemes; anything else (javascript:, data:) is dropped. */
export const safeHref = (href: string) => /^(https?:|mailto:|\/|#)/i.test(href.trim());

/**
 * `[[Note title]]`: a link to another note, shown as a chip and saved back
 * exactly as typed so the rest of Notes (backlinks, search) keeps working.
 */
export const WikiLink = Node.create({
  name: "wikiLink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { title: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "a[data-wiki]", getAttrs: (el) => ({ title: (el as HTMLElement).dataset.wiki ?? "" }) }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ["a", mergeAttributes(HTMLAttributes, { "data-wiki": node.attrs.title, href: `#note:${encodeURIComponent(node.attrs.title)}`, class: "wiki-link" }), node.attrs.title];
  },
  renderText({ node }) {
    return `[[${node.attrs.title}]]`;
  },
  // Typing the closing ]] by hand makes the link too.
  addInputRules() {
    return [nodeInputRule({ find: /\[\[([^[\]\n]{1,200})\]\]$/, type: this.type, getAttributes: (m) => ({ title: m[1].trim() }) })];
  },
  markdownTokenizer: {
    name: "wikiLink",
    level: "inline",
    start: (src: string) => src.indexOf("[["),
    tokenize(src: string) {
      const m = /^\[\[([^[\]\n]{1,200})\]\]/.exec(src);
      if (m) return { type: "wikiLink", raw: m[0], title: m[1].trim() };
    },
  },
  parseMarkdown: (token) => ({ type: "wikiLink", attrs: { title: (token as { title?: string }).title ?? "" } }),
  renderMarkdown: (node) => `[[${node.attrs?.title ?? ""}]]`,
});

export type EditorKind = "note" | "post";

/** Everything a page can hold. Notes also get `[[links]]`. */
export function baseExtensions(kind: EditorKind): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] }, // the menu offers 1–3; deeper ones still load
      underline: false, // no Markdown form
      link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: "https", isAllowedUri: (url) => safeHref(url) },
      codeBlock: { HTMLAttributes: { spellcheck: "false" } },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: false } }),
    Image.configure({ inline: false, allowBase64: false }),
    Markdown.configure({ indentation: { style: "space", size: 2 } }),
    ...(kind === "note" ? [WikiLink] : []),
  ];
}

/** Markdown as the editor writes it, without the stray blank lines it leaves around tables. */
export const tidy = (md: string) => md.replace(/\n{3,}/g, "\n\n").trim();

/**
 * Letters and digits only: what must survive a trip through the editor. Web
 * addresses are left out, since the editor may write a bare one as a link.
 */
const essence = (md: string) =>
  md
    .replace(/\]\([^)\s]*(\s+"[^"]*")?\)/g, "]")
    .replace(/(https?:\/\/|mailto:)[^\s)>\]]+/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");

/**
 * Whether the visual editor can hold this Markdown without losing anything.
 * Raw HTML, footnotes and similar have no place in it: those pages open as
 * Markdown instead, so nothing is ever dropped silently.
 */
export function fitsVisual(md: string, kind: EditorKind): boolean {
  if (!md.trim()) return true;
  // Outside code: raw HTML (but not <https://…> autolinks), footnotes, and
  // reference-style link definitions, which the editor would rewrite or drop.
  const prose = md.replace(/^ {0,3}(```|~~~)[\s\S]*?^ {0,3}\1/gm, "").replace(/`[^`\n]*`/g, "");
  if (/<\/?[a-z][a-z0-9-]*(\s[^>\n]*)?\/?>/i.test(prose) || /\[\^[^\]\n]+\]/.test(prose) || /^ {0,3}\[[^\]\n]+\]:\s/m.test(prose)) return false;
  const editor = new Editor({ extensions: baseExtensions(kind), content: md, contentType: "markdown" });
  try {
    return essence(editor.getMarkdown()) === essence(md);
  } finally {
    editor.destroy();
  }
}
