# Portfolio — Architecture, Content Model, UX & Design System

> Static-first. Supabase-optional. $0 to run. Nothing breaks when the database is missing, paused or slow.
> Date: 2026-12-10 · Status: proposal

---

## 0. TL;DR — the decisions

| Decision | Choice | Why |
|---|---|---|
| Framework | **Next.js (App Router) + `output: 'export'`** | Real prerendered HTML per page (SEO, OG previews, no-JS readers) and still a full client app after hydration. A Vite SPA ships an empty `<div id="root">`. |
| Hosting | GitHub Pages via `actions/deploy-pages` | Free, CDN-backed, zero servers. |
| Data | **Content Repository** with two adapters: `local` (files in repo) and `supabase` | One interface; pages never know where data came from. |
| Mode switch | Auto-detected capability check, not a flag | Missing env, bad key, paused DB, wrong schema version → static, automatically. |
| Dynamic routes | **4-tier route resolution** (build → revalidate → 404-resolver → auto-rebuild) | Keeps SEO of `generateStaticParams` *and* serves slugs published after the build, at the pretty URL. |
| Fallback | **Two-level**: last build snapshot (runtime) → local content files (build time) | A fetch failure can never blank a page. |
| Keep-alive | GH Action every 3 days (real INSERT via RPC) + re-enable via GitHub's API + external backup pinger | Covers Supabase 7-day pause and GitHub 60-day cron disable. |
| Scope | Portfolio + publishing CMS only | See §9 — the personal-productivity apps in foliokit belong in a separate app. |

---

## 1. System architecture

```
┌──────────────────────────── repo ─────────────────────────────┐
│ content/            ← LOCAL adapter source (typed, zod-checked)│
│   site.ts  about.ts  projects/*.mdx  posts/*.mdx  ...          │
│ src/                                                           │
│   lib/content/      ← ContentRepository + adapters + fallback  │
│   app/(site)/...    ← public routes (static)                   │
│   app/admin/...     ← CMS (static shell, client-only, auth)    │
│ supabase/migrations ← schema, RLS, RPCs, schema_version        │
│ .github/workflows   ← deploy, keepalive, backup, feeds         │
└────────────────────────────────────────────────────────────────┘
        │ push / repository_dispatch / cron
        ▼
┌──────── GitHub Actions: deploy.yml ────────┐        ┌──── Supabase (free) ────┐
│ 1. probeSupabase()  → mode = live|static   │◀──────▶│ Postgres + RLS          │
│ 2. load content via repo (with fallback)   │  REST  │ Storage (images)        │
│ 3. next build → out/ (HTML+RSC payloads)   │        │ Auth (admin, TOTP MFA)  │
│ 4. write out/_data/manifest.json           │        │ pg_net webhook ─────────┼─┐
│ 5. deploy-pages                            │        └─────────────────────────┘ │
└────────────────────────────────────────────┘                                   │
        ▼                                       repository_dispatch on publish  ◀┘
   GitHub Pages ── browser ── (optional) client revalidate against Supabase
```

### 1.1 Content Repository (the core abstraction)

```ts
// src/lib/content/types.ts
export interface ContentRepository {
  site(): Promise<SiteSettings>;
  nav(): Promise<NavItem[]>;
  projects(q?: ListQuery): Promise<ProjectSummary[]>;
  project(slug: string): Promise<Project | null>;
  posts(q?: ListQuery): Promise<PostSummary[]>;
  post(slug: string): Promise<Post | null>;
  page(path: string): Promise<CustomPage | null>;
  // ...one method per module
}
```

- `localRepo` — reads `content/` (MDX + TS objects), validated with **zod**. Always available.
- `supabaseRepo` — `@supabase/supabase-js` with the **publishable** key, validated with the *same* zod schemas.
- `withFallback(primary, fallback, { timeoutMs, merge })` — wraps every method:
  1. race primary against a timeout (build: 8 s, browser: 2.5 s)
  2. on error / timeout / zod failure → log + use fallback
  3. per-module merge strategy: `replace` (DB wins entirely, e.g. site settings) or `union-by-slug` (DB rows win, local-only slugs still shown — so local files act as permanent backup content).

Pages only ever call `getRepo()`. Zod is the contract that makes both sources interchangeable.

### 1.2 "Is Supabase set up?" — capability probe

Run once at build (`scripts/probe.ts`) and once per browser session (memoised in `sessionStorage`):

| # | Check | Failure → |
|---|---|---|
| 1 | `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` present | static |
| 2 | URL matches `https://<ref>.supabase.co` (or custom domain) | static + build warning |
| 3 | `rpc('site_health')` returns within timeout | static (DB paused/down) |
| 4 | `site_health().schema_version` ≥ app's `REQUIRED_SCHEMA` | static + "run migrations" warning |
| 5 | `site_health().modules` lists which modules have published rows | per-module: empty → local |

```sql
create or replace function public.site_health()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'schema_version', (select version from meta.schema_version),
    'modules', json_build_object(
      'projects', exists(select 1 from projects where status = 'published'),
      'posts',    exists(select 1 from posts    where status = 'published')
      -- ...
    ));
$$;
grant execute on function public.site_health() to anon;
```

The build writes the result into `out/_data/manifest.json` (`{ mode, builtAt, schemaVersion, slugs: {...}, contentHash }`) so the browser knows what the static snapshot contains without asking the DB.

**Circuit breaker (browser):** one failure → mark `supabase:down` in `sessionStorage` for 5 min; all components stay on static data, no retry storm, no spinners. A paused DB looks exactly like "static mode" to visitors.

---

## 2. Dynamic routes without trade-offs — 4-tier resolution

