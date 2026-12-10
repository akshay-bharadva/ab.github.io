---
title: Migrating 180 screens to a token-based design system
summary: Replaced four competing component libraries with one token-driven system, with zero visual regressions and 30% less CSS.
kind: case_study
role: Tech lead, frontend platform
company: Example Corp
teamSize: 5
start: "2023-04"
end: "2024-02"
featured: true
order: 1
stack: [TypeScript, React, CSS custom properties, Storybook, Playwright]
tags: [design systems, frontend architecture]
metrics:
  - { label: "Screens migrated", value: "180" }
  - { label: "CSS shipped", value: "-30%" }
  - { label: "Visual regressions in prod", value: "0" }
---

> Placeholder case study. Replace it with your own; keep the structure, it is what hiring managers scan for.

## TL;DR

Four component libraries had grown up side by side. I led a five-person effort to replace them with one token-driven design system, migrated every screen behind visual tests, and shipped without a single production regression.

## Context

The marketplace had 40M monthly users and four teams shipping UI independently. Each had its own buttons, spacing and colours.

## Problem

- Brand refreshes took a quarter because colours were hard-coded in 2,300 places.
- Dark mode was impossible to ship.
- New engineers didn't know which library to use.

## My role and the team

I was tech lead: I designed the token architecture, wrote the migration codemods and set the rollout plan. Two engineers built components, one owned visual testing, and a designer owned the token values.

## Approach

We considered three options:

| Option | Pros | Cons |
| --- | --- | --- |
| Pick one existing library | Fast | Inherits its debt |
| Adopt an off-the-shelf system | Mature | Heavy, hard to brand |
| **Tokens + thin components** | Themeable, small | Up-front design work |

We chose tokens with thin components: design decisions live in CSS custom properties, and components only consume them.

```css
:root {
  --color-accent: oklch(0.58 0.17 255);
  --space-4: 1rem;
}
```

## Execution

The hard part was migrating without freezing feature work. Codemods handled 70% of call sites; the rest went screen by screen behind Playwright screenshot tests.

## Outcome

All 180 screens migrated, CSS down 30%, dark mode shipped a month later, and the next brand refresh took two days.

## Reflection

I would have involved product teams earlier: the codemods were the easy part; agreeing on spacing names took longer than writing them.
