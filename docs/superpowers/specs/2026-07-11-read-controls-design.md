# Read Controls Design

## Goal

Make read-state controls discoverable and reversible without changing the plugin's existing read-state model. Users can continue choosing instant, dwell, or manual mark-as-read behavior, can reverse the current note's state from its banner, and can clear the inbox in one action.

## Interaction design

### Current-note banner

The existing banner action becomes a state-aware toggle:

- For an unread note, it is labelled **Mark read** and calls `markRead(path)`.
- For a read note whose sticky banner remains visible, it is labelled **Mark unread** and calls `markUnread(path)`.
- The button remains enabled in both states. Controller change notifications trigger banner reconciliation, so its label and action update after either operation.

The sticky banner behavior remains unchanged: a banner that appeared for an unread change stays available while that file remains open, including after automatic or manual marking as read. This makes the reverse action available without adding another permanent button.

### Unread Inbox

When the inbox contains one or more unread notes, its header displays a **Mark all as read** button. The button calls the controller's existing `markAllRead()` operation. The resulting controller notification redraws the inbox; once complete, the normal empty-state message replaces the list and control.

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

The inbox should handle the asynchronous bulk action without showing success before it completes. Existing controller behavior remains responsible for read hashing, snapshots, state persistence, and error tolerance.

## Verification

Behavior-first tests will cover:

- An unread banner renders **Mark read** and invokes `markRead`.
- A read sticky banner renders **Mark unread** and invokes `markUnread`.
- A non-empty inbox renders **Mark all as read** and invokes `markAllRead`.
- An empty inbox omits the bulk action.
- Existing instant, dwell, manual, Command Palette, and file-menu behaviors remain intact.

After targeted tests pass, run the full test suite, typecheck/production build, and lint. Deployment to the live vault is a separate explicit step because this checkout currently contains unrelated uncommitted badge work and may correspond to a pending Community-store review.
