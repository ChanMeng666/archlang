# Gotchas

Non-obvious traps that no test catches, or whose symptom points the wrong way. Each: rule · symptom
· fix. Anything a test or a hook already enforces is left to its failure message.

This file holds the traps every executor needs. Path-specific traps live in the rule that loads
for that path (`.claude/rules/`); the coordinator's notes live in `docs/agents/orchestration.md`.
Goldens: `.claude/rules/tests.md` and `docs/testing.md` § 2–3. Traps that hold only on the owner's
Windows machine (junctioned worktrees, the heavy lock, local tools) live outside this public
repository, in `archlang-lab/agents/local-machine.md`.

## Core

- **A model correction is not a redraw (ADR 0023 amendment).** A fix to MODEL geometry (e.g. a door's
  swing on an `arc` host) may move `describe()`, `lint()`, `repair()`, 3D and the symmetry fact's numbers (centre, exactness)
  on exactly the plans it corrects, each listed in its PR; never the symmetry group, axes, element list or any `hand`, and
  every other plan stays byte-identical. A REDRAW still moves nothing but SVG (decision 7). Annotation passes keep the
  frozen tangent footprint of a curved opening (`tangentDoorLeaves`, `annotationFootprint`), so a
  model change there must not reach `label-fit`, `restationThickness` or the opening tags.
- **A correct count can be the wrong charge.** Steps are calibrated to the evaluator, about 7 M a second
  (`src/expr.ts`). The first `polygonsOverlap` charge counted operations exactly and refused 100 round
  rooms after 0.19 s of real work, because a `room circle` is a 48-gon. Scale a charge to the budget's
  unit (`RING_READS_PER_STEP`) and measure an honest plan near the limit, not only a hostile one.
- **A hint must quote the position the plan resolves.** `placeOnRun` snaps to the grid, so a quoted midpoint
  can land elsewhere silently. Quote through `pickAt`, and test by pasting the hint.
- **An oracle on an exact lattice cannot see float noise.** Coordinates built from `k·scale` make `cross3`
  exact, so a rewrite that changes an answer on near-collinear edges passes. Add trig or jittered rings.
- **Door `hinge left/right` is relative to the wall's traversal direction**, not the screen, so it
  flips with the order of a wall's points. Each leaf's sector comes from `doorLeaves` in
  `geometry.ts` (a `double` door's two, built with `doorSwing`'s geometry), shared by
  `door.render()` and every swing measure — keep them on that one helper. `doorSwing` alone
  returns null for a `double`, so a new caller of it skips double doors silently.
- **A Scene node names its element only under `annotate`.** A pass that reads `elementKind` to decide
  the drawing draws one thing for `compile()` and another for `lint()`, which passes `annotate`. Record
  the node range while lowering instead (`ElementNodes`, `src/label-fit.ts`).
- **`E_DRAWING_LIMIT` exists only in `compile()`, and only when no other error is present**
  (`src/pipeline.ts`). `describe()`/`lint()` never report it, and a catalogue fence wrapped as a
  fragment shows only `E_PARSE`. `toScene(resolve(ast).ir)` bypasses the drawing budget; `compile()`
  is the guarded route.
- **`describe()`/`lint()` stop at any resolve error** (`resolvePlan` in `src/analyze.ts` returns no
  IR), so a huge-magnitude test never reaches the analysis grids. Pin a new grid bound with an
  in-range test.
- **Circulation seeds**: the front-door and shaft-landing seeds keep their stamp of the connector's
  width on purpose; changing them changes their seed value. Carve far seeds are not stamped.
- **A diagnostic's `span` may point into an imported module**; `Diagnostic.file` then names it and
  `applyFixes` skips any fix carrying `file`. Any new consumer of `diagnostics[].fixes` must honour
  `file`, or it splices a module's byte offsets into the importer.
