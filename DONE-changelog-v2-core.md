# DONE: changelog v2 core

## Files changed

- `src/core/changelog.ts`
- `src/core/types.ts`
- `tests/changelog.test.ts`
- `DONE-changelog-v2-core.md`

## Gate outputs

`npx vitest run`

```text
Test Files  6 passed (6)
Tests  50 passed (50)
```

`npm run build`

```text
> obsidian-unread-changes@0.1.2 build
> tsc -noEmit -skipLibCheck && node esbuild.config.mjs production

Process exited with code 0
```

## Notes

- `formatEntry` emits the optional Meta line when v2 fields are present, preserving v1 output otherwise.
- No UI/controller/settings changes were made. Those surfaces may consume `changeType` and `urgency` later; this task only owns the core parser and parsed-entry type.
