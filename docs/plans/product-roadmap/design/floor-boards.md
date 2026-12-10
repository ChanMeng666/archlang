# Floor boards through an opening

This note is in English for the contributor who proposed the finish in [issue #1323](https://github.com/ChanMeng666/archlang/issues/1323).

RM9.68 proposes a room finish for setting out straight timber boards (RM-D180).
The contributor's plan has a 6,825 mm run through a 1,800 mm archway. A 7,000 mm board spans
the run in one piece. The existing `timber` hatch draws herringbone and `deck` draws staggered
boards. Both take their spacing from the drawing's hatch module (`src/hatches.ts`).

## Setting out the boards

The proposed room clause takes dimensions in millimetres.

```text
floor boards <width>x<length> [joint <gap>] [along x|y|<degrees>] [origin (x,y)]
floor boards 240x7000 joint 1 along y origin (1845,0)
```

- **Width and length** are positive. Width measures the finished board face. Length records
  the stock length for the legend. End joints, staggered rows and board thickness are outside this proposal.
- **Joint** is the non-negative clear gap between long edges. It defaults to zero. The pitch is the face width
  plus the gap. Draw one hairline down the middle of each joint, including a closed joint.
- **Along** gives the board direction. The default is x. Angles run clockwise from +x in the
  plan's y-down coordinates. A half-turn gives the same parallel lines.
- **Origin** lies on a board centreline. It defaults to (0,0) in the authoring frame.
  Inside a `place`, move the origin with the component and turn or mirror the direction with it.

In the example the boards run along y. Centre a board on the opening axis at x = 1845 mm.
The pitch is 240 + 1 = **241 mm**. The nearest seams lie half a pitch away,
at **x = 1724.5 mm and x = 1965.5 mm**. Each room clips the same set of parallel lines to its
own floor. Matching the settings keeps the lines aligned. The floor regions must also cover the
threshold for those lines to continue through it.

## Output

| Output | Proposed result |
| --- | --- |
| SVG | Tile one longitudinal line per pitch in model millimetres with `patternUnits="userSpaceOnUse"`. Anchor the pattern to the resolved origin and direction. Fill each room's hatch region and preserve its label masks. Changing paper scale preserves the model pitch. |
| PNG | Rasterise that SVG through the existing PNG backend so the seams follow the same layout. |
| DXF | Write a native `HATCH` with a `LINE` pattern for each boarded room. Put the definition line's base point on a seam and encode its direction and perpendicular repeat in DXF coordinates. Refuse an unrepresentable or overly dense board field with a diagnostic at the source clause. |
| Native PDF | Show the room and legend swatch with a flat tint. Printed seam lines are an open question below. |
| 3D preview | Map the authored finish to timber in the downstream 3D package. Keep the board layout in the plan drawing. |

The room renderer already builds its hatch from the room ring, including tessellated curves
(`src/elements/room.ts`). The DXF writer already emits pattern definition lines and can increase
the spacing of dense decorative hatches (`src/export/dxf.ts`). Measured boards need the density
check before that adjustment. Read back the base point, direction and pitch in model coordinates
to verify that DXF and SVG put the seams in the same places.

## Implementation checks

- Test the contributor's two-room plan at two paper scales. Check both seam coordinates through
  the opening and the absence of an end joint. Include a rotated and a mirrored placement.
- Preserve all board parameters through `archlang fmt` and a Plan JSON round trip. Give boards
  of the same dimensions, joint and direction one legend row even if their origins differ.
- Pin the SHA-256 byte-identity law for SVG, `describe()` and `lint()` over the existing examples.
  With the legend off, adding boards must leave the measured facts and lint output byte-identical.
  With the legend on, check the added row's sheet-fit effects under SR-D10.
- Use a repeating pattern to bound the work for each room. Check that `drawCost` covers the
  primitives and the sheet budget includes the legend. Charge new evaluation work before allocation.
  Keep `bounds()` tied to the room shape. Use `measures()` for drawing coordinates and lengths
  the bounds omit, including the origin and pitch. Check `MODEL_RANGE_MM` before and after placement.
  Return a diagnostic with a source span for invalid dimensions, negative gaps or out-of-range values.
- Add the form to the generated room synopsis. RM9.69 (#1369, train #1371) brought the spec
  to 29,705 UTF-16 units. `test/llm-spec-drift.test.ts` reserves 150 units for RM9.68, leaving
  144 for other changes. Measure the generated text against the strict limit of 30,000 units.

The implementation is medium risk and needs an independent review. Allow 3–5 engineering days
plus review for the scope above.

## Questions for the contributor

1. Does this match your set-out, with the board centre on the opening axis and the 240 mm width excluding the 1 mm joint?
2. Could you share a small two-room plan with the 1800 mm opening, showing where the room edges meet the wall faces?
3. Do you need seam lines on a printed native PDF, or are SVG and DXF sufficient for setting out the boards?
