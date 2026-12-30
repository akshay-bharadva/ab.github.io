# Security

## Reporting a vulnerability

Please report security problems privately, not in a public issue: on GitHub, open the repository's **Security** tab and choose **Report a vulnerability**. Include what you found, how to reproduce it, and what someone could do with it.

You'll get an answer within a week. Once it's fixed, a new version is released and, if you'd like, you're credited in the advisory.

## What counts

The admin holds private data (tasks, notes, money, health-related entries), so these matter most:

- reading or changing anything in the `os` schema, or unpublished content, without being the signed-in owner with a second factor (row-level security, `supabase/migrations/`);
- getting around the sign-in or the two-factor step;
- a secret key reaching the browser or the repository;
- script injection through content, notes, Markdown or imported feeds;
- the contact form being usable to send mail or flood the inbox.

Things that are by design: the Supabase URL and publishable key are public, and published posts and pages are readable by anyone.

## Supported versions

Only the latest release on `main` gets fixes. If you run a fork, pull from upstream to get them.

## For people running their own copy

- Keep `SUPABASE_SECRET_KEY` out of `NEXT_PUBLIC_` variables and out of git. Use GitHub Actions secrets.
- Turn on two-factor sign-in for the admin (the app asks you to on first sign-in).
- Run new migrations from `supabase/migrations/` when you update.
