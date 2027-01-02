# HUNT-61: does `packages/archlang-3d` say the same thing as the plan?

Read-only hunt. Base: `92e5dd90cb1def92b05013e2f6b3f4978211293e`. No product code, golden, baseline or limit was
changed. **Six findings: two P1, two P2, two P3.** Levels: P1 = the 3D shows a different building and says nothing;
P2 = a wrong verdict from a check; P3 = an undeclared default or a detail lost in silence.

| # | Finding | Level | Where |
| --- | --- | --- | --- |
| F1 | Two openings one over the other: the wall closes both, a doorway included | P1 | `src/mesh/build.ts:3046-3060`, `:3017-3031` |
| F2 | Two overlapping `roof overhang`: the order of the two lines opens a hole in the gable | P1 | `src/scene3d/polygon-carry.ts:229`, `:792`, `src/mesh/roof.ts:1709` |
| F3 | `check <model.glb>` passes broken and emptied models | P2 | `src/check/verify.ts:198`, `src/cli/commands.ts:344` |
| F4 | A title such as `Option A:/ sea view` is refused as an absolute path | P2 | `src/check/verify.ts:88`, `:100` |
| F5 | Furniture goes up through a slope, or hangs over a low wall, with no row | P3 | `src/mesh/build.ts:3578` and its two uses |
| F6 | `wall … material` is lost with no row | P3 | `src/glb/write.ts:63` |

Paths are under `packages/archlang-3d/`. Heights are mm over the storey's floor.

## F1 (P1). Stacked openings are walled up

```arch
plan "stacked openings" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  room id=a at (0,0) size 9000x4000
  window id=low at (1500,0) width 1200 wall w sill 400 head 1200
  window id=high at (1500,0) width 1200 wall w sill 1500 head 2400
  opening id=o at (4500,0) width 1000 wall w head 2100
  window id=light at (4500,0) width 1000 wall w sill 2300 head 2800
}
```

The plan is accepted (`ok: true`; `W_OPENING_OVERLAP`, a warning). On the wall's centreline:

| Place | Expected wall | Measured wall |
| --- | --- | --- |
| x 1500, two windows | 0-400, 1200-1500, 2400-3000 | 0-3000, solid, with both panes buried in it |
| x 4500, opening and light | 2100-2300, 2800-3000 | 0-3000, solid: the way through is shut |

`archlang3d check` passes all four checks. The only trace is a `window-trim-omitted` / `door-trim-omitted` row, which
speaks of the trim, not of the wall. The same happens where two openings overlap in part: a door at x 1000-2000 and a
window at x 1800-2600 leave the window's 900 mm sill wall standing in the doorway for x 1800-2000. Five corpus plans do
this (`family-apartment`, `fa-window-overlaps-entry`, `window-overlaps-door`, `bifold-overlaps-window`,
`door-window-overlap-chamfer`).

Cause: the loop over `w.cuts` refills every cut alone, [floor, sill] and [head, top], so each opening's infill fills the
other's hole.
Fix: where cuts of one wall overlap in plan, split them into the shared and the unshared parts, and fill the shared part
with the height range less the union of the openings' [sill, head]. `cutOverlap` (`src/mesh/openings.ts:390`) already
finds the pairs. At the least, one row that says the opening is walled up. Plans with no overlapping cuts stay
byte-identical.

## F2 (P1). The order of two roofs opens a hole in the gable

```arch
plan "two_a" {
  units mm
  title hidden
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=g exterior thickness 200 { (8000,1500) (11000,1500) (11000,4500) (8000,4500) close }
  room id=a at (0,0) size 8000x6000
  room id=b at (8000,1500) size 3000x3000
  door id=d at (2000,6000) width 1000 wall w
  door id=e at (8000,3000) width 900 wall w
  roof overhang 300 wall g ridge x pitch 20 eaves 2400
  roof overhang 300 wall w ridge x pitch 40 eaves 2700
}
```

`arch validate` gives no warnings. In the shared gable wall `w`, at (7950, 2999):

