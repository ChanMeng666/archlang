# HUNT-62: the drawing set against itself

Base: `origin/main` 92e5dd90cb1def92b05013e2f6b3f4978211293e. Core 1.90.0, `archlang-3d` 0.23.0.
Read only: no product file is changed. This branch adds `report/` and nothing else.

**Result: four findings, all P3.** Three are levels missing from the roof plan that the elevation of the same
plan prints. The fourth is a decimal mark that changes between sheets. No door or window was found at a different
place, width, height or storey in two drawings. No elevation or section was found mirrored.

To replay: build the core and `packages/archlang-3d`, then run the scripts from `report/`.

---

## 1. A mono-pitch roof written with `edges` has no high-side level on the roof plan (P3)

`cases/mono-edges.arch`

```arch
plan "Mono" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "R"
  roof polygon (-100,-100) (6100,-100) (6100,4100) (-100,4100) edges eave verge verge verge pitch 10
}
```

| | Levels |
|---|---|
| Roof plan, actual | `+3.000` only. No note and no ledger row says that a level is missing. |
| Top elevation | `Top +3.741` |
| Roof plan, same roof written `rise down pitch 10` (`cases/mono-rise.arch`) | `+3.741`, `+3.000` |
| Expected | `+3.741` and `+3.000` in both spellings. `packages/archlang-3d/README.md` § Roof plan promises the level of "mono-pitch high sides". |

The roof line that `roof-plan` suggests for a plan without one uses this `edges` spelling
(`src/roofplan/draw.ts:903`), so anyone who pastes it meets the fault.

`mono.mjs` draws the two spellings for all four fall directions, with and without `eaves`. In all 8 pairs the two
sections and four elevations are byte-identical and only the roof plan differs.

**Cause.** `packages/archlang-3d/src/scene3d/roof.ts:107-108`, `edgeOf`. The written word is returned before the
geometry is read, so the level upper edge stays `verge`. `src/roofplan/plan.ts:1809` marks only `ridge` and `high`.

**Fix.** In `edgeOf`, return `high` for a written `verge` that is level (within `NEAR_MM`) and above the plane's
lowest point. Every other written word stays as it is.

## 2. The ridge level is dropped when a roof window stands beside the ridge's middle (P3)

`cases/ridge-label.arch`

```arch
plan "P" {
  units mm
  wall id=s exterior thickness 230 { (0,0) (9150,0) (9150,6300) (0,6300) close }
  room id=r at (0,0) size 9150x6300 label "R"
  roof overhang 550 ridge y pitch 29 eaves 2890 right eaves 1730
  roof_window id=rw at (2686,2930) width 990 length 900
}
```

| | |
|---|---|
| Actual | The roof plan prints `+2.890` and `+1.730` and the note "Labels omitted for lack of space: 1". The ridge's `+4.910` is the one omitted. The other side of the ridge is empty for several metres. |
| Top elevation | `Top +4.910` |
| Expected | `+4.910` beside the ridge, on its free side or further along it. |

`ridge-label.mjs` moves the window over the slope: 8 of 56 sheets lose the ridge level, the same four window
positions with no `paper` line and on A1. The checked-in fixture
`packages/archlang-3d/test/fixtures/roofs/crowded.arch` loses levels too.

**Cause.** `packages/archlang-3d/src/roofplan/draw.ts:747`. A ridge belongs to two planes, but its mark carries one
(`plan.ts:1809-1818`) and `onPlane(m.roof, m.plane)` refuses every place on the other. `SLIDES` (`draw.ts:62`) goes
only two steps along the line, so a window beside the middle blocks the one side that is allowed.

**Fix.** For a `ridge` mark, accept either plane that meets at the ridge. Keep the rule as it is for eaves and high sides.

## 3. A parapet 200 mm thick or more, running up the sheet, has no top level at 1:50 (P3)

`cases/parapet-label.arch`

```arch
plan "P" {
  units mm
  wall id=s exterior thickness 300 { (0,0) (5000,0) (5000,6000) (0,6000) close }
  wall id=par exterior thickness 200 height 1000 { (5000,0) (10000,0) (10000,6000) (5000,6000) }
  room id=a at (0,0) size 5000x6000 label "S"
  roof polygon (-400,-400) (5400,-400) (5400,6400) (-400,6400) ridge y pitch 30
}
```

| | |
|---|---|
| Actual | No `par +1.000`. The note reads "Labels omitted for lack of space: 1", beside an empty terrace 4.6 m wide. |
| Expected | `par +1.000`. It is printed when the same wall is 100 mm thick, or when its longest side runs across the sheet. |

`parapet-label.mjs` tries four sides, four thicknesses and five terrace depths, 80 sheets. All 24 omissions are left
and right parapets of 200, 240 or 300 mm whose longest side runs up the sheet. The checked-in fixture
`packages/archlang-3d/test/fixtures/roofs/polygon-terrace.arch` shows it: its `parapet +3.500` is missing.

**Cause.** `packages/archlang-3d/src/roofplan/draw.ts:60`. `OFFSETS` stops at 3.5 mm from the marked line, and the mark
stands on the wall's outer line. A 200 mm wall is 4 mm wide at 1:50, so every inner place touches the wall's other line.
No tried place on the outer side is accepted either; I did not trace which test refuses it.

