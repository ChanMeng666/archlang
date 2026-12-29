# Elevations and sections from generated houses

Tested at `f405442b7e857c0c6115d27964a78286b5cf5f1a` with Node 24.22.3. All inputs are synthetic. From the repository root run

```sh
npm ci
npm run build
npm -w packages/archlang-3d run build
node report/cases.mjs
```

The small cases use the public `drawView` API. For the original SVG, run the CLI commands below. All distances are model millimetres unless specified. P1 denotes materially wrong geometry or visibility, P2 a local drawing or measurement error and P3 a drafting artefact. The duplicate check uses [cards.md](docs/plans/product-roadmap/cards.md) at the tested revision. Source paths below start at `packages/archlang-3d/src/`.

First batch of reduced cases including controls — 3 sheets, 1 affected. One distinct confirmed finding. No unresolved cases in this batch.

### P3 · J1 · A full-width cut line inside the wall and roof

[Minimal plan](report/joint.arch) · `node packages/archlang-3d/dist/cli.js section report/joint.arch -o -`

**Observed.** The 1:50 sheet has ground y = 117.875. The heavy `cut` path contains both `M61.213 58.875H205.213` and `M55.213 58.875H211.213`. Both cross the entire wall at z = 2950. The two lengths are 7200 and 7800. This is one visible false joint. Moving the plane from 5100 to 5099 or changing only the pitch from 30° to 45° leaves two 300 mm segments.

**Expected.** Looking south at y = 5000 + 100 cuts the wall at its far face. The outside wall width is 7000 + 2 × 100 = 7200. At the outer face the roof underside is 3100 − 150 = 2950. Both sides of the interface are cut structure over that width. Only the two 300 mm overhangs should have a line there. See [section design §§1, 7](docs/plans/drawing-set/design/section.md) on the half-open cut and merging cut structure, and [the roof thickness rule](packages/archlang-3d/README.md#sections-and-elevations).

**Trace and duplicate check.** Inspect `section/sloped.ts` (`movingBand`, `closeSlits`) and `section/lines.ts` (`footedLines`, `between`). This localizes the visible result. The exact numerical cause is unverified. Related to RM9.612 (sloped slab against roof), RM9.608 (dormer cheek) and RM9.297 (faceted arc). This instance needs only a straight wall, a gable and the far-face cut. Counted once, separately from those completed cases.
