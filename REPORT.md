# ArchLang 3D geometry audit

Base `10a7d3bc9083014d91edd401111dfebcfe036de6`. Node 24.22.3, Linux.
First checkpoint, 2 distinct regression plans, 1 affected by 1 confirmed fault.
Counts cover the reproducible corpus, once per source, excluding exploratory edits.
All inputs are original. No product changes.

Run from the repository root after `npm ci` and `npm run build`.

```sh
node --import tsx report/run.mjs
```

The runner prints observed values, including known failures. It reads the core build
and the package source at this revision. Lengths are mm and volumes mm³.
[Independent checker](report/mesh.mjs) reads only positions and indices.
It tests every indexed face for an exact zero cross product, requires two opposite
uses per geometric edge within each shell and sums signed tetrahedral volumes per
edge-connected component with BigInt. Consistent winding plus a positive sum
indicates outward normals for an embedded closed component. This cannot rule out
self-intersections or overlaps between separate solids. Those need separate probes.
So far 22 shells, 1,248 triangles, no failures in these three checks.

## Deduplication

Compared against [cards.md](docs/plans/product-roadmap/cards.md) at the base,
including completed cards. Group shared causes and rank by impact.
W1 is new. RM9.644 addresses short window rails in the vertical direction
(see the package changelog), RM9.666 concerns openings across wall segments
and RM9.747 concerns section strokes. None covers radial frame depth.

## Confirmed

### W1 · P3 · A curved window frame sticks through both faces of a thin wall

[Minimal source](report/arc.arch). The section line is only for measurement.
`npm run -s cli -- describe report/arc.arch --json` returns `"ok": true`,
`"bbox_outer": { "w": 4040, "h": 2020 }` and window width 800.
Run `node --import tsx report/run.mjs arc straight`. Output excerpts follow.

```text
arc width 800 radius [1970,2030.002] frame Y [900,2100]
arc frame at x=2000 Y=925 [[-2028.378,-1968.426]]
straight width 800 depth [-20,20] frame Y [900,2100]
straight frame at x=2000 Y=925 [[-20,20]]
```

[DEVELOPMENT.md](packages/archlang-3d/DEVELOPMENT.md) specifies “window frame and glass kept inside the cut”.
The semicircle about (2000,0) has radius 2000 and half thickness 20, so frame
vertices must lie between radii 1980 and 2020, allowing 2 mm chord error.
They overshoot by about 10 mm on **each** side. In section A the lower rail spans
112.929 to 114.128 on paper at 1:50, or 59.95 mm. Replacing the arc with a
straight segment gives 40 mm. The window still exists and its height is right.

In [mesh/build.ts](packages/archlang-3d/src/mesh/build.ts) `levelNodes` uses
`insideCut` for straight frames. Its curved branch sends the full ±30 mm to
[mesh/extrude.ts](packages/archlang-3d/src/mesh/extrude.ts) `sectorBand`
without limiting depth to the available band.
