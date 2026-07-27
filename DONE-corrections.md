# Corrections store and settings surface

## Built

- Added the append-only, per-device `CorrectionsStore` with 500-event per-file retention, corrupt-file skipping, merged newest-first loading and prefix filtering.
- Added `correctionsFolder`, `inboxSections` and `outputTemplatesFolder` settings with the specified defaults.
- Added the Inbox toggle, corrections-folder field, output-template folder field and seven template Open controls.
- Added focused correction-store coverage and settings default/exclusion coverage.

## Gate output

- `npm test`: 9 test files passed, 66 tests passed.
- `npm run build`: passed, including TypeScript no-emit and production esbuild.
- `npm run lint`: passed with 0 errors and 3 existing warnings in `src/settings.ts`.

## API for the orchestrator

`src/core/corrections.ts` has no Obsidian imports.

```ts
new CorrectionsStore(io: CorrectionsIO, deviceId: string, () => settings.correctionsFolder)

interface CorrectionsIO {
  read(path: string): Promise<string | null>;
  write(path: string, content: string): Promise<void>;
  list(folder: string): Promise<string[]>;
}

await store.record(path: string, from: Urgency | null, to: Urgency, now?: number);
await store.load(): Promise<CorrectionEvent[]>;
store.recentFor(prefix: string, limit?: number): CorrectionEvent[];
```

The controller should call `record` when a human changes an urgency, passing the original urgency or
`null` and the new urgency. Main should construct the store with the vault IO adapter, device ID and
the live corrections-folder setting, then load it before correction history is displayed.

## Files not changed

No additional file was needed beyond the owned files in the brief. The UI, controller, main, Obsidian
test stub, styles, README and manifest were intentionally left unchanged for the orchestrator and
sibling worker.
