# BRIEF — wave 1b / T5: sectioned Inbox, urgency + type UI

You are a solo worker on the Obsidian "Unread Changes" plugin. Your job is the **visible half**
of the urgency system: a HEY-style sectioned Inbox, urgency on the banner with one-tap bump
buttons, and type/urgency classes on the file-explorer badges.

Worktree (your ONLY writable area): `/home/anombyte/Hermes/current-projects/ocp-1b-inbox-ui`
Branch: `wave1b/inbox-ui` (already checked out, based on `wave1/changelog-v2-core`).

## WORKER CONTRACT (verbatim, non-negotiable)

- Work SOLO. Do not spawn, launch, or delegate to any other agent or session. Do not kill any session.
- Never run `tmux send-keys` at any session.
- Write ONLY inside your worktree. Reading files elsewhere is fine; writing outside it is a failure.
- Touch ONLY the files under "Files you own". If you believe another file must change, DO NOT
  change it — write the reason in your DONE notes and let the orchestrator integrate.
- If you need a tool, MCP, or credential you do not have, STOP and write `BLOCKED-inbox-ui.md`
  stating exactly what is missing. Do not improvise around it.
- No secrets, tokens or credentials in any file or commit.
- Australian English, no em dashes.
- Signal completion by committing (`git add -A`, including `DONE-inbox-ui.md`) then stop at the prompt.

## FIRST STEP (do this before anything else)

A fresh worktree has no dependencies:

```bash
cd /home/anombyte/Hermes/current-projects/ocp-1b-inbox-ui
npm ci
npm test        # must be 50/50 green BEFORE you change anything — that is your baseline
```

## Files you own

| File | State |
|---|---|
| `src/ui/urgency.ts` | NEW |
| `src/ui/inbox-view.ts` | edit |
| `src/ui/banner.ts` | edit |
| `src/ui/badges.ts` | edit |
| `styles.css` | edit |
| `tests/urgency.test.ts` | NEW |
| `tests/inbox-sections.test.ts` | NEW |
| `tests/stubs/obsidian.ts` | edit if your tests need more stub surface |
| `DONE-inbox-ui.md` | NEW, committed |

**You must NOT touch** `src/main.ts`, `src/controller.ts`, `src/settings.ts`, `src/core/*`,
`README.md`, `manifest.json`, or any other test file. The orchestrator wires your new options
into `main.ts` at integration; a sibling worker owns settings and the corrections store.

## Context you already have on this branch

`src/core/types.ts` exposes:

```ts
export interface ChangelogEntry {
  timestamp: string; at: number; author: string; role: string; summary: string;
  changeType?: string;                              // v2, open-ended (report|canon|todo|uat|client|project|system)
  urgency?: "decision" | "action" | "fyi";          // v2
  diff?: string;
}
```

`UnreadController` (read it, do not edit it) gives you: `getUnread()`, `isUnread(path)`,
`lastReadAt(path)`, `markRead(path)`, `markUnread(path)`, `markAllRead()`, `onChange(cb)`,
and `changelogReader.latestFor(path, sinceMs)`. `src/ui/inbox-view.ts` already resolves the
latest `ChangelogEntry` per unread note in `redraw()` — build on that, do not re-architect it.

## What to build

### 1. `src/ui/urgency.ts` — pure module, NO obsidian imports

```ts
export type Urgency = "decision" | "action" | "fyi";
export const URGENCY_ORDER: Record<Urgency, number>;       // decision 0, action 1, fyi 2
export const URGENCY_MARKER: Record<Urgency, string>;      // 🔴 / 🟡 / 🔵
export const URGENCY_LABEL: Record<Urgency, string>;       // "Needs your decision" / "Needs your action" / "FYI"
export function normaliseUrgency(raw: string | undefined): Urgency;   // missing/unknown -> "fyi"
export const CHANGE_TYPES: readonly string[];              // report canon todo uat client project system
export function normaliseType(raw: string | undefined, path: string): string;
export function sectionFor(u: Urgency): "needs-you" | "reads";        // decision|action -> needs-you, fyi -> reads
export function typeClass(type: string): string;           // "uc-type-report" etc, sanitised
export function sortByUrgencyThenRecency<T>(rows: T[], urgencyOf: (r: T) => Urgency, atOf: (r: T) => number): T[];
```

`normaliseType` must mirror the path rules already used by the writer. **Read**
`/home/anombyte/.claude/skills/obsidian-vault/scripts/vault_write.py` (READ ONLY — it is outside
your worktree) and copy its path-to-type rules and its fallback exactly, with a code comment
naming that file as the source of truth. Unknown `raw` values fall back to the path rule.

