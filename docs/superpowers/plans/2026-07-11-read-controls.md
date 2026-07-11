# Reversible Read Controls Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the changed-note banner's read action reversible and add a safe visible bulk-read action to the Unread Inbox.

**Architecture:** Keep `UnreadController` and the persisted state schema unchanged. Render both controls directly from controller state, let existing controller notifications drive reconciliation, and keep the inbox's asynchronous pending flag on the `InboxView` instance so redraws cannot re-enable a duplicate bulk action.

**Tech Stack:** TypeScript, Obsidian Plugin API, Vitest, esbuild, ESLint

---

## Chunk 1: Behavior Tests and UI Implementation

### File structure

- Modify `src/ui/banner.ts`: replace the disabled read indicator with a controller-derived read/unread toggle.
- Modify `src/ui/inbox-view.ts`: render the inbox header, own bulk-operation pending state, invoke `markAllRead()`, and show rejection feedback.
- Modify `tests/stubs/obsidian.ts`: give `Notice` a test-observable message sink only if required by the behavior test harness.
- Create `tests/read-controls.test.ts`: small fake-DOM behavior harness covering the banner toggle and inbox bulk control without testing implementation strings.
- Modify `README.md`: document the reversible banner action and visible bulk inbox action.
- Do not modify `docs/DESIGN.md` or `styles.css`: both contain unrelated existing work, and Obsidian's normal button styling is sufficient for the new `uc-inbox-header` row.

### Task 1: Banner read/unread toggle

**Files:**
- Create: `tests/read-controls.test.ts`
- Modify: `src/ui/banner.ts`

- [ ] **Step 1: Add a passing characterization test for the existing unread-to-read behavior**

Build the smallest fake element implementation needed by `BannerManager.reconcile()` (`empty`, `createDiv`, `createSpan`, `createEl`, `insertBefore`, `remove`, `addEventListener`, `click`). Give the fake controller mutable unread state and spies for `markRead` and `markUnread`. Render an unread note, assert the action text is `Mark read`, click it, and assert `markRead(path)` was called once. This records existing behavior; it is not the TDD red case.

- [ ] **Step 2: Run the characterization test and verify GREEN**

Run: `npx vitest run tests/read-controls.test.ts -t "marks an unread banner read"`

Expected: PASS because the current banner already supports unread-to-read.

- [ ] **Step 3: Add the failing read-to-unread reconciliation test**

After the characterization click, mutate the fake controller to report the path as read and call `reconcile()` as the real controller notification would. Assert the replacement button says `Mark unread`, remains enabled, and clicking it invokes `markUnread(path)` once without another `markRead` call.

- [ ] **Step 4: Run the reverse-toggle test and verify RED**

Run: `npx vitest run tests/read-controls.test.ts -t "toggles a read sticky banner back to unread"`

Expected: FAIL because the current code renders disabled `✓ Read` and always wires `markRead`.

- [ ] **Step 5: Implement the minimal state-aware toggle**

Replace the current disabled-button logic with one enabled button:

```ts
const markButton = actions.createEl("button", { text: isUnread ? "Mark read" : "Mark unread" });
markButton.addEventListener("click", () => {
	if (this.controller.isUnread(path)) void this.controller.markRead(path);
	else this.controller.markUnread(path);
});
```

The click-time controller check prevents a stale rendered label from applying the wrong transition if state changes immediately before the click.

- [ ] **Step 6: Run both banner tests and verify GREEN**

Run: `npx vitest run tests/read-controls.test.ts -t "banner"`

Expected: both banner behavior tests PASS.

- [ ] **Step 7: Commit the banner slice**

```bash
git add src/ui/banner.ts tests/read-controls.test.ts
git commit -m "feat: make banner read action reversible"
```

### Task 2: Unread Inbox bulk-read control

**Files:**
- Modify: `tests/read-controls.test.ts`
- Modify: `tests/stubs/obsidian.ts`
- Modify: `src/ui/inbox-view.ts`

- [ ] **Step 1: Add failing non-empty and empty inbox behavior tests**

Using the same fake-element harness, instantiate `InboxView` with a fake controller and resolvable `TFile` rows. Assert a non-empty inbox renders `Mark all as read`, while an empty inbox does not render that button.

- [ ] **Step 2: Run the inbox rendering tests and verify RED**

Run: `npx vitest run tests/read-controls.test.ts -t "inbox"`

Expected: FAIL because `InboxView.redraw()` currently renders rows without a header action.

- [ ] **Step 3: Render a controller-derived inbox header**