- **`place`: never pre-transform a resolver's input.** Every derived rule is stated in plan terms
  (`anchor top-left`, `side left`, `hinge left`, `right-of`), so an instance resolves in its own
  frame and `transformElement` carries the result. A new handed or oriented fact adds its flip in the
  element module's `transform`, under `t.reflected` (the equivariance oracle,
  `test/helpers/d4-oracle.ts`, pins it `NEW` otherwise). Flip what can be re-expressed in plan
  coordinates (a symbol's handedness); drop what cannot (a local `anchor` corner).
- **A lint fix inside a turned or mirrored `place` must pull its value back through the instance
  frame before writing it** (`LintContext.frameOf`, `src/lint.ts`), or the machine-applicable edit
  is correct in plan coordinates and wrong once `arch fix` writes it back into the component body.
- **Room-label classification goes through `src/vocabulary.ts`**; a red
  `test/vocabulary-equivalence.test.ts` means fix the vocabulary, never regenerate the pin.
- **A spec cut is provable only if the same fact remains in the file, after every parallel branch has
  merged.** Two branches cutting the same sentence's copies left none. Grep the file for the fact after each merge.
- **`spec.llm.md` is capped below 30,000 UTF-16 units** (`test/llm-spec-drift.test.ts`) with little
  headroom, so new spec text must be paid for by cuts elsewhere in the file. Two PRs that each fit can
  overflow together after merging: re-measure after every merge and pay with a provable-duplicate cut.
- **Geometry computed inside `bounds()` or `measures()` runs once per pass**: the range check (also in `describe`/`lint`), the budget, the scene and the sheet, so 4-5 times per compile. Memoise it per resolved element (a `WeakMap` keyed by the element, as `soilBands` in `src/elements/wall-soil-band.ts`) and charge the step meter on the computation, never on a cache hit.

## PRs & CI

- **`check:quick` picks tests by what they import, so it misses whole families a change can break**:
  tests that read `examples/` or `docs/` by directory (furniture, node and element counts in
  `describe-depends`, `impact`, the 3D `orientation`/`adapter-corpus`/`glb` tests), the e2e suites
  (the playground size gate, key frames, `check:3d`) and `release-compat` (a public export changing
  kind, e.g. a `function` becoming a `const` alias). A PR that edits shipped examples or a public
  export was red on its first CI run every time; list those tests in the PR body and check them
  first (`node scripts/compat-check.mjs` runs release-compat's logic outside vitest). A `check:quick`
  pass is never merge evidence.
- **Select hashing tests by transitive import closure, not by a grep of `*.test.ts`.**
  `test/block-stair-byte-identity.test.ts` hashes through `test/helpers/block-stair-law.ts`, so a word
  search misses it, and only that law hashes the accessibility profile. `packages/archlang-3d` and
  `packages/mcp-worker` hold hashing tests too.
- **A drawing change's digests also live in plans written inside test files** (`test/tables/*.ts`, the
  `frames` rows of `openings-between` and `wall-between-around`): a sweep of `.arch` files and docs
  fences misses them. Sweep every digest table's inline plans too, and prove each moved row by
  swap-back like any other.
- **A change to the step meter moves every law that digests steps**: K1,
  `test/rectilinear-rooms-byte-identity.test.ts`, `test/block-stair-byte-identity.test.ts`. Re-take each by
  its own route, and show that putting the old count back reproduces the pinned digest.
- **`validate`'s `next` and lint output feed the K1 keep digests**: a change to `next` or a new rule
  moves K1 rows. After merging `main`, re-run `npx tsx test/keep-weak-law-gen.ts`; never hand-merge
  the table. `keep-byte-identity` times out under a parallel local run (CI runs it alone).
- **A DXF byte change moves digest pins that `check:quick` alone does not run**: `test/arc-openings.test.ts`,
  `test/room-arc-edges.test.ts` and `test/wall-status-drawing.test.ts` hash `toDxf()`. Run
  `npm run check:quick -- --digests` for any `src/export/dxf.ts` change, and prove each moved pin by undoing the
  change on the new DXF and getting the old digest back, in a test: `test/helpers/dxf-projection.ts` (`undoDxf`)
  and `test/dxf-pin-projection.test.ts` are the pattern.
- **A reader that opens our DXF is not evidence that AutoCAD does.** ezdxf and LibreCAD read an R12-style body
  under an `AC1015` header that the ODA converter, AutoCAD and Autodesk Viewer refused outright, and AutoCAD and
  ODA silently drop a pattern HATCH with no definition lines. Back a claim about CAD with `npm run check:dxf` and
  its local AutoCAD-family readers (`ARCHLANG_ODA`, `ARCHLANG_ACCORECONSOLE`, `docs/testing.md`); an ezdxf
  `recover` and re-save of a broken file is no stand-in for the writer.
- **Autodesk Viewer leaves out a too-dense pattern HATCH without a word** (about 100,000 short lines in one
  hatch); the rest of the page draws. `MAX_HATCH_SEGMENTS` (`src/export/dxf-patterns.ts`) is half that, and
  the measurement is beside it. Viewer keeps each upload's translation, so re-upload a fixed file under a
  new name to re-test.
- **With no `paper`, the hatch module grows with the drawing**, so a bigger room draws about the same number of
  hatch lines: a fixture meant to be dense needs a fixed-scale sheet (`paper A0 landscape`, `scale 1:100`).
- **Export-only data in a module the compiler loads at startup grows the playground's startup chunk.** The
  playground loads DXF export lazily, so DXF-only tables and helpers live under `src/export/`.
- **`release-compat` reads a WIDER parameter type on a public function as "narrowed input".** Keep the public
  signature and give the new caller an internal helper that `src/index.ts` does not export.
- **For about a minute after a release publishes, every PR's `test/release-compat.test.ts` is red**: it
  resolves the registry's `latest`, which npm lists before that tarball can be fetched. Re-run the failed
  job; never touch the test.
- **A test's oracle can encode the bug the PR fixes.** When an oracle goes red on a fix (an interner that
  rightly fuses two points its string-keyed predecessor kept apart), ask whether it guards the old
  behaviour, and replace it with a brute-force reference; do not re-pin.
