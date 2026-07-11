# Read Controls Design

## Goal

Make read-state controls discoverable and reversible without changing the plugin's existing read-state model. Users can continue choosing instant, dwell, or manual mark-as-read behavior, can reverse the current note's state from its banner, and can clear the inbox in one action.

## Interaction design

### Current-note banner

The existing banner action becomes a state-aware toggle:

- For an unread note, it is labelled **Mark read** and calls `markRead(path)`.
- For a read note whose sticky banner remains visible, it is labelled **Mark unread** and calls `markUnread(path)`.
- The button remains enabled in both states. Controller change notifications trigger banner reconciliation, so its label and action update after either operation. The UI is controller-derived rather than optimistic: if an operation cannot change state, the button retains the state reported by the controller.

The sticky banner behavior remains unchanged: a banner that appeared for an unread change stays available while that file remains open, including after automatic or manual marking as read. This makes the reverse action available without adding another permanent button.

### Unread Inbox

When the inbox contains one or more unread notes, a header row inside `InboxView.contentEl` displays a **Mark all as read** button. The button calls the controller's existing `markAllRead()` operation. While that promise is pending, the button is disabled and labelled **Marking all as read…**, preventing concurrent invocations from rapid clicks.

The pending flag lives on the view rather than a particular rendered button, so controller-triggered redraws cannot create a second active button before the original promise settles. After completion, the inbox redraws from actual controller state. If every item was marked successfully, the normal empty-state message replaces the list and control. Remaining resolvable unread items and the bulk control stay visible. If the operation rejects, the pending state is cleared, the inbox redraws from controller state, and an Obsidian notice reports that not every note could be marked read.

When there are no unread notes, the inbox shows only its existing empty state. No redundant disabled bulk-action button is shown.

### Existing controls

The existing automatic read setting remains the source of truth:

- **After viewing a few seconds**
- **As soon as opened**
- **Only manually**

The existing Command Palette and file-menu read/unread actions remain unchanged.

## Architecture and data flow

No persistence or sync schema changes are required. Both UI surfaces call existing `UnreadController` methods:

1. A button invokes `markRead`, `markUnread`, or `markAllRead`.
2. The controller updates per-device read state and recomputes the unread set.
3. The controller emits its existing change notification.
4. The banner reconciles or the inbox redraws from controller state.

The inbox owns only its temporary bulk-action pending state and user feedback. Existing controller behavior remains responsible for read hashing, snapshots, state persistence, and per-file error tolerance.

## Verification

Behavior-first tests will cover:

- An unread banner renders **Mark read**, invokes `markRead`, and reconciles to **Mark unread** after the controller reports the note read.
- A read sticky banner renders **Mark unread**, invokes `markUnread`, and reconciles to **Mark read** after the controller reports the note unread.
- A non-empty inbox renders **Mark all as read**, invokes `markAllRead` once, and disables the control while pending.
- An empty inbox omits the bulk action.
- The bulk control disappears only when the resulting unread set is empty; remaining unread items keep it visible.
- A rejected bulk operation restores the interactive state and reports failure.
- Existing instant, dwell, manual, Command Palette, and file-menu behaviors remain intact.

After targeted tests pass, run the full test suite, typecheck/production build, and lint. Deployment to the live vault is a separate explicit step because this checkout currently contains unrelated uncommitted badge work and may correspond to a pending Community-store review.
