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
npm run e2e                         # browser tests: live content, admin sign-in, editing, contact form (mock Supabase)
```

`npm run e2e` leaves a build pointed at the mock in `out/`; run `npm run build` afterwards if you want to preview.
A `.env` file is read by every build, including `npm run build`. To check pure static mode with one present, blank the variables:
`NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY= npm run build`.

Show drafts locally: set `SHOW_DRAFTS=1` before `npm run dev` (PowerShell: `$env:SHOW_DRAFTS=1; npm run dev`).

## Make it yours

Everything in `content/` is example content for Jordan Lee, who doesn't exist. Edit these files; the build validates them and names the file and field if something is wrong.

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

### Keep your content private

Forked the repo publicly but don't want your own content in it? Keep it in the database instead:

1. Copy `content/` to `seed/content/` (`seed/` is gitignored) and make it yours there.
2. Set up Supabase (below), then load it: `npm run seed:supabase -- --from seed/content`.
3. In the repository, **Settings → Secrets and variables → Actions → Variables**, add `CONTENT_SOURCE` = `database`.

`content/` keeps the examples. With `CONTENT_SOURCE=database`, a deploy that can't read your content from the database (paused, unreachable, out of date) stops with the reason instead of publishing the examples, and the site already online stays as it was. A table with nothing published yet (no posts, say) is fine: the site shows none.

## Themes

Four themes share the same content: **Minimal**, **Field Notes**, **Cyber** and **Aurora**.

- Set the default in `content/site.ts` → `theme.defaultSkin`.
- Visitors switch from the palette icon in the header or the "Pick a look" section on the home page. Their choice (theme, light/dark, accent, motion) is saved in their browser.
- Lock your theme with `theme.allowVisitorSwitch: false`.
- Link straight to a theme: `/?theme=cyber`.
- Effects (scroll reveal, parallax, 3D card tilt, decoding headlines, the Aurora starfield) switch off for anyone with reduce-motion set, or who picks "Reduced" in the panel.

## Deploy (static)

1. Get your own copy: **Use this template** (or fork) on GitHub. Name the repository `<your-username>.github.io` for a site at `https://<your-username>.github.io/`; any other name serves it at `https://<your-username>.github.io/<repo>/`, and the base path is set for you.
2. Repo **Settings → Pages → Source: GitHub Actions**.
3. Push to `main`. `.github/workflows/deploy.yml` type-checks, lints, tests, builds and deploys on every push; pull requests run the same checks without deploying (`.github/workflows/ci.yml`).

No secrets are needed for a static site. The scheduled workflows (keep-alive, feeds, backups) do nothing until you configure them.

## Add Supabase (optional)

1. Create a free project at supabase.com.
2. Run `npm run db:sql`, then paste `supabase/migrations.bundle.sql` (every migration, in order) into the SQL editor and run it.
3. Create your admin user (Authentication → Users → Add user), then in the SQL editor:
   `insert into app.owner (id) values ('<that user's id>');`
   Turn off sign-ups: Authentication → Sign In / Providers → disable "Allow new users to sign up".
4. Copy your content into the database:
   put `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`) and `SUPABASE_SECRET_KEY` in `.env`, then
   `npm run supabase:seed -- --dry-run` to preview and `npm run supabase:seed` to write. (`seed:supabase` works too.)
   It checks the migrations ran before writing, and is safe to re-run: rows are matched by slug.
5. In the GitHub repo, **Settings → Secrets and variables → Actions**:
   - Variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (public values)
   - Secret: `SUPABASE_SECRET_KEY` (used only by the keep-alive workflow)
6. Push or re-run the deploy. The build log says `[content] live mode` or `static mode: <reason>`.

### What live mode adds

- **Edits show up without a rebuild.** Post and case-study pages load the built version, then check the database in the background and swap in a newer version if there is one.
- **New posts work at their real URL right away.** `/blog/<new-slug>` and `/work/<new-slug>` are served by the 404 page, which asks the database and renders the item. The next deploy turns them into real pages.
- If the database is slow, paused or down, visitors get the built site, and live checks pause for five minutes.

### Admin

`/admin/` is for you only: email + password, then a 6-digit code from an authenticator app.

1. Run the migrations (step 2 above). When you update the site later, Site overview says if the database is behind; `npm run db:sql -- --since <its version>` writes just the new ones to paste. A screen whose tables are missing says so too.
   For PersonalOS, also open Settings → Data API → Exposed schemas in Supabase, add `os`, and save.
2. Sign in at `/admin/login/`. The first time, you'll scan a QR code to set up your authenticator.
3. Go to **Security** and add a second authenticator (a password manager or another phone). Supabase has no recovery codes in this setup, so the second one is how you get back in if you lose the first.

The admin is two things behind one sign-in: the site's CMS, and PersonalOS, a private planner. It works on a phone (bottom bar, add to Home Screen) and with a keyboard (Ctrl/⌘ K searches everything, C captures).

How it behaves, everywhere: a record opens in a drawer (from the right on a wide screen, as a sheet from the bottom on a phone; Esc closes it). Records you edit in place save as you go, and the drawer's header says "Saved"; forms with a Save button mark unsaved changes and ask before throwing them away. A button you can't use yet says why. The sidebar keeps only Plan and the page you're on open, and you can pin any page to the top. The admin keeps its own look and light/dark setting, whatever theme the public site shows, and every text colour meets WCAG AA contrast in both modes. When a save fails (offline, or a paused database) the admin says so, keeps what you typed, offers Try again, retries by itself when the connection is back, and asks before you close a tab or leave an editor with unsaved work. If a screen hits a bug, it says so in place with Try again and a "Copy details" for a bug report, and the sidebar keeps working.

