# Heavy-test fixtures

`stage-entry.ts`, `frame-budget-entry.ts` and `site-depth-entry.ts` — bare host-page scripts (`mountReplay` on a
canvas) for `../stage.e2e.ts`, `../frame-budget.e2e.ts` and `../site-depth.e2e.ts`, bundled with three.js by `bundleViewer`.

`keyframe-baseline.json` — the replay's key-frame pixel baseline (`../keyframes.e2e.ts`; Q21,
plan §6.7). SHA-256 of the composed frame's RGBA pixels (`window.__frameHash()`) for the
text-free key frames (those where `stateAt(events, t).svg === 0`, so the core's drawing, the only
layer with text and the only one that depends on installed fonts, is invisible) of
`laneway-house` and `two-storey` (combined view), and of `courtyard-house` at the frames `ONLY`
names in `../keyframes.e2e.ts`, at 480 × 270, rendered by the locked
`playwright-core`'s Chromium on SwiftShader. `taken` lists every environment (platform, CPU
architecture, Chromium build) in which these exact hashes were rendered.

How it was taken: `UPDATE_KEYFRAMES=1 npx vitest run --config vitest.e2e.config.ts
e2e/keyframes.e2e.ts` in `packages/archlang-3d`, which writes the file with the environment it ran
in. Never rewrite it to turn a red run green: a changed hash needs the reason (a Mesh3D, viewer or
Chromium change) in the commit that re-pins it.

Re-pinning:

- Name every moved frame with its old and new hash prefix in the commit, say why each moved, and
  that every other hash held. A change that moves the source of a plan in the set moves only the
  frames in which that part shows.
- Hashes pinned from what CI's `3D package suite pass` printed for the PR's head (the run named in
  the commit) were rendered on Linux only, so `taken` keeps the Linux entry only; a local
  `UPDATE_KEYFRAMES` run that reproduces them adds that environment back.
- Frames with text (the core's drawing) are never compared across machines.
- Trap: a local `UPDATE_KEYFRAMES` run whose hashes differ from the pinned ones writes a new
  baseline for **this environment alone**, dropping CI's Linux entry, and CI then fails at
  `../keyframes.e2e.ts:118` ("no baseline was taken on …"). Compare with CI's printed hashes and
  put the Linux entry back (`.claude/rules/archlang-3d.md`).

The per-re-pin record this file carried is `archlang-lab/plans/archlang-3d/keyframe-repin-log.md`.
