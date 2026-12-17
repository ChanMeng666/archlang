# Pitched faces on a roof polygon (RM9.140)

This note is in English for the contributor who asked in [issue #1603](https://github.com/ChanMeng666/archlang/issues/1603). Card RM9.140 (`../cards.md`), ruling RM-D240. A design note only: it changes no source byte. Baseline `main` `b8c5c6ff2`. Read with [sloped ceilings](sloped-ceilings.md) and [pitched roofs in 3D](pitched-roofs-3d-preview.md).

## Today

- `roof polygon …` draws one dashed outline. RM9.72 declares planes (`RRoof.surfaces`: exterior `roof` and lining `ceiling` patches, each `z` above the roof storey's finished floor) only on an axis-aligned rectangle. It takes `ridge x|y` (gable) or `rise <side>` (mono), then `pitch <deg> [eaves <mm>] [ceiling …]`; anything else is `E_ROOF_PITCH`. Its height clause is `eaves`: the height at the outline's edge on `polygon`, the storey height when omitted. There is no `top`.
- Nothing draws the planes and `describe()` has no roof key. The 3D preview builds one hidden flat slab; RM9.77 will build declared gable and mono planes.

## Options

| Label | Spelling | Spec units |
|---|---|---|
| **A. Edge words** (recommended) | `edges` and one word per outline edge (`eave`, `verge` or `wall`), edge *i* from point *i* to *i*+1 | +117 |
| B. Eave numbers | `slopes <n> …` lists the eave edges by number (the `void … rail` precedent); the rest carry no face | +87 |
| C. Pitch per edge | `pitches <deg> …`, one per edge, 0 for no face (FreeCAD Arch Roof's model) | about +110 |

A keeps the reporter's spelling and says which edges abut a wall, which 3D needs (a wall edge gets no verge board). B cannot tell a verge from a wall. C brings unequal pitches, whose skeleton depends on the pitches and has events v1 cannot decide cheaply; RM9.78 can later add a per-edge pitch to A's words.

**Grammar (A):** `roof [id=…] polygon (x,y)… edges <word>… pitch <deg> [eaves <mm>]`, one word per written point, all on the roof's line (the clause line rule in `src/elements/roof.ts`). `edges` excludes `ridge` and `rise`. `ceiling` stays refused on `polygon` (`E_ROOF_CEILING`). New words: `edges` (clause), `eave`, `verge` (`wall` exists).

```arch static
roof id=veranda polygon (5020, 13140) (5020, 17140) (-1797, 17140) (-4140, 14797) (-4140, 12740) (-140, 12740) (-140, 13140) edges verge eave eave eave verge wall wall pitch 7 eaves 2500
```

## From edges to faces

- Each `eave` edge *e* carries a plane rising inward at `pitch`: `z_e(p) = eaves + s · d_e(p)`, where `s = tan(pitch)` (through `atDblDig`, as in RM9.72) and `d_e` is the distance to *e*'s line, positive inward. `verge` and `wall` edges carry no plane and only bound the faces (weight 0 in straight-skeleton terms). They differ only downstream.
- With one pitch and one eaves height, the straight skeleton is the bisector construction. Where two eaves meet, the line between their faces leaves along the angle bisector: a **hip** at a convex corner, a **valley** at a reflex one. Comparing `z_e` with `z_f` is comparing `d_e` with `d_f`, so the faces do not depend on the pitch.
- **v1 builds hips only.** Face *e* is the outline clipped by the half-planes `d_e ≤ d_f`, one for every other eave *f*, so the roof is the lower envelope of the eave planes. That is closed form, with no events and no iteration. A shape is admitted only when:
  1. every corner between two eaves is convex (a reflex one is a valley: refused, RM9.78);
  2. each eave lies wholly on or inside every other eave's line, so it is its face's low edge, at `eaves` along its length;
  3. each face comes out as one piece.

  Checks 1 and 2 are signs of cross products of the input points, exact for whole-mm points inside `MODEL_RANGE_MM` (products below 2^51). The claim that 1–3 make the envelope equal the straight skeleton is the implementation's to prove. Its tests check it against hand-derived cases and, on random admitted outlines, against a wavefront skeleton written in the test. A failing shape is a new catalogued `E_ROOF_EDGES` at `edges`, never an approximation. So is a word count that differs from the point count, or a list with no `eave`.
- **The issue, worked.** Its rounded points put the chamfer eave 4000.1 mm from the house corner and the other two eaves 4000 mm. The three faces meet at (−140.2488, 13140.2488), 0.35 mm off the corner, at z = 2991.1. A 0.35 mm hip joins that point to the corner. Along both wall edges z = 2500 + 4000 · tan 7° = 2991.1; the issue's 3000 needs a pitch of about 7.125°. All of it is drawn as derived, never snapped.
- A rectangle written `edges eave verge eave verge` gives the same two planes as `ridge`. Four eaves on an 8000 × 5000 rectangle give the hip roof: a 3000 mm ridge at `eaves + s · 2500`.
- **Output.** Each face is an `RRoof.surfaces` entry of kind `roof`: its ring (now any simple polygon), `z` per vertex, `datum` `{ z: eaves, line: the eave }`, `source: "edge"`. The ring's canonical order (least y, then least x first, clockwise on the page) and `transform`, which today re-picks four bounding-box corners, must generalise. Under a mirror the edge words travel with the ring, re-indexed as the winding reverses. The rectangle path stays as written.
- **Bounds on work.** Charge `ceil(E · (E − 1) · n / RING_READS_PER_STEP)` steps (*E* eaves, *n* points) before clipping, beside RM9.72's one step. Face vertices lie inside the outline. A `z` past ±100 m is `E_HEIGHT_RANGE` at `pitch`, as today.

## 2D

| Label | What the plan draws |
|---|---|
| **H1. Dashed hips** (recommended) | each segment between two faces, dashed and thin on `A-ROOF`, like the outline |
| H0. Outline only | nothing new (13 units cheaper) |

RM-D188 limits what heights may draw. With one pitch, the hips are bisectors of the outline: they depend on no pitch and no height. They are outline geometry the author chose by writing `edges`, not a height drawing. A roof plan stays downstream. The owner confirms this reading. Plans without `edges` draw byte for byte as before. `drawCost` becomes 1 plus the number of hip segments, at most 3*E*. `bounds()` stays the ring, since the hips lie inside it, and label placement already skips `A-ROOF`.

## describe(), lint and clear height

There is no `describe()` key and no lint rule, as in RM9.72. The faces are `kind: "roof"`. The clear-height facts and lines (RM9.73, RM9.74) read only `ceiling` patches, which a `polygon` roof cannot declare, so they cannot move. RM9.76 (opening heads against planes) reads these faces once it lands. A `describe --facts roof` view would be a separate card with a named reader.

## 3D (RM9.77)

RM9.77 builds the declared planes downstream, hidden behind the "Roof" toggle (RM-D197). For `edges` faces it needs:

- any simple planar polygon, triangulated (a face can be non-convex at a wall corner);
- a fascia along each eave, a verge face along each verge and nothing along a wall edge;
- `z` from the roof's own storey, so the issue's ground-floor canopy sits at the ground floor plus `z`, not on the tallest wall;
- posts under the canopy that reach above its underside clipped and ledgered, as RM9.77 § 4 does for walls of defaulted height (an authored height pierces the roof, RM-D291).

Write RM9.77's mesher for general polygons so `edges` needs no second one.

## Split with RM9.78

RM9.140 covers one pitch, one eaves height, hips only, on the `polygon` form. RM9.78 (parked) keeps valleys, half-hips (two eave heights), unequal pitches, dormers, and `edges` on the `overhang` form with a lining (clear height would then need non-rectangular lining patches). Each of those lifts a v1 refusal and needs no new spelling.

## Spec bytes

Cap and baseline as in [two-leaf sliding doors](two-leaf-sliding-door.md#spec-bytes): 29,995 of < 30,000; no open PR moves it. Every figure is the rendered spec with the edit applied.

New text (+117; +104 for H0). On the `roof` line, " or `rise up|down|left|right` mono (high side)," becomes ", `rise up|down|left|right` mono (high side) or (`polygon`) `edges eave|verge|wall…`, one per edge from the first point: equal faces fall to the eaves, hips dashed,".

Cuts (same fact elsewhere in the spec):

- **C3**, rule 4: " Host them by rooms (below) or `on <wall> at <pos>` — hosted by construction." (−77). "Start here" says "host each opening by the rooms it joins". The door line's placement carries `on <wall|room.edge> at <pos>`. That such an opening is on its wall follows from its placement.
- **C6a**, `examples/parametric.arch`, embedded verbatim: "  # Entrance doors swing outward throughout this plan (scoped default)." (−72). The file's header says "a scoped `set` rule", the Scripting list says "`set <element>(attr: value)` — scoped default for following elements", and the next line is `set door(swing: out)`. Without this line the plan's SVG and `describe()` are byte-identical (checked), and it has no lint findings to move.

After RM9.144 leaves 2 free: 2 + 149 − 117 = 34 free. On today's base alone: 36 free. No raise. In reserve, if the owner wants them (illustrations of the sentence they follow): **C4**, rule 6's " (`furniture bed id=b1 …`)" (−26), and **C5**, the furniture line's " (a WC is 400x700 on a N/S wall, 700x400 on E/W)" (−48). B would cost +87.

## Byte identity

`test/roof-edges-byte-identity.test.ts`: `allStoreysDigestWithDiagnostics` over every plan that writes no `edges`, baseline from `main`'s `src/` with the test's own digest body (pattern: `test/roof-planes-byte-identity.test.ts`). Only the word `edges` reaches the new resolver path. Editing `examples/parametric.arch` moves no digest. Still, 56 files in the tests, scripts and site read that example, so check each one that reads its text before CI.

## Who does what

**The contributor's PR:** the clause, the faces and checks, the `E_ROOF_EDGES` catalogue entry, the hips' drawing, `transform`, the language reference's roof section, the generated files and the tests below.

**We keep:** the spec text and cuts in a maintainer PR first, the owner's sign-off, review and RM9.77. The contributor may extend RM9.77 to these faces once it lands.

Acceptance tests:

1. The veranda: three faces, the apex and the 0.35 mm hip above, `z` 2991.1 along both wall edges, three hip segments drawn.
2. Hip roof on 8000 × 5000: four faces, ridge 3000 long at `eaves + s · 2500`, derived both in closed form and from the faces.
3. `edges eave verge eave verge` on a rectangle equals `ridge`'s planes, ring for ring and `z` for `z`.
4. `E_ROOF_EDGES` with its span for: an L with a reflex eave corner, a count mismatch, no `eave`, an eave behind another eave's line.
5. An imported file placed turned and mirrored (`test/helpers/d4-oracle.ts`), with the edge words re-indexed.
6. Steps charged before the work; an honest 200-point outline compiles inside the budget.
7. The byte-identity law and `test/spec-forms.test.ts` coverage of `edges`.

## Owner decisions (RM-D247, RM-D249)

1. Option A, `edges eave|verge|wall`.
2. H1: hips are drawn dashed. One-pitch hips are outline geometry, not a height drawing under RM-D188, so they need no opt-in.
3. Cuts C3 and C6a are approved.
4. Rise over run for `pitch` is not in this card.
