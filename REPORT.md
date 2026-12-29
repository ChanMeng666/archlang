# Elevations and sections from generated houses

Tested at `f405442b7e857c0c6115d27964a78286b5cf5f1a` with Node 24.22.3. All inputs are synthetic. From the repository root run

```sh
npm ci
npm run build
npm -w packages/archlang-3d run build
node report/cases.mjs
node report/audit.mjs 12
```

The checks use the public `drawView` API. For the original SVG, run the CLI commands below. All distances are model millimetres unless specified. P1 denotes materially wrong geometry or visibility, P2 a local drawing or measurement error and P3 a drafting artefact. The duplicate check uses [cards.md](docs/plans/product-roadmap/cards.md) at the tested revision. Source paths below start at `packages/archlang-3d/src/`.

**4 of 1,207 sheets have confirmed errors, all in sections.** Two distinct defects remain after grouping mirror cases and roof variants. One more question affects two sheets and is excluded from the four.

| Reproducible set | Elevations | Sections | Total | Confirmed bad sheets | Unconfirmed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Seeded houses | 144 | 1,008 | 1,152 | 0 | 0 |
| Roof window and lining (S1) | 4 | 12 | 16 | 2 | 0 |
| Wall and roof joint (J1) | 0 | 37 | 37 | 2 | 0 |
| Raised gable passage (U1) | 1 | 1 | 2 | 0 | 2 |
| **Total** | **149** | **1,058** | **1,207** | **4** | **2** |

Counted once per distinct plan and view in the two scripts. J1 includes 36 pitch and roof combinations plus one shifted plane. CLI replays, repeated controls, edits made only in memory to test the inspector and exploratory reductions are outside the count. All counted requests produced SVG.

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

## How to reproduce the independent checks

```sh
node report/audit.mjs 12
node report/audit.mjs 1 0n source
node report/audit.mjs 1 0n Elevation0
node report/audit.mjs 3 2x Jamb1
node report/audit.mjs controls
```

The first command runs the full seeded sample. The next three print a generated plan or trace one sheet. The numeric argument is the number of base plans to generate starting at zero. Plan suffixes `n`, `x`, `y` select the original or a reflected instance. View suffixes 0–3 give the observer's side in north, east, south, west order. For sections the look direction points inward from that side. Both scripts print discrepancies so a rerun can also show when one disappears.

**Generator.** [houses.mjs](report/houses.mjs) uses seed 220731. Twelve rectangular designs, four each with one, two and three floors, each have an original and two `place` mirrors. The roof is declared outside the component and its rise direction is reflected too. Each storey has a door and a window on every side and a deck. A straight flight, its upper void where applicable, a panel or post-and-rail fence and a gable or mono-pitch roof complete the house. Each variant gets four elevations and 28 sections. Each direction gets the middle, the entry wall's two faces and centreline, the exit wall's outer face, and the two exact jambs of a perpendicular door. The marks span the building.

**Projection.** [model.mjs](report/model.mjs) consumes only generator dimensions. It builds wall strips around holes, closed leaves, opaque panes, frames, trim, slabs, steps, decks and fence parts. The profile sizes come from the documented defaults in `mesh/build.ts`, `mesh/openings.ts`, `mesh/outdoor.ts` and [section design §9](docs/plans/drawing-set/design/section.md). The flight has 3920 / 280 = 14 treads, 15 risers and a 150 mm waist. The checks use no resolved geometry, mesh, product section code or existing test oracle to construct expected results. Only the SVG under test comes from `drawView`.

[svg.mjs](report/svg.mjs) reads paper coordinates from the final paths. [audit.mjs](report/audit.mjs) anchors the horizontal coordinate at a plan axis and the vertical at ground. For example the model height of an SVG endpoint is (ground y − endpoint y) × scale denominator. In plan coordinates north, east, south and west observers see screen right along −x, −y, +x and +y. Each ray selects the first retained solid. A cut requires near depth < plane ≤ far depth. Within the plane, structure wins over openings, then site elements.

- For each storey the inspector checks from floor to 2400 mm, above all heads and casings and below every roof. It splits at model and SVG heights, tests intervals between projected endpoints and compares horizontal edges across the heights. It checks both missing and unexpected orthogonal lines, line classes, and whether cut structure is filled at the sampled points. Merged flush faces can have no common edge. A selected view prints nominal dimensions and bounds of visible parts including trim as [left, bottom, width, height] measured from the screen-left wall axis and ground. Partial visibility can give disjoint pieces. The bounds summarize them, while the checks use the pieces.
- The script checks the ends and text of the storey dimensions and the position and value of each level and peak mark. It computes the roof by adding the signed horizontal run from the outer wall face times tan(pitch) to the eaves, taking the lower slope on a gable. It maximizes over retained depth for the silhouette, evaluates the plane at the cut for the cut top and deducts 150 for exposed undersides. It samples corners, midpoints, wall faces, ridge and SVG breakpoints.
- The base tolerance is 0.02 + 0.0011 × scale denominator in model mm for two paper coordinates written to 0.001 mm. Roof interpolation uses twice this, stair slopes three times. The checks skip intervals too small to separate reliably (four tolerances for edge comparisons, six for fill probes). Numeric height labels round to mm. This is a geometric sample of these profiles. It does not verify every pixel, the entire stair, hidden element identities, curved walls or arbitrary building shapes.

**Observed output.** The seeded run returned `sheets=1152`, `affected=0`, `openings=18432`, `visible=12015`, `hidden=6417`, `flags={}`. Each opening counts once per view. Visible includes an end-on detail or a cut. Hidden includes objects removed by the plane. For example, in `0n Elevation0` the 900 × 2100 front door starts at 6200 on screen. The fence hides it to 1800, leaving [6130, 1800, 1040, 370] including the 70 mm casing. Both back openings are hidden. In the separate S1 elevations, the north view has a 1000 × 500 outer frame projection and a 920 × 460 inner rectangle. The other three views show no window uprights.

**Inspector controls.** The last command alters copies of the first north elevation in memory. All six changes were detected — a missing window jamb, a window head 100 mm too low, a door line through a fence, a raised ridge endpoint, a shortened storey dimension and a reversed direction attribute. These controls use exact SVG tokens from this revision.

## Local verification

The core build and 3D package build passed in the order shown above. The first package build started before core type declarations were ready and failed during declaration generation. Biome passed on all five final scripts. The generator drift check passed for all 92 artifacts.

`docker-init -s -- npm run check:quick` passed 904 of 905 tests. Only `test/taste-digests.test.ts:5138` (“recovers all three courtyard-family digests by removing only the R3, R14 and R38 inference note”) timed out. The isolated rerun `npx vitest run test/taste-digests.test.ts --poolOptions.forks.maxForks=1` passed all 825 tests, including that case. No timeout settings or tests were changed.
