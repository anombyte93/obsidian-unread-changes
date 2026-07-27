# Send to Astra payload

## Gate commands

```text
npm install --prefer-offline
npx vitest run tests/astra-message.test.ts
```

## Final result

PASS — 23 tests passed in `tests/astra-message.test.ts`.

## Red-first proof

Deliberately placed the comment block before the metadata and ran:

```text
npx vitest run tests/astra-message.test.ts
```

Output:

```text
 RUN  v3.2.7 /home/anombyte/Hermes/current-projects/codex-orb-of-sending-astra-payload-worktree

❯ tests/astra-message.test.ts (23 tests | 4 failed)
   × buildAstraMessage > builds the full message with every field present
   × buildAstraMessage > omits changed when author and summary are both absent
   × buildAstraMessage > preserves newlines in the comment
   × buildAstraMessage > keeps the comment as the final block
   ✓ 19 remaining tests

 Test Files  1 failed (1)
      Tests  4 failed | 19 passed (23)
```

The dedicated final-block failure was:

```text
expected 'note: Inbox/Idea.md\nchanged: by codex-foo\nselected: "context"'
to be 'Act on this exact instruction.'
```

Restored the comment as the final block and reran the same command.

Output:

```text
 RUN  v3.2.7 /home/anombyte/Hermes/current-projects/codex-orb-of-sending-astra-payload-worktree

✓ tests/astra-message.test.ts (23 tests)
Test Files  1 passed (1)
Tests  23 passed (23)
```
