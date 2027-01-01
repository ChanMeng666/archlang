---
paths:
  - "test/**"
  - "vitest.config.ts"
  - "**/*.test.ts"
  - "**/e2e/**"
---

# Tests, goldens and guards
- Read a red golden's diff before updating it, and only for a change you can justify byte by byte;
  the update commands run only on a decision under the owner's RM-D400 (`docs/testing.md` § 2). Never re-bless a lockstep pin,
  hand-derived number or hardcoded digest.
- A test outside `vitest.config.ts`'s include globs never runs (`check:test-wiring`).
- Guards parse the table or anchor on content, never retype a list. A missing optional dep skips
  visibly locally and fails under `CI`.
- Tag an e2e case `@prod` only if it purely navigates, reads and asserts. More: `docs/testing.md`.

## Traps

- **A guard that skips when a dependency is absent can be dead with the dependency present** (a
  package that does not export `package.json` resolves as absent). Run such a test with `CI=true`
  before trusting it.
- **A test file must not read what another test file wrote**, because CI shards by recorded duration
  (`test/sequencer.ts`) and a new recorded file can move others to another runner (symptom: a red
  shard on a PR that touched neither file). Write to a `mkdtemp` directory.
- CodeQL `js/polynomial-redos` fires on regexes in `test/` too, and the `analyze` job gates: slice
  a block with `indexOf` rather than a lazy `[\s\S]*?` match over compiler output.
- **Vitest 3 times out synchronous tests** (5 s default, checked after the body returns). Blocking a
  worker with a pending reply for 60 s can also cause `Timeout calling "onTaskUpdate"`. A test that can
  pass 2 s on Windows gets a literal per-test timeout (≤ 120 s; more needs a `SLOW_ALLOWED` row in
  `test/no-clock-assertions.test.ts`, owner's call). Use `await yieldToEventLoop()` between inputs.
  A test that can run 60 s synchronously starts with `await settleWorkerRpc()` (`test/helpers/event-loop.ts`).
  Its fixed wait can miss a slow reply. Immediately before an indivisible call that long, use the
  test context's `await annotate(message)` to flush and await task updates (`test/sheet-annotations.test.ts`).
  Ordinary PRs skip the Windows and Node 18/20 shards. These failures can first surface on a
  same-repository `train/`, `release/` or `integration/` code PR or on a code push to `main` (RM-D308).
- **Under heavy machine load the visual and sheet tests can time out.** Suspect the load before the
  code; never raise the global `testTimeout` (only `test:coverage` sets its own, RM-D308).
- **`npx tsx test/keep-weak-law-gen.ts` needs a reason argument** and prints only a usage line without one, so a
  conflict in `test/keep-byte-identity-baseline.ts` stays unresolved if you do not read its output.
