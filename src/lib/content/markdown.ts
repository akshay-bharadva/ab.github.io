import type { Element, Root } from "hast";
import rehypeShiki from "@shikijs/rehype";
import rehypeAutolinkHeadings, { type Options as AutolinkOptions } from "rehype-autolink-headings";
import rehypeSanitize from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import type { VFile } from "vfile";
import { visit } from "unist-util-visit";
import type { Heading } from "./types";

type Options = {
  basePath?: string;
  /** false for database content: HTML is sanitized before anything else runs. */
  trusted?: boolean;
};

function textOf(node: Element): string {
  let out = "";
  visit(node, "text", (t) => {
    out += t.value;
  });
  return out;
}

/** Collects h2/h3 for the table of contents, after rehype-slug has given them ids. */
function collectHeadings() {
  return (tree: Root, file: VFile) => {
    const into: Heading[] = [];
    file.data.headings = into;
    visit(tree, "element", (node) => {
      if ((node.tagName === "h2" || node.tagName === "h3") && typeof node.properties?.id === "string") {
        into.push({ id: node.properties.id, text: textOf(node), depth: node.tagName === "h2" ? 2 : 3 });
      }
    });
  };
}

/**
 * Root-relative links and images in content ("/media/x.png") must carry the
 * GitHub Pages base path; next/link does this for components, not for HTML.
 * External links open safely in a new tab.
 */
function fixUrls() {
  return (tree: Root, file: VFile) => {
    const basePath = (file.data.basePath as string | undefined) ?? "";
    visit(tree, "element", (node) => {
      const p = node.properties ?? {};
      for (const attr of ["src", "href"] as const) {
        const v = p[attr];
        if (typeof v === "string" && v.startsWith("/") && !v.startsWith("//") && basePath && !v.startsWith(basePath + "/")) {
          p[attr] = basePath + v;
        }
      }
      if (node.tagName === "a" && typeof p.href === "string" && /^https?:\/\//.test(p.href)) {
        p.target = "_blank";
        p.rel = ["noopener", "noreferrer"];
      }
      if (node.tagName === "img") {
        p.loading = "lazy";
        p.decoding = "async";
      }
    });
  };
}

const autolink: AutolinkOptions = {
  behavior: "append",
  properties: { className: ["heading-anchor"], ariaHidden: "true", tabIndex: -1 },
  content: { type: "text", value: "#" },
};

function buildProcessor(trusted: boolean) {
  return unified()
    .use(remarkParse)
    .use(remarkGfm)
    // Raw HTML in markdown is dropped (allowDangerousHtml is off) in both modes.
    .use(remarkRehype)
    // Untrusted content: strip anything outside GitHub's safe HTML subset.
    // Ids, anchors and code highlighting are added after, by our own plugins.
    .use(trusted ? [] : [rehypeSanitize])
    .use(rehypeSlug)
    // Before the anchors are appended, so "#" never lands in the TOC text.
    .use(collectHeadings)
    .use(rehypeAutolinkHeadings, autolink)
    .use(fixUrls)
    .use(rehypeShiki, {
      themes: { light: "github-light", dark: "github-dark-dimmed" },
      defaultColor: false,
      // Without `langs`, Shiki compiles all ~200 grammars before the first
      // block (≈7 s in a browser). Preload the usual ones; load others the
      // first time a post uses them; unknown names render as plain text.
      langs: ["ts", "tsx", "js", "jsx", "json", "bash", "css", "html", "sql", "yaml", "md", "diff"],
      lazy: true,
      fallbackLanguage: "text",
    })
    .use(rehypeStringify)
    .freeze();
}

// Built once per mode and reused: creating the Shiki highlighter is the slow part.
const processors = new Map<boolean, ReturnType<typeof buildProcessor>>();

function getProcessor(trusted: boolean) {
  let p = processors.get(trusted);
  if (!p) {
    p = buildProcessor(trusted);
    processors.set(trusted, p);
  }
  return p;
}

/**
 * Markdown → HTML. Repo files are trusted; database content is not, so it is
 * sanitized first (pass trusted: false).
 */
export async function renderMarkdown(
  source: string,
  { basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "", trusted = true }: Options = {},
) {
  const file = await getProcessor(trusted).process({ value: source, data: { basePath } });
  return { html: String(file), headings: (file.data.headings as Heading[]) ?? [] };
}

export function readingMinutes(source: string): number {
  const words = source.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 230));
}
