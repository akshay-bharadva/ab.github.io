import { z } from "zod";
import { aboutSchema, homeSchema, nowSchema, siteSchema, usesSchema } from "@/lib/content/schemas";
import type { DocConfig, FieldSpec, Option } from "./doc-form";

const opts = (pairs: [string, string][]): Option[] => pairs.map(([value, label]) => ({ value, label }));
const today = () => new Date().toISOString().slice(0, 10);

const DATE_HINT = "YYYY-MM or YYYY-MM-DD";
const link = (key: string, label: string, hint?: string): FieldSpec => ({ kind: "text", key, label, hint, placeholder: "/work" });

const navList = (key: string, label: string, max?: number): FieldSpec => ({
  kind: "list",
  key,
  label,
  itemName: "link",
  max,
  empty: () => ({ label: "", href: "" }),
  summary: (i) => `${i.label || "Untitled"} → ${i.href || "…"}`,
  fields: [
    { kind: "text", key: "label", label: "Label" },
    link("href", "Path", "A page on this site, like /work or /rss.xml"),
  ],
});

// ── Site settings ────────────────────────────────────────────────────────────
const site: DocConfig = {
  key: "site",
  title: "Site settings",
  description: "Your name, links, navigation, theme and the text used for search engines.",
  publicPath: "/",
  file: "content/site.ts",
  schema: siteSchema,
  sections: [
    {
      title: "You",
      fields: [
        { kind: "text", key: "name", label: "Full name" },
        { kind: "text", key: "shortName", label: "Initials", hint: "Shown in the logo square." },
        { kind: "text", key: "roleTitle", label: "Role", placeholder: "Software engineer" },
        { kind: "text", key: "location", label: "Location", placeholder: "Optional" },
        { kind: "text", key: "email", label: "Public email" },
        { kind: "text", key: "tagline", label: "Tagline", multiline: 2, max: 160, wide: true },
      ],
    },
    {
      title: "Bio",
      fields: [
        { kind: "text", key: "bio.short", label: "Short bio", multiline: 3, max: 280, hint: "About page intro and the call to action on Home.", wide: true },
        { kind: "text", key: "bio.long", label: "Long bio", multiline: 8, hint: "Leave a blank line between paragraphs.", wide: true },
      ],
    },
    {
      title: "Availability",
      description: "The pill on Home and Contact.",
      fields: [
        { kind: "select", key: "availability.status", label: "Status", options: opts([["open", "Open to work"], ["selective", "Selectively open"], ["closed", "Not looking"]]) },
        { kind: "text", key: "availability.note", label: "Note", placeholder: "Optional, e.g. from March" },
      ],
    },
    {
      title: "Links",
      fields: [
        {
          kind: "list",
          key: "socials",
          label: "Profiles",
          itemName: "profile",
          empty: () => ({ platform: "github", label: "", url: "", showInHeader: false }),
          summary: (i) => `${i.label || i.platform} · ${i.url || "…"}`,
          fields: [
            { kind: "select", key: "platform", label: "Platform", options: opts([["github", "GitHub"], ["linkedin", "LinkedIn"], ["x", "X"], ["bluesky", "Bluesky"], ["mastodon", "Mastodon"], ["youtube", "YouTube"], ["email", "Email"], ["rss", "RSS"], ["other", "Other"]]) },
            { kind: "text", key: "label", label: "Label" },
            { kind: "text", key: "url", label: "Link", placeholder: "https://", wide: true },
            { kind: "toggle", key: "showInHeader", label: "Show as an icon in the header" },
          ],
        },
      ],
    },
    { title: "Navigation", fields: [navList("nav", "Header menu", 6), navList("footerNav", "Footer menu")] },
    {
      title: "Theme",
      fields: [
        { kind: "select", key: "theme.defaultSkin", label: "Default theme", options: opts([["minimal", "Minimal"], ["field", "Field Notes"], ["cyber", "Cyber"], ["aurora", "Aurora"]]) },
        { kind: "number", key: "theme.accentHue", label: "Accent hue", min: 0, max: 360, hint: "0–360. 255 blue, 45 ember, 150 moss." },
        { kind: "toggle", key: "theme.allowVisitorSwitch", label: "Let visitors pick another theme" },
      ],
    },
    {
      title: "Search engines",
      fields: [
        { kind: "text", key: "seo.titleTemplate", label: "Title template", hint: "%s is replaced by the page title.", placeholder: "%s · Your Name" },
        { kind: "text", key: "seo.description", label: "Description", multiline: 2, max: 200, wide: true },
      ],
    },
  ],
};