`sortByUrgencyThenRecency` is a stable sort: urgency band first, newest first inside a band.

### 2. `src/ui/inbox-view.ts` — three sections

Sections render in this order, each with a header showing its count, each collapsible by
clicking the header (in-memory state is fine; persist through an injected callback if you add one):

1. **Needs you** — unread notes whose urgency is `decision` or `action`.
2. **Reads** — unread notes whose urgency is `fyi` (this includes every note with missing or
   malformed metadata, because `normaliseUrgency` defaults to `fyi`).
3. **Trail** — recently read notes, newest first, capped at 20, visually muted.

Each row shows: a type colour chip (`typeClass(type)`), the urgency marker, the note title, the
author, the summary and `timeAgo`. Keep the existing click-to-open behaviour, the existing
"Mark all as read" button, and the existing empty state.

Add an options object to the constructor, keeping the existing parameters first and defaulting
every option so the current call site in `main.ts` keeps compiling unchanged:

```ts
export interface InboxViewOptions {
  sectionsEnabled?: () => boolean;                     // default () => false
  recentlyRead?: () => Promise<Array<{ path: string; readAt: number }>> | Array<{ path: string; readAt: number }>;  // default () => []
  onBump?: (path: string, from: Urgency, to: Urgency) => void | Promise<void>;                                     // default no-op
}
constructor(leaf: WorkspaceLeaf, controller: UnreadController, options: InboxViewOptions = {})
```

**Feature flag behaviour is mandatory:** when `sectionsEnabled()` returns false, render exactly
the current flat list (today's behaviour, byte-for-byte in spirit). Hayden UATs the new UI behind
this toggle before it becomes the default, so the old path must stay intact.

Preserve the existing `redrawGeneration` staleness guard and the `markingAllRead` pending flag —
they exist because async redraws used to interleave. Do not remove them.

### 3. `src/ui/banner.ts` — urgency display + bump

- Show the urgency marker and label for the note's latest changelog entry.
- Add two small buttons, "↑" and "↓", that move the urgency one level (fyi → action → decision)
  and call the injected `onBump(path, from, to)`. Disable the button at each end of the range.
- Leave the existing Changelog / Diff / Mark read / Mark unread behaviour exactly as it is.
- Same injection pattern: an options object with `onBump?`, defaulting to a no-op, so the
  existing `main.ts` call site still compiles.

### 4. `src/ui/badges.ts` — type and urgency classes

Add two optional injected providers (default `undefined` → today's behaviour unchanged):

```ts
typeFor?: (path: string) => string | undefined;
urgencyFor?: (path: string) => Urgency | undefined;
```

When present, add `uc-type-<type>` and `uc-urgency-<level>` classes to unread file items alongside
the existing `uc-unread` class. Do not change the folder rollup logic or the trailing-slash path
candidate matching — both were hard-won.

### 5. `styles.css`

- Define `--uc-type-*` colour variables for all seven types, working in BOTH light and dark
  themes. Build them from Obsidian's own theme variables where possible; never hard-code a
  colour that becomes unreadable in the other theme.
- Urgency raises visual weight: `decision` strongest, `action` medium, `fyi` quiet.
- Section headers, collapsed state, and a muted Trail style.
- Colour must never be the ONLY signal — the marker glyph carries the meaning too.

### 6. Tests

`tests/urgency.test.ts` — normalisation defaults, unknown values, ordering, `sectionFor`, and the
path-derived type rules (assert at least: `Reports/x.md` → report, `AI-Context/x.md` → canon,
`Todo/x.md` → todo).

`tests/inbox-sections.test.ts` — follow the existing patterns in `tests/read-controls.test.ts`:

- mixed rows land in the right sections, in urgency-then-recency order
- a row with NO metadata and a row with garbage metadata both land in Reads and never throw
- flag off → flat list, no section headers
- Trail shows the injected recently-read entries, newest first, capped at 20
- a bump click calls `onBump` with the correct (path, from, to)

## GATE (all must pass, run them yourself before committing)

```bash
cd /home/anombyte/Hermes/current-projects/ocp-1b-inbox-ui
npm test          # every pre-existing test still green PLUS your new ones
npm run build     # tsc -noEmit && esbuild production
npm run lint      # eslint src
```

If a pre-existing test fails after your change, that is your bug, not a flaky suite. Fix it.

## DONE

Write `DONE-inbox-ui.md` containing: what you built, the gate output (test counts, build/lint
result), anything you deliberately left for the orchestrator to wire in `main.ts`, and any file
you wanted to change but did not. Then `git add -A && git commit` and stop.