- **The PR-scale fuzz passes while the nightly's `FC_SCALE=10` fails.** A seeded property replays the same
  first runs, so a counterexample far into the run only appears in `fuzz-deep`. Download its
  `fuzz-deep-report.json`, reproduce with a `tsx` probe, then card the real defect; never widen the seed.
- **A new e2e can be flaky by a race, not by the machine** (a debounced render whose stale result
  overwrote a later edit). Pin the race deterministically (wait past the debounce window, then assert the
  state held), never a retry.
- **A 3D replay change can be right in the final frame and the posters and wrong mid-rise.** The replay
  raises each wall on its own, so a face two walls share can be missing while one is up and the other is
  not. Compare frames taken during the rise, not only the last one.
- **A new test file with no `test/.durations.json` row can displace a real corpus pin** in `check:quick`: it is
  priced at `UNKNOWN_SECS` (3 s). After the PR's first CI run, seed only your new files' rows from that run's
  `test-durations-*` artifacts: a map of just those files into `node scripts/gen-test-durations.mjs -o test/.durations.json <map>`
  (it keeps every other row, then exits 1 naming any budget pick that no longer fits). Never type a number.
- **Node 18, Node 20 and Windows do not run on an ordinary PR** (a `train/*` PR runs them in full), so a
  green ordinary PR proves only Node 22 on Linux; a break on the others shows in the train's run or in
  `main`'s push run, which you read after every merge. Suspect them for a `node:` API newer than Node 18
  (a Node 20+ global such as `globalThis.crypto`), a dependency that drops an old Node, deflate output
  (the `hillside-villa` budget), and line endings or path handling. Run a changed generator under Node 18
  before merging a tooling PR, and never hand tsx a tsconfig with `extends` there: its loader calls
  `toReversed` (Node 20+); keep such a config self-contained.
