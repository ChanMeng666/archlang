# Test plans

Plans that tests and scripts read as input but that are not a corpus with its own harness. They are
evidence, not examples: the language examples live in `examples/`.

| Folder | What it holds |
|---|---|
| `haus/` | Surveyed ground floor and doors from #2060, #2608 and #2613, with centreline and window controls |
| `plan-soundness/repro/` | Minimal reproductions behind the plan-soundness evidence (its own `README.md` lists them) |
| `plan-soundness/audits/first-contact-plans/` | The six plans (`1-apartment` … `6-clinic`) an agent wrote from the spec, and the run folders next to them that re-measured the same briefs |
| `archlang-3d/spike/stress/` | Wall-junction stress plans (T, cross, acute angles, slivers, mixed heights) for the 3D package |

## Source and compiler version

The first-contact plans were authored by a model from `spec.llm.md` and a one-paragraph brief, then audited
by hand; they are kept as written, with their defects. The repro plans are reductions of those audits. The
stress plans were written for the 3D spike. The defect corpus cites some of these plans in the `origin`
header of its cases; no test reads them for that. The files carry no version stamp. To find the first
release that contained a file, take the hash `<sha>` from `git log --diff-filter=A -- <path>` and run
`git tag --contains <sha> --sort=v:refname | head -1`.

## Regenerate

None of it is generated. Do not edit a plan to green a test: a first-contact or repro plan is a frozen
input. What pins them: `test/keep-byte-identity-baseline.ts` holds digests of `plan-soundness/repro`
and `plan-soundness/audits/first-contact-plans` (the weak keep law), and `test/rooms-tiling-probe.test.ts`
pins the `repro` row of its table. Nothing pins the stress plans beyond the e2e below. To add a case, put the
plan under the folder that matches its source and update the reader that names it.

## Who reads it

Verified readers (a line of code names `test/plans`): `test/main-entrance.test.ts`, `test/impact.test.ts`,
`test/impact-contacts.test.ts`, `test/lint-corridor-drawn-inside.test.ts`, `test/label-fit.test.ts`,
`test/garage.test.ts` and `test/helpers/keep-weak-law.ts` read plans or walk folders;
`packages/archlang-3d/e2e/glb.e2e.ts` reads `archlang-3d/spike/stress/`.

`test/helpers/haus-plans.ts` reads `haus/` for `test/rooms-by-face.test.ts`,
`test/room-from-walls-survey.test.ts`, `test/haus-openings.test.ts`,
`packages/archlang-3d/test/haus-survey.test.ts` and `packages/archlang-3d/test/room-from-walls.test.ts`.

To find plan paths and the tests that import the Haus helper, run
`rg -l 'test/plans|\.\./plans/haus|helpers/haus-plans' -g '*.ts' test scripts packages`.