| Order of the two `roof` lines | Top of wall `w` | Underside of the main roof | Hole |
| --- | --- | --- | --- |
| `wall g` first, as above | 2832 | 5151 | **2169** (from the wing roof's top, 2982) |
| `wall w` first | 5151 | 5151 | none |

Expected: 5151 in either order, or a row that says so. There is neither: the ledger's `top-follows-roof` row gives only
`low 2140.809, high 5151.209`, no warning is raised, and all four checks pass. With the other order the wing's walls go
up through its own roof to the main roof's verge (3893 against 2286 at (8200, 1500)), which has its row
(`top-through-lower-roof`).

It is also so with a `roof polygon` for the wing that starts 350 mm inside the main room, with `height` written or not
(a 40° main roof and a 15° mono-pitch wing: 1714 mm of open gable, from 3479 to 5193).

Not new as a rule: RM9.280 item 1 saw that a wall follows the first roof written, and was closed with a row for the
case "higher first". The case "lower first", which is the one that leaves a hole, has no row. `README.md:293-295` promises
"the higher, in either order" for two roofs of one storey, polygon or `roof overhang`, in its passage on carried roofs.
Cause: `ranked` (`src/mesh/roof.ts:1709`) takes the higher roof only for pairs in `higherWith`, and keeps the written
order for the rest. `carryPolygons` is the only writer of that set for these roofs: it returns at once where no storey
has a `roof polygon`, and `givesWay` skips two overhangs (`:229`). Why the polygon wing gets no pair either was not
traced; the building has one storey, and the carry is written for storeys above.
Fix: let two overhangs that lap a shared wall compete as polygons do; until then, a row for a wall that stops under the
lower of two roofs with a gap over it. This moves 3D output for such plans only. The pinned laneway and key-frame values
were not tested against a fix.

## F3 (P2). `check` passes broken GLB files

Take the GLB of `examples/studio.arch`, change it with glTF-Transform, run `archlang3d check <file> --json`:

| Change | Verdict | Expected |
| --- | --- | --- |
| Half of one wall's triangles deleted | pass, `ok: true` | fail |
| All walls turned inside out | pass | fail |
| One wall moved 5 m on two axes | pass | fail |
| All wall nodes deleted (46 → 42 nodes) | pass | fail |
| Every mesh taken off its node | pass | fail |
| Level nodes scaled by 0.001 | pass | fail |
| Level node lifted 9 m | pass | fail |
| A wall's `extras.archlang.level` set to 7 | pass | fail |
| All materials removed | pass | fail |
| All nodes deleted | fail (V-GLTF-01) | fail |

The manifest does say that a GLB gets "glTF-Validator and the naming rules", so this is a gap, not a broken promise; but
the output is `ok: true` and does not say that the geometry was not looked at.
Cause: for a GLB, `cmdCheck` runs `checkGlb` alone; `checkShells` (V-GEO-02) needs a `Mesh3D`.
Fix: read the shells back from the file and run the closed, outward and positive-volume test on them; fail a non-level
node with no mesh, a scaled or moved level node, an `extras` level that is not its parent's, and a primitive with no
material; and report V-SCH-01 and V-GEO-02 as "not run" in the JSON. Moved or deleted walls need the plan:
`check model.glb --against plan.arch` would rebuild and compare.

On the plan side `check` has no test that an opening is open or that a wall meets its roof, which is why F1 and F2 pass.

## F4 (P2). A harmless title stops the build

```arch
plan "Option A:/ sea view" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=a at (0,0) size 4000x3000
}
```

Expected: a GLB, as `arch validate` says `ok: true`. Measured: `build` and `check` exit 2, no file,
`E3D_VERIFY_FAILED V-GLTF-02: the GLB's JSON carries an absolute path`. `Typ C:/D:/E` and `Haus (/home/ office)` do the
same.
Cause: `PATH_LEAK` is run on the whole JSON, the author's own title among it. The date test next to it was already
narrowed to `asset` for just this reason (the comment at `:92-97`).
Fix: look for paths in what the writer stamps, or leave out strings that stand in the scene as written.

## F5 (P3). Furniture through a slope or over a low wall, unsaid

```arch
plan "wardrobe under a slope" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=a at (0,0) size 8000x6000
  door id=d at (4000,6000) width 900 wall w
  furniture id=ward wardrobe at (1000,100) size 1800x600
  roof overhang 300 wall w ridge x pitch 45 eaves 1000
}
```

At (1900, 300) the roof is 1250-1400 and the wardrobe ends at 2105: it stands 705 mm out of the roof. Expected: a
`furniture-above-walls` row, as for a piece taller than its storey. Measured: no row.

```arch
plan "cabinet over a low wall" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=low partition thickness 100 height 1100 { (3000,1000) (6000,1000) }
  room id=a at (0,0) size 8000x5000
  door id=d at (4000,5000) width 900 wall w
  furniture id=uc upper_cabinet against wall low offset 800 side left size 900x350
}
```

The wall ends at 1100; the cabinet hangs at 1405-2105, 305 mm over the wall that holds it. Expected: a
`furniture-hung-above-walls` row. Measured: none.
Cause: both rows compare with `tallestBuilt`, the highest wall top of the whole storey, and not with the roof over the
piece or the wall it hangs on.
Fix: compare with the lowest roof underside over the footprint and, for a hung piece, with the top of its host wall. A
row only; the geometry can stay.

## F6 (P3). A wall's material is lost in silence

```arch
plan "brick" {
  units mm
  wall id=w exterior thickness 200 material brick { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=a at (0,0) size 4000x3000 floor tile
  door id=d at (2000,0) width 900 wall w
}
```

The plan hatches the wall as brick and the Scene3D keeps `material: "brick"` (`src/scene3d/types.ts:105`). The GLB wall
has the material `wall`, its extras carry no material, and no assumption row says so. All six words (`poche`,
`concrete`, `brick`, `insulation`, `tile`, `none`) give the same node. `floor tile` in the same plan does become
`floor:tile`. Expected: the word in the node's `extras.archlang`, or a row. One colour for all walls may well be wanted;
the silence is the finding.
Fix: add `material` to the wall node's extras, or one ledger row. Extras move pinned GLB hashes where a pinned plan
writes the word; a row does not touch the GLB.

## What agreed

- **Corpus:** 619 `.arch` files (examples, showcase, fixtures, docs, eval): room floor areas, wall faces and tops, each
  opening's sill, head and place at three points, furniture boxes and feet, stairs, and every `check`. No throw, no
  failed check. Every difference was F1, a documented default or a ledgered one.
- **Generated plans:** 80 two-storey plans with random heights, slabs, wall thicknesses, curved walls, sills and heads,
  door kinds, voids and pitched roofs; 63 resolve (17 ask for a roof over a curved ring, which the core refuses). No
  difference left unexplained.
- **Turning and mirroring:** one two-storey plan with every door kind, a turning stair with winders, polygon void rails,
  a curved and a slanted wall and six pieces of furniture, placed in 7 turned or mirrored ways: 2,500 vertical probes
  each, 0 differences.
- **Furniture:** all 119 families by eye at two proportions; ten families, all six handed ones among them, in every
  turn and mirror.
- **Stairs:** the risers of each flight are equal to 0.1 mm and end on the next floor (the first is 5 mm more: the
  floor finish), basements and skipped level numbers included.
- **Also right:** ground below the floor, steps, balconies and rails, sliding, barn, pocket, double and garage doors with
  `--doors plan`, demolished walls (one that lies where a new wall stands gives way to it), imperial lengths, lean-to
  roofs, roof windows, chimneys.

## Ruled out before this list

Lifts and escalators left out, polygon furniture as a block, walls that stop under the slab, doors with no swing that
stay closed, furniture hands dropped on purpose, round symbols stretched to a long footprint, the garden gate's pad, an
attic floor cut under a roof: all documented or ledgered. A partition drawn right in front of a window covers it, as in
the plan.

Checked against the 3D cards: RM9.934, RM9.943, RM9.954 and RM9.666 in `cards.md`, and RM9.957 and RM9.958, which are
open PRs. None of the six repeats them; F2 is what RM9.280 left.

## Checks run

- `npm run check:quick`: passed.
- `npm run size:embed` (bytes, gzip). No code changed, so before and after are the same build: embed path 304,806 of
  318,000; compiler path 325,725 of 339,000; first use 398,316 of 423,000. No limit was raised.
- Not run: `check:3d`, the full test suites, the browser replay, the MP4 and the section and elevation sheets. No fix
  was tried, so the effect of any fix on pinned values is not measured.
