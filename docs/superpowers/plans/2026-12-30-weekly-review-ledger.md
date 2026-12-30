# Weekly review ledger: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Below "The week, day by day", replace the masonry of cards with one "By area" table and a full-width "Close the week" table.

**Architecture:** The row content is a pure model in `src/lib/os/review-ledger.ts`, unit-tested, so the component only lays it out. The reflection note's Markdown is split into three fields and joined back in `src/lib/os/review-note.ts`, which keeps old notes readable. `review.tsx` renders both; `ReviewFocus` in `week-goals.tsx` loses its card chrome so it sits in a table row.

**Tech Stack:** Next 16 static export, React 19, Tailwind v4 with the admin `--a-*` tokens, vitest, the CDP e2e (`node e2e/run.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-30-weekly-review-ledger-design.md`

## Global Constraints

- Leave the header, week switcher, `week-sentence` and `WeekAxis` unchanged.
- No new data or queries: everything comes from the `week`, `prev`, `ratings` and `notes` already loaded.
- Keep the `data-testid`s: `review-tasks`, `review-focus`, `review-habits`, `review-learning`, `review-money`, `review-library`, `review-mind`, `review-identities`, `review-wheel`, `review-week-focus`.
- e2e checks match these strings, so the copy must keep them: "good things noticed" (Mind), "Lowest: Fun (3)" (wheel), the finished task titles, and the currency codes with amounts formatted by `formatMoney`.
- Admin rules: AA contrast in light and dark, visible focus, real links and buttons, 320px wide holds, nothing that only works on hover.
- Commit as Akshay only, with no attribution trailer: `git -c user.name="Akshay Bharadva" -c user.email="akshaybharadva19@gmail.com" commit`.
- Run the full e2e once at the end of the batch, not per task.

## Review Focus

1. **A reflection saved before this change**, with the old headings including "Next week’s focus", opens with its text in the right fields and loses nothing on save. Tested in Task 1 (round trip of the old template with text).
2. **Text that isn't under a known heading** (typed above the first heading, or under a custom `## Heading`) lands in "Anything else" and keeps its heading. Tested in Task 1.
3. **A module that isn't set up** has no row, and one set up but idle gets a quiet row. Tested in Task 2.
4. **Last week with nothing in it**, or `prev` lacking a module that `week` has, shows "—", never "undefined" or NaN. Tested in Task 2.
5. **Long task titles and many tasks on a phone:** the row wraps instead of overflowing. At most 8 titles are listed, then "and N more". Checked in Task 3 at 390px with the overflow probe; the 8 cap is tested in Task 2.

---

### Task 1: Reflection note, split and joined

**Files:**
- Create: `src/lib/os/review-note.ts`
- Test: `src/lib/os/review-note.test.ts`

**Interfaces:**
- Produces: `type ReflectionParts = { well: string; notWell: string; other: string }`, `splitReflection(md: string): ReflectionParts`, `joinReflection(p: ReflectionParts): string`, and `REFLECTION_FIELDS: { key: keyof ReflectionParts; label: string; id: string }[]` = `[{well,"What went well","review-well"},{notWell,"What didn’t","review-not-well"},{other,"Anything else","review-other"}]`.

- [ ] **Step 1: Write the failing tests** in `review-note.test.ts`:
  - `splitReflection(REVIEW_TEMPLATE)` → all three `""`.
  - `splitReflection("## What went well\n\nShipped\n\n## What didn’t\n\nSleep\n\n## Next week’s focus\n\nRest\n")` → `{well:"Shipped", notWell:"Sleep", other:"## Next week’s focus\n\nRest"}`.
  - The straight apostrophe "## What didn't" is read as `notWell` too.
  - `splitReflection("Loose line\n\n## Ideas\n\nA\n")` → `other` is `"Loose line\n\n## Ideas\n\nA"`.
  - `joinReflection({well:"A",notWell:"",other:"C"})` === `"## What went well\n\nA\n\n## What didn’t\n\n\n\n## Anything else\n\nC\n"`.
  - Round trip: for each fixture above, `splitReflection(joinReflection(splitReflection(x)))` deep-equals `splitReflection(x)`.
  - An "Anything else" heading written by `joinReflection` is not nested on a re-split: `splitReflection(joinReflection({well:"",notWell:"",other:"C"})).other === "C"`.
- [ ] **Step 2: Run and see it fail.** `npx vitest run src/lib/os/review-note.test.ts` fails because the module is missing.
- [ ] **Step 3: Implement it.** Split on lines that start with `## `. Match headings after trimming, case-insensitively, folding ’ to '. "what went well" is `well`, "what didn't" is `notWell`, "anything else" is `other` without its heading. Every other section, and any preamble, is appended to `other` with its `## ` line kept, joined by a blank line. Trim each part.
- [ ] **Step 4: Run and see it pass.**
- [ ] **Step 5: Commit** with the message "Weekly review: the reflection splits into three fields and back".

### Task 2: The ledger rows

**Files:**
- Create: `src/lib/os/review-ledger.ts`
- Test: `src/lib/os/review-ledger.test.ts`

**Interfaces:**
- Consumes: `WeekReview` (`src/lib/os/weekly.ts`), `duration` (`focus.ts`), `formatMoney` (where `review.tsx` imports it from today), and `MOODS` (as `review.tsx` imports it).
- Produces:
  - `type WheelSummary = { average: number; ago: number; lowest: { area: string; score: number }[] }`
  - `type LedgerRow = { key: string; name: string; href: string; testid: string; now: string; before: string; details: string[]; alert?: string; link?: { label: string; href: string }; quiet: boolean }`
  - `ledgerRows(week: WeekReview, prev: WeekReview, opts: { thisWeek: boolean; wheel?: WheelSummary | null }): LedgerRow[]`. A `wheel` of `undefined` means the wheel isn't set up, so there's no row. `null` means not rated yet.

Rows, in this order. Each appears only when its `week` field is defined; habits and identities also need a non-empty array.

| key | name · href · testid | now | before | details | quiet when |
| --- | --- | --- | --- | --- | --- |
| tasks | Tasks · /admin/tasks/ · review-tasks | `"N done"` | prev `"N done"` or "—" | up to 8 done titles, then `"and N more"`; then `"N added"` | done 0 and added 0 |
| | | | | `alert` (only when `thisWeek`) = `"N still open and due: t1, t2…"` (up to 5) | |
| focus | Focus · /admin/focus/ · review-focus | `duration(min)` or "None" | prev likewise | `"N sessions"`, or "No sessions" | minutes 0 |
| habits | Habits · /admin/habits/ · review-habits | `"Σdone of Σgoal"` | prev likewise or "—" | one per habit: `"Name done/goal"` | Σdone 0 |
| learning | Learning · /admin/learning/ · review-learning | `"N reviews"` or "None" | prev | `"N% remembered"` when known; study time or "No study time logged" | reviews 0 and minutes 0 |
| money | Money · /admin/money/ · review-money | the first currency's net, signed | prev's net in the same currency or "—" | per currency: `"CUR in X, out Y"`; last: "Transfers between your own accounts aren’t counted." | `money.length === 0` |
| library | Library · /admin/library/ · review-library | `"N finished"` or "None" | prev | `"Finished T"` / `"Started T"` per source, or "Nothing started or finished." | both empty |
| mind | Mind · /admin/mind/ · review-mind | the mood label of the rounded average, or `"N good things"`, or "None" | prev likewise | feelings; `"N good things noticed"`; worries let go; `"Win: text"` each | no check-ins, good 0, no wins |
| identities | Who you want to be · /admin/mind/values/ · review-identities | `"N of M on track"` (habit done ≥ goal) | "—" | `"I’m someone who S · Habit d/g"` | never |
| wheel | Life wheel · /admin/mind/wheel/ · review-wheel | `String(average)` or "Not rated" | "—" | `"Lowest: Area (score), …"`; `"Rated today"` / `"N days ago"`; `link` "Rate it again" when ago ≥ 28 | `wheel === null` (then `link` = "Rate the areas of your life") |

The singular is used for 1 throughout ("1 review", "1 good thing noticed").

- [ ] **Step 1: Write the failing tests** with a small `week()` / `prev()` fixture builder:
  - An empty `WeekReview`, with no modules, gives `[]`.
  - Tasks: with 10 done, `details` has 8 titles then `"and 2 more"`. `alert` is present only when `thisWeek` is true. `before` is `"0 done"` for an empty prev.
  - Focus with 0 minutes: `quiet` is true and `now` is "None".
  - Money with EUR and CAD: `details[0]` starts with "EUR in" and `quiet` is false. With `money: []`, `quiet` is true.
  - Mind with good 2 and no check-ins: `details` contains "2 good things noticed" and `quiet` is false.
  - Wheel: `undefined` gives no row. `null` gives quiet with link label "Rate the areas of your life". A summary with lowest `[{area:"Fun",score:3}]` has `details` containing "Lowest: Fun (3)".
  - `before` is "—" when `prev` lacks the module. No field ever contains "undefined" or "NaN" (check every string across all rows of a full fixture).
- [ ] **Step 2: Run and see it fail.**
- [ ] **Step 3: Implement `ledgerRows`** per the table.
- [ ] **Step 4: Run and see it pass.**
- [ ] **Step 5: Commit** with the message "Weekly review: one row per area, as data".

### Task 3: The screen

**Files:**
- Modify: `src/components/admin/os/review.tsx`. Remove `Card`, `Big`, `delta`, `TasksCard`, `FocusCard`, `HabitsCard` and `WheelCard`, and the module JSX inside `ReviewScreen`'s results grid (about lines 255–480). Rewrite `Reflection`.
- Modify: `src/components/admin/os/week-goals.tsx:172-215`. Change `ReviewFocus`'s wrapper only.
- Modify: `e2e/review.mjs`.
- Check: `e2e/grow.mjs:115,145` and `e2e/today.mjs:230-237` must still pass unchanged.

**Interfaces:**
- Consumes: `ledgerRows`, `LedgerRow` and `WheelSummary` (Task 2); `splitReflection`, `joinReflection` and `REFLECTION_FIELDS` (Task 1); `snapshots`, `lowest` and `daysSince` from `src/lib/os/wheel.ts`, to build the `WheelSummary` (`undefined` when `ratings` is undefined).

- [ ] **Step 1: Update `e2e/review.mjs` first.**
  - `open()` waits for `#review-well` instead of `#review-body`.
  - Fill `#review-well` with "Weekly review e2e works." using the textarea setter, then click "Save review".
  - The kept check reads `#review-well`.
  - The note check expects `body_md` to include both "## What went well\n\nWeekly review e2e works." and "## Anything else".
  - The last-week check reads `#review-well`.
  - Add: "review: an area with nothing this week is a quiet row": before posting, `[data-testid=review-library]` has `data-quiet="true"`.
  - Add: "review: an old reflection opens in the three fields": post a note in folder `Reviews`, titled `reviewTitle` of last week's Monday (as the module computes it), with body `"## What went well\n\nOld\n\n## Next week’s focus\n\nRest\n"`. Then go to the previous week and expect `#review-well` to be "Old" and `#review-other` to include "Rest".
- [ ] **Step 2: Build the "By area" card** in `review.tsx`.
  - A `<section aria-labelledby>` with an `a-card` and an `<h2 class="a-h2">By area</h2>`.
  - On `md` and up, a grid header row: Area · This week · Last week · What happened. The header is `aria-hidden`. Each value carries an `sr-only` label of the column name, so it reads well on a phone too.
  - One row per `LedgerRow`: `data-testid={row.testid}`, `data-quiet={String(row.quiet)}`.
  - Columns from `md:` up: `grid-cols-[180px_150px_130px_minmax(0,1fr)]`, rows `min-h-[52px]`, separated by `border-t border-a-line`.
  - The name is a `Link`. `now` is in `a-serif text-[22px]`, or `text-a-faint text-[14px]` when quiet. Details are a `·`-separated inline list that wraps. `alert` goes in `text-a-bad`, and `link` is an inline link.
  - Below `md`: name and `now` on one line, then details, then `Last week: {before}` in `text-a-muted`.
- [ ] **Step 3: Build "Close the week"** full width, replacing the sticky right column.
  - A section with `<h2 class="a-h2">Close the week</h2>`.
  - A "Goals" row: label column 180px, then `<ReviewFocus>`.
  - Then the rewritten `Reflection`. It keeps its props and save logic. Its state is `ReflectionParts` from `splitReflection(existing?.body_md ?? REVIEW_TEMPLATE)`. `dirty` compares `joinReflection(parts)` with `joinReflection(split(existing))`. It saves `joinReflection(parts)`. It renders one labelled row per `REFLECTION_FIELDS` entry (`<label htmlFor={id}>` plus `Textarea` with `rows={3}`), then the Save row, with "Saved in Notes" when it exists. Ctrl/⌘+S works in each field.
- [ ] **Step 4: Change only `ReviewFocus`'s wrapper.** Drop `a-card p-4 shadow-a`. Lay out this week and next week as two columns on `md:` (`grid md:grid-cols-2 gap-6`), stacked below that. Keep every testid, `aria-label` and button label.
- [ ] **Step 5: Shape the skeleton like the tables.** The loading placeholder becomes one card of eight `h-[52px]` row skeletons, plus one card of four.
- [ ] **Step 6: Run the checks.** `npx tsc --noEmit`, `npx eslint`, `npx vitest run`: all clean.
- [ ] **Step 7: Look at it.** With the preview harness, take `review` at 1440 and 390, light and dark, with and without data. Run the axe and overflow probes. Expected: no horizontal overflow at 390, no axe violations, and quiet rows readable at AA.
- [ ] **Step 8: Run the full e2e.** `timeout 590 node e2e/run.mjs`. Expected: "all e2e checks passed".
- [ ] **Step 9: Commit and push.** Commit with the message "Weekly review: the grid, then one table by area and one to close the week", along with the spec and this plan. Push, then run `npm run build` to restore `out/`.
