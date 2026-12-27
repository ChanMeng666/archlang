# One roof over several exterior walls (RM9.202, part a)

**I recommend an ordered wall list.** Change just `wall wn` to `wall (wn,we,ws,ww)` on the roof.
The author chooses the circuit and the first edge. An extra wall at a corner or around a
courtyard cannot redirect the roof. The owner decides the syntax and spec cost. All three
forms below are proposals.

In [#1370, point 5](https://github.com/ChanMeng666/archlang/issues/1370#issuecomment-7781052492)
the exterior walls were 400, 415 and 420 mm thick. The author redrew them as one wall to get
an overhang. The [correction](https://github.com/ChanMeng666/archlang/issues/1370#issuecomment-7798461627)
keeps that request and gives the lining height at the inside face. Part (b) stays parked.

## What the CLI accepts today

At `main` `c46b0d14a`, the corrected [two-storey example](../../../../test/fixtures/roof-planes/measured-living-room.arch)
compiles with one closed 420 mm wall per storey. This reduction uses its centreline dimensions
and slope. The assignment of the three thicknesses to sides is illustrative.

```arch static
plan "Separate walls" {
  units mm
  wall id=wn exterior thickness 400 { (0,0) (4485,0) }
  wall id=we exterior thickness 415 { (4485,0) (4485,7540) }
  wall id=ws exterior thickness 420 { (4485,7540) (0,7540) }
  wall id=ww exterior thickness 400 { (0,7540) (0,0) }
  roof overhang 400 wall wn rise up pitch 37 eaves 1250 ceiling 1340 flat 2240
}
```

Save as `split.arch` and run `npm run -s cli -- compile split.arch --json`. Each row starts
from that source. Keep the pitch and lining unless replacing the whole roof.

| Change | Exit | Observed result |
|---|---:|---|
| None | 2 | `E_ROOF_WALL` on line 7, wall "wn" is not a closed ring |
| Add `close` to the two points of `wn` | 2 | `E_ROOF_WALL`, at least three points required |
| Give all four walls thickness 420 | 2 | Still `E_ROOF_WALL` |
| Omit `wall wn` | 2 | `E_ROOF_AMBIGUOUS`, no closed exterior wall |
| Use `wall (wn,we,ws,ww)` | 2 | `E_PARSE`, expected an identifier at `(` |
| Use `ring from wn` or `ring auto` | 2 | `E_PARSE` for unknown statement `ring`, then `E_ROOF_AMBIGUOUS` |
| Replace the walls with `wall id=ring exterior thickness 420 { (0,0) (4485,0) (4485,7540) (0,7540) close }` and use `wall ring` | 0 | Accepted, but changes the wall faces |
| Replace the whole roof with `roof polygon (-600,-600) (5092.5,-600) (5092.5,8150) (-600,8150)` | 0 | Correct outline, four original walls |
| Use that polygon with the original tail starting at `rise up` | 2 | `E_ROOF_CEILING`, no wall to measure from |

**A courtyard can silently get the roof.** Omit `wall wn` and insert this wall before the roof.

```arch static
  wall id=court exterior thickness 200 { (1000,2000) (3000,2000) (3000,4000) (1000,4000) close }
```

Compilation succeeds. `npm run -s cli -- describe split.arch --json --facts depends --select depends`
gives the roof `"hostWallId": "court"`. In [`selectRing`](../../../../src/elements/roof.ts),
omission selects the sole standing closed `exterior` wall, excluding derived inner rings.
A hand-written courtyard can qualify. Zero or several candidates give `E_ROOF_AMBIGUOUS`.
An explicit `wall <id>` looks up just that wall on this storey, with no category filter.
It gives `E_ROOF_WALL` for an unknown or demolished wall, a missing `close`, or fewer
than three points. Keep both paths unchanged.

## Three choices for the same slot

Each is an alternative in the existing selector slot after `overhang <mm> [verge <mm>]`.
Combining selectors or adding one to `roof polygon` is a syntax error. The walks in B and C
use exact endpoints of standing exterior walls on this storey. A failed walk from a named
wall gives `E_ROOF_WALL`. Failed automatic selection gives `E_ROOF_AMBIGUOUS`.

| Input after `roof overhang 400` | How to find the circuit and number its edges | Trade-off |
|---|---|---|
| **A** `wall (wn,we,ws,ww)` | Take whole walls in list order, starting with the first. Reverse individual paths to meet. Prefer the first wall's written direction if both work. | More ids to maintain. Splitting a wall requires a list edit. A branch outside the list is harmless. |
| **B** `ring from wn` | Start along `wn` as written. Walk its connected exterior walls by matching endpoints. Require a unique continuation at every joint. | One stable id can survive edits elsewhere. A spur at a joint breaks the walk even when the intended circuit looks obvious. |
| **C** `ring auto` | Every eligible path must belong to a simple circuit. Select the one circuit that strictly contains all others. Start with its first wall in declaration order, in its written direction. | No ids. A second building makes selection ambiguous. Reordering declarations can change which segment receives the first `edges` word. |

| Case | A · List | B · From one id | C · Automatic |
|---|---|---|---|
| The four walls above | Uses each listed thickness | Finds the same four from `wn` | Finds one outer loop with the same offsets |
| Missing east wall | Missing id or incomplete list → `E_ROOF_WALL` | Walk stops → `E_ROOF_WALL` | Open component → `E_ROOF_AMBIGUOUS`, even if the court closes |
| Last end at (0,1) instead of (0,0), no grid | Reject at the last join | Reject at the free end | Reject the open component |
| Closed court inside a closed perimeter | Only the listed ring | Only the named wall's ring | Choose the containing ring. Reject touching, crossing or disjoint outer rings |
| A closed recess in the perimeter | Follow the listed turns | Follow the connected turns | Preserve the concavity |

A door or window cuts the wall's material, leaving its centreline continuous in all three.
A recess that the offset closes must fail the outline check. One roof still describes one
outline. Selecting the outside spans the court. An open-to-sky court requires separate
roof pieces, since these forms add no hole.

## Contract for A

- Parse the parenthesised list only in the roof's `wall` slot. Keep the existing lookahead
  for a following wall declaration and the wrapped `wall <id>` form. Reject an empty list,
  trailing comma or second selector at parse time. A singleton `wall (ring)` delegates to
  `wall ring`, including its closure check.
- For two or more ids, resolve distinct, standing, open `exterior` paths on the roof's
  storey. Use resolved ids, including instance prefixes. Join endpoints exactly after
  ordinary evaluation, transforms and grid snapping. Never bridge a gap, sort the list,
  trim to an intersection or reverse the actual wall and its openings.
- Require one simple centreline cycle with at least three effective corners. Use every
  selected segment once. Reject a repeated id, backtrack, branch, self-touch, crossing,
  second circuit or unmatched end with `E_ROOF_WALL`. An invalid member points at its
  id. For a failed join, point to the offending pair. For example, the last end of
  `ww` at (0,1) must meet the start of `wn` at (0,0). Correct the endpoint or the
  list order. Giving each two-point wall `close` cannot repair it. Never fall back to
  inference.
- Keep `E_ROOF_CURVED` for an arc and `E_ROOF_OVERHANG` for a nonpositive projection.
  Determine outward normals from the assembled winding. For each edge of thickness
  `t`, offset its centreline by `t/2 + overhang` and intersect consecutive offset lines.
  On gable ends substitute `verge` when written. Keep fractional results. Reject a
  crossing or collapsed outline with `E_ROOF_SELF_INTERSECT`.
- On a straight run keep the current collinear simplification for equal thickness.
  A change of thickness halfway along a straight line gives parallel offset lines that
  never meet. All three designs should refuse that join with `E_ROOF_WALL` and
  explain the step. Use `roof polygon` for an outline with a step and no lining.
  For `edges`, keep one word per nonzero segment in traversal order before merging
  runs and preserve today's `E_ROOF_EDGES` checks.

### Worked example

```arch static
  roof overhang 400 wall (wn,we,ws,ww) rise up pitch 37 eaves 1250 ceiling 1340 flat 2240
```

All distances are in mm. The roof bears on each outer face. The lining starts at each
inner face. Moving the eaves line farther out changes neither datum.

| Edge | Thickness | Outer face | Inner face | Eaves line |
|---|---:|---:|---:|---:|
| `wn` | 400 | y = −200 | y = 200 | y = −600 |
| `we` | 415 | x = 4692.5 | x = 4277.5 | x = 5092.5 |
| `ws` | 420 | y = 7750 | y = 7330 | y = 8150 |
| `ww` | 400 | x = −200 | x = 200 | x = −600 |

For `rise up` the low side is `ws`. Check 1250 at y = 7750 and 1340 at y = 7330.
The 2 m line is at y = 7330 − 660 / tan(37°) ≈ 6454.15. The flat begins at
y ≈ 6135.66. Changing only `overhang` to 450 moves the right outline to x = 5142.5
and leaves the support and lining fixed. Changing only the thickness of `we` to 420
moves its outline to x = 5095 and its inner face to x = 4275.

Keep the existing shape restrictions on `ridge`, `rise`, `edges` and `dormer`.
Use the actual face on each side for roof and lining patches, dormer depth and
`E_ROOF_CEILING` checks. For example, on a symmetric `ridge x` the outer faces
give y = 3775 for the ridge. Equal lining slopes and heights meet at y = 3765
without a flat. Using one thickness for all four sides loses both shifts.

### What must travel with the ring

Keep the assembled centreline and each segment's wall id, direction and thickness
on the roof. Adding a synthetic wall to the plan would double-count walls and could
change opening hosts. Keep `RRoof._follows` and `hostWallId` for a single host. For several, expose
all authored ids in the roof's `depends.elements[].on` (sorted) and keep the ordered
hosts separately. Pointing at the first wall alone would give downstream readers an open line.

Use one test for whether a roof follows walls, covering both the single id and the
ordered list. Use membership for a question about a particular wall and the assembled
centreline for a question about the enclosed floor. The roof's own `ring` is the
projected outline, which includes the overhang. Keep openings on their original walls.

The repository search for `_follows` and the public `hostWallId` at `af72b6173` gives
these changes for implementation. Line numbers refer to that revision.

| Reader or writer | What to carry |
| --- | --- |
| `src/ast.ts`, `src/elements/roof.ts:226,1181,1227,1315`, `src/ir/types.ts:920`, `src/statement-print.ts:339` | Keep each reference and span for rename, print in traversal order and namespace every member on transform. Preserve the single-wall path. |
| `src/ir.ts:2656,2685–2687` | Include every named and resolved wall in the dependency walk, including the checks for a refused wall. An error in the last member must reach the roof. |
| `src/analyze/depends.ts:420`, `src/analyze/placement-written.ts:595` | Expose the full set in `on` and preserve the written order for placement. Reserve the cost of the ordered hosts before optional detail so a budget omission of `on` cannot lose the support. Never emit a partial ring. |
| `src/impact.ts:1795–1796`, `src/analyze/keep-facts.ts:748`, `src/cli/commands-analyze.ts:361` | Follow every host in keep facts. Count the roof once in the CLI's linked elements even when `on` is omitted. In impact, emit one `host` edge per member and exclude those ids from `on` edges. |
| `src/id-deltas.ts:95`, `src/impact-geometry.ts:141–142` | Use the same test for wall support in the comparison key and its explanation. Switching from one wall to several retains support. Switching to a polygon loses it. |
| `src/analyze/carried-roof.ts:207`, `src/analyze/headroom.ts:439,455–456`, `src/analyze/roof-valleys.ts:922,927` | Carry one closed support across storeys. Use it for bearing, lining, corners and valley joins. Replace the single half-thickness with the value at the relevant edge, including downstream in `src/analyze/stair-plain-roof.ts`. |
| `src/lint/roofs-above.ts:47,124`, `src/describe/lift-headroom.ts:134` | Recognise the circuit both when checking whether a roof could carry up after a budget stop and when including this storey's own roof over stairs. Bound lift clearance by the supporting circuit. |
| `src/lint/rules/opening-head.ts:525–565`, `src/lint/rules/roof-conflict.ts:143` | Check opening hosts against all members of both roofs at a junction. Use the full circuit for inside tests and compare complete centrelines for shared support. Sharing one wall is insufficient. |
| `src/overlays/headroom.ts:171`, `src/overlays/ridge-line.ts:120` | Label the roof as an overhang and intersect the ridge with the listed walls. Keep unrelated walls out of the cut. |

In `packages/archlang-3d/src/`, `adapter/adapt.ts:153` reads the public dependency
report. Pass the ordered hosts through `scene3d/build.ts` (`roofWalls` and plane rebuilds),
`scene3d/roof.ts`, `scene3d/types.ts` and `scene3d/validate.ts`. Validate each member on
its storey. Use all members for flat roof support in `mesh/flat-roof.ts:97,190,211` and
the wing's wall face in `mesh/roof.ts:892`. A missing scalar id alone must never send a
listed roof down the polygon path.

Keep the single-host controls in `test/headroom-ridge-line.test.ts`, `test/roof-planes.test.ts`,
`test/roof-storeys.test.ts`, `test/roof-valleys.test.ts` and `test/wall-status.test.ts`.
Add a listed ring whose last wall changes and check its impact chain, the upper-storey
stair and lift, the ridge and the 3D support. Compare a polygon with the same outline
to catch a mistaken test for support.

Index walls once per storey when a list is present. Charge the index, each reference,
segment, offset and emitted dependency before allocation. Try at most two linear
walks of the list. Keep the metered polygon intersection checks, coordinate and
drawing limits. Report the first bad join without expanding the entire list.
Long chains and repeated ids must stay within the existing step budget.

## Byte identity and evidence for implementation

**Existing inputs.** For every example and storey, pin the pre-change SHA-256 using
`allStoreysDigestWithDiagnostics` (SVG, default `describe()`, `lint()` and compile
diagnostics). Include named and inferred roofs, the courtyard above, a wrapped
selector, a following wall declaration and legacy errors. No changed pins.
On the corrected two-storey fixture, `wall (ring1)` and `wall (ring2)` must also give
the original payload. For comparisons between spellings, pad the shorter source with
spaces to keep later byte spans fixed.

**Same geometry.** Keep the four walls fixed. Compare `roof overhang 400 wall (wn,we,ws,ww)`
against the mixed-wall polygon above byte for byte on that same payload. Then add back
the original pitch and lining. With all thicknesses set to 420, require byte-identical
ordered roof vertices and surface data against the single 420 mm ring. Splitting a wall
changes wall records, so this second comparison covers the roof geometry.
Repeat with a reversed member, a mirror, a quarter turn, another storey, a window
and an extra collinear vertex. A missing member, 1 mm gap or straight thickness
step must fail. Restoring the endpoint must compile. Check the mixed case against
the face table independently, including the half millimetre.

**Measured controls.** On today's CLI, the 420 mm control and the same
wall with `roof polygon (-610,-610) (5095,-610) (5095,8150) (-610,8150)` give
byte-identical default SVG and `compile`, `describe` and `lint` JSON. The mixed-wall
polygon also produces 1,852 SVG bytes, but the bytes differ. Its `bbox_outer` is
4892.5 × 7950, versus 4905 × 7960 for the redraw. No single uniform wall can
preserve all three thicknesses. Equal drawings alone also cannot prove a lining.
To reproduce, compare `compile --json`, `describe --json` and `lint --json` for each
source and compare the SVG files written with `compile -o`. These observations use
only existing syntax.

## Spec cost for the owner's decision

At `c46b0d14a`, `spec.llm.md` has 4,390 whitespace-separated words, 29,806 UTF-16
code units and 30,108 UTF-8 bytes. The [cap](../../../../test/llm-spec-drift.test.ts)
is strictly below 30,000 **UTF-16 units**, leaving 193. Each row measures one
alternative applied in memory to the rendered `roof` line. Replace `[wall <id>]`
with the first line of the pair and insert one space and the second line immediately
after “the named `wall`”.

```text
[wall <id>|wall (<id>[,<id>]…)]
or listed exterior walls (in order, match ends exactly, reverse as needed, thickness per edge, constant on straight runs)

[wall <id>|ring from <id>]
or `ring from` one wall along its unique exterior loop (exact endpoint joins, thickness per edge, constant on straight runs)

[wall <id>|ring auto]
or `ring auto` for one outer exterior loop (exact endpoint joins, no open chains, thickness per edge, constant on straight runs)
```

| Choice | Added words | Added UTF-16 units | Added UTF-8 bytes | Resulting units | Units left |
|---|---:|---:|---:|---:|---:|
| A · List | 20 | 142 | 144 | 29,948 | 51 |
| B · From one id | 22 | 140 | 140 | 29,946 | 53 |
| C · Automatic | 22 | 139 | 139 | 29,945 | 54 |

A costs three units more than C and needs no new keyword or search for the outside.
I recommend exact endpoint matches and refusing thickness changes on straight runs.
The owner decides the form and spec wording before implementation. Recount the
generated spec then. This draft adds zero spec bytes and changes no cap.
