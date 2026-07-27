# GitHub diff view complete

## What was built

- Added a pure unified-diff model in `src/core/unified-diff.ts` with changelog parsing, snapshot comparison, line numbering, balanced word-level segments, malformed-input safety, and expandable context collapse.
- Added the native DOM renderer in `src/ui/diff-view.ts` with per-line old/new gutters, markers, counts, wrap toggle, context expansion, trusted text-only construction, and a 400-row initial render cap.
- Updated `src/ui/diff-modal.ts` so both snapshot and changelog paths use the same model and renderer.
- Added theme-aware unified diff styles and the persistent `diffWrapLines` setting and settings-tab toggle.

## Gate output

- `npm test`: 13 test files, 90 tests passed.
- `npm run build`: passed (`tsc -noEmit -skipLibCheck` and production esbuild).
- `npm run lint`: passed with zero errors.
- `grep -rn "innerHTML\|outerHTML" src/ && echo "FAIL: innerHTML present" || echo "no innerHTML`: `no innerHTML`.

## Reviewer map

- `tests/unified-diff.test.ts` proves hunk parsing, per-side numbering, classifications, multiple hunks, no-trailing-newline input, garbage safety, context collapse, balanced word segments, and lopsided-block behaviour.
- `tests/diff-view.test.ts` proves row classes and gutters, collapsed-row expansion, the 400-row control, and absence of unsafe HTML assignment.
- Open the Diff action and inspect `renderDiff` in `src/ui/diff-view.ts`; `DiffModal` routes both source paths through it.

## Not changed

Nothing beyond the files listed in the brief was required or changed.
