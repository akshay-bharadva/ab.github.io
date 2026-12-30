# Weekly review: the grid, then a ledger by area

Approved 2026-12-30. Small change, one screen (`src/components/admin/os/review.tsx`).

## Why

The owner likes "The week, day by day": one aligned table, quiet empty cells, even rows. Everything below it reads badly, worst in a quiet week: cards of uneven height in a two-column masonry, zeros set as giant headlines ("0 min", "0 reviews"), holes where columns end, and the reflection off in a side column.

## Goal

Below the grid, continue the grid's visual language. Nothing new to learn, no new data.

- Non-goals: new modules, new data, changing what the week sentence or the grid show.
- Anti-goals: anything that makes a quiet week look emptier than it is; big numbers for zero; cards of different heights side by side.

## Approaches considered

- **A. Summary to read:** stat tiles plus an activity feed. Rejected by the owner.
- **B. Ritual in three steps:** look back, reflect with generated questions, plan. Rejected by the owner.
- **C. The grid, then a ledger by area:** chosen. Keeps the grid and adds one table by area, then one table to close the week.
- **D. One grid for everything:** every module as a grid row per day. It drops the details (which tasks, what money). Not chosen.

## Design (as approved)

**Unchanged:** the header, week switcher, week sentence and `WeekAxis`.

**By area:** one card holding a table, with columns *Area · This week · Last week · What happened*.

- One row for each module set up: Tasks, Focus, Habits, Learning, Money, Library, Mind, Who you want to be, Life wheel. A module that isn't set up has no row, as today.
- Quiet rows are muted, with one plain line in the same row height. The area name links to its module.
- Last week comes from the `prev` WeekReview already loaded.
- What happened:
  - Tasks: the tasks finished, the count added, and those still open and due.
  - Money: in and out for each currency.
  - Mind: check-ins, good things and wins.
  - Who you want to be: each statement with its habit count.
- The Focus mini bar chart goes, since the grid already shows focus by day.

**Close the week:** full width, in the same table style, replacing the sticky side column.

- A Goals row: this week's goals to tick, and next week's three. Same saving as `ReviewFocus` today.
- Three reflection rows: What went well, What didn't, Anything else. Then Save.

## Builder's calls (stated to the owner)

1. The reflection stays one note in the same Markdown, with `##` headings. It is split into the three fields on load and joined on save, so past reviews still open. An old "Next week's focus" section, and any other text the fields don't name, shows under "Anything else".
2. On a phone, a ledger row stacks: name and this week on one line, what happened below, last week folded into it.
3. The loading skeleton takes the table's shape.
4. Existing `data-testid`s stay (`review-tasks`, `review-focus`, `review-habits`, `review-learning`, `review-money`, `review-library`, `review-mind`, `review-identities`, the wheel's). End-to-end checks are added for quiet rows and the three reflection fields.
