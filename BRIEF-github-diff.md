# BRIEF — wave 1c: a real GitHub-style diff view

You are a solo worker on the Obsidian "Unread Changes" plugin. The operator pressed the **Diff**
button, got a wall of grey monospace, and said it is frustrating. Your job is to make that button
open the diff view he expected: **the GitHub unified diff**.

Worktree (your ONLY writable area): `/home/anombyte/Hermes/current-projects/ocp-1c-github-diff`
Branch: `wave1c/github-diff` (already checked out, based on `wave1b/integration`).

## WORKER CONTRACT (verbatim, non-negotiable)

- Work SOLO. Do not spawn, launch, or delegate to any other agent or session. Do not kill any session.
- Never run `tmux send-keys` at any session.
- Write ONLY inside your worktree. Reading files elsewhere is fine; writing outside it is a failure.
- Touch ONLY the files under "Files you own".
- **Do NOT install anything into the operator's live vault** (`/home/nextcloud-data/...` or
  `~/Nextcloud/Obsidian`). He is testing the current build RIGHT NOW. You build and test in the
  worktree only; the orchestrator handles delivery.
- If you need a tool, MCP, or credential you do not have, STOP and write `BLOCKED-github-diff.md`
  stating exactly what is missing. Do not improvise around it.
- No secrets, tokens or credentials in any file or commit.
- Australian English, no em dashes.
- Signal completion by committing (`git add -A`, including `DONE-github-diff.md`) then stop.

## FIRST STEP

```bash
cd /home/anombyte/Hermes/current-projects/ocp-1c-github-diff
npm ci
npm test        # 81/81 green baseline BEFORE you change anything
```

## What is wrong today (read `src/ui/diff-modal.ts` first)

1. Changes are coloured background runs inside one `<pre>`. There are no rows, no `+`/`-` gutter
   and no line numbers, so a multi-line change reads as one blob.
2. Removed lines are `text-decoration: line-through`. GitHub never strikes through a removed line.
3. There are TWO code paths and only one of them is coloured. When a snapshot of the last-read
   version exists you get the coloured runs; when it does not (very common — the snapshot is
   per-device, so his phone almost never has one) the modal dumps `entry.diff` as raw uncoloured
   text. That raw path is what he sees most often.
4. Long lines scroll sideways forever. His real notes have single lines over 400 characters, and
   he reads on a phone.
5. Unchanged context is collapsed into a literal `… N unchanged lines …` string that cannot be
   expanded.

## The target

GitHub's unified diff, rendered natively in Obsidian, theme-aware:

```
  ⋯ 12 unchanged lines            ← clickable, expands the hidden context
  20  20    ## Astra Queue
  21  21
      22  + - [ ] new line here
  22  23    - [ ] existing line
  23     -  - [ ] deleted line
```

- One DOM row per line, not runs of text.
- Two line-number gutters (old, new). A row that only exists on one side leaves the other blank.
- A `+` / `-` / ` ` marker column.
- Full-row background tint for added and removed lines (green and red, from Obsidian's theme
  variables so both light and dark work). **No strikethrough anywhere.**
- Word-level highlight inside a changed line: when a removed line and an added line are clearly a
  modification of each other, highlight only the words that differ, at a stronger tint than the
  row. This is what makes a one-word edit readable instead of two whole red/green lines.
- Long lines WRAP by default (his phone), with a toggle in the modal header to switch to
  no-wrap horizontal scrolling. Remember the choice in the plugin settings.
- Collapsed context rows are clickable and expand in place.
- The whole thing is selectable text (keep `user-select: text`).

## Files you own

| File | State |
|---|---|
| `src/core/unified-diff.ts` | NEW — parse + model, no Obsidian imports |
| `src/ui/diff-view.ts` | NEW — renders the model into DOM |
| `src/ui/diff-modal.ts` | edit — use the new view for BOTH paths |
| `styles.css` | edit |
| `src/settings.ts` | edit — ONLY to add `diffWrapLines: boolean` (default `true`) and its toggle |
| `tests/unified-diff.test.ts` | NEW |
| `tests/diff-view.test.ts` | NEW |
| `DONE-github-diff.md` | NEW, committed |

**You must NOT touch** `src/main.ts`, `src/controller.ts`, `src/ui/inbox-view.ts`,
`src/ui/banner.ts`, `src/ui/badges.ts`, `src/core/corrections.ts`, `README.md` or `manifest.json`.

## 1. `src/core/unified-diff.ts` — the model

No Obsidian imports, fully testable. Two ways in, one model out:

