# Door and window schedules, paired bifolds and roof pitch

**Defer all three extensions.** The reported plans need a pair of sliding leaves, a window in a
roof plane and a pitched canopy. Each is possible today. The requests below give no example that
requires a roof-window tag, folding stacks at both jambs or a ratio for exterior pitch.

These are design options for [RM9.170–172](../cards.md), measured on `main` at `c46b0d14a`.
Save the following plan as `loft.arch` and run the commands from the repository root.

```arch static
plan "Loft" {
  schedule openings sizes
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=r at (0,0) size 8000x6000 label "Loft"
  door id=d barn on w at 2500 width 2000 slide both swing in open 1
  window id=win on w at 6000 width 1200
  roof overhang 400 wall w ridge x pitch 26 eaves 2400
  roof_window id=rw at (2000,1500) width 680 length 1180
}
```

```sh
npm run -s cli -- compile loft.arch --json -o loft.svg
npm run -s cli -- describe loft.arch --json
npm run -s cli -- lint loft.arch --json
```

Read labels and table cells from the SVG text nodes, model facts from JSON and warnings from
`lint`. Each comparison below starts from the original plan.

**Spec cost.** The measurements use `renderLlmSpec` in `scripts/gen-llm-spec.ts` with the
current examples. Each trial changed only the indicated grammar lines in memory.
The limit in `test/llm-spec-drift.test.ts` is strictly below 30,000 UTF-16 units. UTF-8 bytes are
reported separately.

| Wording in the render | Added units | Added bytes | Total units | Total bytes | Units left |
| --- | ---: | ---: | ---: | ---: | ---: |
| Current and recommended | 0 | 0 | 29,806 | 30,108 | 193 |
| RM9.170 alone | 56 | 58 | 29,862 | 30,166 | 137 |
| RM9.171 alone | 55 | 55 | 29,861 | 30,163 | 138 |
| RM9.172 alone | 56 | 56 | 29,862 | 30,164 | 137 |
| All three together | 167 | 169 | 29,973 | 30,277 | 26 |

These figures reserve no space. If any option reopens, measure the generated spec again and
seek owner approval before spending the margin. First pin the SHA-256 of SVG, `describe()`,
`lint()` and compile diagnostics across all storeys of the existing examples and fixtures on
`main`. Require identical bytes for plans without the new form, including the controls below.

## RM9.170 · Roof windows in the door and window schedule

**What works today.** The plan compiles cleanly. `describe` reports one 2000 mm `barn` door with
`slide: "both"`, a 1200 mm wall window and a separate `roof_windows[0]` with id `rw`, width 680
and length 1180 mm up the slope. The door and window table has two rows.

| Tag on plan | TAG | ROOM(S) | WIDTH (mm) | TYPE | HAND |
| --- | --- | --- | ---: | --- | --- |
| D01 200 | D01 | exterior / Loft | 2000 | barn | - |
| W01 120 | W01 | Loft | 1200 | window | - |

Removing `sizes` gives `D01` and `W01` beside the openings and leaves both rows intact.
Replacing `barn` with `pocket` and removing `swing in` gives one 2000 mm `pocket` row.
Neither leaf count nor slide direction appears in TYPE. The roof window has a dashed outline
but no tag or row. Adding `roof_windows` after `sizes` gives `E_PARSE`.

