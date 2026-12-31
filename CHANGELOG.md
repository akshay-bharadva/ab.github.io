# Changelog

Notable changes, newest first. Database changes say which schema version they bring; Site overview in the admin shows yours, and `npm run db:sql -- --since <version>` writes what you still need to run.

## Unreleased

### Added

- `npm run db:sql` joins the migrations into one file to paste into the Supabase SQL Editor; `--since <version>` writes only the ones a database still needs.
- `CONTENT_SOURCE=database`: keep your content in Supabase rather than in a public repository. A deploy that can't read it stops instead of publishing the example files.
- `npm run seed:supabase -- --from <folder>` loads content from a folder laid out like `content/`.
- Site overview says when the database is behind the app, and which versions to run.
- Open-source basics: MIT licence, contributing guide, security policy, code of conduct, issue and pull request templates, a Checks workflow for pull requests, Dependabot.
- The admin sidebar folds to a strip of icons (the button by the Admin mark, or Ctrl+\ / Cmd+\), remembered per browser.
- Drive has a Columns view, the new default: each folder opened adds a column, older ones fold to strips that take you back, and the arrow keys move through it. Icons is one click away.

### Changed

- `content/` holds example content for a fictional person; replace it with yours (README → Make it yours).
- The Weekly review below the day-by-day grid is one By area table (quiet grey rows for idle areas, no big zeros) and a full-width Close the week: goals side by side, then What went well, What didn’t and Anything else, still saved as one note.
- Records (a task, habit, event, account, person, file…) open in a column beside the page instead of a drawer over it; the page narrows, and the sidebar steps back to icons while one is open on screens under 1600px. On a phone the record fills the screen, with Back. Notes folds its folder list to icons while a note is open.

### Fixed

- `npm run typecheck` works on a fresh clone: it generates Next's route types first (CI and deploy failed without them).
- Money suggests a bill paid every 30 days, even when two payments fall in one calendar month.
- Builds no longer replay weeks-old database answers from Next's fetch cache (`.next/cache/fetch-cache`), which could show an old schema version, miss new documents or list archived posts. It's emptied before each build.
- Scheduled workflows (Supabase keep-alive, encrypted backup, Discover feeds) ran no step: GitHub blocks the third-party `keepalive-workflow` action they used. They now re-enable themselves through GitHub's own API.
- A site with no published posts (or projects) builds: the export used to fail on an empty `/blog/[slug]`. With `CONTENT_SOURCE=database`, an empty table means none, not the example files.
- Discover’s “In Memories” link lost the base path on a project site (`/<repo>/`), so it went to a 404; a test now catches plain `<a href="/…">` links.
- Admin: Wrap up your day stacks in Today’s side column; a picked Tasks project filter was black on black; Habits marks today inside its box; no tall accent bar beside the editor while typing; message rows in Messages and Site overview read clearly.

## 0.1.0

First version: the static site with four themes, optional Supabase live mode, and the admin (site CMS and PersonalOS) up to schema v26.