The problem: with `output: 'export'`, `generateStaticParams` gives SEO but freezes the slug list at build time; client-only `?slug=` routes (foliokit's `/blog/view?slug=`) give freshness but lose SEO, OG cards and pretty URLs. Use **both, layered**:

| Tier | When | What the visitor gets | SEO/OG |
|---|---|---|---|
| **T1 Build** | Slug existed at build | Full static HTML from `generateStaticParams` (DB slugs ∪ local slugs) | ✅ full |
| **T2 Revalidate** | Live mode, page hydrates | Background fetch of `updated_at`; if newer than `manifest.builtAt`, swap in fresh content silently (no layout shift: same component, same skeleton dims) | ✅ (HTML is T1) |
| **T3 404-resolver** | Slug published *after* the build | GitHub Pages serves `404.html` → our `not-found.tsx` is a **client route resolver**: matches `location.pathname` against a route table (`/blog/:slug`, `/work/:slug`, `/:path*`), fetches from Supabase, renders the *same* `<PostView>` component. URL stays pretty. Not found → real 404 UI. | ⚠️ status 404 for crawlers (temporary) |
| **T4 Auto-rebuild** | On every publish/unpublish | Postgres trigger → `pg_net` POST to GitHub `repository_dispatch` → deploy in ~2 min → slug becomes T1 | ✅ restored |

```ts
// src/app/not-found.tsx  (exported as out/404.html)
'use client';
const routes = [
  { pattern: /^\/blog\/([^/]+)\/?$/, load: (m) => repo.post(m[1]),    View: PostView },
  { pattern: /^\/work\/([^/]+)\/?$/, load: (m) => repo.project(m[1]), View: CaseStudyView },
  { pattern: /^\/(.+?)\/?$/,         load: (m) => repo.page(m[1]),    View: CustomPageView },
];
// strip basePath → match → if mode==='live' fetch → render View, set document.title/meta
// else render <NotFound/> (search box + recent posts + popular work)
```

Why this loses nothing: built pages are fully static and indexed; new pages work instantly; the rebuild makes them first-class within minutes; and with no Supabase, T2–T4 simply never run.

**Rebuild trigger (in Supabase):**
```sql
create or replace function public.notify_rebuild() returns trigger
language plpgsql security definer as $$
begin
  perform net.http_post(
    url := 'https://api.github.com/repos/<owner>/<repo>/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='gh_dispatch_token'),
      'Accept', 'application/vnd.github+json'),
    body := jsonb_build_object('event_type', 'content-published'));
  return null;
end $$;
-- AFTER INSERT/UPDATE OF status/DELETE on posts, projects, pages … FOR EACH STATEMENT
```
Token = fine-grained PAT scoped to this one repo, *Contents: write* only, stored in Supabase Vault. `deploy.yml` uses `concurrency: { group: pages, cancel-in-progress: true }` so ten quick edits = one deploy. Also keep a manual **"Publish site"** button in admin.

**Whole pages are live too (schema v3).** Everything else visitors see (site settings, Home, About, Now, Uses, the Blog and Work lists, header and footer) uses the same idea as T2. The build stores `content_revision()`, an md5 over the `updated_at` of every row visitors can see (it runs as the caller, so RLS hides drafts and scheduled posts). After idle, each page asks for the current value. If it matches, nothing more happens. If not, the browser fetches the documents and lists once, validates them with the same zod schemas, and swaps them in through `useLive()` (`src/components/live-site.tsx`). It reuses them on client-side navigation and checks again at most every 30 s. A document that is missing or invalid, an empty list, or an outage keeps the built version. Page metadata (titles, Open Graph) stays build-time; the T4 rebuild catches it up.

**Rendering content at runtime:** store bodies as **Markdown** (not MDX — MDX is code, unsafe to eval from a DB). One pipeline `unified → remark-gfm → rehype-sanitize → rehype-shiki` used at build *and* lazy-loaded in the browser only for T2/T3 so the normal page bundle stays small.

---

## 3. Keep-alive (summary; details in previous answer)

- `.github/workflows/keepalive.yml`: cron `17 6 */3 * *` → `rpc/keepalive` with the **secret key** (INSERT + trim) → `gh api PUT …/workflows/keepalive.yml/enable` to survive GitHub's 60-day disable (no third-party action). Failed run = GitHub email.
- `.github/workflows/feeds.yml`: cron `23 */3 * * *` → `node scripts/fetch-feeds.mts` (no install; sparse checkout of the script and its parser) with the **secret key**, which reaches only `feeds_to_fetch`, `feed_result` and `feeds_prune`. See Discover in §11.
- New-style keys (`sb_publishable_…`, `sb_secret_…`) are not JWTs: send them in the `apikey` header only, never as `Authorization: Bearer`.
- Backup pinger on cron-job.org every 2 days (`source='external'`).
- The workflow also fires `repository_dispatch` once a week → fresh build = more DB activity + fresh snapshot.
- Skip all of it when the secrets aren't set (static mode), like foliokit's `Detect mode` step. Note: foliokit pings with the **anon** key; use a secret-key-only RPC so the public can't write.

---

## 4. Information architecture

### Public sitemap
```
/                 Home
/work             Projects index          /work/[slug]   Case study / project
/blog             Writing index           /blog/[slug]   Post
/blog/tags/[tag]  Tag archive (static)
/about            About + experience + skills
/now              Now / updates stream   (short-form, foliokit "updates")
/uses             Stack, tools, gear
/talks            Talks, podcasts, publications (optional)
/contact          Contact
/resume           Printable resume (+ PDF)
/[...path]        CMS custom pages
/rss.xml /sitemap.xml /og/*.png (build-generated)
```
Primary nav ≤ 5: **Work · Writing · About · Now · Contact**. Everything else in footer + ⌘K command palette.

### Admin (CMS)
```
/admin            Dashboard (drafts, inbox count, last deploy status, DB health, heartbeat log)
/admin/site       Identity, SEO defaults, socials, theme
/admin/home       Section builder (order/visibility)
/admin/projects   /admin/posts   /admin/updates   /admin/pages
/admin/experience /admin/skills  /admin/testimonials /admin/talks /admin/uses
/admin/nav        /admin/media   /admin/inbox  /admin/analytics  /admin/security

/os               PersonalOS home (today: tasks due, events, habits, focus)
/os/tasks /os/notes /os/calendar /os/habits /os/focus /os/learning
/os/library /os/whiteboard /os/maps /os/money /os/inventory /os/discover
```
`/admin` (publishing the site) and `/os` (running your life) share one login and one shell with an app switcher. They are separate route groups, so each one's code loads only when you open it.

---

## 5. Module-by-module: fields, forms, layout

Common columns on every content table (omitted below):
`id uuid pk · slug text unique · status enum('draft','scheduled','published','archived') · published_at timestamptz · sort_order int · created_at · updated_at · owner_id uuid default auth.uid()`
RLS on every table: `anon` → `select where status='published' and published_at <= now()`; admin → all via `is_admin()`.

### 5.1 Site settings (singleton)
**Fields:** `name, short_name, role_title, tagline (≤120), location, timezone, email_public, avatar, logo_light, logo_dark, favicon, resume_pdf, availability enum(open,selective,closed) + availability_note, seo_title_template ("%s — Name"), seo_description, og_default_image, socials jsonb[{platform,url,handle,show_in_header}], theme jsonb{preset,accent,radius,font_preset}, analytics_enabled, maintenance_mode`
**Form:** tabbed sheet — *Identity · Contact & availability · SEO · Socials (repeater with drag order) · Appearance (live preview pane)*.
**Layout impact:** header, footer, meta, availability pill.

### 5.2 Home (section composer)
Home is an ordered list of **typed sections**, not free blocks — keeps it designable.
`home_sections(type enum, enabled, sort_order, config jsonb)`
| type | config | Layout |
|---|---|---|
| `hero` | `eyebrow, headline (supports one <em>), sub, primary_cta{label,href}, secondary_cta, show_availability` | Left-aligned, 60–70% width, no stock 3D blob. Headline 1 sentence. |
| `proof` | `items[{value,label,source_url}]` max 4 | Inline stat row ("8 yrs · 40M users served · …") |
| `featured_work` | `project_ids[] (≤3)`, `layout: 'stack'|'grid'` | Large cards: image 16:10, title, 1-line outcome, role, year |
| `now` | auto latest 3 updates | Compact feed |
| `writing` | `count (3–5)`, `tag?` | Text list: date · title · read time (no thumbnails) |
| `testimonials` | `ids[]` | 1–2 quotes, large serif |
| `logos` | auto from experience | Monochrome logo strip |
| `cta` | `headline, button` | Closing contact band |

### 5.3 Projects / Case studies (one table, two depths)
**`projects`**
`title, subtitle, summary (≤160, used for cards+meta), kind enum('case_study','project','oss','experiment'), role, team_size, client_or_company, industry, start_date, end_date, is_ongoing, featured bool, cover_image, cover_alt, gallery jsonb[{src,alt,caption,kind:image|video}], links jsonb{live,repo,case_pdf,store}, stack text[] (fk-ish to skills), tags text[], metrics jsonb[{label,value,delta,context}], body_md, toc bool, seo_title, seo_description, og_image, confidentiality enum('public','redacted','nda_summary_only')`
**Case study body template** (pre-filled when `kind='case_study'`, editor sections):
1. **TL;DR** — problem, my role, outcome in 3 lines (hiring managers read only this)
2. **Context** — company, users, constraints
3. **Problem** — why it mattered, baseline numbers
4. **My role & team** — what *I* did vs. the team
5. **Approach** — options considered, decision + trade-offs (architecture diagram)
6. **Execution** — the hard parts, code/diagrams
7. **Outcome** — metrics (rendered from `metrics`), qualitative wins
8. **Reflection** — what I'd do differently
**Form:** two-pane — left: the page editor (below: Page, Markdown and a Preview built like the live site); right: settings sidebar (status, dates, featured, stack picker, metrics repeater, links, SEO with Google/OG preview).
**Index layout (`/work`):** filter chips by kind + stack; featured case studies as large rows (image right, text left), others as compact 2-col grid; GitHub repos (build-time fetched) as a separate "Open source" list with stars.
**Detail layout:** hero (title, summary, meta strip: Role · Timeline · Team · Stack), cover, sticky TOC on ≥1280px, 68ch reading column, full-bleed images allowed, metrics as stat cards after TL;DR, prev/next project footer.

### 5.4 Blog / Writing
**`posts`**
`title, subtitle, excerpt (≤200), body_md, cover_image?, tags text[], series_id?, series_order?, canonical_url (for cross-posts), reading_time (generated), word_count (generated), toc bool, featured, lang, seo_*, og_image, updated_note ("Updated: …")`
`series(title, slug, description)`
**Form:** distraction-free editor (full-width, toggleable settings drawer), autosave every 3s to `post_drafts` (separate table → no half-saved published posts), preview at the real route style, schedule publish.
**Index:** year-grouped list (date · title · reading time), tag filter, search (client-side index of titles+excerpts built into `manifest.json`), RSS link.
**Post:** title, date, reading time, tags; 65–70ch column; sticky TOC (desktop), heading anchors, code blocks with copy + filename, footnotes, series navigator, "Edit history" (updated_at), prev/next, related posts by tag, reading-progress bar (thin, top).

### 5.5 Now / Updates (micro-posts)
`updates(body_md ≤ 500 chars, kind enum('note','shipped','reading','learning','life'), link?, media?, pinned)`
**Form:** single composer box, kind selector, ⌘↵ to publish (should take < 10 s).
**Layout:** `/now` = pinned "What I'm doing now" paragraph (nownownow.com convention) + reverse-chron timeline grouped by month.

### 5.6 About
Composed of sub-modules:
- **Bio** (in site settings): `bio_short (≤280)`, `bio_long_md`, `portrait`, `pronunciation?`.
- **Experience** `experience(company, company_url, logo, title, employment_type, location, remote bool, start, end, is_current, summary, highlights text[] (≤5, impact-first), stack text[], promoted_from_id?)` — supports multiple roles at one company (render as grouped).
- **Education** `education(institution, degree, field, start, end, notes)`
- **Certifications** `certifications(name, issuer, issued, expires, credential_url)`
- **Skills** `skill_groups(name, sort)` + `skills(group_id, name, icon_slug, level enum('daily','proficient','familiar'), years?)` — avoid % bars (meaningless); use 3 tiers.
- **Testimonials** `testimonials(quote, author, author_title, company, avatar, relation, source_url, consent bool)`
**Layout:** portrait + long bio (2-col on desktop) → experience timeline (company, role chain, dates right-aligned in tabular-nums, highlights) → skills as grouped tag clouds by tier → education/certs compact → testimonials.

### 5.7 Uses
`uses_items(category enum('hardware','editor','terminal','apps','services','desk'), name, description, url, image?)` → grouped list.

### 5.8 Talks & publications (optional)
`talks(title, event, location, date, kind enum('talk','podcast','article','workshop'), slides_url, video_url, abstract)` → year-grouped list.

### 5.9 Contact & Inbox
**Public form fields:** `name, email, reason enum('job','freelance','collab','speaking','other'), message (20–5000), budget? (shown only if freelance), honeypot, turnstile_token (optional)`.
**Storage:** `messages` — `anon` has **insert-only** RLS with `check (length(message) between 20 and 5000)`; rate-limit via a `security definer` RPC `submit_message()` that rejects >3 per email/hour. No `select` for anon.
**Static mode:** fall back to `mailto:` + copy-email button (or Formspree/Web3Forms free tier if configured).
**Admin inbox:** list with status (`new, read, replied, archived, spam`), reply opens mail client prefilled.
**Layout:** split — left: availability, response time, email copy, socials, calendar link; right: form. Success state inline (no page change).

### 5.10 Custom pages
`pages(path unique, title, body_md or sections jsonb, layout enum('prose','wide','blank'), show_in_nav, nav_label)` — served by `/[...path]` (T1) and the 404 resolver (T3). Reserved paths blocked by a check constraint.

### 5.11 Navigation
`nav_items(label, href, location enum('header','footer','both'), external, sort_order, visible)`; local fallback in `content/site.ts`.

### 5.12 Media
Supabase Storage bucket `public-media` (public read) with folders per module. `media(path, alt (required), width, height, blurhash, caption)` — alt text required at upload; width/height stored to prevent CLS. Static mode: `/public/media`.

### 5.13 Analytics (privacy-first, own data)
`page_views(path, referrer_host, country?, device, ts)` via `rpc('track_view')` (insert-only, no IP stored, no cookies). Doubles as organic keep-alive activity. Admin: 30-day chart, top pages, referrers. Respect `DNT`/`Sec-GPC`.

---

## 6. UX principles (the senior checklist)

1. **5-second test:** within one viewport — who you are, what you do, proof, one action. Recruiters skim; case-study TL;DR first.
2. **Content > chrome.** No custom cursors, no preloaders, no scroll-jacking. Motion explains, never decorates.
3. **Every page works without JS** (static HTML). JS enhances: theme toggle, ⌘K, filters, revalidation.
4. **Never show a spinner for content that existed at build.** Live data swaps in silently.
5. **⌘K command palette**: pages, posts, projects, copy email, toggle theme.
6. **Accessibility AA minimum:** visible focus rings, skip link, landmarks, `prefers-reduced-motion`, 44px targets, alt required in CMS, contrast checked in CI.
7. **Performance budget (CI-enforced):** LCP < 1.5 s on 4G, CLS < 0.05, INP < 150 ms, ≤ 90 KB JS gz on public routes, Lighthouse 100/100/100/100.
8. **Print stylesheet** for `/resume` and case studies.
9. **Empty states** are designed: a module with no content is hidden from nav automatically.
10. **Shareability:** per-page OG image generated at build (`satori`), RSS, sitemap, JSON-LD (`Person`, `BlogPosting`, `CreativeWork`).

---

## 7. Design system

### 7.1 Direction
**"Quiet engineering editorial"** — closer to Paco Coursey / Brittany Chiang / Rauno Freiberg / Lee Robinson / Emil Kowalski than to Awwwards WebGL showcases (Bruno Simon, Jesper Landberg). WebGL portfolios win awards for *creative developers*; for software engineers hiring readers value clarity, writing and evidence. Borrow from award sites only: typographic confidence, generous whitespace, one memorable micro-interaction.

### 7.2 Color (tokens in OKLCH, CSS variables)
```css
:root {
  --bg:        oklch(0.99 0.003 95);    /* warm paper, not pure white */
  --surface:   oklch(0.97 0.004 95);
  --border:    oklch(0.90 0.005 95);
  --text:      oklch(0.22 0.01 260);
  --text-muted:oklch(0.50 0.01 260);
  --accent:    oklch(0.58 0.17 var(--accent-h, 255)); /* single accent, user-pickable hue */
  --accent-fg: oklch(0.99 0 0);
  --focus:     var(--accent);
}
[data-theme="dark"] {
  --bg:        oklch(0.16 0.006 260);   /* not #000 */
  --surface:   oklch(0.20 0.007 260);
  --border:    oklch(0.28 0.008 260);
  --text:      oklch(0.93 0.005 95);
  --text-muted:oklch(0.68 0.01 260);
  --accent:    oklch(0.72 0.14 var(--accent-h, 255));
}
```
- Neutral-heavy, **one accent** (links, focus, key CTA). 90/8/2 rule.
- Light / dark / system; theme set by inline `<head>` script before paint (no flash).
- 3 curated presets instead of 20 themes: **Graphite** (blue 255), **Ember** (orange 45), **Moss** (green 150). CI script checks AA contrast for each.

### 7.3 Typography
Three presets (self-hosted via `next/font`, works in static export, `font-display: swap`, subset latin):

| Preset | Display / headings | Body | Mono | Feel |
|---|---|---|---|---|
| **Engineer** (default) | Geist (600, tight tracking -0.02em) | Geist | Geist Mono | Precise, modern, Vercel-ish |
| **Editorial** | Newsreader / Instrument Serif (italic accents) | Inter | JetBrains Mono | Writer-first, warm |
| **Swiss** | IBM Plex Sans Condensed | IBM Plex Sans | IBM Plex Mono | Technical, systematic |

**Scale (fluid, ratio ~1.25 body → 1.333 display):**
```css
--step--1: clamp(0.83rem, 0.80rem + 0.15vw, 0.90rem);  /* meta, captions */
--step-0:  clamp(1.00rem, 0.96rem + 0.20vw, 1.125rem); /* body 16→18 */
--step-1:  clamp(1.25rem, 1.17rem + 0.40vw, 1.50rem);  /* h3 */
--step-2:  clamp(1.56rem, 1.40rem + 0.80vw, 2.00rem);  /* h2 */
--step-3:  clamp(1.95rem, 1.65rem + 1.50vw, 2.75rem);  /* h1 */
--step-4:  clamp(2.44rem, 1.90rem + 2.70vw, 4.00rem);  /* hero */
```
Body line-height 1.65, headings 1.1–1.2, measure 62–70ch, `font-variant-numeric: tabular-nums` for dates/metrics, `text-wrap: balance` on headings, `text-wrap: pretty` on paragraphs.

### 7.4 Layout & spacing
- 4px base, spacing scale 4/8/12/16/24/32/48/64/96/128.
- Content grid: `[full-start] minmax(1rem,1fr) [wide-start] minmax(0,8rem) [content-start] min(68ch,100%) [content-end] minmax(0,8rem) [wide-end] minmax(1rem,1fr) [full-end]` — prose in `content`, figures in `wide`, hero images in `full`.
- Max page width 1200px; radius 6/10/16; borders over shadows; one elevation level.

### 7.5 Motion
- Durations 120 / 200 / 320 ms, easing `cubic-bezier(.2,.8,.2,1)`.
- **View Transitions API** for route changes (card image → case-study hero morph) — progressive enhancement.
- Hover: underline offset animation, 1–2px lift on cards. Nothing loops. All off under `prefers-reduced-motion`.

### 7.6 Components (shadcn/ui + Radix, copied in, tree-shaken)
Button, Link (with external arrow), Tag/Chip, Card (project, post-row), StatCard, Timeline, TOC, CodeBlock, Callout, Figure, Tabs, Dialog/Sheet (admin), CommandPalette, Toast, Skeleton (admin only), AvailabilityPill, ThemeToggle.

---

## 8. Tech stack

| Concern | Choice |
|---|---|
| Framework | Next.js 16 App Router, `output:'export'`, React 19, TypeScript strict |
| Styling | Tailwind CSS v4 (CSS-first tokens above) + shadcn/ui |
| Content (local) | MDX via `@next/mdx` / `content-collections`, zod schemas |
| Data (live) | `@supabase/supabase-js` (publishable key), TanStack Query only in admin |
| Markdown runtime | unified + remark-gfm + rehype-sanitize + shiki (lazy) |
| Editor (admin) | Tiptap / Novel with markdown serialization |
| Search | Build-time JSON index + `minisearch` (client) |
| OG images | `satori` + `@resvg/resvg-js` at build (route handlers don't run on Pages) |
| Testing | Vitest + Testing Library, Playwright (static + live + "DB down" modes), pgTAP for RLS |
| CI gates | typecheck, lint, test, build, Lighthouse CI budgets, axe, bundle-size |

### Test matrix that proves the fallback works
1. No env vars → full site from local content.
2. Env vars + healthy DB → DB content, new-slug 404 resolver works.
3. Env vars + **DB unreachable** (point URL to a blackhole) → identical to (1), zero console errors visible to users, no spinners.
4. Schema version behind → static + build warning.

---

## 9. Notes on the reference repo (foliokit) — what to keep, what to drop

Observed modules: public (home, about, work + case study, blog, updates, contact, custom pages, kit), 4 "immersive" site styles, admin (pages/sections, blog, navigation, assets, inbox, analytics, settings, security/MFA) **plus** tasks, notes, calendar, habits, learning, library, whiteboard, maps, money (~25 tables), inventory, discover.

**Keep the ideas:** env-var-decided mode with config fallback; `/admin` with TOTP MFA; section-based pages; publish-site button; schema tests; bundle/Lighthouse/a11y budget scripts; static-mode skip in the heartbeat workflow.

**Change:**
- **Keep the personal-productivity suite (PersonalOS), but isolate it.** It stays in the same app behind the single admin account. It is protected by schema-level grants, not only RLS (see §11), it is code-split so public visitors never download it, and it is backed up off-site.
- **Pretty URLs for post-build slugs** via the 404 resolver instead of `/blog/view?slug=` (loses SEO/OG).
- **Typed content model** instead of the generic `portfolio_sections/portfolio_items` (title/subtitle/date_from text) — dates as `date`, metrics/links as typed JSON, zod-validated both sides.
- **Draft/publish workflow** (`status`, `published_at`, separate `post_drafts`) instead of a boolean `published`.
- **Heartbeat with secret key + INSERT**, every 3 days (not daily with anon key), plus 60-day-disable protection.
- **One site style with 3 presets** instead of 4 complete styles — less to maintain, more polish per pixel.

---

## 10. Build order

Status (2026-12-10): steps 1–3 done; keep-alive and rebuild trigger done; T2 client revalidation and the T3 404 resolver done; admin sign-in with TOTP MFA, overview and security pages done (session in sessionStorage, 30-min idle sign-out, owner checks in `admin_status()` / `admin_overview()`). Covered by `npm run e2e` against a mock Supabase. Admin content editing done: posts and projects (draft/publish/archive/delete, markdown preview through the sanitising pipeline, optimistic-concurrency saves on `updated_at`), messages inbox, and the live contact form via `submit_message()`. Next: the PersonalOS modules, then the backup workflow, then image uploads (Storage) and editing the site documents (home/about/now/uses) in the admin.

1. Scaffold Next.js export + design tokens + typography presets + layout grid.
2. `content/` local adapter + zod schemas for all modules → **ship static site** (fully usable).
3. Supabase migrations + RLS + `site_health` + probe + `withFallback`.
4. T1/T2 dynamic data; `manifest.json`.
5. 404 resolver (T3) + rebuild trigger (T4) + keepalive workflow.
6. Admin: auth/MFA → site settings → projects → posts → updates → inbox → media.
7. OG images, RSS, sitemap, search, ⌘K, analytics.
8. CI budgets + 4-mode Playwright matrix.

---

## 11. Single admin + MFA + PersonalOS

### 11.1 Identity: exactly one user
- Supabase Auth with **email + password**. The "login id" is the email; you can alias it as a username in the UI.
- Dashboard → Auth → **disable sign-ups**. Create your user once in the dashboard. No sign-up page is shipped.
- Pin the admin identity in the database rather than trusting "any logged-in user":
```sql
create schema if not exists app;
create table app.owner (id uuid primary key references auth.users(id), singleton bool unique default true check (singleton));
-- insert into app.owner(id) values ('<your auth uid>');

create or replace function app.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.owner where id = auth.uid())
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';   -- MFA-verified session only
$$;
```
- **Optional extra:** a `before insert` trigger on `auth.users` that raises if a user already exists. This guards against someone re-enabling sign-ups by mistake. Test it carefully, because it touches the auth schema.

### 11.2 MFA (TOTP, free on Supabase)
Flow: `/admin/login` (password) → session is **aal1** → `/admin/mfa` (6-digit TOTP) → session is **aal2** → app.
- First login with no factor goes to `/admin/mfa/setup` (QR code + verify).
- **Enroll 2 TOTP factors** (phone app + a backup authenticator or password manager). Supabase has no recovery codes, so the second factor is your recovery path.
- **Every** owner check requires `aal2`. A stolen password alone (aal1) can read nothing.
- Client guard: `getAuthenticatorAssuranceLevel()`. If `nextLevel === 'aal2' && currentLevel !== 'aal2'`, send the user to the challenge. This is UX only; the database enforces the real rule.
- Session hygiene: short JWT expiry (1h), refresh-token rotation on, sign-out-everywhere in `/admin/security`, idle lock after 30 min (UI re-prompts for TOTP).
- Login hardening: Supabase's built-in auth rate limits, Turnstile CAPTCHA on login (free, native Supabase Auth integration), generic error messages.

### 11.3 Data isolation: three layers of defence
| Layer | Public content (`public` schema) | PersonalOS (`os` schema) |
|---|---|---|
| **Grants** | `anon`: SELECT on published content only | **No grants to `anon` at all**. `authenticated` only. |
| **RLS** | `status='published'` for anon; `app.is_owner()` for writes | `using (app.is_owner()) with check (app.is_owner())` on every table |
| **API exposure** | exposed | exposed (Settings → API → Exposed schemas: `public, os`) |

```sql
create schema os;
revoke all on schema os from anon, public;
grant usage on schema os to authenticated;
alter default privileges in schema os revoke all on tables from anon, public;
alter default privileges in schema os grant select, insert, update, delete on tables to authenticated;
-- every table:
alter table os.tasks enable row level security;
create policy owner_all on os.tasks for all to authenticated
  using (app.is_owner()) with check (app.is_owner());
```
Why the grants matter: if you ever forget an RLS policy, or write a wrong one, `anon` still can't see a single row. The public key that ships in the site bundle can't touch PersonalOS at all.
- **CI guard:** a pgTAP test fails the build if any `os.*` table has RLS off, has a grant to `anon`, or has a policy that doesn't call `app.is_owner()`.
- **Build guard:** the static build runs as `anon`, so it physically cannot pull PersonalOS data into `out/`. Add a script that greps `out/` for the `os.` schema / table names as a second check.
- **Storage:** a private bucket `os-files` with an owner-only policy. Files are served through `createSignedUrl` (short-lived), never public URLs.
- **Optional field-level encryption** for the most sensitive values (account numbers, journal entries): encrypt in the browser with a passphrase-derived key (WebCrypto AES-GCM). The database only stores ciphertext.

### 11.4 PersonalOS modules (core fields)
**Built so far (schema v22):** Tasks (projects, quick add with natural dates, Today, Upcoming, Inbox, Done) and Notes (folders, pins, daily journal, `[[wiki links]]` with backlinks, autosave guarded by `updated_at`). Task recurrence and the `note_links` table are deferred: backlinks are computed in the browser (task dependencies arrived with the tasks core, schema v24, below). Habits (schema v6): `habits(name, color, cadence daily/weekly, times_per_week, target, unit)` and `habit_logs(habit_id, day, value)`, unique per habit and day and deleted with their habit. The screen is a Today checklist with a seven-day strip you can back-fill, a counter for habits with a target ("3/8 glasses"), day or week streaks that stay alive until the day or week is over, and a six-month heatmap. Streaks are computed in the browser (`src/lib/os/habits.ts`). Calendar (schema v7): `calendars(name, color, visible)`, `events` (timed events in `starts_at/ends_at`; all-day events in `start_on/end_on` dates so they never shift between time zones; `rrule` limited by a check constraint to FREQ, INTERVAL, BYDAY, COUNT and UNTIL) and `event_exceptions(event_id, occurrence_on)` for "delete only this one". Repeats are expanded in the browser in local wall-clock time, so a 09:00 meeting stays at 09:00 across daylight-saving changes (`src/lib/os/calendar.ts`, tested under several time zones). Week, month and agenda views; open tasks with due dates are shown on the calendar. Editing a repeating event changes the whole series; per-occurrence overrides and time-zone-pinned events are deferred. Money (schema v8): `accounts(name, type, currency, institution, opening_balance)`, `categories(name, kind income/expense, color)`, `transactions(account_id, date, amount numeric(14,2), payee, category_id, note, transfer_id)` and `budgets(category_id, month, amount)`. Negative amounts are money out; a transfer is two rows sharing a `transfer_id`, saved in one statement, and a trigger deletes the other side when one goes. The browser does all arithmetic in integer cents (`src/lib/os/money.ts`). Net worth is shown per currency, with no exchange rates; budgets count the main currency's accounts. CSV import runs in the browser: it guesses the columns (signed amount, or separate money-out/money-in columns) and the date order, skips rows already in the account (same date, amount and payee), and fills in categories from payees seen before. Goals and recurring templates are deferred. Focus (schema v9): `focus_sessions(task_id, kind, planned_min, started_at, ended_at, note)`, with a partial unique index so only one session runs at a time. The countdown is derived from `started_at`, so it survives reloads and shows on any device; a session left running past its planned length (the tab was closed) is ended at its planned end, so time away never counts as focus. The note saves while you type. Last-7-days chart, time per task and a day streak (`src/lib/os/focus.ts`). Library (schema v10): `sources(kind book/article/video/course/podcast, title, author, url, status want/reading/done/dropped, rating, started_on, finished_on, tags, notes_md)` and `highlights(source_id, quote, note, location)`, deleted with their source. A trigger stamps the start and finish dates when the status changes (dates set by hand are kept). Links must be http(s), checked both in the browser and by a check constraint, and open with `rel="noopener noreferrer"`. Shelves by status, a highlights feed, search across titles, authors, tags, notes and highlights, and a count of what was finished this year. Learning (schema v11): `subjects` hold `topics(title, notes_md, status learning/paused/mastered, confidence)`, each with its own spaced-repetition schedule (`due_on, interval_days, ease, reps, lapses`); `reviews(topic_id, grade 0–3, interval_days)` log every review and `study_sessions(topic_id, studied_on, minutes, note)` log study time. Scheduling is a simplified SM-2 in `src/lib/os/learning.ts` (Again starts over and lowers ease; Hard, Good and Easy grow the interval from the days actually waited, capped at a year). Reviews are done from the keyboard (Space shows the notes, 1–4 grade) and the screen shows what's due, minutes this week and 30-day retention. Deleting a subject or topic takes its history with it. The Overview opens with a Today panel (`src/lib/os/today.ts`, `os/today.tsx`): tasks due today or overdue, today's events, habits still to do, reviews due and focus time so far. Tasks can be completed and habits ticked from there. Each module loads on its own, so one whose migration hasn't run is simply left out, and with no PersonalOS tables at all the panel doesn't show. The Weekly review (`/admin/review/`, `src/lib/os/weekly.ts`) summarises one Monday–Sunday week: tasks done and added, with what's still open, compared with the week before; focus by day; habits against their goal (for the current week, only the days so far count); money in, out and net per currency (transfers excluded); learning reviews and study time; and books started or finished. Its reflection is an ordinary note in the `Reviews` folder titled "Week of …", so it needs no table of its own and shows up in Notes and search.

**Page editor** (`src/components/admin/editor/`; Notes and post bodies). A Notion-style editor built on Tiptap 3 (MIT; ProseMirror underneath), loaded only when an editor opens. What you type is formatted as you go: Markdown shortcuts (`#`, `-`, `1.`, `[]`, `>`, ```` ``` ````, `---`) turn into blocks, `/` opens a filterable block menu (text, headings, lists, to-dos, quote, code, divider, table, image, link to note), a toolbar over selected text formats it or turns the block into another, and a handle beside each block adds a block below, drags it, or opens a menu to turn it into another, move, duplicate or delete it (Ctrl+Shift+↑/↓ moves the block you're in). Ctrl+K adds a link (only http(s), mail and site links; a bare domain gets https), instead of opening the command menu. In Notes, `[[` suggests notes by title and makes a link chip that opens the note. **Markdown stays the stored format**, so the public site, search, backlinks, export and backups are unchanged: the editor reads and writes Markdown (`extensions.ts`), and a Markdown view is one click away. A page the editor can't hold exactly (raw HTML, footnotes, reference-style links) opens in the Markdown view with a note saying why, and is saved exactly as written; `fitsVisual` checks this, both by those patterns and by comparing the letters and digits before and after a round trip. The drag handle is our own (Tiptap's pulls in its collaboration packages). `e2e/editor.mjs` types into it like a person and checks the saved Markdown.

**Your day** (top of the Overview; `src/lib/os/daily.ts`, `os/daily.tsx`). A reason to open the admin each day, built only from tables that already exist (no migration). *Rhythm*: the days you showed up, meaning any check-in, finished task, logged habit, good thing, journal entry or focus session, as a run of days and a seven-dot week. A run stays alive until today is over, and the wording never scolds a gap. *One-tap mood*: five buttons that save today's check-in (feelings and notes stay in Mind). *Jot*: one line, added with the time to today's journal note (created if needed) as a Markdown list. *From you*: one thing from your own entries. First what's due today (a letter ready to open, memories from this day, something to look forward to within two weeks), then a mix of older good things, kind self-talk answers, identity statements, values and library highlights, shuffled by date so it changes each day but not within one. "Another" steps through them. Each source loads on its own, so modules that aren't set up are simply left out, and with no PersonalOS at all the section doesn't show. Covered by `daily.test.ts` and `e2e/daily.mjs`.

**Small rewards** (`src/lib/os/cheer.ts`, `os/cheer.tsx`). Finishing things gives something back, the same way in every module. A streak reaching a milestone (3, 7, 14, 21, 30, 50, 100 … days; 2, 4, 8, 13, 26, 52 weeks) or beating your best (once the best is 3 or more) shows a friendly toast, and so does ticking the last habit of the day. Habits has a ring for how much of today is done, which turns green with a tick when it's full, and a short burst of dots when you tick a habit. The burst plays only at that moment, not on every visit, and is still under reduced motion. Check-ins (in Mind and on the Overview) and good things cheer their runs of days the same way, using `dayRun`. Tasks pop when ticked, and finishing the last task due today says “Today’s list is clear” (on the Tasks screen and from the Overview's Today panel, which also cheers the day's last habit; it loads only a week of history, so it doesn't count streaks). The Weekly review opens with the week in one sentence (`weekSentence`): its best few facts (tasks finished, compared with the week before; habits on track; focus; good things; check-ins; books finished; reviews), and a kind line for a quiet week. The Mind tools that rate a thought before and after (Let it pass, Untangle, Fear of losing someone, FOMO check) end on a wrap-up (`wrapUp`, `WrapUp`) instead of a blank form. It shows before and now as two bars, with a line that is kind whichever way the rating moved. If the thought got louder, it suggests grounding or talking to someone. It also says how often you've used the tool and how much it eases on average. With no note open, Notes shows a journal home instead of an empty pane: a question for today (`journalPrompt`, one a day from `JOURNAL_PROMPTS`, which is also the empty entry's placeholder), how many days in a row you've written (only entries with text count), and entries worth looking back on (`journalLookback`: this day in past years, a month ago, a week ago; short months and leap days fall back to the month's last day). A finished Learning review ends on `sessionWrap`: what was remembered, whether anything else is due today, and the run of days with reviews. The Money overview compares spending so far this month with the same days of last month (`spendingPace`, kept to under 100% and said plainly when it's more). Focus has a daily goal (30 min to 4 h, kept on the device as `focus-goal`; it's a preference, not a record) shown as the same ring Habits uses. A finished session says how far today is from the goal, or that this one reached it, with a burst (`sessionWrap`). It also counts the run of focus days when today's session extended it, and offers to mark the task you worked on as done. People you'd like to hear from (past the rhythm you chose) get one-tap buttons, Messaged, Called and Met up (`os/reach.tsx`, `QuickLog`), that log today's contact as you reaching out, with Undo in the toast. They appear on the People page and in a “Reach out” block on the Overview's “Your day”: the two people most past their rhythm, plus birthdays in the next 7 days. Your day loads people and interactions as optional, like its other modules. Library has a yearly goal (6 to 52 a year, or none; kept on the device as `library-goal`, default 12), shown as the same ring with the count inside and a pace line (`goalPace`: reached, so many ahead, right on pace, or so many behind and how often one more gets you there). Finishing something cheers with how long it took, its number this year and where that leaves the goal (`finishCheer`), with a burst around the ring. The Today panel's Schedule opens with a heads-up for the rest of the day (`nextUp` in `calendar.ts`): what's on now and until when (the one ending soonest, when events overlap), the next event counting down in its last hour, how long you're free before it, or that nothing else is planned. It updates every minute. The Tasks header shows the day at a glance (`dayTally`, `doneDays` in `tasks.ts`): how many were finished today against what's still due today or overdue, as the same ring, and the run of days with something finished. A task just ticked counts as today before the database has stamped `completed_at`. The first task finished on a day that makes the run a milestone or a new best cheers the run; clearing today's list still says so first. **The tasks core** (schema v24, `20261216000100_os_tasks_core.sql`) takes what Asana, monday.com and GitHub Projects share and leaves out what only teams need (assignees, workload, forms). `task_sections(project_id, name, sort_key)` are stages inside a project (deleted with it; deleting a section keeps its tasks). Tasks gain `section_id` (a trigger drops a section that belongs to another project, so moving a task never fails), `parent_id` (subtasks, one level deep, deleted with their parent; a task with subtasks can't become one), `sort_key` (a fractional manual order: a move writes one row, the midpoint between its new neighbours; existing tasks keep the order they were added in) and `start_on` (never after `due_on`). `task_deps(task_id, blocked_by)` are “blocked by” links; a recursive trigger refuses loops, and they go with either task. `task_views(name, layout, query, group_by, sort_by, project_id)` are saved views. One engine (`src/lib/os/task-query.ts`, unit-tested) runs every view: a typed filter in the spirit of GitHub's (`is:open|doing|done|blocked|overdue|sub`, `p:1,2`, `#tag`, `+project`, `no:project|due|section|tags`, `due:`/`start:` with `<`, `<=`, `>`, `>=` and `today`, `tomorrow`, `7d`, `2w` or a date, `-` to negate anything, other words search titles and notes; tokens it can't read are named under the filter), then grouping (status, priority, project, section, due date), then sorting (your order, due, start, priority, newest, title). Subtasks nest under their parent when both are shown and stand alone otherwise, so a subtask due today is in Today. Today, Upcoming, Inbox, All open, Board and Done are built-in views (`PRESETS`; `#board` and the other ids in the address open one); a project opens on its open tasks by section, in your order. Any view can switch between four layouts (`tasks-layouts.tsx`): **List** (collapsible groups, drag to reorder or into another group, Alt+↑/↓ from the keyboard, subtasks expand under their task, sections renamed, deleted and added in place), **Table** (status, priority, project or section, start and due edited in the row; column headers sort), **Board** (columns are the groups, so a project's board is its sections; cards are the sticky notes, in their project's colour, tilted a little by id and straightened on hover, when open and under reduced motion; drag, or the arrows, which also work from the keyboard and on touch screens; Done keeps the last 7 days when grouped by status) and **Timeline** (a bar from start to due, a diamond for one date, weekends shaded and a line for today; drag a bar to move both dates or its right edge to change the due date, or use ←/→ and Shift+←/→; tasks without dates are listed below it). Dropping a task into a group sets that field (status, priority, project, section or a due day; Overdue, Earlier and Later aren't drop targets), and dropping into Done completes it with the usual toast and cheers. Changing a start or due date in the panel or the table moves the other along so start never passes due (`datePatch`). The toolbar's layout, filter, grouping and sort can be saved as a view (inside a project, a view of that project), listed under Saved views, then saved again or deleted. The detail panel (`tasks-panel.tsx`) adds the section, start date, subtasks with a progress bar, “blocked by” (offering only tasks that wouldn't make a loop, never the task's own subtasks) and what it is blocking. With the v24 tables missing, Tasks works as before and says which migration adds the rest.

**Money over time** (`src/lib/os/money-plan.ts`, `os/money-plan.tsx`; migration `20261215000100_os_money_recurring.sql`, schema v23). `os.recurring` holds repeating money in or out: what, the amount, the account and category, every N weeks, months or years from `start_on`, the next date owed (`next_on`), an optional end date, and whether it's paused. Monthly dates keep their day where the month has it (31 Jan, 28 Feb, 31 Mar). There's no server to run a schedule, so nothing is added by itself. Money lists what's due, on the Overview and the Recurring tab, and each date is added (an ordinary transaction with `recurring_id` pointing at its rule) or skipped. Either moves `next_on` past that date. If adding the transaction fails, `next_on` is put back, so it's still due. Resuming a paused rule skips the dates missed while it was paused, but never re-offers one already added or skipped. A payee paid in three different months, about a month apart, at amounts within 10%, the last in the past 45 days and with no rule yet, is offered as recurring in one click (`suggestRecurring`). A suggestion dismissed is remembered on that device. The Insights tab shows four things per currency:
- the next 90 days (`forecast`: today's balance, plus transactions already dated ahead, plus every active rule's dates, with anything still due counted today), drawn dashed because it's a projection, and summed up as the month's end and either the first day it drops below zero or where it ends;
- net worth at each of the last 12 month ends (opening balances count from the start: accounts have no opening date);
- money in and out per month, transfers left out;
- spending by category for any month, net of refunds, with uncategorised last.

The charts (`LineChart`, `PairColumns` in `os/charts.tsx`) follow the admin's chart rules: thin marks, a table view, a hover tooltip, and labels on the highest and lowest points only. Money out uses a second series colour, `--a-series-2`, checked against the accent for colour-blind separation in both themes. If the recurring table doesn't exist yet, Money loads without it, and the Recurring tab says which migration to run.

**Windows builds.** `next build` with `output: "export"` on Windows writes each route's prefetch file (`__next.<segments>.txt`) into nested folders, because the exporter replaces `/` but not `\` in the path. The browser then gets a 404 and Next falls back to a full page load on every in-app link. `scripts/fix-export-segments.mjs` runs after every build (`npm run build` and the e2e build) and moves the files to the names the browser requests; on Linux, including the GitHub Actions deploy, there is nothing to move. An e2e check fails if in-app navigation hits a missing prefetch file.

**Reading whole tables.** Supabase answers at most `max_rows` rows per request (1000 by default) and drops the rest without an error. Every list read (`listAll`, `listRows`, `listHabitLogs`, `exportTable`) therefore goes through `every()` in `src/lib/os/paging.ts`: it asks for an exact count, pages 1000 rows at a time ordered by the primary key, and stops when it has them all. The e2e mock enforces the same 1000-row cap, so a list read that forgets to page fails the tests.

**Export data** (`/admin/export/`, Settings): every table the owner can read (site content, messages and all PersonalOS tables, archived rows included) as one JSON file (`format: "personalos-export"`, with the schema version and any tables the database doesn't have yet) or a CSV per table. Files are built in the browser and never uploaded. CSV cells that a spreadsheet would run as a formula (starting with `=`, `+`, `-`, `@`) get a leading `'`; plain numbers are left alone.

**Installable admin (PWA).** Only the admin layout links `public/admin/manifest.webmanifest` (relative URLs, so it works under any base path), so visitors to the site never get an install prompt. `public/admin/sw.js`, scoped to `/admin/`, keeps the last copy of each admin page (static shells, no personal data) so the app opens offline, caches the hashed `/_next/static/` files, and never touches other origins, so nothing from Supabase is stored on the device. Registered in production builds only.

**Reminders** (`/admin/reminders/`, Settings; schema v12; setup in [REMINDERS.md](REMINDERS.md)). `reminders(title, body, url, time, days[], once_at, tz, enabled, last_sent_at)` repeat at a wall-clock time on chosen weekdays in their own time zone (or fire once), and `push_subscriptions(endpoint, p256dh, auth, label)` are the devices that turned notifications on. Every minute, pg_cron calls the `send-reminders` Edge Function with a secret header. The function runs as `service_role` but has no table access: it may only call four `security definer` functions (list enabled reminders, claim one, list devices, record a send). Claiming updates `last_sent_at` only if it hasn't changed, so overlapping runs never send twice, and a reminder more than an hour late (scheduler down) is skipped rather than sent late. The schedule code in `supabase/functions/_shared/schedule.ts` is shared with the admin, which shows "Next: …" from the same function. Push messages are encrypted (RFC 8291, aes128gcm) and signed (VAPID, RFC 8292) with WebCrypto only (no npm dependency); the unit test reproduces the RFC's published example byte for byte. Devices the push service reports gone (404/410), or that fail ten times in a row, are removed. The service worker shows the notification, and a tap opens only an admin page: the database, the function's payload and the worker each refuse any other link. On iPhone and iPad, Web Push works only from the Home Screen app, and the page says so.

**Mind** (schema v13; `/admin/mind/` and a tool page each; its own sidebar group). For hard moments and for noticing patterns, never a diagnosis or a score. `checkins(day unique, mood 1–5, energy, feelings[], note)` is a 20-second daily check-in, shown as six months of mood pixels on a diverging scale (warm = low, grey = okay, cool = good, with its own dark-mode steps and a legend). `mind_entries(kind, thought, before, after, data jsonb)` holds what each tool records; the shared parts are columns, and each tool's own fields are a small JSON object that the app cleans (`src/lib/os/mind.ts`) and the database bounds (object only, ≤ 20 kB). The tools: **Let it pass** (ACT defusion: the thought is restated as "I'm having the thought that…", then "I notice I'm having…", then drifts off on a leaf; belief rated before and after), **Worry time** (`worries`: park now; at a daily slot, kept as a reminder, each worry becomes a task, is let go, or is sorted, in a 15-minute session), **Untangle** (a CBT thought record with ten named thinking traps and evidence for and against), **Ground me** (a slow-breathing or box-breathing pacer with a vibration on each phase where supported and an opacity-only version for reduced motion, plus 5-4-3-2-1 senses), **Fear of losing someone** (facts and kind moments against the fear; one caring step that can become a task or a parked worry; two weeks later it asks "did it happen?" and keeps count) and **FOMO check** (what you're choosing instead, and why). "Need help now?" is on every Mind screen: your own contacts (`support_contacts`; a phone number becomes `tel:`, only https links are linked, and script links are refused by the database), an international helpline directory, and the breathing pacer. If at least 7 check-ins in the last 14 days are mostly low (70%), the hub shows one gentle suggestion to talk to someone, which can be hidden for 30 days. Check-ins and the worry slot can be turned into reminders in one tap.

**Mind, growing** (schema v14). **Kind self-talk** (`self_talk(harsh, kind, pinned)`): answer the harsh inner voice as you would a friend, with Neff's three parts of self-compassion as a scaffold rather than a script; pinned phrases come back on low days, and any phrase can become a daily reminder. **Good things** (`good_things(kind good/win/kind_words, day, text, source)`): three good things a day with a streak, wins, and an "evidence file" of kind words from others that can be shuffled on a low day. **Treats** (`treats(name, minutes, cost 0–2, energy 1–3)` and `treat_logs`, which keep the name if the treat is deleted): a menu filtered by time, cost and effort, eight starter ideas, a monthly log, and after a hard week of check-ins (at least three in seven days averaging 2.5 or below) three easy treats are suggested. **Best version** (`life_values(name, why)` and `identities(statement, value_id, habit_id)`): values and "I'm someone who…" statements tied to a value and a habit, showing the habit's week. When today's check-in is Low or Very low, the Mind page shows a "For today" card with pinned kind words and two things from the evidence file (chosen by a stable hash of the day, so they don't change on every render). The Weekly review gains a Mind card (average mood, common feelings, good things, worries let go, wins) and a "Who you want to be" card with each statement's habit progress.

**Drive** (`/admin/drive/`, Life; schema v15). Files live in a private Storage bucket, `os-files` (50 MB a file, the free tier's limit; 1 GB in all, shown as a meter). Each object is named by its `os.files` id, so names, folders and moves are metadata only and a storage key reveals nothing; the bucket's policy allows only the owner with MFA and only UUID object names. `folders(name, parent_id)` can't be deleted while they hold anything, can't go inside themselves (a trigger), and names are unique per folder. An upload saves its row as `uploading` first, then the bytes, then marks it `ready`, so an upload cut short shows as "Upload didn't finish" and can be removed instead of using space invisibly. Files anyone could run in a browser (HTML, SVG, XML, scripts) are stored as `application/octet-stream`, so their links download rather than run; only images, PDFs, video, audio and text are previewed (text as plain text). Big photos are shrunk in the browser to 2000 px WebP by default, which also drops hidden photo data such as GPS location. Links are signed and expire after 10 minutes. Name clashes are numbered ("photo (2).jpg"), and search covers every folder. **Not yet in backups:** the weekly encrypted backup covers the database, so file names and details are saved but not the files themselves; a weekly copy of up to 1 GB doesn't fit the git-based backup (GitHub refuses files over 100 MB), so file backup needs its own design (incremental, one encrypted object per file). Until then, download anything irreplaceable.

**Memories and future** (`/admin/mind/memories/`, `/admin/mind/letters/`; schema v16). `memories(day, title, body, photo_ids)` hold up to 20 photos, uploaded through Drive into its "Memories" folder (shrunk, location removed); a photo deleted in Drive just stops showing, and deleting a memory offers to delete its photos too. "On this day" brings back memories from the same date in earlier years (29 February shows on the 28th in other years), on the Memories page and as a link on the Mind hub. `looking_forward(title, day, done_at, memory_id)` counts down to plans; once one has happened it can be kept as a memory, linked back. `future_letters(written_on, open_on, subject, body, opened_at)` are sealed: a trigger refuses any change to the text or dates, and refuses `opened_at` before `open_on` (allowing time zones up to 14 hours ahead of UTC). The app lists letters without their bodies and only fetches a body once the letter has opened, so a sealed letter's text never reaches the screen. The owner can still throw a sealed letter away, and the data export includes letters in full (it's your data). The Mind hub shows when a letter is ready.

**People and Boundaries** (`/admin/people/` in Life, `/admin/mind/boundaries/` in Mind; schema v17). `people(name, relation, contact, birth_month, birth_day, birth_year, reach_every_days, notes)` is a private address book: the birthday's year is optional (and the constraint refuses impossible dates), contact links only become `tel:`, `mailto:` or `https:` links, and "stay in touch" sets a rhythm. `interactions(person_id, day, kind, feeling, initiated, note)` record time together, how you felt after (drained, neutral, energised) and who reached out; deleting a person deletes these. The page lists who is past their rhythm (most overdue for their own rhythm first, so weekly and yearly compare fairly), birthdays in the next 30 days (29 February on the 28th in other years, with the age when the year is known), and per person a pattern, shown only once there are three feelings or four "who reached out" answers, worded as where your energy goes rather than a verdict. Fear-of-losing checks from Mind are matched by name, so a person's page says how often the fear came true. `boundaries(title, why, script)` hold words to say each one (with starters to adapt and a copy button); `boundary_logs(boundary_id, title, person_id, day, what_happened, response, feeling, next_time)` record a moment one was tested (held / partly / not this time) and outlive deleted boundaries and people. A reminder suggestion, "Reach out to someone", opens People on Saturdays.

**Urges** (`/admin/mind/urges/`, Mind; schema v18). For anything you want to stop or cut down: `urges(name, goal, started_on, reasons, plan)`, `urge_plans(if_text, then_text)` and `urge_logs(at, before, after, acted, trigger, place, feeling, helped, surfed_seconds, plan_id)`; deleting an urge deletes its plans and log. "I'm feeling the urge" walks through urge surfing: rate it 0–10 (with an optional trigger, place and feeling), ride it out with the slow-breathing pacer, a count-up timer, prompts that change over the minutes, and your reasons and if-then plans on screen, then rate it again and say whether you acted on it and what helped. "Just log it" skips the timer. Days free are counted so a slip never erases progress: the current run, every free day this year, and the longest run, counting from the start date in local days. The emergency card holds your reasons, your plan for strong moments, your if-then plans and the support contacts from "Need help now?". After five logged urges the page shows how many you rode out, the average drop, your riskiest part of the day and weekday (only when clearly above an even spread), triggers that came up at least twice and what helped (by how often you held), worded as patterns, not proof.

**Whiteboard** (`/admin/whiteboard/`, Grow; schema v19). Freehand boards drawn with Excalidraw (MIT), loaded only on this screen. `boards(title, scene jsonb, files jsonb)`: `scene` holds the elements and a small part of the view state (background, grid, zoom and scroll; no collaborators or open menus), capped at 5 MB by a check constraint; `files` maps each picture's Excalidraw id to a Drive file, because pictures are uploaded to the Drive "Whiteboards" folder rather than stored in the row. The list loads titles only. The editor autosaves 1.5 s after drawing pauses and when the tab is hidden or closed, guarded by `updated_at`: a change from another tab or device stops saving with a notice instead of overwriting. Saves run one at a time, each sending the `updated_at` the previous one returned, and changes made while one is on its way go in the next, so a slow connection is never mistaken for another device. Saving reads the scene from Excalidraw's change callback rather than its API handle, which goes stale when React mounts twice in development. To keep drawing smooth, nothing passed to Excalidraw changes identity while you draw, and its change callback only compares element versions and resets a timer; save status updates React state only when it actually changes. Focus mode fills the screen; Escape leaves it unless Excalidraw is busy with a text edit, a shape or a menu. Excalidraw's fonts are copied from the package to `public/admin/excalidraw/` at build time (`scripts/copy-excalidraw-assets.mjs`, git-ignored) and served from the site. Each save keeps only the pictures still on the canvas (`boardFiles`) and, once the board no longer points at them, deletes the removed ones from Drive; an undo re-uploads the picture from Excalidraw's memory. Deleting a board deletes its pictures too.

**Mind maps** (`/admin/mindmaps/`, Grow; schema v19). `mindmaps(title, nodes jsonb)`, where `nodes` is a flat list of `{id, text, parent, order, collapsed, task_id, note_id}` (up to 2,000), drawn with React Flow (MIT). The layout (`src/lib/os/mindmap.ts`) is a balanced map: the central idea in the middle, its branches split between the right and the left by size, each side a tidy tree with parents centred on their children, and collapsed branches taking no room. Keyboard: Tab adds a child, Enter a sibling, typing or F2 edits, arrow keys move by the picture, Alt+↑/↓ reorders, Space collapses (showing how many ideas are inside), Delete removes a branch, Ctrl+Z/Ctrl+Shift+Z undo and redo. Dragging an idea onto another moves its branch, with the target highlighted; a branch can't go inside itself. Any idea can become a task (`tasks`) or a note (`notes`, with its branch as a Markdown outline), and remembers which. Autosave and conflicts work as on the Whiteboard. For big maps, tree helpers share one child index per change (linear, not quadratic), React Flow node objects are reused while nothing about an idea changed, measured sizes are fed back so nodes aren't re-measured, the edit box focuses only after a frame is painted (keys typed meanwhile are kept), and a big map opens at a readable zoom so only the visible part is rendered. `e2e/canvas.mjs` drives both screens with real pointer and keyboard input and checks how long the main thread stays busy.

**Inventory** (`/admin/inventory/`, Life; schema v20). `places(name, parent_id)` nest rooms, cupboards and boxes up to four levels; a trigger refuses loops and deeper nesting, and deleting a place deletes the places inside it while their items stay with no place. `items(name, place_id, category, quantity, unit, min_quantity, photo_id, receipt_id, price, currency, bought_on, warranty_until, lent_to, lent_on, buy_task_id, notes)`: photos and receipts are Drive files (in the "Inventory" folder), the borrower is a person from People, and every link is `on delete set null`, so deleting a file, task or person never deletes the item. An item at or below its minimum is on the shopping list, emptiest first; "To Tasks" adds "Buy …" to a Shopping project (made on first use) and remembers the task so it isn't added twice. Warranties ending within 60 days (or ended in the last 30) are listed, and those within two weeks show on the Today panel along with how many items are low. Items are grouped by the full place path, searchable by name, category, notes and place, filterable by place (including the places inside it), with − and + for quick stock changes and a total of what was paid per currency in whole cents (`src/lib/os/inventory.ts`).

**Discover** (`/admin/discover/`, Grow; schema v21). Two tabs. **Feeds:** `feeds(url, title, site_url, folder, etag, last_modified, last_fetched_at, last_ok_at, error)` and `feed_items(feed_id, guid, url, title, author, summary, published_at, read_at, saved_at, source_id)`, unique per feed and guid. Browsers can't fetch most feeds (no CORS), so `.github/workflows/feeds.yml` runs `scripts/fetch-feeds.mts` every 3 hours. Like the reminders sender, its secret key has no table access, only three security-definer functions: `feeds_to_fetch()`, `feed_result(id, items, meta, error)`, which adds items that aren't there yet and never touches read or saved state, and `feeds_prune()`, which removes unsaved items older than 120 days or past the newest 500 per feed. A bad link or date drops that field, not the item. The fetcher sends conditional requests (ETag / Last-Modified), stops at 20 s and 5 MB, reads at most four feeds at a time, logs only host names, and follows a web page to the feed it advertises, so a blog's own address works. Workflow runs install nothing: Node 24 runs the TypeScript, which has no dependencies. The parser (`src/lib/os/feeds.ts`, unit-tested) reads RSS 2.0, RSS 1.0 and Atom, and turns every field into plain text (XML-decoded, tags and scripts removed, HTML entities decoded), so the admin never renders markup from a feed. Links must be http(s) and open with `rel="noopener noreferrer"`. The reader has All, Saved and per-feed views, unread only or everything, mark read, mark all read, star (saved items are never pruned), and Save to Library (a "want to read" article). Unfollowing deletes a feed's items, but Library entries stay. **Things to try:** `try_list(title, kind place/food/experience/hobby/other, where_text, url, notes, status, done_on, memory_id)`: add, filter by kind, "Pick one for me" (random, of the chosen kind), mark done with the day, and turn a done one into a Memory; "Not done yet" puts it back. The e2e suite runs the real fetcher against fixture feeds served by the mock.

**Analytics** (schema v22), two screens. **Site analytics** (`/admin/analytics/`, Site): the public site counts page views without cookies or identifiers. On each page shown, `PageViews` in `live-site.tsx` sends the path and, for the page a visitor arrived on, the referring site's host name (nothing else: no IP is stored, no user agent, no visitor id) to `public.track_view(path, referrer)` with a plain `fetch` (supabase-js isn't loaded for it). It skips robots, browsers with Global Privacy Control or Do Not Track, and the owner when "Don't count my visits from this browser" is on (`localStorage["analytics:ignore"]`). The function adds one to `os.site_views(day, path, referrer, views)`, a counter per UTC day, page and referrer, so no single visit can be reconstructed. Anyone can call it, so it limits itself: bad paths and `/admin` are dropped without an error, at most 20,000 views and 300 distinct rows a day are counted (past that, new pages go to one "(other)" row), and rows older than two years are removed. Per-day totals for those limits live in `app.site_view_days`, outside the API. The owner (with MFA) can read and delete counts, never write them. The report shows views per day, totals against the previous period, and top pages, posts and referrers over 7, 30 or 90 days. **Insights** (`/admin/mind/insights/`, Mind) has no table: `src/lib/os/insights.ts` (unit-tested) works things out in the browser from check-ins, habits, focus sessions and urge logs. It shows mood over time (each check-in plus a 7-day average), mood by weekday, and "days with vs without": average mood on days a habit was done (from the day the habit was made), days with 25+ minutes of focus, and days an urge was logged. It also shows when urges come, by time of day and weekday. Nothing is shown before 14 check-ins in the range, a comparison needs 5 days on each side, and a difference is only called a pattern when it's at least 0.3 points and a third of the usual spread. The screen says plainly that a pattern isn't proof of cause. Charts (`charts.tsx`) are dependency-free, one series each, with hover tooltips and a table view.

**Navigation and touch.** The sidebar groups (Site, Plan, Life, Mind, Grow, Settings) collapse, remembered per browser; the group holding the current page always stays open. On touch screens (`pointer: coarse`) controls are 36–40 px tall, small checkboxes get a 42 px tap area, text fields use 16 px text (iPhone Safari zooms into smaller ones), hover-only buttons are always shown, and keyboard hints are hidden. The e2e screenshots include iPad portrait views, and a check fails if any of them scrolls sideways.

All rows include `id, created_at, updated_at, archived_at`. Single user, so no `user_id` is needed (the owner check covers it).

| Module | Tables → key fields | Primary view |
|---|---|---|
| **Tasks** | `projects(name, color, area, status)` · `tasks(title, notes_md, project_id, parent_id, status todo/doing/done/cancelled, priority 1-4, due_at, scheduled_for, estimate_min, recurrence_rrule, tags[], completed_at)` · `task_deps(task_id, blocks_id)` | Today / Upcoming / Board / Project list, quick-add with natural dates ("tmrw 5pm p1 #work") |
| **Notes** | `notes(title, body_md, folder, tags[], pinned, is_journal, journal_date)` · `note_links(from_id, to_id)` (wiki-links) | 3-pane (folders · list · editor), backlinks, daily journal |
| **Calendar** | `calendars(name, color, visible)` · `events(calendar_id, title, starts_at, ends_at, all_day, location, notes, rrule, tz)` · `event_exceptions(event_id, original_start, cancelled, override jsonb)` | Week time-grid, month, agenda; tasks with due dates shown as an overlay |
| **Habits** | `habits(name, cadence daily/weekly/x-per-week, target, unit, color)` · `habit_logs(habit_id, date, value)` | Today checklist + streak heatmap |
| **Focus** | `focus_sessions(task_id?, started_at, ended_at, kind pomodoro/deep, note)` | Timer + weekly totals |
| **Learning** | `subjects` · `topics(subject_id, title, status, confidence 1-5)` · `sessions(topic_id, minutes, notes)` · `reviews(topic_id, due_at, interval_days, ease)` (spaced repetition) | Due-for-review queue |
| **Library** | `sources(kind book/article/video/course, title, author, url, status want/reading/done, rating, started, finished)` · `highlights(source_id, quote, note, location)` | Shelf by status, highlights feed |
| **Whiteboard / Maps** | `boards(title, kind whiteboard/mindmap, doc jsonb, thumbnail)` | Excalidraw / React Flow canvas, lazy-loaded |
| **Money** | `accounts(name, type, currency, institution, opening_balance)` · `categories(name, parent_id, kind income/expense)` · `transactions(account_id, date, amount numeric(14,2), payee, category_id, note, transfer_id)` · `budgets(category_id, month, amount)` · `goals(name, target, due)` · `recurring(rrule, template jsonb)` | Net worth, month budget vs actual, transaction ledger, CSV import |
| **Inventory** | `items(name, category, location, qty, purchase_date, price, warranty_until, receipt_file, serial)` | Grid by location, warranty-expiring list |
| **Discover** | `places(name, city, kind, status want/been, rating, notes, lat, lng)` · `watchlist(title, kind movie/series, status, rating)` | Lists + map |

Money uses `numeric`, never float. Dates use `date`, and timestamps use `timestamptz`. Keep the ~25-table double-entry design from foliokit only if you really need investments/loans. The 6 tables above cover personal budgeting.

### 11.5 Backups (critical for life data)
**Built:** `.github/workflows/backup.yml` + `scripts/backup.sh`; setup and restore in [BACKUPS.md](BACKUPS.md). Drive's files (Storage) are backed up incrementally by `scripts/backup-files.mts` in the same run: each object encrypted once as `files/<id>.age`, a manifest of ids, sizes and types, deleted files kept 90 days; `scripts/restore-files.mts` puts them back.
The Supabase free tier has no point-in-time recovery or downloadable backups, and a project paused for a long time can eventually be lost. Add `backup.yml`:
- Weekly cron + manual trigger: `pg_dump --schema=public --schema=os --schema=app` using the DB connection string (secret), then `age`-encrypt it with your public key.
- Push the encrypted dump to a **separate private repo** (never the public portfolio repo), keeping the last 12. Also dump `os-files` storage.
- This doubles as another keep-alive.
- Test a restore into a local Supabase (`supabase start`) every quarter. The Security page shows "last backup: …".

### 11.6 Free-tier capacity check
500 MB database: years of tasks, notes, transactions and logs as text fit in well under 100 MB. 1 GB storage is the real limit, so compress images client-side before upload (WebP, max 2000px) and keep big files (receipt PDFs) small. 50k monthly active users and unlimited API requests are irrelevant for one user.

## Research references
- Supabase project pausing: https://supabase.com/docs/guides/platform/free-project-pausing
- GitHub scheduled-workflow 60-day disable: https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows
- Enable a workflow (REST): https://docs.github.com/rest/actions/workflows#enable-a-workflow
- Next.js static exports: https://nextjs.org/docs/pages/guides/static-exports
- Static export dynamic-params limitation: https://github.com/vercel/next.js/issues/54393 · https://www.Github.com/vercel/next.js/discussions/55393
- Awwwards portfolio winners: https://www.awwwards.com/websites/winner_category_portfolio/ · developer-tagged: https://www.awwwards.com/inspiration_search/developer/
- Engineer portfolio patterns: https://www.sitebuilderreport.com/inspiration/software-engineer-portfolios · https://colorlib.com/wp/developer-portfolios/
- Case-study structure: https://www.intuit.com/blog/global-stories/software-engineer-portfolio/ · https://www.apollotechnical.com/?p=55136
- Galleries worth browsing: Awwwards (Portfolio), CSS Design Awards, The FWA, Godly, Minimal Gallery, siteInspire, github.com/emmabostian/developer-portfolios