**Who would need it.** A drafter issuing a sheet may need a row for each roof window.
[#1608](https://github.com/ChanMeng666/archlang/issues/1608) asks for its footprint and 3D
frame. The [maintainer](https://github.com/ChanMeng666/archlang/issues/1608#issuecomment-7749620531)
raised the schedule as a follow-up to the [roof-window design](roof-window.md). The
[sliding-door design](two-leaf-sliding-door.md) keeps one row per doorway.

**Candidate if reopened.** Use `schedule openings [sizes] [roof_windows]`. An opt-in protects
existing sheet layouts and automatic scale choices. Append a separate `RW01` series
after wall windows in element order on each roof's storey. In this plan the tag would
be `RW01 68` and the row `RW01 / - / 680 / roof_window / -`. Use the resolved width.
A roof window has no wall faces to probe and no handing, so put a dash in both cells. Keep
the length in JSON and paired doors on one row.

**Cost and proof.** In the schedule line change `openings [sizes]` to
`openings [sizes] [roof_windows]` and append “`roof_windows` adds RW01… tags and rows.” after
“door/window table.” (+56 units). This wording needs a corresponding change to the
`schedule` table test in `test/llm-spec-drift.test.ts:86`. Its pattern permits one optional
lowercase word and cannot match two modifiers or the underscore in `roof_windows`.
Pin the full `openings [sizes] [roof_windows]` heading and its following colon explicitly,
keeping the existing checks for every other subject. In `scripts/gen-llm-spec.ts` check
both modifiers in order against the vocabulary. Extend the parser, plan flags,
formatter and Plan JSON's dropped-statement record. In `src/opening-schedule.ts` derive tags
from the projected footprint. Count the same rows for sizing, drawing and sheet fit. Charge
placement work and drawing primitives before allocation. Check a roof-only sheet, repeated
ids on different levels, a rotated footprint and a tight sheet with and without `sizes`.
Without the modifier, even a plan containing roof windows must keep its original tags and rows.

**Defer.** Reopen when a drafter supplies a sheet showing the missing tag and the row they
need. A purchase order, for example, might require both width and length.

## RM9.171 · Bifolds that fold to both jambs

**What works today.** Change only `barn` to `bifold`. Compilation exits 2 with
`E_DOOR_KIND_CLAUSE` on `both`. Either `slide left` or `slide right` compiles as one 2000 mm
bifold with two panels folding to one jamb. Replacing the original door with these two lines
also compiles.

```arch static
  door id=a bifold on w at 2000 width 1000 slide left swing in open 1
  door id=b bifold on w at 3000 width 1000 slide right swing in open 1
```

The compile summary lists two 1000 mm doors, the schedule has `D01` and `D02`, and `lint`
reports one `W_OPENING_OVERLAP` for the 0 mm pier at x = 2500. The original `barn` and the
`pocket` variant above both lint cleanly.

**Who would need it.** A designer specifying a centre-opening folding partition needs one
opening with a folding pair on each side. [#1605](https://github.com/ChanMeng666/archlang/issues/1605)
describes two rigid 1000 mm leaves parking on the wall. The original `barn` does that.
[RM9.144](two-leaf-sliding-door.md) explicitly left bifolds out.

**Candidate if reopened.** Allow `door bifold on w at 2500 width 2000 slide both swing in open 1`.
Keep one doorway, one row and the full nominal width. Each half folds two 500 mm panels toward
the same `swing` face. The halves meet at the centre at `open 0` and stack at opposite jambs
at `open 1`. Apply the existing fold angle to both halves. Keep `open` drawing-only.

**Cost and proof.** After “one per jamb.” on the door line insert “Bifold `slide both` folds two
width/4 panels per jamb.” (+55 units). Extend `DOOR_SLIDE_BOTH_KINDS`, signatures and diagnostics.
Use both halves for rendering and `panelReach` in `src/elements/door-panels.ts`. Two tracks,
four panels, two fold circles and the cover need nine primitives. The current pair estimate
of seven in `src/elements/door.ts` would undercount. Verify symmetry, tag clearance, Plan JSON
round trips and one access connection at `open 0`, `0.5` and `1`, including mirrors and rotations.
Keep refusing bifolds on arcs and `slide both` on bypass doors. Check the 3D reader
separately. Its closed `slide both` fallback assumes two slabs and its plan pose keeps bifolds closed.

**Defer.** Reopen with a four-panel hardware drawing and a plan that needs one scheduled
opening. Confirm the panel count, fold face and required clear passage before choosing a symbol.

## RM9.172 · Rise over run for exterior roof pitch

**What works today.** Add `height 2400` after `thickness 200` to expose roof-window heights.
Change only the pitch expression and read `roof_windows[0]` with `describe --json`.

| Roof clause | Sill (mm) | Head (mm) | Meaning |
| --- | ---: | ---: | --- |
| `pitch 500/4000` | 2402.20 | 2404.78 | Division yields 0.125 degrees |
| `pitch 0.125` | 2402.20 | 2404.78 | Same angle |
| `pitch 7.125016348901798` | 2526.82 | 2673.18 | 500 mm rise over 4000 mm horizontal run |

Convert outside the language with `atan(500/4000) × 180/π`. Writing `pitch atan(500/4000)`
gives `E_UNKNOWN_FN`. The run from the wall's outer face (y = −100) to the window centre
(y = 1500) is 1600 mm. The expected centre height, `2400 + 1600 × 500/4000 = 2600` mm,
exactly matches the mean of the third row's sill and head.

The **lining** already takes a ratio. Replace `pitch 26 eaves 2400` with `pitch 45 eaves 2400 ceiling 800`
and run `npm run -s cli -- describe loft.arch --json --facts headroom`. The 1 m lines lie at
y = 300 and 5700 mm. Appending `slope 500/4000` moves them to 1700 and 4300. Changing that
to `slope 1000/4000` gives 900 and 5100. All three give the same exterior sill and head,
3582.81 and 4417.19 mm.

**Who would need it.** A surveyor may have a measured rise and run that change together.
[#1603](https://github.com/ChanMeng666/archlang/issues/1603) gives a 500 mm rise over 4 m
and proposes `pitch 7`. The [polygon study](roof-polygon-pitches.md) puts the wall at about
2991 mm with that rounded angle. A more precise degree value recovers the intended rise along
a 4 m run. The request was for pitched polygon faces.

**Candidate if reopened.** Accept `pitch_ratio 500/4000` wherever `pitch` is legal. The CLI
returns `E_PARSE` today. Require a finite positive dimensionless value and use the quotient
directly as the plane gradient. Reject a zero divisor, a nonpositive result and mixing the two
forms for the same pitch. Preserve the existing height limits and degree path. Reinterpreting
a slash would silently change the first row above.

**Cost and proof.** Insert “Any `pitch <deg>` can be `pitch_ratio <rise/run>` (>0).” before
“Last `status <s>`” on the roof line (+56 units). Carry the choice through grammar, AST,
`src/statement-print.ts` and scaling. Cover `ridge`, `rise`, `edges`, side overrides and dormers
in `src/elements/roof.ts` and `src/elements/roof-dormers.ts`. Verify heights against
`eaves + distance × rise/run` for shallow and steep planes, a parallel lining and an independent
`slope`. Check that roof diffs still report degrees and 3D reads the same resolved surfaces.

**Defer.** Reopen with a measured plan where varying the run invalidates a copied angle, or
a documented tolerance the degree workflow cannot meet. Include a target height and the run
at which to measure it.
