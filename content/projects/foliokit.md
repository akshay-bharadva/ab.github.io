---
title: Foliokit
subtitle: A developer portfolio from one config file, with an optional private workspace behind it
summary: An open-source portfolio kit that builds to static files, plus a password-and-2FA workspace for blog, tasks, money and more when you connect Supabase.
kind: case_study
role: Author and maintainer
start: "2025-06"
featured: true
order: 1
stack: [TypeScript, Next.js, React, Tailwind CSS, Supabase, PostgreSQL, GitHub Actions]
tags: [open source, full stack, product]
metrics:
  - label: Server to run
    value: "None"
    context: Builds to static files for GitHub Pages or any static host
  - label: Ways to run it
    value: "2"
    context: Static from a config file, or dynamic with Supabase and an admin
links:
  live: https://akshay-bharadva.github.io/foliokit/
  repo: https://github.com/akshay-bharadva/foliokit
---

## The problem

Most developer portfolios are either a static template you outgrow, or a hosted CMS with a monthly bill and lock-in. I wanted something that starts as one config file and a free static host, and can grow into a real tool later without being rebuilt.

## What I built

Foliokit has two modes, chosen by two environment variables and nothing else:

- **Static.** Everything comes from `portfolio.config.ts`. It builds to plain files that run on GitHub Pages, Vercel, Netlify or Cloudflare Pages, with no database, no keys and no server.
- **Dynamic.** Point it at a free Supabase project and you get a workspace at `/admin`, behind a password and a second factor: pages, blog, updates, navigation, an inbox for the contact form, and personal tools for tasks, notes, calendar, habits, learning, library, money and inventory.

Nothing is thrown away when you switch. The config file stays as the fallback the site shows when the database can't be reached.

## Decisions that mattered

- **Static first.** The public site never depends on the database being up, so it stays fast and free.
- **Security in the database, not the client.** Row-level security decides who can read and write; the browser only ever holds a publishable key.
- **One file to make it yours.** Name, projects, theme and navigation live in a single typed config, checked at build time with clear error messages.

## What I learned

Designing for two audiences at once: someone who wants a site in five minutes, and someone who wants a full workspace. Keeping the simple path simple was the hardest part.
