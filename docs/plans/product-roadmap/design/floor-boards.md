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
own floor. The opening's threshold strip carries the boards when the rooms on both sides
declare an identical `floor boards` spec (same size, joint, direction and origin). The strip
draws as it does today in every other case. Each room fills its own wall-centreline box, so
under an opening the two floors meet at the wall axis, as every floor hatch does. A room drawn
to the wall faces leaves the threshold blank; that limit is shared by all floor hatches and is
not part of this change.

## Output

| Output | Proposed result |
| --- | --- |
| SVG | Tile one longitudinal line per pitch in model millimetres with `patternUnits="userSpaceOnUse"`. Anchor the pattern to the resolved origin and direction. Fill each room's hatch region and preserve its label masks. Changing paper scale preserves the model pitch. |
| PNG | Rasterise that SVG through the existing PNG backend so the seams follow the same layout. |
| DXF | Write a native `HATCH` with a `LINE` pattern for each boarded room and each qualifying threshold strip. Put the definition line's base point on a seam and encode its direction and perpendicular repeat in DXF coordinates. Refuse an unrepresentable or overly dense board field with a diagnostic at the source clause. |
| Native PDF | Show a flat tint for the boarded floor and legend swatch. |
| 3D preview | Map the authored finish to timber in the downstream 3D package. Keep the board layout in the plan drawing. |

The room renderer already builds its hatch from the room ring, including tessellated curves
(`src/elements/room.ts`). The DXF writer already emits pattern definition lines and can increase
the spacing of dense decorative hatches (`src/export/dxf.ts`). Measured boards need the density
check before that adjustment. Read back the base point, direction and pitch in model coordinates
to verify that DXF and SVG put the seams in the same places.

## Implementation checks

- Test the contributor's two-room plan at two paper scales. Check both seam coordinates through
  the opening and the absence of an end joint. Check that an opening with mismatched specs or
  a boarded room on just one side keeps its current threshold drawing. Include a rotated and
  a mirrored placement.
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
- Add the form to the generated room synopsis. RM9.69 brought the spec
  to 29,705 UTF-16 units. `test/llm-spec-drift.test.ts` reserves 150 units for RM9.68, leaving
  144 for other changes. Measure the generated text against the strict limit of 30,000 units.

The implementation is medium risk and needs an independent review. Allow 3–5 engineering days
plus review for the scope above.

## Confirmed set-out and acceptance case

The contributor confirmed that the origin is on a board centreline and that a 240 mm face
with a 1 mm joint gives a 241 mm pitch. SVG and DXF are sufficient for set-out. Their print
workflow converts the SVG to PDF, so native PDF can use a flat tint. The contributor supplied
the two-room plan below. [Contributor's reply](https://github.com/ChanMeng666/archlang/issues/1323#issuecomment-7592200475)

```arch static
# Two rooms, one board field through an 1800 mm archway.
# Rooms are wall-centreline boxes; the comments give the clear faces.
plan "Boards through an archway" {
  units mm
  scale 1:50
  north up
  level 0 "EG" {
    # Stube: clear x 140-3545, y 6035-8835
    room id=st at (0, 5895) size 3685 x 3015 label "Stube" uses living
    # Wohnzimmer: clear x 140-4945, y 8985-12860
    room id=wz at (0, 8910) size 5085 x 4090 label "Wohnzimmer" uses living
    walls from rooms exterior 280 partition 150
    window at (0, 6810) width 1150 wall exterior
    window at (3615, 13000) width 1060 wall exterior
    door double at (0, 10985) width 2000 wall exterior swing into wz
    # Archway x 945-2745 in the 150 mm partition, threshold y 8835-8985, axis x 1845
    opening at (1845, 8910) width 1800 wall partition
  }
}
```

Give both rooms `floor boards 240x7000 joint 1 along y origin (1845,0)`. The opening spans
x = 945 to 2745 mm and its threshold strip spans y = 8835 to 8985 mm. The seams at
**x = 1724.5 and 1965.5 mm** must be continuous from **y = 6035 to 12860 mm** through the
threshold, with no end joint along the 6825 mm run. The strip carries eight seams at
x = 1001.5, 1242.5, 1483.5, 1724.5, 1965.5, 2206.5, 2447.5 and 2688.5 mm.
DXF uses y-up coordinates, so the same seam x values apply and the test run spans
y = −6035 to −12860 mm.
