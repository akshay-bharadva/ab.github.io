---
title: Habit tracker
subtitle: A daily check-in that takes five seconds and works offline
summary: An example case study. A small habit tracker that stays out of the way, works without a connection and never nags.
kind: case_study
role: Designer and developer
start: "2026-06"
featured: true
order: 1
stack: [TypeScript, React, IndexedDB]
tags: [product, offline, example]
metrics:
  - label: Time to check in
    value: "5 s"
    context: From opening the app to done
  - label: Works offline
    value: "Yes"
    context: Saves locally and syncs when back online
---

This is an example case study. Replace this file with one of your own projects: the file name becomes the URL, `/work/habit-tracker`.

## The problem

Most habit apps ask for too much: streaks, reminders, charts. People stop opening them after a week.

## What I built

One screen with today's habits and a single tap to mark each one. Everything else is one level down.

## Decisions that mattered

- **Offline first.** A check-in saves on the device and syncs later, so a bad connection never loses one.
- **No guilt.** Missing a day doesn't reset anything; the history simply shows it.

## What I learned

Removing features was harder, and more useful, than adding them.
