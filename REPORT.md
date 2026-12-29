# Roof geometry audit

Tested on `f405442b7e857c0c6115d27964a78286b5cf5f1a` (Node 24.22.3). All inputs are synthetic. The only tracked changes are the report and its reproduction files.

## Reproduce

From the repository root, run `npm ci` and `npm run build`. For each linked minimal input, set `f` to its path and run the following commands. The CLI excerpts below show the relevant fields only. The last command prints the actual drawing to stdout.

```sh
f=report/valley.arch
node dist/cli.js compile "$f" --overlay headroom --json
node dist/cli.js describe "$f" --facts headroom,quantities --json
node dist/cli.js lint "$f" --json
node dist/cli.js compile "$f" --overlay headroom -o -
node report/inspect.mjs "$f"
```

I also ran the three JSON commands on the valley example through `npm run -s cli --`. `inspect.mjs` shows the resolved roof data, joins and drawing primitives in model coordinates. Lengths and coordinates are in mm, areas in m².

**Area coverage.** Even with `--facts headroom,quantities`, `describe` has no pitched roof area. The quantity keys on the example are `walls, rooms, floor_area_net_m2, doors, windows`. The horizontal headroom bands are specified in [analysis.md](docs/analysis.md#headroom--floor-by-clear-height-under-a-sloped-ceiling). I treat the missing roof quantity as a scope limit, not a calculation failure.

**Checkpoint.** 760 plans checked, 3 affected. This counts 756 matrix runs and four focused inputs, including the correctly rejected split-wall control. Three distinct discrepancies.
## Seeded comparison

Run `node report/sweep.mjs` for the matrix or `node report/sweep.mjs R-0-gable-base` for one source and its result. The seed is 210021. The six frames are the original, 90° and 270° rotations, two reflections and a translation. The authoring code moves vertices, the order of edge words with the segments, rise and ridge directions, side overrides, dormers and openings together. Each result is compared in the original frame. Right-angle rotations respect the language's axis restriction. Fitting a house to its bounding box would lose the recesses.

[planes.mjs](report/planes.mjs) is independent of ArchLang. For a wall half-width `a`, the north plane is `e + tan(p) (y + a)`, the south plane `f + tan(q) (h + a − y)`. Their intersection is `−a + (f − e + tan(q) (h + 2a)) / (tan(p) + tan(q))`. Each edge adds an inward plane and the lowest wins. A collar caps the lining, whose origin is the inner face. A lined dormer takes the greater lining under its span. An unlined dormer removes the strip to its intersection with the main roof. The program cuts the floor at every possible 1 m and 2 m crossing, wall return and dormer edge. Each open rectangle is in exactly one band. Its area and the seams between unequal covered bands give exact totals and contours without raster sampling.

The independent area is the sum of each horizontal footprint times `1/cos(pitch)`, replacing the main slope under a dormer. This is gross roof skin including projections, before glazing cuts. [sweep.mjs](report/sweep.mjs) compares it to the sum of 3D polygon areas from `dormeredSurfaces`, using oriented cross products. It checks heights at exterior vertices, the gable ridge, dormer valley, eaves outline, skylight footprint, sill and head, and wall window warnings. The wall head is 1500, above the ordinary eave and lining and below the dormer. A polygon has no lining. An ordinary floor has one room, no partition or void and no written storey cap. The four-sided hip cases on L and T plans put eaves only on the four outside support lines. Recesses use verge or wall. The language refuses eave-to-eave valleys at reflex corners.

The drawing comparison reads the scene used to emit SVG. Every reported boundary must match in both directions allowing splitting, drawn threshold strokes must follow the predicted boundaries and each expected threshold must be present. Text gaps are allowed. The check does not certify every label position. Tolerances are 0.005001 m² for printed bands, 0.00501 mm for printed window heights, 0.011 mm for contour coordinates, 0.00001 mm for unrounded vertices and 0.000001 m² for the roof area.

| Ordinary matrix | Plans | Discrepancies |
| --- | ---: | ---: |
| Rectangle, 6 dimension sets × 11 roof variants × 6 frames | 396 | 0 |
| L, 6 × 5 × 6 | 180 | 0 |
| T, 6 × 5 × 6 | 180 | 0 |
| **Total** | **756** | **0** |

## Triage

I checked [cards.md](docs/plans/product-roadmap/cards.md) at the tested revision, including completed cards. Related cards are listed per finding. Each row of evidence below represents one cause across all commands and transformations. A refusal of valid geometry blocks the plan, a false acceptance can mislead the author, and a failure confined to an impossible wall layout has lower priority.

## Medium · S1 — A valid L-shaped lining fails the slope check

[Minimal input](report/unequal.arch) · `f=report/unequal.arch` · run the commands above.

**Observed.** Compile, describe and CLI lint return `"ok": false` with `E_ROOF_CEILING` at 6:107, “Roof \"roof_1\" has a `slope` that lifts the lining above the roof plane”. No SVG or headroom is available. Changing only 21/20 to 1.02 passes resolution.

**Expected.** Accept 21/20. The [language reference](docs/language-reference.md#roof--the-eaves-projection-line-v129) says “Each edge uses its own wall thickness” and “The lining must stay under the roof plane”. In the L, let `u = y − 200`, `v = 8950 − x` and `d = min(u,v)`. The prescribed lining is `1150 + 1.05d`. The two exterior planes are `1600 + u` and `1300 + v`.

- Throughout the horizontal arm, y ≤ 1900, so d ≤ 1700. Both planes clear the lining by at least `150 − 0.05 × 1700 = 65`.
- In the stem, x ≤ 1400, so v ≥ 7550 and d = u ≤ 5700. Even at the highest point the lining is 7135. The north plane clears it by at least `450 − 0.05 × 5700 = 165` and the east plane is at least 8850.

**Trace and deduplication.** [planesOf](src/elements/roof.ts) takes the thinnest eave (100) and the longest inner run (5700) independently, then tests `7135 > 1200 + 100 + 5700`. That 7000 mm comparison plane exists nowhere at this run. [deriveEdgeFaces](src/elements/roof-edges.ts) supplies distinct faces. RM9.202a introduced wall lists, RM9.322 covers hip review items, neither records this rejection. No matching card found.

## Medium · V1 — A skylight can straddle a computed valley

[Minimal input](report/valley.arch) · `f=report/valley.arch` · run the commands above.

**Observed.** Compile returns `"ok": true, "format": "svg", "written": false, "bytes": 2532, "diagnostics": []`. Describe returns
`"roof_windows":[{"id":"roof_window_1","roof":"roof_1","at":{"x":3000,"y":5000},"width":800,"length":1000}]`. Lint returns no findings. The SVG draws the full window with `points="2600,4646.45 3400,4646.45 3400,5353.55 2600,5353.55"`. The same plan's `roofValleys(ir)` reports a valley from (1700,6300) to (4000,4000).

**Expected.** [Language reference, Roof window](docs/language-reference.md#roof-window--a-window-in-the-roof-plane) says “across a ridge, a hip or a valley, or past the roof's outline, the window is refused with `E_ROOF_WINDOW_FACE`”. At 45° the main south plane is `1000 + 6100 − y` and the wing's west plane is `1000 + x − 1900`. Equality gives `x + y = 8000`, through the centre. At y = 5000 the main plane is 2100, the wing rises from 1700 at x = 2600 to 2500 at x = 3400. A rigid pane cannot lie on that fold. Its projected depth is 707.107. The entire footprint lies north of the wing's original edge y = 5700, so the host selection is unambiguous.

**Trace and deduplication.** [resolveRoofWindow, facesOf, insideFace](src/elements/roof-window.ts) check the declared face and dormer cutouts. [meetRoofs and roofValleys](src/analyze/roof-valleys.ts) compute the join separately. The latter file explicitly says roof windows read the declared planes. This confirms a contract mismatch. The impact is an accepted and drawn impossible window on a joined roof. [Cards](docs/plans/product-roadmap/cards.md) RM9.146 and RM9.314 cover windows and valleys separately, RM9.276 addresses parsing and window details, RM9.282 and RM9.440 address 3D. No matching valley validation card found.

## Low · C1 — A closed wall can generate an inverted lining

[Minimal input](report/thin.arch) and [same wall split into two paths](report/listed.arch) · run the commands for `f=report/thin.arch` and `f=report/listed.arch`.

**Observed.** The closed path compiles with `"ok":true,"format":"svg","written":false,"bytes":1821,"diagnostics":[]`. Lint says `no warnings`. Describe has `"headroom":{"thresholds_mm":[1000,2000],"rooms":[]}`. The overlay ridge runs from (100,60) to (7900,60). The first ceiling patch goes from y = 100 to 60 with `z:[500,500,460,460]`, the second from 60 to 20 with `z:[460,460,500,500]`. With the same thickness and centrelines, the listed paths give `E_ROOF_CEILING`, “Roof \"roof_1\" has no room between the inner wall faces”.

**Expected.** Reject both lining requests. The [ceiling datum](docs/language-reference.md#roof--the-eaves-projection-line-v129) is at the walls' inner faces. The available depth is `120 − 2 × 100 = −80`. No point can simultaneously satisfy y ≥ 100 and y ≤ 20. A negative run of −40 from each kneewall cannot form a ceiling. The exterior roof alone is well defined.

**Trace and deduplication.** [planesOf and its sheet helper](src/elements/roof.ts) only guard the inverted inner rectangle for a support with `segments`. A single closed path uses `inset(t)` and skips that guard. RM9.202a covers listed paths, RM9.495 addresses two-point walls. No matching card found. The example is intentionally narrow and has no usable room.
