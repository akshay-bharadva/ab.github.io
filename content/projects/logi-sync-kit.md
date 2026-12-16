---
title: logi-sync kit
subtitle: Keep a Logitech keyboard and mouse on the same computer
summary: Press Easy-Switch on either device and the other follows about a second later, across a personal laptop and a locked-down work desktop, without admin rights.
kind: project
role: Author
start: "2026-11"
order: 4
stack: [PowerShell, JavaScript, Browser extension, Bluetooth HID]
tags: [tooling, hardware, windows]
links:
  repo: https://github.com/akshay-bharadva/logi-sync-kit
---

## The problem

Logitech's Easy-Switch moves a keyboard or a mouse between computers, but one at a time. Switching both, many times a day, between a personal laptop and a work desktop is tedious, and the work machine can't run Logitech's software.

## What I built

Each computer runs its own half, and neither needs admin rights:

- **Laptop:** a PowerShell script that talks to the devices over built-in Bluetooth, runs hidden at logon, and installs with one double-click.
- **Work desktop:** an Edge or Chrome extension that talks to the Logitech USB receiver, with a single-page fallback for machines where extensions are blocked.

Press Easy-Switch on either device and the other follows about a second later, in both directions, with no network between the two computers.

## What I learned

Working inside tight constraints: locked-down corporate machines, PowerShell's constrained language mode, and device protocols with very little documentation.
