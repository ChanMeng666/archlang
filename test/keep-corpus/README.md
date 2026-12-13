# Keep corpus

Plans for the `keep` statement (declared invariants that `compile()` checks and never solves; ADR 0033).
Each `.arch` file is a plan that exercises one shape of `keep`: an accepted keep, a refused one, a
violated one, a nested one, a keep over a derived clear width, and the two-storey `widen-before` and
`widen-after` pair. Nothing here is generated.

## Source and compiler version

The plans were added with the `keep` statement and its later cards; `git log --diff-filter=A -- test/keep-corpus/<file>`
names the commit that added each one. The files carry no version stamp. To find the first release
that contained a file, take that commit's hash `<sha>` and run `git tag --contains <sha> --sort=v:refname | head -1`.

## Regenerate

Nothing is generated: edit or add a `.arch` file by hand. What pins the folder:

- `test/keep-digests.test.ts` holds one hand-recorded SHA-256 per plan (K3) over its keep rows, and fails
  when the set of plans differs from the folder's, so a new plan needs a row there. There is no generator;
  a moved row is re-measured by hand with its reason written in that file's header.
- `test/keep-byte-identity.test.ts` (K2) compiles each plan with its keeps blanked and as written.
- The weak-law baseline (`test/keep-byte-identity-baseline.ts`) does not cover this folder: its roots,
  `KEEP_WEAK_LAW_ROOTS` in `test/helpers/keep-weak-law.ts`, are `examples`, `eval/goldens`,
  `test/defect-corpus`, `test/taste-corpus` and two folders of `test/plans`.

A moved row is a finding to explain (`docs/testing.md` § 2–3), never a re-pin.

## Who reads it

- `test/helpers/keep-harness.ts` (`keepCorpus()`, `KEEP_CORPUS_DIR`) lists the folder; `test/keep.test.ts`,
  `test/keep-byte-identity.test.ts`, `test/keep-digests.test.ts` and `test/keep-impact-depends.test.ts` use it.
- `test/plan-json-dropped.test.ts` reads `offset-fixed.arch` directly.