// ── Home ─────────────────────────────────────────────────────────────────────
const home: DocConfig = {
  key: "home",
  title: "Home",
  description: "The hero, the numbers under it, and what Home features.",
  publicPath: "/",
  file: "content/home.ts",
  schema: homeSchema,
  sections: [
    {
      title: "Hero",
      fields: [
        { kind: "text", key: "hero.eyebrow", label: "Eyebrow", placeholder: "Optional, small text above the headline" },
        { kind: "text", key: "hero.headline", label: "Headline", multiline: 2, hint: "Wrap a word in *stars* to colour it.", wide: true },
        { kind: "text", key: "hero.sub", label: "Subheading", multiline: 3, wide: true },
        { kind: "group", key: "hero.primaryCta", label: "Main button", fields: [{ kind: "text", key: "label", label: "Label" }, link("href", "Goes to")] },
        { kind: "group", key: "hero.secondaryCta", label: "Second button", optional: true, hint: "Leave both empty to hide it.", fields: [{ kind: "text", key: "label", label: "Label" }, link("href", "Goes to")] },
      ],
    },
    {
      title: "Proof",
      description: "Up to four numbers under the hero.",
      fields: [
        {
          kind: "list",
          key: "proof",
          label: "Numbers",
          itemName: "number",
          max: 4,
          empty: () => ({ value: "", label: "" }),
          summary: (i) => `${i.value || "…"} ${i.label || ""}`,
          fields: [
            { kind: "text", key: "value", label: "Value", placeholder: "40M+" },
            { kind: "text", key: "label", label: "Label", placeholder: "users on products I shipped" },
          ],
        },
      ],
    },
    {
      title: "Sections",
      fields: [
        { kind: "picker", key: "featuredProjects", label: "Selected work", max: 3, choices: "projects", hint: "Up to three, in this order." },
        { kind: "number", key: "writingCount", label: "Posts to show", min: 0, max: 8 },
        { kind: "toggle", key: "themeShowcase", label: "Show the “Pick a look” theme section" },
      ],
    },
  ],
};

// ── About ────────────────────────────────────────────────────────────────────
const about: DocConfig = {
  key: "about",
  title: "About",
  description: "Experience, skills, education and testimonials. The intro comes from your bio in Site settings.",
  publicPath: "/about",
  file: "content/about.ts",
  schema: aboutSchema,
  sections: [
    {
      title: "Experience",
      description: "Newest first.",
      fields: [
        {
          kind: "list",
          key: "experience",
          label: "Companies",
          itemName: "company",
          empty: () => ({ company: "", roles: [{ title: "", start: "" }], highlights: [], stack: [] }),
          summary: (i) => {
            const roles = (i.roles as { title?: string }[] | undefined) ?? [];
            return `${i.company || "Untitled"}${roles[0]?.title ? ` · ${roles[0].title}` : ""}`;
          },
          fields: [
            { kind: "text", key: "company", label: "Company" },
            { kind: "text", key: "companyUrl", label: "Website", placeholder: "https://" },
            { kind: "text", key: "location", label: "Location", placeholder: "Optional" },
            {
              kind: "list",
              key: "roles",
              label: "Roles",
              itemName: "role",
              min: 1,
              empty: () => ({ title: "", start: "" }),
              summary: (r) => `${r.title || "Untitled"} · ${r.start || "…"}–${r.end || "now"}`,
              fields: [
                { kind: "text", key: "title", label: "Title" },
                { kind: "text", key: "start", label: "Started", placeholder: "2023-04", hint: DATE_HINT },
                { kind: "text", key: "end", label: "Ended", placeholder: "Empty if current" },
              ],
            },
            { kind: "text", key: "summary", label: "Summary", multiline: 2, wide: true },
            { kind: "strings", key: "highlights", label: "Highlights", separator: "line", hint: "One per line, up to five.", wide: true },
            { kind: "strings", key: "stack", label: "Stack", separator: "comma", placeholder: "React, TypeScript, Postgres", wide: true },
          ],
        },
      ],
    },
    {
      title: "Skills",
      fields: [
        {
          kind: "list",
          key: "skills",
          label: "Groups",
          itemName: "group",
          empty: () => ({ name: "", skills: [] }),
          summary: (g) => `${g.name || "Untitled"} · ${((g.skills as unknown[]) ?? []).length} skills`,
          fields: [
            { kind: "text", key: "name", label: "Group name", placeholder: "Frontend" },
            {
              kind: "list",
              key: "skills",
              label: "Skills",
              itemName: "skill",
              empty: () => ({ name: "", level: "proficient" }),
              summary: (s) => `${s.name || "Untitled"} · ${s.level}`,
              fields: [
                { kind: "text", key: "name", label: "Skill" },
                { kind: "select", key: "level", label: "Level", options: opts([["daily", "Every day"], ["proficient", "Proficient"], ["familiar", "Familiar"]]) },
              ],
            },
          ],
        },
      ],
    },
    {
      title: "Education",
      fields: [
        {
          kind: "list",
          key: "education",
          label: "Schools",
          itemName: "school",
          empty: () => ({ institution: "", degree: "", start: "" }),
          summary: (e) => `${e.degree || "Untitled"} · ${e.institution || "…"}`,
          fields: [
            { kind: "text", key: "institution", label: "Institution" },
            { kind: "text", key: "degree", label: "Degree" },
            { kind: "text", key: "field", label: "Field", placeholder: "Optional" },
            { kind: "text", key: "start", label: "Started", placeholder: "2014-09", hint: DATE_HINT },
            { kind: "text", key: "end", label: "Ended", placeholder: "Empty if current" },
          ],
        },
      ],
    },
    {
      title: "Testimonials",
      fields: [
        {
          kind: "list",
          key: "testimonials",
          label: "Kind words",
          itemName: "testimonial",
          empty: () => ({ quote: "", author: "", authorTitle: "" }),
          summary: (t) => `${t.author || "Untitled"}${t.authorTitle ? ` · ${t.authorTitle}` : ""}`,
          fields: [
            { kind: "text", key: "quote", label: "Quote", multiline: 3, wide: true },
            { kind: "text", key: "author", label: "Name" },
            { kind: "text", key: "authorTitle", label: "Their title", placeholder: "Engineering manager, Acme" },
            { kind: "text", key: "relation", label: "Relation", placeholder: "Optional, e.g. managed me for two years" },
          ],
        },
      ],
    },
  ],
};