**Site**

- **Site overview:** what's published, unread messages and the site's health: security check, keep-alive, backups, schema.
- **Pages, Posts and Work:** a block editor (type `/` for blocks) that saves Markdown, drafts, publish, unpublish, archive and delete. Published changes are visible on the site immediately (no rebuild); the static pages catch up on the next deploy, or straight away if you set up the rebuild trigger. Ctrl/⌘ S saves. If the same item was saved from another tab since you opened it, the save is refused rather than overwriting it.
- **Messages:** what people send through the contact form (live mode shows a form instead of only email links). Open to mark read, reply by email, archive, mark spam, delete. The form rate-limits to 3 messages an hour per address and silently drops bots.
- **Analytics:** anonymous page views (below).

**Plan:** **Today** (the day on one timeline: plan in the morning, wrap up at night, a capture box that understands "call bank tmrw 2pm"), **Tasks** (list, table, board and timeline views over one set of tasks; projects, sections, subtasks, blocked-by, saved views, your own fields, and rules that do small chores, each one undoable), **Calendar**, **Focus** (a timer tied to a task), **Habits** and the **Weekly review**.

**Life:** **Notes** with a daily journal and `[[links]]`, **Money** (accounts in any currency, budgets, recurring payments, statement import), **People**, **Inventory**, **Drive** (private files, 1 GB free), **Reminders** (push notifications, see `docs/REMINDERS.md`).

**Grow:** **Library**, **Learning** (spaced review), **Discover** (a feed reader and a list of things to try), **Whiteboard**, **Mind maps**, and **Mind**: a daily check-in and small, evidence-based tools for hard moments and for growing, with a help card you set up yourself. It's support, not therapy.

**Settings:** **Security**, **Reminders** and **Export**, which downloads everything as JSON or CSV, built in your browser.

Images for posts and pages go in `public/media/`, referenced as `/media/name.png`. Drive is for private files and isn't served on the site.

The database, not the page, decides access: owner data needs the account in `app.owner` **and** an MFA-verified session. The session is kept per browser tab (it never touches `localStorage`, which other `<you>.github.io` sites share) and ends after 30 minutes idle or when you close the tab.

Keep-alive: `.github/workflows/keepalive.yml` writes a heartbeat row every 3 days so the free project isn't paused, and stops GitHub disabling the schedule after 60 quiet days.

Feeds: `.github/workflows/feeds.yml` fetches the feeds you follow in Discover every 3 hours, using the same `SUPABASE_SECRET_KEY` secret. That key can only call the three feed functions in the database, nothing else.

Analytics: with Supabase on, the public site counts page views anonymously: no cookies, no IP addresses, only a daily count per page and referring site. Robots, browsers asking not to be tracked, and (if you choose) your own browser aren't counted. See them under Site → Analytics in the admin.

Auto-rebuild on publish (optional): see the header of `supabase/migrations/20261210000200_rebuild_on_publish.sql`.

**Never** put the secret key in a `NEXT_PUBLIC_` variable. The build stops if you do.

### Your own starting data

Put your PersonalOS data (projects and tasks, calendar, habits, accounts and budgets, learning plan, notes and so on) in `seed/personal.ts`, which exports `const seed` typed with `Seed` from `scripts/seed-personal-sql.mts`. Then run `npm run seed:personal`. It writes `seed/personal.sql` for you to paste into Supabase → SQL Editor. The `seed/` folder is gitignored, so your data stays out of the repository.

It works through the SQL Editor because the PersonalOS tables belong to the owner only, and the secret key can't reach them. Each row gets a fixed id from its `key`, so running the file again updates those rows instead of adding copies. Progress you made in the app is kept: completed tasks, review history, readings. Categories, budgets and feeds are matched on their name, month or URL.

## Layout

```
content/                 your content (the static source and the fallback)
src/lib/content/         schemas, ContentRepository, local + Supabase adapters, fallback, health probe
src/lib/appearance.ts    themes and visitor preferences
src/components/          header/footer, appearance panel, effects, cards, TOC, prose
src/components/admin/    the admin: shell, shared UI (admin-ui.tsx), editor, PersonalOS screens (os/)
src/lib/os/              PersonalOS logic: task query and rules, money, schedules, parsing (unit-tested)
src/app/                 routes: /, /work, /work/[slug], /blog, /blog/[slug], /about, /now, /uses, /contact, rss.xml, sitemap.xml
supabase/migrations/     database schema, RLS, health, keep-alive, rebuild trigger, PersonalOS (os schema)
supabase/tests/          SQL tests run by `npm run test:db`
supabase/functions/      Edge Function that sends reminders (setup: docs/REMINDERS.md)
scripts/                 DB test runner, Supabase seed, personal seed → SQL
e2e/                     end-to-end checks against a mock Supabase (`node e2e/run.mjs`)
docs/ARCHITECTURE.md     the full plan
```

## Contributing, security and licence

- Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the checks CI runs and what a change needs.
- Found a vulnerability? Report it privately as described in [SECURITY.md](SECURITY.md).
- Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).
- Released under the [MIT License](LICENSE).
