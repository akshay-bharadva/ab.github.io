# Contributing

Thanks for helping. This project is used as a personal site and a private admin by people who aren't developers, so the bar is: nothing breaks, nothing surprises, and everything works on a phone, with a keyboard and with a screen reader.

## Before you start

- **Bugs:** open an issue with the bug template. If the admin showed "This screen hit a problem", paste what **Copy details for a bug report** gave you.
- **Features:** open an issue first and describe the problem it solves. Small, focused changes are merged fastest.
- **Security problems:** don't open an issue. See [SECURITY.md](SECURITY.md).

## Set up

Needs Node 24 (`.nvmrc`) and, for the database tests, Docker.

```bash
npm install
npm run dev          # http://localhost:3000, static mode from content/
```

For the admin locally, either point `.env.local` at your own free Supabase project (see the README), or run the end-to-end suite, which starts a mock Supabase for you.

## Checks

Run these before opening a pull request. CI runs the same ones.

```bash
npm run typecheck
npm run lint
npm test             # unit tests (vitest)
npm run test:db      # migrations and row-level security, in Docker Postgres
npm run e2e          # builds against a mock Supabase and drives headless Chrome (about 7 minutes)
npm run build        # the static export in out/
```

`npm run e2e` leaves a build pointed at the mock in `out/`; run `npm run build` again before previewing.

## What a change needs

- **A test with every behaviour change.** Logic goes in `src/lib/**` with a unit test next to it. Anything a person does in the browser gets a check in `e2e/`.
- **Database changes are new migrations** in `supabase/migrations/` (never edit one that has shipped), with row-level security on every table and a test in `supabase/tests/`. Owner-only data lives in the `os` schema.
- **No secrets in the browser.** Only `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_VAPID_PUBLIC_KEY` may be `NEXT_PUBLIC_`. The build stops if a secret key is.
- **Works offline and when the database is paused.** A save that fails must say so, keep what was typed and offer Try again. Use the shared pieces in `src/components/admin/admin-ui.tsx` (`Drawer`, `useSaveStatus`, `useUnsavedGuard`) rather than writing your own.
- **Accessible:** visible focus, labels on every control, AA contrast in light and dark, nothing that only works on hover, layouts that hold at 320px wide and with larger text spacing.
- **Plain words in the interface.** Say what happened and what to do next. Name things by what they do, not how they're built.

## Pull requests

- One topic per pull request, with a description of what changed and why, and how you checked it.
- Screenshots for visual changes, in light and dark.
- Keep commits readable: say what changed and why.
- Add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md) for anything a site owner would notice. Say which schema version a migration brings.

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE), and to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
