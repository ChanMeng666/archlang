# HUNT-54: does the 3D model say something different from the plan?

Read only. Base: `origin/main` at `c3bf5f5b9` (core 1.88.0, `archlang-3d` 0.21.0). No product file is changed;
this branch adds only `REPORT.md` and `report/`.

**Result: one confirmed defect.** The building itself (floors, walls, openings, stairs, holes, roofs) agreed with the
plan everywhere the scripts measured. The defect is in one piece of furniture.

## Method

`report/measure.mjs` reads the built mesh as bare triangles and sends vertical and horizontal lines through them. It
calls none of the 3D package's geometry helpers. The other side is the SVG's own outlines (arcs flattened here, to
0.2 mm), `describe()` and the resolved plan. `report/compare.mjs` compares, storey by storey:

- each wall: 4 mm inside and 4 mm outside every drawn edge and end, and 150 to 250 random points;
- each opening: position, width, sill and head of the hole, leaf, frame and glass, and the open leaf under `--doors plan`;
- each room: floor area, finish level, and net area (finish not under a wall), slab under the floor;
- each stair: number of steps, height of every step, footprint, order of the treads; landings and winders;
- holes, columns, furniture footprints, ground surfaces, demolished walls;
- each roof: outline, top surface against the declared planes, wall tops under it, flat roof tops.

`report/control.mjs` changes one built piece at a time. All 10 changes were reported, and the unchanged model was not.

## Totals

| Run | Size | With a difference | Of these, a defect |
| --- | --- | --- | --- |
| All examples (`examples/*.arch`) | 38 | 4 | 0 here; F1 shows only in the furniture run |
| Random plans, seeds 0 to 3399 | 3,008 built, 392 refused by the compiler | 489 | 0 |
| Furniture, every category in 8 poses | 202 categories, 1,616 pieces | 0 turned or mirrored wrongly | 0 |
| Furniture, covered area at 6 sizes | 202 categories, 1,212 pieces | 43 categories under 75 % overlap | 1 (F1) |
| Rails of stairs, holes and balconies | 192 | 0 | 0 |
| Winders, 12 poses | 120 stairs, 528 steps | 0 | 0 |
| One file with an arc wall, doors, a stair and steps, placed in 12 poses | 7,566 corners each | 0 | 0 |
| `archlang3d build --json` counts on the examples | 38 | 3 lines | 0: a railing counts as a fence (package README), and `describe()` has no list of columns |
| Overlapping ground surfaces | 400 plans, 60,000 points | 599 points | 0 (see below) |

The random plans hold 4,907 rooms, 9,772 openings, 465 stairs and 2,263,140 wall points. Their 26 kinds include arc
walls, walls of changing thickness, `face` walls, overlapping walls, half-round bays, escalators, setbacks, storeys of
different height, placed and mirrored components, holes, outside steps, pitched roofs and dormers.

## Confirmed

### F1 · P2 · A `dining_table` is built as one table top over its chairs' places, with no chairs

Input, `report/cases/dining-table.arch`. Two tables of one size:

```arch
plan "Dining table" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  room id=a at (0,0) size 8000x4000
  furniture dining_table id=dining at (1000,1200) size 2000x1400
  furniture meeting_table id=meeting at (5000,1200) size 2000x1400
}
```

Command: `node report/table.mjs`. Actual output (the lists of shells left out):

```
dining: drawn top 1384 x 784 mm at (1308,1508), other drawn filled parts 12; built top 2000 x 1400 mm at (1000,1200), shells 6, highest 755 mm
meeting: drawn top 1384 x 784 mm at (5308,1508), other drawn filled parts 12; built top 1384 x 784 mm at (5308,1508), shells 17, highest 825 mm
```

- **The plan** draws a top of 1384 x 784 mm and six chairs round it (two filled parts each, hence 12).
- **The 3D** builds a top of 2000 x 1400 mm, an apron and four legs. That is 2.80 m² against 1.09 m², 2.6 times the
  drawn top, standing where the plan draws the chairs. There is no chair.
- **Expected**: what `meeting_table` gives, whose top matches the drawing to the millimetre and which has its six
  chairs. `docs/language-reference.md:3111`: "Five symbols draw their own seats inside their footprint, which is the
  whole zone, seats included: `dining_table` and `meeting_table` (chairs along the sides and one at each end)…". The
  other four (`meeting_table`, `workstation`, `reception_desk`, `bar_counter`) are built with their seats. Hand check:
  the band for the chairs is 0.22 x 1400 = 308 mm a side, so the top is 2000 - 616 = 1384 by 1400 - 616 = 784 mm.