```ts
export type RowKind = "context" | "added" | "removed" | "hunk" | "collapsed";

export interface DiffRow {
  kind: RowKind;
  oldLine?: number;      // absent for added rows
  newLine?: number;      // absent for removed rows
  text: string;          // WITHOUT the leading +/-/space marker
  /** character ranges within `text` that actually changed, for word-level highlight */
  segments?: Array<{ start: number; end: number; changed: boolean }>;
  /** for kind "collapsed": how many rows are hidden, and the rows themselves */
  hiddenCount?: number;
  hidden?: DiffRow[];
}

export interface DiffModel { rows: DiffRow[]; added: number; removed: number; }

/** Parse a unified diff (what the changelog stores) into the model. */
export function parseUnifiedDiff(text: string): DiffModel;

/** Build the model by comparing two full texts (the last-read snapshot path). */
export function diffTexts(before: string, after: string): DiffModel;

/** Collapse runs of unchanged context longer than `context * 2` into a collapsed row. */
export function collapseContext(model: DiffModel, context?: number): DiffModel;   // default context 3
```

Requirements that matter:

- `parseUnifiedDiff` handles the real format the writer produces: `--- a/path`, `+++ b/path`,
  `@@ -20,4 +20,5 @@` hunk headers, and body lines prefixed with `+`, `-` or a space. Line numbers
  come from the hunk header and advance correctly per side. A `\ No newline at end of file`
  marker is ignored. Text that is not a diff at all returns an empty model rather than throwing.
- `diffTexts` uses the `diff` package already in `package.json` (`diffLines`), then assigns line
  numbers itself.
- Word-level segments: pair each removed row with the added row at the same position within a
  change block when the block has equal counts on both sides, and compute the changed ranges with
  the `diff` package's word diff. When the counts differ, leave `segments` undefined — a whole-line
  highlight is correct there and guessing is worse than not guessing.
- **Never throw on malformed input.** These files ride Nextcloud sync and can be read mid-write.

## 2. `src/ui/diff-view.ts` — the renderer

```ts
export interface DiffViewOptions { wrap?: boolean; onToggleWrap?: (wrap: boolean) => void; }
export function renderDiff(container: HTMLElement, model: DiffModel, options?: DiffViewOptions): void;
```

- Build rows with `createDiv`/`createSpan` (Obsidian's DOM helpers). **Never assign `innerHTML`** —
  the community store rejects it and the content is untrusted note text.
- Row structure: `.uc-dv-row.uc-dv-<kind>` containing `.uc-dv-num-old`, `.uc-dv-num-new`,
  `.uc-dv-marker`, `.uc-dv-text`. Changed segments inside `.uc-dv-text` are
  `<span class="uc-dv-seg">`.
- A collapsed row shows `⋯ N unchanged lines` and expands its `hidden` rows in place on click.
- A small header shows `+N −M` counts and the wrap toggle.
- Rendering 5,000 rows must not lock the app: cap the initial render at 400 rows with a
  "Show the rest" control.

## 3. `src/ui/diff-modal.ts` — both paths use it

- Snapshot path: `diffTexts(snapshot.content, current)` → `collapseContext` → `renderDiff`.
- Changelog path: `parseUnifiedDiff(entry.diff)` → `collapseContext` → `renderDiff`. **This path
  must look identical to the other one** — it is the one he sees most.
- Keep the existing context sentence above the diff, and keep the empty states ("Content is
  identical…", "No earlier version available yet…").
- Wrap preference reads `settings.diffWrapLines` and writes it back through the toggle.

## 4. `styles.css`

Theme-aware, using Obsidian variables (`--color-green-rgb`, `--color-red-rgb`, `--text-muted`,
`--background-modifier-*`). Row tints subtle, word-level segments stronger. Line-number gutters
muted and non-selectable so copying a diff copies only the code. Verify BOTH light and dark are
readable. No strikethrough.

## 5. Tests

`tests/unified-diff.test.ts` — use this REAL sample from the operator's vault as a fixture:

```
--- a/Todo/Today/Today.md
+++ b/Todo/Today/Today.md
@@ -20,4 +20,5 @@
 ## Astra Queue
 
+- [ ] new item
 - [ ] existing item
```

Cover: hunk header parsing and per-side line numbering; added/removed/context classification;
multiple hunks; a diff with no trailing newline; garbage input returning an empty model without
throwing; `collapseContext` collapsing only runs longer than the threshold and preserving the
hidden rows; word-level segments appearing for a one-word edit and being absent when the change
block is lopsided.

`tests/diff-view.test.ts` — follow the DOM-stub patterns already used in
`tests/read-controls.test.ts` and `tests/inbox-sections.test.ts`. Cover: one DOM row per model row
with the right classes; added rows carry a new line number and no old one; a collapsed row expands
its hidden rows on click; no `innerHTML` is used anywhere (assert by grepping your own source in
the test if that is easiest); the 400-row cap renders a "show the rest" control.

## GATE (run them yourself before committing)

```bash
cd /home/anombyte/Hermes/current-projects/ocp-1c-github-diff
npm test          # every pre-existing test still green PLUS yours
npm run build     # tsc -noEmit && esbuild production
npm run lint      # eslint src — 0 errors
grep -rn "innerHTML\|outerHTML" src/ && echo "FAIL: innerHTML present" || echo "no innerHTML"
```

## DONE

Write `DONE-github-diff.md` with: what you built, the gate output, how a reviewer can see the
new view (which file, which function, which test proves each behaviour), and anything you wanted
to change but did not. Then `git add -A && git commit` and stop.
