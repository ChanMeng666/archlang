# PNG size for drawings without paper

## Proposed default

For a single page from `archlang compile -f png` with no `paper`, no explicit
`--width` and no explicit `--scale`, fit the longer edge to **4,000 pixels**
without enlarging the drawing. This is a proposal. Current exports keep their size.

Use the final SVG page width and height, including margins. For positive page
dimensions `w` and `h`, take `min(1, 4000 / max(w, h))` as the uniform scale.
Apply it before allocating the raster. Check both pixel dimensions after rounding
up, with at least one pixel on each axis. If rounding would put the long edge
above 4,000 pixels, lower the scale to fit. A width limit alone leaves a tall
drawing unbounded.

| Native page in pixels | Proposed output in pixels |
| --- | --- |
| 3,999 × 2,000 | 3,999 × 2,000 |
| 4,000 × 2,000 | 4,000 × 2,000 |
| 4,001 × 2,000 | 4,000 × 2,000 |
| 23,000 × 23,000 | 4,000 × 4,000 |
| 6,000 × 24,000 | 1,000 × 4,000 |

### Memory and compatibility

A page without `paper` currently starts at one pixel per millimetre.
`src/backends/png.ts` accounts for two four-byte buffers per pixel.
A 23,000 × 23,000 pixel page needs 4,232,000,000 bytes for those buffers alone.
At the current billion-pixel guard they need 8 GB. A 4,000 pixel square needs
128 MB. These figures exclude the encoder, fonts and the drawing itself.

Offer the fit as an opt-in first. Report the chosen pixel dimensions and how
to recover native size with `--scale 1` before changing any successful implicit
export. A default change needs a separate compatibility decision. Preserve
paper sizing, explicit width and scale (including 1), the existing oversized
request error, and the separate defaults for preview, combined levels and MCP.
Test both page orientations, the one-pixel boundary above, and byte identity
for unchanged sizes before adoption.

## Four checks on main

These results use revision `c46b0d14a`. Dimensions below are in millimetres
unless stated otherwise.

### Overlapping rooms and total floor area

Place a 3,000 × 1,000 room at (0, 0) and a second room at (2,000, 0) of the
same depth. Vary the second width across 1,999, 2,000 and 2,001. All three
plans report `W_ROOM_OVERLAP` and display 4 m². Counting the shared strip
once gives the following `validateIntent` results for `totalAreaM2`.

| Centreline union | Minimum 4 m² | Maximum 4 m² |
| --- | --- | --- |
| 3.999 m² | fail | pass |
| 4.000 m² | pass | pass |
| 4.001 m² | pass | fail |

`test/intent-net-total.test.ts` also checks both limits after a JSON round trip.

### Bedroom net area

Draw a bedroom 2,100 deep with a closed 100 thick exterior wall centred on
its boundary. At centreline widths 2,599, 2,600 and 2,601 the clear depth is
2,000 and the clear widths are 2,499, 2,500 and 2,501. All three display
5 m². Under `cn-residential-advisory`, only the 4.998 m² bedroom produces
`W_ROOM_TOO_SMALL`. The 5.000 and 5.002 m² rooms pass. The check in
`src/lint/rules/per-room.ts` uses whole square millimetres. See
`test/lint-profiles-residential.test.ts`.

### Stair crossing an intermediate floor

Draw three 2,700 high storeys with 6,000 × 5,000 halls at (0, 0). A stair at
(500, 900), size 900 × 3,600, rises from level 1 and arrives on level 3 under
the same id. Give level 3 a matching void. With level 2 solid,
`W_STAIR_NO_VOID` names level 2 alone. One matching void there clears the
warning. Two adjacent 450 × 3,600 voids starting at (500, 900) and (950, 900)
also clear it. See `test/lint-stair-no-void.test.ts`.

### Sloping slab and roof in section

In `packages/archlang-3d/test/fixtures/roofs/`, cut `dormer-attic.arch`
at x = 2,012 and `gable-attic.arch` at x = 3,000, looking left and right.
No edge repeated with corresponding endpoints within 2 µm in the 36 section
views checked. Variants included a slab reduced from 220 to 219, eaves at
1,249 and 1,251, a mono roof and a roof without a lining.

For a second check, read the edge and outline paths of both side elevations
of the dormer. The six combinations of main pitch (degrees), dormer eaves
and dormer pitch (degrees) were (40, 2800, 5), (30, 2700, 3), (30, 2700, 5),
(35, 2850, 3), (35, 2900, 8) and (45, 2850, 5). None of those 12 views had
a second line at the seam. `packages/archlang-3d/test/section-details.test.ts`
also checks the reflected drawings and retains the real slope lines.
