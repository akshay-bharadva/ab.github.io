# Portfolio

A static-first portfolio: Next.js exported to plain HTML and hosted free on GitHub Pages. Supabase is optional. With it, content comes from your database; without it, or whenever the database is missing, paused, slow or empty, the site serves the files in `content/`.

Architecture and roadmap: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run it

Needs Node 24.

```bash
npm install
npm run dev                         # http://localhost:3000
npm run check                       # typecheck + lint + tests + build
npm run build && npm run preview    # serve the real static output from out/
npm run test:db                     # migrations + SQL security tests in Docker Postgres
```

Show drafts locally: set `SHOW_DRAFTS=1` before `npm run dev` (PowerShell: `$env:SHOW_DRAFTS=1; npm run dev`).

## Make it yours

Everything is placeholder content. Edit these files; the build validates them and names the file and field if something is wrong.

| File | Controls |
| --- | --- |
| `content/site.ts` | Name, role, email, availability, SEO, socials, navigation, default theme, bio |
| `content/home.ts` | Hero, proof numbers, featured projects, the theme section |
| `content/about.ts` | Experience, education, skills (3 tiers), testimonials |
| `content/now.ts` | The /now paragraph and short updates |
| `content/uses.ts` | Tools and hardware |
| `content/projects/*.md` | Projects and case studies (file name = URL slug) |
| `content/posts/*.md` | Blog posts (file name = URL slug; `status: draft` hides one) |

Frontmatter fields are defined in `src/lib/content/schemas.ts`. Put images in `public/media/` and reference them as `/media/name.png`; the base path is added for you.

## Themes

Four themes share the same content: **Minimal**, **Field Notes**, **Cyber** and **Aurora**.

- Set the default in `content/site.ts` → `theme.defaultSkin`.
- Visitors switch from the palette icon in the header or the "Pick a look" section on the home page. Their choice (theme, light/dark, accent, motion) is saved in their browser.
- Lock your theme with `theme.allowVisitorSwitch: false`.
- Link straight to a theme: `/?theme=cyber`.
- Effects (scroll reveal, parallax, 3D card tilt, decoding headlines, the Aurora starfield) switch off for anyone with reduce-motion set, or who picks "Reduced" in the panel.

## Deploy (static)

1. Push to `main`.
2. Repo **Settings → Pages → Source: GitHub Actions**.
3. `.github/workflows/deploy.yml` tests, builds and deploys on every push.

## Add Supabase (optional)

1. Create a free project at supabase.com.
2. In the SQL editor, run the files in `supabase/migrations/` in order.
3. Create your admin user (Authentication → Users → Add user), then in the SQL editor:
   `insert into app.owner (id) values ('<that user's id>');`
   Turn off sign-ups: Authentication → Sign In / Providers → disable "Allow new users to sign up".
4. Copy your content into the database:
   `SUPABASE_URL=... SUPABASE_SECRET_KEY=sb_secret_... npm run seed:supabase` (add `--dry-run` first to preview).
5. In the GitHub repo, **Settings → Secrets and variables → Actions**:
   - Variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (public values)
   - Secret: `SUPABASE_SECRET_KEY` (used only by the keep-alive workflow)
6. Push or re-run the deploy. The build log says `[content] live mode` or `static mode: <reason>`.

Keep-alive: `.github/workflows/keepalive.yml` writes a heartbeat row every 3 days so the free project isn't paused, and stops GitHub disabling the schedule after 60 quiet days.

Auto-rebuild on publish (optional): see the header of `supabase/migrations/20261210000200_rebuild_on_publish.sql`.

**Never** put the secret key in a `NEXT_PUBLIC_` variable. The build stops if you do.

## Layout

```
content/                 your content (the static source and the fallback)
src/lib/content/         schemas, ContentRepository, local + Supabase adapters, fallback, health probe
src/lib/appearance.ts    themes and visitor preferences
src/components/          header/footer, appearance panel, effects, cards, TOC, prose
src/app/                 routes: /, /work, /work/[slug], /blog, /blog/[slug], /about, /now, /uses, /contact, rss.xml, sitemap.xml
supabase/migrations/     database schema, RLS, health, keep-alive, rebuild trigger
supabase/tests/          SQL tests run by `npm run test:db`
scripts/                 DB test runner, Supabase seed
docs/ARCHITECTURE.md     the full plan
```
