# TASK: unread-changes plugin — changelog format v2 parser (type + urgency)

You are a solo worker in worktree `/home/anombyte/dev/worktrees/ocp-plugin-core` (branch `wave1/changelog-v2-core`) of the Obsidian plugin `unread-changes` (TypeScript, esbuild, vitest).

## Files you may change
- `src/core/changelog.ts` (the fence-aware changelog parser)
- `src/core/types.ts` (parsed-entry type)
- NEW test/fixture files following the repo's existing vitest layout.
- Plus your `DONE-changelog-v2-core.md` (or `BLOCKED-changelog-v2-core.md`) marker.
- Do NOT touch: `src/ui/**`, `src/main.ts`, `src/controller.ts`, `src/settings.ts`, `styles.css`, `manifest.json`, `package.json`.

## Wire format (decided by the orchestrator — binding)
A v2 changelog entry is a v1 entry plus exactly one optional line, directly after the `**Summary:** ...` line:
`**Meta:** type=<type> urgency=<urgency>`
- `<urgency>` ∈ `decision` | `action` | `fyi`.
- `<type>` is an open string (current writers send: report, canon, todo, uat, client, project, system) — unknown values must pass through unchanged (forward compatibility).

## Spec (exact)
1. Extend the parsed-entry type with optional fields: `changeType?: string` and `urgency?: 'decision' | 'action' | 'fyi'`.
2. Parser: recognise the Meta line when present; populate the fields. Missing Meta → both fields undefined. Malformed Meta (unknown urgency value, missing key, duplicated Meta line, keys in any order) → never throw; take the first valid value per key, ignore junk; invalid urgency → undefined.
3. A `**Meta:**` line inside a code/diff fence must be IGNORED (the parser is already fence-aware for `## ` headers — extend the same discipline).
4. v1 entries must parse exactly as before — zero behaviour change without Meta.

## First steps (in order)
1. `npm install` — this worktree has NO node_modules; nothing runs before this.
2. Read `src/core/changelog.ts` and the existing tests for it before editing; match existing style and test layout.

## Gate (must pass before DONE)
- `npx vitest run` green (all suites — your new tests plus existing ones untouched).
- `npm run build` green (typecheck + bundle).
- New tests MUST cover: v1 entry unchanged parse; v2 entry both fields; malformed Meta variants; Meta inside a diff fence ignored; stacked mixed v1+v2 entries in one file.
- Paste both command summaries into your DONE file.

## WORKER CONTRACT (binding)
- Work SOLO inside this worktree only. Touch ONLY the files listed above.
- No nested agent spawns. No kills. Never run `tmux send-keys` at any other session.
- If you need a tool, MCP, or credential you don't have, STOP and commit `BLOCKED-changelog-v2-core.md` stating exactly what's missing — do not improvise around it.
- Done signal: ONE final commit including all work AND `DONE-changelog-v2-core.md` (git add the marker IN the commit), then stop at the prompt.
- DONE file contents: files changed, gate outputs (pasted), anything you wanted to change elsewhere but correctly did not (e.g. where controller/UI should consume the new fields — notes only).
