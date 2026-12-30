# Changelog

Notable changes, newest first. Database changes say which schema version they bring; Site overview in the admin shows yours, and `npm run db:sql -- --since <version>` writes what you still need to run.

## Unreleased

### Added

- `npm run db:sql` joins the migrations into one file to paste into the Supabase SQL Editor; `--since <version>` writes only the ones a database still needs.
- `CONTENT_SOURCE=database`: keep your content in Supabase rather than in a public repository. A deploy that can't read it stops instead of publishing the example files.
- `npm run seed:supabase -- --from <folder>` loads content from a folder laid out like `content/`.
- Site overview says when the database is behind the app, and which versions to run.
- Open-source basics: MIT licence, contributing guide, security policy, code of conduct, issue and pull request templates, a Checks workflow for pull requests, Dependabot.

### Changed

- `content/` holds example content for a fictional person; replace it with yours (README → Make it yours).

### Fixed

- `npm run typecheck` works on a fresh clone: it generates Next's route types first (CI and deploy failed without them).
- Money suggests a bill paid every 30 days, even when two payments fall in one calendar month.

## 0.1.0

First version: the static site with four themes, optional Supabase live mode, and the admin (site CMS and PersonalOS) up to schema v26.
