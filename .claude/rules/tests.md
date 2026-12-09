---
paths:
  - "test/**"
  - "vitest.config.ts"
  - "**/*.test.ts"
  - "**/e2e/**"
---

# Tests, goldens and guards
- Read a red golden's diff before updating it, and only for a change you can justify byte by byte;
  the update commands are the owner's (`docs/testing.md` § 3). Never re-bless a lockstep pin,
  hand-derived number or hardcoded digest.
- A test outside `vitest.config.ts`'s include globs never runs (`check:test-wiring`).
- Guards parse the table or anchor on content, never retype a list. A missing optional dep skips
  visibly locally and fails under `CI`.
- Tag an e2e case `@prod` only if it purely navigates, reads and asserts. More: `docs/testing.md`.

## Traps

- **A guard that skips when a dependency is absent can be dead with the dependency present.** A test resolving
  `pdfkit/package.json` hit `ERR_PACKAGE_PATH_NOT_EXPORTED`, took the "absent" branch everywhere, and passed locally while
  never reading the file. Run such a test with `CI=true` before trusting it.
- **A test file must not read what another test file wrote.** CI shards by recorded duration (`test/sequencer.ts`);
  a table refresh or a new recorded file can move others to another runner. Symptom: a red shard on a
  PR that touched neither file. Write to a `mkdtemp` directory.
- CodeQL `js/polynomial-redos` fires on regexes in `test/` too, and the `analyze` job gates: slice
  a block with `indexOf` rather than a lazy `[\s\S]*?` match over compiler output.
- **Under heavy machine load the visual and sheet tests can time out.** Suspect the load before the
  code; never raise the global `testTimeout`.
- **`npx tsx test/keep-weak-law-gen.ts` needs a reason argument** and prints only a usage line without one, so a
  conflict in `test/keep-byte-identity-baseline.ts` stays unresolved if you do not read its output.
