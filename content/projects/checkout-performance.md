---
title: Cutting checkout load time by 62%
summary: Took median checkout LCP from 3.4 s to 1.3 s on mid-range phones, raising conversion by 4.1%.
kind: case_study
role: Senior engineer
company: Example Corp
teamSize: 3
start: "2024-03"
end: "2024-07"
featured: true
order: 2
stack: [Next.js, React Server Components, WebPageTest, Lighthouse CI]
tags: [performance]
metrics:
  - { label: "Median LCP", value: "3.4 s → 1.3 s" }
  - { label: "Conversion", value: "+4.1%" }
  - { label: "JS on checkout", value: "-210 KB" }
---

> Placeholder case study. Replace it with your own.

## TL;DR

Checkout was slow on the phones most of our customers use. Profiling showed the cost was JavaScript, not the network. Moving rendering to the server and deleting two dependencies cut LCP by 62%.

## Problem

Real-user data showed a 3.4 s median LCP on checkout, and every 100 ms cost measurable conversion.

## Approach

1. Measured on real mid-range Android devices, not a MacBook.
2. Found 410 KB of JavaScript, half of it a date library and a form library.
3. Moved static parts to server components and replaced both libraries with platform APIs.

## Outcome

Median LCP 1.3 s, conversion up 4.1%, and a Lighthouse CI budget now stops regressions in pull requests.