// ── Now ──────────────────────────────────────────────────────────────────────
const now: DocConfig = {
  key: "now",
  title: "Now",
  description: "What you’re focused on, plus a feed of short updates. The latest also shows on Home.",
  publicPath: "/now",
  file: "content/now.ts",
  schema: nowSchema,
  sections: [
    {
      title: "Focus",
      fields: [
        { kind: "text", key: "intro", label: "What you’re doing now", multiline: 4, wide: true },
        { kind: "text", key: "updatedAt", label: "Last updated", placeholder: "2026-12-10", hint: DATE_HINT },
      ],
    },
    {
      title: "Updates",
      fields: [
        {
          kind: "list",
          key: "updates",
          label: "Updates",
          itemName: "update",
          addToTop: true,
          empty: () => ({ date: today(), kind: "note", body: "" }),
          summary: (u) => `${u.date || "…"} · ${String(u.body || "Empty").slice(0, 70)}`,
          fields: [
            { kind: "text", key: "date", label: "Date", hint: DATE_HINT },
            { kind: "select", key: "kind", label: "Kind", options: opts([["note", "Note"], ["shipped", "Shipped"], ["reading", "Reading"], ["learning", "Learning"], ["life", "Life"]]) },
            { kind: "text", key: "body", label: "Update", multiline: 3, max: 500, wide: true },
            { kind: "text", key: "link", label: "Link", placeholder: "Optional, https://", wide: true },
          ],
        },
      ],
    },
  ],
};

// ── Uses ─────────────────────────────────────────────────────────────────────
const uses: DocConfig = {
  key: "uses",
  title: "Uses",
  description: "Your tools, hardware and services, in groups.",
  publicPath: "/uses",
  file: "content/uses.ts",
  // Stored as an array; edited as { groups } so the form has a root object.
  schema: z.object({ groups: usesSchema }),
  toForm: (stored) => ({ groups: stored }),
  fromForm: (form) => form.groups,
  sections: [
    {
      title: "Groups",
      fields: [
        {
          kind: "list",
          key: "groups",
          label: "Groups",
          itemName: "group",
          empty: () => ({ category: "", items: [] }),
          summary: (g) => `${g.category || "Untitled"} · ${((g.items as unknown[]) ?? []).length} items`,
          fields: [
            { kind: "text", key: "category", label: "Group name", placeholder: "Editor & terminal" },
            {
              kind: "list",
              key: "items",
              label: "Items",
              itemName: "item",
              empty: () => ({ name: "", description: "" }),
              summary: (i) => String(i.name || "Untitled"),
              fields: [
                { kind: "text", key: "name", label: "Name" },
                { kind: "text", key: "url", label: "Link", placeholder: "Optional, https://" },
                { kind: "text", key: "description", label: "Why", multiline: 2, wide: true },
              ],
            },
          ],
        },
      ],
    },
  ],
};

export const DOCS: DocConfig[] = [site, home, about, now, uses];
export const docConfig = (key: string) => DOCS.find((d) => d.key === key);
