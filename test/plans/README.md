# Test plans

Plans that tests and scripts read as input but that are not a corpus with its own harness. They are
evidence, not examples: the language examples live in `examples/`.

| Folder | What it holds |
|---|---|
| `plan-soundness/repro/` | Minimal reproductions behind the plan-soundness evidence (its own `README.md` lists them) |
| `plan-soundness/audits/first-contact-plans/` | The six plans (`1-apartment` … `6-clinic`) an agent wrote cold from the spec, and the run folders next to them that re-measured the same briefs |
| `archlang-3d/spike/stress/` | Wall-junction stress plans (T, cross, acute angles, slivers, mixed heights) for the 3D package |

## Source and compiler version

The first-contact plans were authored by a model from `spec.llm.md` and a one-paragraph brief, then audited
by hand; they are kept as written, with their defects, because the defect corpus and the main-entrance
tests read them. The repro plans are reductions of those audits. The stress plans were written for the 3D
spike. The files carry no version stamp. To find which release first compiled a file, run
`git log --diff-filter=A --format=%h -- <path>`, then `git tag --contains <sha>` and take the earliest tag.

## Regenerate

None of it is generated. Do not edit a plan to green a test: a first-contact or repro plan is a
frozen input, and the byte-identity baselines (`test/keep-byte-identity-baseline.ts`,
`test/while-byte-identity-baseline.ts`) pin their output. To add a case, put the plan under the folder
that matches its source and update the reader that names it.

## Who reads it

- `test/main-entrance.test.ts`, `test/impact.test.ts`, `test/lint-corridor-drawn-inside.test.ts` and many
  lint, label and import tests read named first-contact or repro plans.
- `test/helpers/keep-weak-law.ts` walks `plan-soundness/repro` and `plan-soundness/audits/first-contact-plans`
  for the weak keep law; `test/rooms-tiling-probe.test.ts` walks `plan-soundness/repro`.
- `packages/archlang-3d/e2e/glb.e2e.ts` reads `archlang-3d/spike/stress/`.

To list every reader, run `rg -l "test/plans" test scripts packages`.
