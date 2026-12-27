# Outdoor colours by zone (RM9.80b)

**Design only.** [#1383](https://github.com/ChanMeng666/archlang/issues/1383) asks how to tell
two units' paved bays apart on the drawing. [RM-D191](../rulings.md#rm-d191) settled the area
table in RM9.80. This proposal uses the same grouping for paint. Implementation and its tests
belong in a separate change.

**Recommendation.** Write `zone unit8 "Unit 8" fill "#b9d9fa" { … }`. The innermost zone the
author wrote decides the ground colour. If it omits `fill`, the surface keeps its usual tint.
With `legend` or `legend all`, each zone that colours at least one surface gets one solid swatch
beside its name. The pattern still tells the reader what the ground is made of.

## Which surfaces take the colour?

- Extend the existing header to `zone <id> ["Label"] [fill "#rrggbb"] { … }`. The id stays
  mandatory. Read `fill` only in that slot, once. A zone named `fill` and `let fill = 1` keep
  their meanings. Keep the existing statement positions, scope, ids, transforms and
  `level` rules. A zone still has no shape.
- Accept one string literal containing `#` followed by exactly six ASCII hex digits.
  Quotes keep `#` out of the comment syntax. Compare and paint in lowercase, preserving
  the spelling in `archlang fmt`. Report `E_PARSE` at a malformed value (including `"#abc"`,
  alpha or `"url(#x)"`) and `E_DUP_CLAUSE` at a second `fill` in the same header.
- Use the storey and the full dotted path returned by the schedule's `groupingZone` rule
  (`src/sheet-tables.ts`). Skip trailing implicit `place` namespaces. Stop at the first
  authored zone **before** looking for a colour. An unfilled child therefore blocks its
  parent's tint. This keeps a shared aisle out of a unit's colour even when drawn inside
  that unit's block. Unzoned surfaces keep their normal tint.
- Reopening a path merges its members as today. The first declaration still determines its
  label and order. The first explicit fill applies to the whole group, including earlier
  members. Omission or the same RGB on a later declaration is harmless, including in a
  `for`. Reject a different RGB with a proposed `E_ZONE_FILL_CONFLICT` at the later value
  and a related span at the first. Removing the conflicting clause restores one colour.
- Include **every** drawn `outdoor`, even an anonymous one. The existing `id=` or `label`
  filter applies only to `schedule outdoor`. Filling a room-only zone draws nothing extra.
  Room fills, floor finishes, measured areas, zone roll-ups and schedule membership stay
  unchanged. Colour implies no use, ownership right, parking space or count.

## Paint and legend

In `src/elements/outdoor.ts`, use the literal in place of `theme[spec.tint]` on the first
polygon of the existing ring. Retain the hatch above it, edge, labels, rails, step footprint
and drawing order. A balcony gets the tint without a hatch. Overlaps need no
new clipping, union or bounding rectangle.

Resolve the usual palette first (defaults, named base, `theme from`, source overrides,
`style outdoor`, then `CompileOptions.theme` for keys it supplies). For example,
`style outdoor { fill: … }` sets the paving tint, leaving the lawn and water keys alone.
**The zone literal is local paint outside those keys.** It wins on that polygon and its
swatch even under `--theme`. A single zone can then span paving and lawn with one colour.
`mono` therefore still shows explicit zone colours. For a black-and-white copy, omit the
zone fills. Authors choose the contrast against hatch and label ink. The renderer adds
no blending or palette keys.

Append the zone rows after existing entries in first zone declaration order on each page.
Keep material rows and their normal pattern swatches ([RM-D215](../rulings.md#rm-d215)).
A zone row pairs a solid, outlined swatch with the first declaration's label. Use
`writtenLabel` with the dotted path as fallback for an absent or empty label. Clip the
name to `charsIn(LEGEND_NAME)` (17 Latin cells) with the table's `clip` rules below.
Any shortened name ends in `...` within that width. Escape the result as usual. Key each
row by `(zone, path)` within its page, separate from material and `sheet text` keys. Equal
colours, labels or clipped names never merge paths. There is no row for a parent with only
child-owned surfaces. With no legend request, or in `drawingOnly`, keep the colour on the
plan and omit the legend. A schedule is optional throughout.

SVG, PNG and PDF use the same flat paint. DXF keeps its ByLayer colours, material hatches,
swatch outlines and names, so it cannot convey the RGB distinction. Text and 3D gain no
colour channel. Plan JSON already reports dropped zones. Keep that loss visible and add
no area or colour fields to `describe()`.

## Acceptance cases for the implementation

The first three inputs use proposed syntax. In each, assert the paint on the specified
rings and the ordered legend entries separately. A matching hex string somewhere in the
SVG could come from the swatch alone.

### 1. A nested zone with no fill keeps the usual tint

```arch static
plan "Courts" {
  units mm
  legend
  style outdoor { fill: "#ebebeb" }
  zone court "Court" fill "#ffd5a3" {
    outdoor paving id=apron at (0,0) size 2000x2000
    zone east "East" fill "#b9d9fa" {
      outdoor paving id=pad at (2000,0) size 2000x2000
    }
    zone shared {
      outdoor paving id=aisle at (4000,0) size 2000x2000
    }
    room id=office at (0,3000) size 4000x3000
  }
}
```

Expect `apron` in `#ffd5a3`, `pad` in `#b9d9fa` and `aisle` in `#ebebeb`. The legend reads
`paving`, `Court`, `East`. The office keeps its room fill and 12 m² centreline area. Remove
`apron` and the Court swatch disappears while both children keep their colours.

### 2. Two zones share a material and use different colours

```arch static
plan "Two units" {
  units mm
  legend
  zone u8 "Unit 8" fill "#b9d9fa" {
    outdoor paving id=s12 at (0,0) size 2500x5000
  }
  zone u9 "Unit 9" fill "#ffd5a3" {
    outdoor paving id=s13 at (2500,0) size 2500x5000
  }
}
```

Expect one `paving` row and one shared `hatch-paving` pattern. The left bay and Unit 8
swatch use `#b9d9fa`. The right bay and Unit 9 swatch use `#ffd5a3`. Set both fills to blue
and both zone rows remain. Drop `legend` and both bays retain their paint without a table.

### 3. Three surfaces use one swatch

```arch static
plan "One unit" {
  units mm
  legend all
  schedule outdoor
  zone u8 "Unit 8" fill "#b9d9fa" {
    outdoor paving id=s12 at (0,0) size 2500x5000
    outdoor driveway id=s13 polygon (5000,0) (7500,0) (7500,5000) (5000,5000)
    outdoor lawn at (0,6000) size 2000x1000
  }
}
```

Expect all three surfaces in `#b9d9fa`. The legend body reads `grass`, `paving`, `tarmac`,
`Unit 8` exactly once each. The schedule lists only `s12` and `s13`, each 12.50 m², with
a subtotal and total of 25.00 m². The anonymous lawn brings `totals.outdoor_area_m2` to 27.00.
Adding `label ""` to the lawn adds its schedule row by id and leaves the legend unchanged.

### 4. Existing zones without fill keep every byte

```arch static
plan "Existing sheet" {
  units mm
  theme blueprint
  legend
  schedule outdoor
  zone u8 "Unit 8" {
    outdoor paving id=s12 at (0,0) size 2500x5000
    zone garden { outdoor lawn at (0,5000) size 2500x1000 }
  }
}
```

Expect `#0c4074` on the paving and `#0d4270` on the lawn under `blueprint`, with only
`grass` and `paving` in the legend. Every input without
a zone fill must keep its output byte for byte, including all other export formats.
Compare **the same source** on pre-feature main and the implementation, keeping the
zone wrappers and schedule. Pin every page's SVG, `compile().diagnostics`, `describe()`
and `lint()` with
`allStoreysDigestWithDiagnostics` as in `test/schedule-outdoor-byte-identity.test.ts`.
Require exact equality for this input, all existing examples and
`test/site-fixtures/parking-1383.arch`. Keep the fixture untouched. In a separate in-memory
copy, colour all six zones. Expect six extra legend rows, the same 36 schedule rows
and 829.38 m² total (`test/site-parking-fixture.test.ts`).

### Additional checks

For cases 1–3, compare facts against a copy with each new clause replaced by the same
number of spaces to preserve spans. On paper, count extra legend rows in sheet fit.
Under SR-D10, allow only `fits`, `drawing_fits`, the automatic denominator and matching
`scale`, `W_SCALE_OVERFLOW` or `W_DRAWING_OVERFLOW` to change for sheet fit. List each
move and check drafting lint separately.

- Rotate or mirror two placements inside a filled zone. Expect one row. Put the filled
  zone inside the component instead and expect two distinct qualified paths.
- Repeat the id on different levels with different fills. Each page gets its own swatch.
- Reopen a path in a loop. Expect one row even with repeated fills. Change one reopening
  to a different colour and check the two diagnostic spans.
- Check empty, duplicate, CJK and 60,000-character names. Expect a path for `""`, one
  bounded line per used path and no change to the source label in `describe()`.

## Cost and integration

**Drawing.** There is no new surface primitive, vertex, pattern definition or pass over a
ring. Keep `outdoor.drawCost`, bounds and measures intact. Let `K` be the number of used
coloured paths on a page requesting a legend. The existing `storeyPassUnits` in
`src/draw-budget.ts` allows **5 units per ordinary row** for at most a separator, a filled
frame and a name here. Add `5K` to the estimate, plus 4 only if a previously absent
legend now draws (e.g. a balcony alone with `legend`). Count the caption once in
`legendRowCount`. With 5,000 distinct filled zones each holding one plain paving
rectangle on one storey, `legend` and no other charged passes, the estimate is
`5,000 × (5 + 4) + 4 + 5 × (1 + 5,000) = 70,009` units, including one material row.
Across storeys, `MAX_DRAW_UNITS` admits 300,000 units. At 300,001 an otherwise
valid plan gets `E_DRAWING_LIMIT` from `compile()` before drawing. Keep the full-sheet
estimate even for `drawingOnly`.

**Resolution.** Record the optional value on `ZoneNode` and the resolved zone ledger.
Without a fill, skip the new indexing, charges and optional fields. Otherwise, before
sheet fit, resolve the written owner per path in declaration order (an instance reuses its
parent's owner), visit elements once to mark used owners, then emit rows in ledger order.
Share these results between outdoor paint, `legendEntries`, `planLegend` (including
`finish`), `planTableRows`, `planTableWidth`, the drawing budget and `toScene`. Include a
zone-only legend in the empty-table decision. A colour lookup must work without
`annotate` and without computing schedule areas.

For `Z` paths and `E` resolved elements this takes `2Z + E` visits and at most `K`
new legend entries per derivation. `K` cannot exceed the number of outdoor
surfaces (at most 5,000 per storey). Empty zones still cost work. Charge each visit,
path segment and string unit processed, and each new index or list item **before**
allocation against `MAX_EVAL_STEPS` (5,000,000, `E_STEP_LIMIT`). Never scan all surfaces
for each zone. In the 5,000-rectangle case expect 15,000 visits and 5,000 entries. Test
the step meter and actual Scene node count on that input and at both drawing-limit boundaries.

**Legend text.** Read up to 64 Unicode code points per name, advancing by whole characters
(at most 128 UTF-16 units). Compare the consumed offset with the original length to remember
whether more text follows. Avoid materialising the full name as an array. If the scan stopped
early **or** the prefix exceeds 17 cells, take the overflow path of `clip` in
`src/sheet-tables.ts` once. Reserve three cells for `...`, use `fitEnd` and `cutAt` on the
remaining 14 cells to avoid splitting a surrogate pair, then append the marker. A shortened
prefix that fits still needs the marker. Test an astral character across the old 64-unit
boundary, one straddling the width cut, a long run of combining marks and an exact 17-cell
name. The last stays intact.

**Spec size.** At `c46b0d14a`, `spec.llm.md` is 29,806 UTF-16 units. The strict
`< 30,000` gate leaves 193. These two proposed rendered lines replace the existing
`zone` and `legend` lines in place (shown together here).

```text
zone <id> ["Label"] [fill "#rrggbb"] { … }  # Group a wing anywhere a statement fits, even in `level`. Same scope, ids and geometry. Nests (`zone west { zone galleries { … } }` → `west.galleries`). Innermost written zone alone tints `outdoor` under the hatch. `zones[]` (path/rooms/floor_area_m2) rolls rooms UP, so sums double-count. `describe --zone <path>` selects one wing
legend [all]  # Hatches, status, window kinds, one row per zone tinting ground (`all` adds fixtures)
```

The zone line goes from 405 to 376 units and the legend line from 73 to 100. Together
they save 2, projecting **29,804 units**, 195 spare (4,390 whitespace-separated words
before and after). This is a text substitution estimate. For implementation, edit
`STATEMENT_GRAMMAR` in `scripts/gen-llm-spec.ts`, exercise the new clause in
`test/spec-forms.test.ts` and remeasure the generated spec on current main. Qualify
the language reference's “a zone draws nothing” rule for explicit fills.

## Alternatives considered

| Alternative | Benefit | Cost on the two-unit plan |
| --- | --- | --- |
| Put `fill` on each `outdoor` | Individual exceptions are easy. | Repeats the colour on every bay. A unit with two colours has no single swatch to show. |
| Put a path-to-colour map in `theme` | Swap palettes without editing geometry. | Authors must repeat dotted paths and disambiguate levels and instances. Changing themes could change which rows the sheet reserves. |

Prefer the zone header. The author already groups the bays there for the area table,
so changing one literal updates every member and its swatch together.