Add `private markingAllRead = false` to `InboxView`. After `container.empty()` and only when resolved rows exist, create a `uc-inbox-header` row and its button. Use Obsidian's existing button styling: no `styles.css` change. Use `Mark all as read` normally and `Marking all as read…` with `disabled = true` while pending. Leave the existing empty state unchanged.

- [ ] **Step 4: Run the inbox rendering tests and verify GREEN**

Run: `npx vitest run tests/read-controls.test.ts -t "renders.*inbox|empty inbox"`

Expected: PASS.

- [ ] **Step 5: Add a failing pending/re-entry behavior test**

Make `markAllRead()` return a deferred promise. Click the bulk action twice and trigger a controller-driven redraw while it is pending. Assert the controller is invoked once and the newly rendered button remains disabled with `Marking all as read…` until the promise settles.

- [ ] **Step 6: Run the pending test and verify RED**

Run: `npx vitest run tests/read-controls.test.ts -t "prevents duplicate bulk read"`

Expected: FAIL because no pending guard or bulk click handler exists.

- [ ] **Step 7: Implement guarded asynchronous bulk marking**

Add a private `markAllAsRead()` method that returns immediately when `markingAllRead` is true, sets the view-level flag, awaits the redraw that shows pending state, and only then awaits `controller.markAllRead()`. Attach the header button to `void this.markAllAsRead()`. Completion cleanup and rejection feedback are deliberately added by the next red/green cases.

- [ ] **Step 8: Add a failing successful-completion reconciliation test**

After successful completion with zero controller unread items, assert the bulk control disappears and the empty state appears. Then introduce a new resolvable unread item and trigger the controller redraw; assert its new bulk button is interactive and labelled `Mark all as read`. This exposes a stale view-level pending flag even when the first completion temporarily emptied the inbox.

- [ ] **Step 9: Run the successful-completion test and verify RED**

Run: `npx vitest run tests/read-controls.test.ts -t "reconciles successful bulk read"`

Expected: FAIL because the later unread item's button remains disabled and labelled `Marking all as read…` until successful completion clears the view-level pending flag.

- [ ] **Step 10: Complete minimal successful cleanup**

Clear pending state in `finally` and redraw from controller state. Do not optimistically remove rows.

- [ ] **Step 11: Run the successful-completion test and verify GREEN**

Run: `npx vitest run tests/read-controls.test.ts -t "reconciles successful bulk read"`

Expected: PASS.

- [ ] **Step 12: Add a failing rejection-recovery test**

Reject `markAllRead()`. Assert the bulk control becomes interactive again, resolvable unread rows remain, and the user receives a failure notice.

- [ ] **Step 13: Run the rejection test and verify RED**

Run: `npx vitest run tests/read-controls.test.ts -t "recovers from rejected bulk read"`

Expected: FAIL until rejection feedback and cleanup are implemented.

- [ ] **Step 14: Implement minimal rejection feedback**

Catch the rejection and show one concise notice: `Not every note could be marked read.` Allow `finally` to restore interactivity and redraw from actual controller state.

- [ ] **Step 15: Run all read-control tests and verify GREEN**

Run: `npx vitest run tests/read-controls.test.ts`

Expected: all tests PASS with no unhandled rejection.

- [ ] **Step 16: Commit the inbox slice**

```bash
git add src/ui/inbox-view.ts tests/stubs/obsidian.ts tests/read-controls.test.ts
git commit -m "feat: add inbox mark-all-read control"
```

### Task 3: Documentation and repository verification

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update user-facing documentation**

Update the README banner action list to show the reversible action and mention **Mark all as read** in the Unread Inbox. Leave dirty `docs/DESIGN.md` and `styles.css` untouched.

- [ ] **Step 2: Run the full automated verification set**

Run:

```bash
npm test
npm run build
npm run lint
git diff --check
```

Expected: all tests PASS, TypeScript and production bundle succeed, ESLint reports no errors, and `git diff --check` emits no output.

- [ ] **Step 3: Inspect scope and guardrail status**

Run `git status --short`, `git diff --stat HEAD~2`, and targeted diffs for the read-control files. Confirm unrelated `docs/DESIGN.md`, `src/ui/badges.ts`, `styles.css`, and `tests/badges.test.ts` changes remain untouched and uncommitted. Inspect existing CI/release configuration and report missing production guardrails rather than implying the feature is release-ready. Do not deploy to the live vault or publish a release without separate user authorization.

- [ ] **Step 4: Commit documentation**

```bash
git add README.md
git commit -m "docs: describe reversible read controls"
```

- [ ] **Step 5: Run final verification after the documentation commit**

Run `npm test && npm run build && npm run lint && git status --short`.

Expected: verification succeeds; because this plan is committed before execution, status shows only the pre-existing unrelated badge/UI work, if still present.
