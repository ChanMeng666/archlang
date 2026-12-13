# Keep corpus

Plans for the `keep` statement (declared invariants that `compile()` checks and never solves; ADR 0033).
Each `.arch` file is a hand-written plan that exercises one shape of `keep`: an accepted keep, a refused
one, a violated one, a nested one, a keep over a derived clear width, a two-storey drill. Nothing here is
generated.

## Source and compiler version

Every plan was written for this folder, from the language spec and measurement with the CLI; no source
from outside the repository is copied in. The files carry no version stamp. To find which release first
compiled a file, run `git log --diff-filter=A --format=%h -- test/keep-corpus/<file>`, then
`git tag --contains <sha>` and take the earliest tag. A file's digest rows are pinned against the tree
at HEAD, not against the version that added it.

## Regenerate

There is nothing to regenerate in the plans; edit or add a `.arch` file by hand and run the readers below.
The pinned numbers are different:

- `test/keep-digests.test.ts` pins one SHA-256 per plan over its keep rows (K3).
- `test/keep-byte-identity-baseline.ts` pins the weak law's digests over every plan corpus, this one
  included. It is produced by `npx tsx test/keep-weak-law-gen.ts` and never hand-edited.

A moved row is a finding to explain (`docs/testing.md` § 2–3), never a re-pin.

## Who reads it

- `test/helpers/keep-harness.ts` (`keepCorpus()`, `KEEP_CORPUS_DIR`) lists the folder for the suites below.
- `test/keep-byte-identity.test.ts` (K2: an accepted keep draws nothing and moves nothing),
  `test/keep-digests.test.ts` (K3), `test/keep.test.ts` and `test/keep-impact-depends.test.ts` use that
  helper.
- `test/plan-json-dropped.test.ts` reads `offset-fixed.arch` directly.

Every `.arch` file in the folder is read by the helper, so a new plan needs a row in `keep-digests`.
