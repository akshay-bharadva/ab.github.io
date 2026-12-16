---
title: Portmapper
subtitle: A network security monitor for your own network
summary: Discovers devices, scans ports, fingerprints services, scores each host's risk and alerts on changes, with a live dashboard and a 33-endpoint API.
kind: case_study
role: Author
start: "2026-03"
featured: true
order: 2
stack: [Python, scapy, SQLite, APScheduler, WebSocket, Next.js, D3.js]
tags: [security, networking, full stack]
metrics:
  - label: REST endpoints
    value: "33"
    context: Scans, hosts, alerts, risk scores, schedules, changes, settings and export
  - label: Risk factors
    value: "6"
    context: Weighted into a 0–100 score per host
  - label: Built-in alert rules
    value: "5"
    context: From a new device appearing to a critical-risk host
links:
  repo: https://github.com/akshay-bharadva/portmapper
---

## The problem

Most people have no idea what is on their home or small-office network, which ports are open, or when something new shows up. The tools that answer those questions are either command-line only or built for large security teams.

## What I built

Portmapper is a scan engine, an API and a dashboard:

- **Discovery.** An ARP scan with scapy, merged with a concurrent ICMP ping sweep for the best coverage, plus MAC vendor lookup.
- **Port scanning and fingerprinting.** A concurrent TCP connect scanner over 120+ common ports, with banner grabbing for SSH, HTTP, FTP, SMTP, MySQL, PostgreSQL, Redis and MongoDB.
- **Change detection.** Consecutive scans of the same subnet are diffed: a host appeared or disappeared, a port opened or closed, each with full context.
- **Risk scoring.** Six weighted factors (risky ports, number of open ports, unknown vendor, missing hostname, banner exposure, and known-vulnerable software versions) give each host a score from 0 to 100.
- **Alerts and schedules.** Five rules (new device, host disappeared, risky port opened, high-risk host, critical-risk host), with recurring scans from every minute to every 24 hours.
- **Live dashboard.** Scan progress streams over a WebSocket; results persist in SQLite; the API documents itself with Swagger.

## What I learned

How attackers see a network, and how much a defender learns just by watching it change over time. This project is where my interest in cybersecurity started.
