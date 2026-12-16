---
title: Bookmarkly
subtitle: Organise messy browser bookmarks with a local AI model
summary: Reads a browser's bookmark export, sorts each site into a clean set of folders with a lookup table plus a local Ollama model, and writes a file to import back.
kind: project
role: Author
start: "2026-03"
featured: true
order: 3
stack: [Python, Ollama, Llama 3.2]
tags: [ai, local-first, privacy, tooling]
metrics:
  - label: Bookmarks it was built for
    value: "800+"
    context: Spread across random folders and the bookmarks bar
  - label: Folders at the end
    value: "10–14"
    context: After de-duplicating and merging tiny folders
links:
  repo: https://github.com/akshay-bharadva/bookmarkly
---

## The problem

I had more than 800 bookmarks across random folders. Sorting them by hand was never going to happen, and sending my browsing history to a cloud AI service wasn't something I wanted.

## How it works

1. **Domain matching.** A lookup table of about 200 popular sites handles most bookmarks instantly (GitHub goes to Dev & Code, YouTube to Video & Music).
2. **A local model for the rest.** Anything the table doesn't know is batched and sent to a local Ollama model for classification. Nothing leaves your machine.
3. **Clean-up.** Duplicate URLs are removed and tiny folders are merged, so you end up with roughly 10 to 14 categories.

Most collections are 70 to 80 percent well-known sites, so the cheap, exact step does the heavy lifting and the model only handles the long tail.

## What I learned

Using AI where it earns its place. A plain lookup table is faster, cheaper and more predictable for the common cases; the model is for the part rules can't cover. It's the same judgement I apply to AI projects at work.
