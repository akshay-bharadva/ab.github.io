---
title: Building a static-first portfolio that can grow a database
excerpt: Why this site ships as plain HTML on GitHub Pages, and how it will add Supabase without ever depending on it.
publishedAt: "2026-12-10"
tags: [nextjs, architecture]
featured: true
---

> Placeholder post. Replace it with your own writing.

This site is plain HTML on GitHub Pages. Every page is built ahead of time, so it loads fast, costs nothing to host and still works when JavaScript doesn't.

## Why static first

A portfolio has to be up when someone clicks the link in your resume. Static files on a CDN are the most reliable thing on the web.

## Where the database comes in

Later, a Supabase project can supply content. Pages read through one interface:

```ts
export interface ContentRepository {
  posts(): Promise<PostSummary[]>;
  post(slug: string): Promise<Post | null>;
}
```

If the database is missing, paused or slow, the site falls back to the content built into it.

### The fallback rule

Never show a spinner for content that existed at build time.