- **An E2E or 3D job can die in its "system deps" install step with no test run**: the apt download
  crawls until the job timeout and the step reads `cancelled`. It is the mirror, not the change:
  `gh run rerun <id> --failed`. A wrong cached deb is reset with `gh cache delete` (`commands.md` § CI).
- **Two guards `check:quick` may not select, so only CI shows them.** A new `packages/*/test` file that
  calls `createHash("sha256")` needs its row in `test/no-duplicate-helpers.test.ts`'s allow-list. A
  redrawn glyph that appears in `examples/furnished-flat.arch` needs the ArchLang panel of
  `docs-site/public/community/furnished-flat-mep.svg` refreshed with `composePanel`
  (`tools/compose-mep-example.mjs`; `test/site-markdown.test.ts`): that picture is test-owned, never
  restored to `main`'s bytes.
- **CodeQL `js/incomplete-sanitization` (high, a required check) fires on an escaper written with
  `String.replace` whose class omits `\`** (Markdown table cells, `::warning` text, regex builders):
  write escapers as a character map (`Array.from(s, c => TABLE[c] ?? c).join("")`), never a replace chain.
- **A PR gets no CI when its base is not `main`** (a stacked PR runs once GitHub retargets it and a push
  follows) **or when it conflicts with `main`** (GitHub cannot build the merge ref): resolve first.
- **A fork PR's workflows wait at `action_required`** until a maintainer approves each run (read the diff first:
  `gh api -X POST repos/<owner>/<repo>/actions/runs/<id>/approve`), again after every push. `npm run train` refuses
  a fork, so it merges directly once up to date and green. An owner's `CHANGES_REQUESTED` review
  blocks the merge until dismissed (`.../pulls/<n>/reviews/<id>/dismissals`) once its points are met. With
  "allow edits from maintainers" on, rework is pushed to the contributor's branch (`sync:main` without
  `--push`, then push `HEAD:<branch>` to the fork's URL), which keeps their commits.
- **`gh pr update-branch` stales the generated artifacts**: GitHub's textual merge of one carrying a
  whole-file number (`public-surface.md`'s totals, `src/context-size.ts`) is not the generator's output; the
  per-row indexes (`module-map.md`, `test/INDEX.md`, `backlog-index.md`) usually are, not always (adjacent rows
  conflict; an import resolves by whether its target exists). Sync with `npm run sync:main -- --push`
  (`commands.md` § Merging a PR). Likewise a branch and `main` making the identical edit to a generated
  count line merge cleanly and leave the count wrong: a sync must regenerate.
- **Two PRs that both move digest tables can each be green and red together**: after the first
  merges, the second is BEHIND (protection is strict): board a train or `sync:main`, re-take on the
  merged tree, then pin it.
- **Parallel PRs conflict on the records** (`CHANGELOG.md` `[Unreleased]`, a programme's
  `handoff.md` and `cards.md`) after nearly every merge. Resolve by keeping both entries; counts in
  those records are recounted only at a stage end, never per PR. Two rule PRs also conflict on
  `src/lint/rules/index.ts`, the catalogue family file and `src/lint/ruleset.ts`: keep main's entry first,
  then the PR's; re-take K1 and `gen:*` by their generators; re-insert catalogue and ruleset entries as
  whole blocks (a hunk-level merge split entries and broke the build).
- **A branch cut before a release merges its `[Unreleased]` entry into the released section, with no
  conflict.** After merging `main`, `git diff origin/main -- CHANGELOG.md` must show only added lines under
  `[Unreleased]`; if not, take main's file and re-insert the branch's lines (CI's `changelog` job checks it).
- **A clean auto-merge of a moved function another branch modified is not evidence.** Taking one
  side can silently revert the other's fix with a green suite. Diff the moved body against the newer
  version and run both branches' fixtures together. The same holds for a CALLER: a PR's new rule
  called `doorSwing()` while a parallel PR made it return null for `door … double`; the merge was
  clean and the rule went silent on double doors. When law 3 asks for a read of a merged head, grep
  every caller of a function the other branch changed.
- **A train head equal to a member's head** lets the member's ordinary PR run paint `Node 18` / `Node 20` /
  `Windows` green-by-skip on the train PR. The train head is always a fresh merge commit; landing judges
  the train's own run.
- **Never name an ordinary same-repo branch `train/…`.** That prefix runs the full matrix and cannot board a train.
- **Run every pre-tag proof on the release branch head before merging the version-bump PR**, so that after
  the merge only pull, tag and push remain (a merged bump deploys a site that names a core npm lacks until
  the tag publishes it). An unattended critical path holds no command that can raise a permission prompt.
- **`vitest -u` (the owner's update command) on `test/fixture-byte-identity.test.ts`** is scoped
  `-u -t "re-blessed when redrawn"`; confirm group 1 is untouched in the diff.
- **`compile()`'s memo lives in `src/compile-memo.ts`**: an old branch that edits the memo in
  `src/index.ts` moves its edit there on a rebase, and diffs the moved body.

## Tooling & process

- **The local-gate hook reads the command line, not what a script or a run-time string does**; its header
  lists what it cannot see. A blocked call is never routed through a wrapper.
- **`check:drift` diffs against the index**: freshly regenerated output, an uncommitted edit to a file with a
  generated block (`llms.txt`, the MCP and VS Code READMEs) or to the root `README.md` (written whole from
  `scripts/templates/README.md`), a new docs page (`_headers`) or an
  uncommitted release bump all read as drift. `git add` or commit, then run it. The local `check:quick`
  regenerates in place and leaves the artifacts (`examples/*.svg` after a rendering change) modified: read
  the diff, then commit them or `git checkout --` them.
- **Playwright's `--project` is variadic:** `--project chromium a.spec.ts` reads the spec as a project name and runs 0
  tests. Put spec paths first or write `--project=chromium`. **`--shard` splits by test count in file order**, not
  by time: balance with explicit spec lists by measured seconds.
- **A root `.ignore` hides `CHANGELOG`, generated files and goldens from ripgrep** (and the Grep tool);
  name the path to search them.
- **A new `.gitleaksignore` fingerprint on a live file needs a rule in `test/opaque-literal-guard.test.ts`.**
  A line that is only a digest row `["<access* plan>", "<64 hex>"],` in a top-level `test/*.ts` file needs
  none: `.gitleaks.toml`'s one AND-scoped exception allows it. A trailing comment voids that form, so put a
  re-pin note for such a row on the line above. Any other finding: allowlist the exact fingerprint
  per `.gitleaksignore`'s header, never a glob, and land by a merge commit (a squash or rebase re-creates the
  line in a new commit and the nightly full-history scan flags it again).
- **The nightly gitleaks job scans every ref, PR branches included, with `main`'s `.gitleaks.toml` and
  `.gitleaksignore`.** A finding the exception does not cover on a PR branch reddens nightly until its
  fingerprint is on `main`: before the final push run gitleaks on the branch and put every new fingerprint in
  the same PR.
- **In the Bash tool on Windows, `/tmp` is not the `/tmp` Node resolves**: pass scratch paths through an
  environment variable or use the session scratchpad.
- **(Typecheck) A file's compiler options come from the program compiling it.** A root test that
  imports a workspace module pulls it into the root program (`noUncheckedIndexedAccess` on), and
  `exclude` cannot keep it out. Symptom: `TS2345 … | undefined` on workspace source that
  `tsc -p <workspace>` calls clean. Fix it in the shared module, never by relaxing the root option;
  `tsc -p tsconfig.dev.json --listFiles` shows what the program pulls in.
- **A literal NUL byte in a source file makes git and ripgrep treat it as binary** (the diff shows
  `Bin`, search skips the file). Write `\u0000`.
- **(Eval) Reasoning models spend thinking tokens out of `max_completion_tokens`.** An implausibly low
  score means suspect the token cap (`eval/run.ts` uses 16384) before the language.