**Fix.** For a `wall-top` mark, also try an offset of the wall's drawn thickness plus the usual gap.

## 4. `sheet text { decimal "," }` reaches the floor plan only (P3, wants a decision)

`cases/decimal.arch`

```arch
plan "D" {
  units mm
  sheet text { decimal "," }
  schedule rooms
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "R"
  section A (3000,-900)->(3000,4900) look east
  roof overhang 300 ridge x pitch 30.5
}
```

| Sheet | Prints |
|---|---|
| Floor plan and room schedule | `22,0 m²`, `24,00`, `22,04` |
| Top elevation | `+4.237` |
| Roof plan | `+4.237`, `+3.000`, `30.5°` |

`docs/language-reference.md:97` calls the setting "the decimal mark of its drawn numbers". Neither that page nor
`packages/archlang-3d/README.md` says that the other sheets of the set ignore it.

**Cause.** `archlang-3d` does not read the setting. The level figure comes from one function, `levelFigure`, which
always writes a point.

**Fix.** Either pass the decimal mark to `levelFigure` and to the pitch figure, or state the limit in both documents.
See the decision below.

---

## The fixes were tried, not applied

I patched a scratch copy of the built package, outside the repository:

- Finding 1: `mono.mjs` went from 8 differing roof plans to 0.
- Finding 2, by dropping the plane test for ridges: `ridge-label.mjs` went from 8 omissions to 0.
- Finding 3, by adding offsets of 5 and 7 mm: `parapet-label.mjs` went from 24 omissions to 0.
- With all three, 1,189 sheets were redrawn: the roof plan and the top and right elevations of every `.arch` under
  `examples/`, `test/` and `packages/archlang-3d/`, where they draw. Two changed, both roof plans, and both by gaining
  levels: `crowded.arch` (7 omitted, then 3) and `polygon-terrace.arch` (1, then 0).

No test suite was run on the patched copy. Whoever makes the fix should expect any stored result for those two fixtures
to move, and should list the changes first.

Finding 4 was not tried.

## What was checked and agrees

Expected values come from the generators' own arithmetic, not from the package.

| Check | Size | Mismatches |
|---|---|---|
| Elevations, all four sides: opening position, sill, head, left and right, axis labels, storey levels (`fuzz.mjs`) | 396 plans, 2,357 openings | 0 |
| Elevations of polygonal and arc-walled buildings (`obl.mjs`) | 200 plans, 1,249 opening checks | 0 |
| Sections: openings seen and cut, cut walls (`fuzz2.mjs`) | 316 plans, 3,338 opening checks | 0 |
| Gable roofs: roof plan, elevation, section and `describe` (`roof.mjs`) | 236 plans, 234 roof windows | 1, which is finding 2 |
| Hips and dormers: roof plan levels, elevation top, dormer valley (`hip.mjs`) | 145 plans | 0, with 2 labels omitted and said so |
| HAND column under every mirror and rotation (`hand.mjs`) | 96 doors | the hand flips under a mirror and keeps under a rotation |
| Text or lines off the sheet, overlapping text, repeated axis labels (`corpus.mjs`) | every example | 0 |
| Suggested `section` and `roof` lines pasted back (`paste.mjs`) | 59 and 61 lines | none refused |

I also compared the text of SVG, PDF and DXF on six plans of my own, and looked at most of their drawings. The PDF text
equals the SVG text. The DXF lacks only the north arrow, scale bar and title block, which is RM9.941.

## Looked at and left out

- **Already carded:** RM9.940 (PDF colours and low text), RM9.941 (DXF north arrow and title block), RM9.950 (long names
  and dimension text off the page), RM9.297 (automatic scale of sections and elevations).
- **Documented behaviour:** tags restart on each storey; section marks appear on the lowest storey only; the room
  schedule's `NO.` is the source order and is not drawn on the plan; a file has one `title`, so every storey's page
  carries the same drawing number.
- **No cross-references exist to check:** sections, elevations and roof plans carry no drawing number, and the tool makes
  no sheet index or page numbers. Each storey is its own one-page PDF.
- **False positives of my own checks, removed:** window boards just above the sill, and openings below ground level.

## Decision wanted

NEED-DECISION: should sections, elevations and the roof plan follow `sheet text { decimal }`?

- **A (recommended): yes, for levels and pitches.** One set then has one decimal mark. Only plans that write the setting
  change.
- **B: no, and say so** in `docs/language-reference.md` and `packages/archlang-3d/README.md`.

## Gate and size

- `npm run check:quick`: passes.
- `npm run size:embed`: 304,806, 325,725 and 398,316 bytes, against budgets of 318,000, 339,000 and 423,000. No product
  file changed, so before and after are the same and it was run once.

## Not checked

- Full vitest, e2e, bench and the docs build: not run.

- Modules placed by file with their own levels, and overlay drawings beyond their text.
- DXF and PDF geometry on my own plans; only the text was compared.
- Roofs meeting in valleys, except a dormer's.
