# DONE — inbox UI

Built the sectioned Inbox UI behind the `sectionsEnabled` option, with Needs you, Reads and Trail sections, urgency markers and labels, stable urgency and recency sorting, type chips, urgency bump buttons, collapsible sections, and recently read entries capped at 20.

Added urgency normalisation and writer-aligned path type derivation, urgency and type classes for file-explorer badges, banner urgency display and bump controls, and theme-aware styles for all seven change types.

Gate output:

- `npm test`: 10 test files passed, 68 tests passed.
- `npm run build`: passed, including TypeScript and production esbuild.
- `npm run lint`: passed with 0 errors and 1 pre-existing warning in `src/settings.ts` about the Obsidian settings search API.

The orchestrator still needs to wire `sectionsEnabled`, `recentlyRead`, `onBump`, `typeFor` and `urgencyFor` into `main.ts`, including the corrections-store integration for bump persistence. Existing constructor call sites remain compatible through default options.

No additional files were needed beyond the owned files in the brief.
