---
paths:
  - "packages/archlang-3d/**"
  - "playground/src/preview3d.ts"
  - "playground/e2e/preview3d.spec.ts"
---

# Working on the 3D package (`@chanmeng666/archlang-3d`)

A downstream reader of a resolved plan (ADRs 0030, 0031); code map: `DEVELOPMENT.md`.
- It reads the core only through the core's public exports (the seam, ADR 0031); it never becomes a
  core dependency, and the core never gains a 3D option, command or drawing. Need a core fact? Add
  an additive export with its own byte-identity proof, never a deep import.
- Exposure (`docs/plans/public-surfaces/3d.md`): the 3D preview may appear on every ArchLang public
  surface, always beside its plan, from a real `.arch` file, with the `PREVIEW_LABEL` line and the
  `PREVIEW_LIMITS` line (the package README carries both: `test/package-meta.test.ts`). Never "3D
  CAD", "BIM", "render", "walkthrough", "photoreal" or "model" as a product claim: "3D preview",
  "drafting-order replay". Never on ArchCanvas surfaces. Side views are "View from north" etc.,
  never "elevation": that word is for the drawing of `archlang3d elevation` alone (drawing-set D14).
- Published at 0.x: a version bump merges, then the next core `v*` tag publishes it if not on npm
  (never a dispatch from `main`: `.claude/commands/release-check.md`).
- `exports` and `bin` name `dist/`; the repository reads `src/`. A new file a built module reads at
  run time goes beside `dist/`'s modules in `tsup.config.ts`'s `onSuccess`; `e2e/pack.e2e.ts` and
  `prove:pack` hold the tarball.
- Nothing that produces output reads a clock or a random source; the replay is a pure function of
  `t` (`stateAt`), and `window.__seek`/`__frameHash` stay. three.js is pinned exactly and inlined,
  never from a CDN; no animation library.
- Pins move only with the reason in the commit and the test comment: laneway's Mesh3D and GLB
  SHA-256 (the GLB's with a fixed generator, `test/pins.ts`, so a version bump never moves it),
  laneway's event table, and the key-frame pixel baseline (`e2e/fixtures/README.md`: text-free
  frames only; `UPDATE_KEYFRAMES` adds an environment, never rewrites a mismatch). A change to the
  default path (closed doors, combined view) must leave them.
- Furniture is T0 (`src/mesh/t0*.ts`): every catalogued family has a generator (`test/t0.test.ts`),
  fitted exactly to the footprint (a symbol that draws its own seats: to the top and seats the core's
  `symbolSeating` gives, never a copied formula), quarter turns only, integer µm. A generator is mirror-symmetric
  unless the core draws the family handed (`T0_HANDED`, `handedAt`); a family handed only by a
  detail (taps, a plug) is built without the detail. Every default (height, mount, material,
  finish) is ledgered. Material slots equal `["body", ...FIXTURE_MATERIALS]` from the core
  (`test/material-vocabulary.test.ts`): a new material lands in the core's table first.
- CI runs `npm run check:3d` (two Linux jobs behind the required `3D package (check:3d)`).
- A new runtime dependency passes the licence gate (`licences.json`, `npm -w packages/archlang-3d run
  notices` for `THIRD_PARTY_NOTICES`); the deny-list wins over the allow-list.
- The playground tab is lazy: the startup chunks carry no 3D code (`playground/e2e/preview3d.spec.ts`).

## Traps

- **Key frames are pinned from CI's printed hashes.** A change that moves frames leaves
  `e2e/fixtures/keyframe-baseline.json` alone, the `3D package suite pass` job prints the new hashes,
  and a follow-up commit on the same PR pins them with the run link (`e2e/fixtures/README.md`). Never
  merge with `3D package (check:3d)` red. A local `UPDATE_KEYFRAMES` re-take drops the Linux entry
  and writes a layout Biome rejects: add the entry back from CI's hashes and `biome format` it.
- **`playwright-core` is imported lazily** (inside the function that launches a browser), because it
  calls `process.exit(1)` on import under Node < 20 and CI's Node 18 leg runs the light tests.
- **A checkout whose `node_modules` predates a new workspace dependency needs `npm ci`**, or every
  junctioned worktree fails to resolve it.
- **`tsx` honours a workspace `tsconfig` `paths` entry that points at a `.d.ts`** and then loads a
  file with no runtime exports; `packages/archlang-3d` resolves the core through the workspace link.
- **A geometry change needs `gen:3d-assets -- --videos`**: CI checks only the MP4's source hash.
  Check a new element's counts against the core's ticks across the corpus, not one fixture.