- **Nobody is told.** `build --json` lists the table's height and its material and no row that the chairs are left out.
  The author cannot add them either: the next lines of the same page say not to, and lint answers
  `W_SEAT_DRAWN_TWICE`.
- **Where**: `packages/archlang-3d/src/mesh/t0.ts`, `T0_FAMILIES.table = ["table", "dining_table"]`, so the plain
  table's generator gets the whole zone. The comment above it gives the reason only as separate catalogue rows.
  `meeting_table` in `t0-office.ts` already has the needed shape.
- **Reach**: nine files under `examples/` use the word, among them `furnished-flat`, `garden-house`, `hillside-villa`
  and `courtyard-family`, so 3D previews made from them show it.
- **Not a repeat**: no card in `docs/plans/product-roadmap/cards.md` and no report of hunts 34 to 53 or 55 names it.

## Not confirmed, or not defects

Nothing below is counted as a defect.

**A question, not a defect.** A round symbol in an oblong footprint stays round in the plan and becomes an ellipse in
3D: a `stool` or `tree` of 1200x600 covers about 40 % and 31 % of its footprint in the drawing and 76 % in the model.
This is the package's written rule ("fitted EXACTLY to the plan's footprint", `t0.ts`). No example uses such a size.

What the 489 differing random plans and the 4 examples were. I read at least one plan of every class, not each of the 489:

| Difference | Why it is not a defect |
| --- | --- |
| Head, leaf or frame lower than the plan's `head`, under a storey or a roof | The slab or roof cuts it, listed as `head-at-slab-above` and in the package README |
| Frame of a corner window narrower on the inside | "Meet on a diagonal", package README |
| Hole not cut in a floor that is not a rectangle, where the hole touches or overlaps something | Listed as `void-not-cut-non-rect`; language reference, `void` |
| Escalators and lifts not built (24 random plans, `library`, `transit-hall`) | Known: SR2c.3 in `docs/plans/showcase-redesign/README.md`; listed as `v0-omits-vertical-transport`. The "Not shown" line of `docs-site/3d.md` does not name them |
| Slab where no room is: courtyards, floor behind a bay, an upper patio | Slab fills the outer walls; `slab-under-outdoor` |
| Flat roof 25 mm inside its written edge over a 450 mm wall | The wall goes through the roof, `wall-through-roof` |
| Area of a ground surface | The script's own measure: steps laid flat (`outdoor-steps-flat`), or a wall or steps over the surface |
| Floor area of a round room with a hole, 0.1 % | Chord tolerance |
| Two openings of crossing walls in one place; one point at the tip of a demolished curved wall | The random plan contradicts itself, or is at the edge of the measure |
| A later ground surface not on top | It lies on lower ground than a deck, or is opened over steps (`outdoor-open-over-steps`) |
| Gates and windows of garden walls lower than the floor | A garden wall stands on the ground, `docs-site/3d.md` |

The known card about walls under 400 mm with a sill the plan does not draw was left out of the measure, as asked.

## Checked against earlier work

`cards.md`, and the reports on `wip/codex/hunt-34` to `hunt-48` (`hunt-46` has no `REPORT.md`), `claude/hunt-49` to
`hunt-53` and `hunt-55`.

## Not run

`npm run check:quick`, vitest, e2e and the browser viewer were not run: no product file changed. Not measured: the
replay, the pictures, sections and elevations, the GLB's bytes (the mesh before export was read), sizes of window sills
and boards, and materials.

## Rerun

F1 and every total above were run again in a fresh clone in an empty directory, with the same numbers.

```sh
npm ci && npm run build && npm -w packages/archlang-3d run build
node report/table.mjs                      # F1
node report/control.mjs                    # the checks can fail
node report/run.mjs examples               # every example
for i in 0 1 2 3; do node report/sweep.mjs $((i*850)) $((i*850+849)) --net & done; wait   # add --list for each line
node report/sweep.mjs --src 47             # print the plan of a seed
for i in 0 1 2 3; do node report/furniture.mjs $i/4 & done; wait
for i in 0 1 2 3; do node report/silhouette.mjs $i/4 & done; wait
node report/rails.mjs; node report/winders.mjs; node report/placed.mjs report/cases; node report/surfaces.mjs 0 399
node report/counts.mjs examples/*.arch
```
