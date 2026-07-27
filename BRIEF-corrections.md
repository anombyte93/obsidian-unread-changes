# BRIEF — wave 1b / T6: corrections store + settings surface

You are a solo worker on the Obsidian "Unread Changes" plugin. Your job is the **memory and the
control panel**: an append-only store that records every time the human corrects an AI's urgency
call, plus the settings surface that exposes the new behaviour (including the output-template
folder).

Worktree (your ONLY writable area): `/home/anombyte/Hermes/current-projects/ocp-1b-corrections`
Branch: `wave1b/corrections` (already checked out, based on `wave1/changelog-v2-core`).

## WORKER CONTRACT (verbatim, non-negotiable)

- Work SOLO. Do not spawn, launch, or delegate to any other agent or session. Do not kill any session.
- Never run `tmux send-keys` at any session.
- Write ONLY inside your worktree. Reading files elsewhere is fine; writing outside it is a failure.
- Touch ONLY the files under "Files you own". If you believe another file must change, DO NOT
  change it — write the reason in your DONE notes and let the orchestrator integrate.
- If you need a tool, MCP, or credential you do not have, STOP and write `BLOCKED-corrections.md`
  stating exactly what is missing. Do not improvise around it.
- No secrets, tokens or credentials in any file or commit.
- Australian English, no em dashes.
- Signal completion by committing (`git add -A`, including `DONE-corrections.md`) then stop at the prompt.

## FIRST STEP (do this before anything else)

```bash
cd /home/anombyte/Hermes/current-projects/ocp-1b-corrections
npm ci
npm test        # must be 50/50 green BEFORE you change anything — that is your baseline
```

## Files you own

| File | State |
|---|---|
| `src/core/corrections.ts` | NEW |
| `src/settings.ts` | edit |
| `tests/corrections.test.ts` | NEW |
| `tests/settings.test.ts` | edit |
| `DONE-corrections.md` | NEW, committed |

**You must NOT touch** `src/main.ts`, `src/controller.ts`, anything under `src/ui/`,
`tests/stubs/obsidian.ts`, `styles.css`, `README.md` or `manifest.json`. A sibling worker owns the
UI files and the test stub; the orchestrator wires your store into `main.ts`/`controller.ts` at
integration.

## 1. `src/core/corrections.ts` — append-only correction log

**No obsidian imports.** Inject IO so it is testable with a fake:

```ts
export type Urgency = "decision" | "action" | "fyi";

export interface CorrectionEvent {
  path: string;          // note the correction is about
  at: number;            // epoch ms
  from: Urgency | null;  // null when the original write carried no urgency
  to: Urgency;
  deviceId: string;
}

export interface CorrectionsFile { version: 1; deviceId: string; events: CorrectionEvent[]; }

export interface CorrectionsIO {
  read(path: string): Promise<string | null>;
  write(path: string, content: string): Promise<void>;
  list(folder: string): Promise<string[]>;   // paths of files in the folder
}

export class CorrectionsStore {
  constructor(io: CorrectionsIO, deviceId: string, folder: () => string);
  record(path: string, from: Urgency | null, to: Urgency, now?: number): Promise<void>;
  load(): Promise<CorrectionEvent[]>;         // merges EVERY *.json in the folder, sorted newest first
  recentFor(prefix: string, limit?: number): CorrectionEvent[];  // from the last load(), path.startsWith(prefix)
}
```

Rules that matter:

- **One file per device**, `<folder>/<deviceId>.json`, holding `CorrectionsFile`. This mirrors the
  existing `_unread/state/<deviceId>.json` pattern: each device only ever writes its own file, so
  two devices syncing through Nextcloud can never conflict.
- **Append-only within the device file.** Never rewrite or reorder another device's file.
- **Bound the growth**: keep at most the newest 500 events per file, dropping the oldest.
- **Never throw on bad input.** A corrupt or half-synced JSON file is skipped with the others still
  loading. This runs on Hayden's live vault; a bad file must not break the plugin.
- Writes should be debounced or batched rather than one file write per click, but correctness
  beats cleverness — if in doubt, write immediately.

## 2. `src/settings.ts` — new settings and UI

Add to `UnreadChangesSettings` (and `DEFAULT_SETTINGS`):

| Setting | Type | Default | Meaning |
|---|---|---|---|
| `correctionsFolder` | string | `_unread/corrections` | where correction events are stored |
| `inboxSections` | boolean | **false** | feature flag for the new sectioned Inbox |
| `outputTemplatesFolder` | string | `AI-Context/Templates/Output` | folder of note templates the AI writers follow |

`inboxSections` MUST default to false: Hayden tests the new UI behind the toggle on his real
vault before it becomes the default.

**Critical:** `effectiveExclusions()` must also exclude `correctionsFolder`. It is plugin state,
exactly like the state and changelog folders, and must never be tracked as an unread note.

Settings tab additions, in Obsidian's normal `new Setting(containerEl)` style, matching the
existing tone (plain English, says what it does for the user, no jargon):

- **Inbox** — a toggle for "Group the inbox into Needs you / Reads / Trail" wired to
  `inboxSections`, calling `this.plugin.controller?.emitChanged()` after save like the existing
  toggles do.
- **Corrections folder** — a text field, trailing slashes trimmed, empty falls back to the default.
- **Output templates** — its own section with:
  - a short description: these are ordinary notes in your vault; edit them and every AI write
    follows the new shape.
  - a folder text field wired to `outputTemplatesFolder`.
  - a list of the seven template types (`report`, `debrief`, `decision`, `log`, `plan`,
    `uat-wave`, plus `STYLE`) with an **Open** button per row. The button opens
    `<outputTemplatesFolder>/<name>.md` via `this.app.workspace.openLinkText(path, "", true)`
    when the note exists, and is disabled with a "not found in this vault" description when it
    does not. Use `this.app.vault.getAbstractFileByPath` to check.

## 3. Tests

`tests/corrections.test.ts` (new) — with a fake `CorrectionsIO`:

- recording appends an event with the right shape and timestamp
- `load()` merges events from multiple device files, newest first
- a corrupt/unparseable file is skipped and the others still load
- the 500-event cap drops the oldest
- `recentFor(prefix)` filters by path prefix and respects the limit
- a device only ever writes its own file

`tests/settings.test.ts` (extend the existing file) — new defaults are present and correct, and
`effectiveExclusions()` includes the corrections folder.

## GATE (all must pass, run them yourself before committing)

```bash
cd /home/anombyte/Hermes/current-projects/ocp-1b-corrections
npm test          # every pre-existing test still green PLUS your new ones
npm run build     # tsc -noEmit && esbuild production
npm run lint      # eslint src
```

## DONE

Write `DONE-corrections.md` containing: what you built, the gate output (test counts, build/lint
result), the exact API the orchestrator should wire into `controller.ts`/`main.ts`, and any file
you wanted to change but did not. Then `git add -A && git commit` and stop.
