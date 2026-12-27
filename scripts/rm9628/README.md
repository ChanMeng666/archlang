# RM9.628: the cut across two arcs (not merged)

Moved to RM9.630 by the coordinator. The commit before this folder, `9c5c67df8`, is the whole of it: `pastEnd` in
`src/geometry/band.ts`, `test/arc-openings-two-arcs.test.ts`, `packages/archlang-3d/test/opening-two-arcs.test.ts`.

- `compare.mts`: the random comparison with `main`; its header has the commands and what it cannot see.
- `before-after.png`: `main` above, this branch below.

All walls below are `exterior thickness 300`. Unless one gives its whole run, it starts
`(-2900,0) arc (0,-2900) radius 2900 cw`, whose centre is (0,0).

## Review round 1, at `31b6f45f7` (both reproduced and fixed at `9c5c67df8`, with tests)

1. Sharp corner: `arc (1000,-1900) radius 1000 ccw`, window at 4550, 900 wide. About 840 mm of the second arc went
   where the opening asks for about 445. A crossing now counts within one wall thickness of the host's band.
2. Short arc, then straight: `arc (69.883,-2896.503) radius 700 cw (4049.9,-2497.169)`, door at 4550, 900 wide. The
   skin grew from about 7 to 88 mm. An arc is followed on round its circle only where the wall ends.
3. Glass: `src/view/extrude.ts` asks for a thinner cut, so giving up was decided twice: `arc (700,-2200) radius 700 cw`,
   window at 4550, 1600 wide. It is decided once now, from the wall's thickness.

## Review round 2, at `9c5c67df8` (open; worked by hand by the reviewer, not run here)

1. The cut can go the long way round: `arc (1200,-1300) radius 1000 ccw arc (0,-2900) radius 1000 ccw`, door at 4255,
   900 wide. `pastEnd` skips a crossing that is too far off and walks on, so a later one inside the limit is taken
   and about 6 m of a round tower goes. Only the first crossing of the jamb's ray along each face should count.
2. Glass, frame and sill leave the wall in 3D: `arc (1012,-1175) radius 6000 cw`, window at 4255, 900 wide.
   `cutSector` (`packages/archlang-3d/src/mesh/extrude.ts`) takes the ring's four sharpest turns for the jamb corners,
   and here the joint is sharper than a jamb: the glass lands about 259 mm off the centreline. At smooth joints a sill
   moves by about 35 mm, because the two faces' distances are averaged. The core should tell the 3D package the form of
   the hole instead of letting it read it back.
3. A tight inside corner, `arc (51.96,-2870) radius 400 cw` and a third arc: the cut's outline crosses itself.

## Known and kept as on `main`

- An arc that runs on into a straight run, or into another wall: the same skin.
- A thin S (900 wide, 100 thick, radius 1200 against 1900) keeps the host's cut.
- A window's lines are drawn on the host's circle alone (`src/elements/window.ts`).
- The embed page paid about 700 B gzip for the fix.
