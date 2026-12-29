# Elevations and sections from generated houses

Tested at `f405442b7e857c0c6115d27964a78286b5cf5f1a` with Node 24.22.3. All inputs are synthetic. From the repository root run

```sh
npm ci
npm run build
npm -w packages/archlang-3d run build
node report/cases.mjs
```

The small cases use the public `drawView` API. For the original SVG, run the CLI commands below. All distances are model millimetres unless specified. P1 denotes materially wrong geometry or visibility, P2 a local drawing or measurement error and P3 a drafting artefact. The duplicate check uses [cards.md](docs/plans/product-roadmap/cards.md) at the tested revision. Source paths below start at `packages/archlang-3d/src/`.

The targeted set has 51 distinct sheets. Four have confirmed errors in two groups. Two more show an unresolved interpretation. The roof sweep uses 36 combinations plus one shifted plane, the shaft check uses 12 cuts, and the passage check uses two views. Identical controls and CLI replays count once.

## Confirmed findings after deduplication

### P2 · S1 · A section opens the ceiling under an uncut roof at the near jamb

[Minimal plan](report/shaft.arch) · `node packages/archlang-3d/dist/cli.js section report/shaft.arch -o -`

**Observed.** At x = 2500 looking east the `cut` path includes the continuous roof underside `M85.213 73.702L133.213 45.989` with no cut window frame. In the same SVG the `lining` path stops at (103.449, 74.482), restarts at (120.770, 64.482) and adds two shaft sides. The hole spans (120.770 − 103.449) × 50 = 866.05 horizontally. The sheet even explains the shaft sides. Looking west at x = 3500 repeats this mismatch. The other ten checks at the two jambs and 1 mm on either side agree.

**Expected.** Keep both pieces of the continuous gable lining, as at x = 2499 looking east. The window covers x = 3000 ± 1000/2. The section plane moves infinitesimally toward the viewer under [section design §1](docs/plans/drawing-set/design/section.md), so the shaft is cut on (2500,3500] eastward and [2500,3500) westward. In a real cut the horizontal span should be 1000 cos 30° = 866.025. Here it should be zero. The shaft sides are normal to the roof and have no x component, so the lower opening has the same lateral limits.

**Trace and duplicate check.** In `section/lining.ts`, `cutLining` clips the lining against `shaft` using `within`, which includes a plane coincident with either lateral boundary. Compare the directional test in `crossed` and `section/envelope.ts` (`prepare`). `section/draw.ts` (`drawView`) combines these paths. RM9.315 introduced shaft sides and RM9.453 covered roof windows. Neither lists the near-jamb mismatch. Count the two directions as one defect.

### P3 · J1 · A full-width cut line inside the wall and roof

[Minimal plan](report/joint.arch) · `node packages/archlang-3d/dist/cli.js section report/joint.arch -o -`

**Observed.** The 1:50 sheet has ground y = 117.875. The heavy `cut` path contains both `M61.213 58.875H205.213` and `M55.213 58.875H211.213`. Both cross the entire wall at z = 2950. The two lengths are 7200 and 7800. This is one visible false joint. Moving the plane from 5100 to 5099 or changing only the pitch from 30° to 45° leaves two 300 mm segments.

**Expected.** Looking south at y = 5000 + 100 cuts the wall at its far face. The outside wall width is 7000 + 2 × 100 = 7200. At the outer face the roof underside is 3100 − 150 = 2950. Both sides of the interface are cut structure over that width. Only the two 300 mm overhangs should have a line there. See [section design §§1, 7](docs/plans/drawing-set/design/section.md) on the half-open cut and merging cut structure, and [the roof thickness rule](packages/archlang-3d/README.md#sections-and-elevations).

**Trace and duplicate check.** Inspect `section/sloped.ts` (`movingBand`, `closeSlits`) and `section/lines.ts` (`footedLines`, `between`). This localizes the visible result. The exact numerical cause is unverified. Related to RM9.612 (sloped slab against roof), RM9.608 (dormer cheek) and RM9.297 (faceted arc). This instance needs only a straight wall, a gable and the far-face cut. Counted once, separately from those completed cases.

**Scope check.** In `node report/cases.mjs` the same plane is tested from 10° through 50° in 5° steps. At 30° a hip (`edges eave eave eave eave` in place of `ridge x`) shows two coincident 7200 mm cut lines. The two mono-pitch directions and the other eight inclinations show no such joint. The hip is another occurrence of J1.

## Unconfirmed

### U1 · Omitted passage head under a raised gable (potential P2)

[Minimal plan](report/passage.arch) · `node packages/archlang-3d/dist/cli.js section report/passage.arch -o -` and `node packages/archlang-3d/dist/cli.js elevation report/passage.arch --side west -o -`

**Observed.** The section has `M201.213 75.875H205.213` over the passage at (135.875 − 75.875) × 50 = 3000. The west elevation's `M123.213 77.875H143.213` is also at 3000. The wall rises to 4750.

**Open interpretation.** The [package README](packages/archlang-3d/README.md#sections-and-elevations) says “A passage without a written `head` ends with its wall.” The underside at the lower jamb is already 2300 + (2600 − 500) tan 45° − 150 = 4250. A level top following the built wall as far as it can would end there. But [spec.llm.md](spec.llm.md) defaults the head to the host wall height, which is 3000 before the 3D roof extension. A nominal cap is plausible. Excluded from confirmed counts.

**Trace and duplicate check.** `mesh/build.ts` (`levelNodes`, `headOf`, `hostTop`) limits the head from above. `section/draw.ts` (`loses`) distinguishes written heads for the note. Related to RM9.670 on shortened openings and top levels. Its description does not settle a raised wall.
