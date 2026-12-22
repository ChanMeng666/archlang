# Small-scale legibility: legend swatches and route labels

Card RM9.114, items (2) and (3), from gerontec's acceptance notes on #1382 and #1383. A design
note only: it changes no source byte. Behaviour below was read from `main` at `d65bea2ca` with the
CLI from `npm run build`, on `test/site-fixtures/parking-1383.arch`. That plan writes `paper A3
landscape` and no `scale`, so the sheet auto-fits to 1:500 (`archlang describe … --json --select
sheet`: `scale_denominator` 500, `scale_auto` true). The measurements were made with throwaway
scripts (resvg and pngjs from `node_modules`, `src/text-metrics.ts`'s `inkWidth`), not committed.

## 0. The fixture and its licence

- **Licence:** `gh api repos/gerontec/archlang-section/license` reports MIT (`LICENSE` at the
  repository root, "Copyright (c) 2026 Gerontec"). The example's own README
  (`example/site_parking/README.md`) adds: "The author of ArchLang may use this plan (source and
  renderings), for example as a test case or an example."
- **The fixture is the published file.** Its body (everything after the MIT notice and credit it
  carries) is byte-identical to `example/site_parking/Baltenstr6_6a_6b_parking.arch` on the
  author's `main` (commit `5542ef7e`). Our SVG and PNG of it are byte-identical to the author's
  committed `.svg` and `.png`, and the author's PDF inflates to the same page content stream as
  ours. So the sheet measured here is the sheet the author looked at.
- **Use:** MIT permits the test fixture as it is (notice kept) and would permit an `examples/`
  copy. Promoting it to `examples/` adds a corpus row (SVG, `describe()` and `lint()` digests) and
  is not proposed here.
- The author's first two versions (commits `2e08c7b85` and `9613f9e5b`) used `y = t` with `north
  down`, which mirrors the site. Item (3)'s report was made on one of them (§2.1).

## 1. Item (2): legend swatches for paving, poché and tarmac

The report (#1383): "at 1:500 the legend swatches for paving, wall poche and tarmac all look like
the same flat tint."

### 1.1 What the sheet draws

Each swatch is 1796.56 × 1020 drawing units at 1:500, which is 3.59 × 2.04 mm on the sheet. The
patterns are sized on the sheet (`sizes.hatchGap` is 1.2 sheet mm × the denominator, so 600 units
here):

| Row | Fill in the SVG | Marks inside the swatch |
|---|---|---|
| `paving` | `hatch-paving`, no tint under it | one 6 mm joint tile: a single cross of 0.13 mm lines |
| `poche` | `poche`: base `#e9e4db` + 45° stripes, 1.2 mm pitch | stripes in `#b9b1a4` |
| `tarmac` | `hatch-tarmac` framed at zoom 0.72, no tint under it | about seven specks by the frame's own arithmetic, 0.11 mm across |

Rasterised with resvg (the PNG backend's library), the swatch interiors average:

| Resolution | `paving` | `poche` | `tarmac` | Luminance contrast, paving : tarmac |
|---|---|---|---|---|
| 96 dpi (the CLI's PNG) | `#f2f1f0` | `#e5e1da` | `#f7f7f7` | 1.05 |
| 300 dpi | `#f8f7f5` | `#e6e1d8` | `#fefefe` | 1.06 |
| 600 dpi | `#f7f6f5` | `#e6e1d8` | `#fefefe` | 1.06 |

In the **PDF** the three swatches are one colour. The page content stream fills each swatch
rectangle with `0.9137 0.8941 0.8588` (`#e9e4db`, the poché base) and draws no pattern. That is
the "same flat tint" of the report, exactly.

### 1.2 Why: three causes

1. **The PDF has no patterns.** `src/export/pdf.ts` collapses every `url(#…)` fill to
   `Theme.pocheBase`, except where `tintUnderPattern` names a tint, and that holds only for
   `sand` and `soil` (`keepsTint` in `src/elements/outdoor.ts`). So all three swatches are
   `#e9e4db`. On the plan, the PDF leaves every ground pattern out over its tint, and all 36
   ground surfaces (34 bays, the strip, the aisle) come out the same `#f1efeb`: the bays and the
   aisle cannot be told apart on the PDF plan either.
2. **In the SVG and PNG the swatch is smaller than the pattern, and it has no tint.** The paving
   joint repeats every 6 mm on the sheet, so a 3.6 mm swatch holds one cross. The tarmac specks are
   drawn with the hairline pen (0.13 mm, the ISO 128 floor) and the swatch frame scales them down,
   so they are sub-pixel at 96 dpi. Neither swatch has the `#f1efeb` tint the plan paints under the
   pattern, so on screen both read as white boxes.
3. **At 1:500 the poché swatch no longer shows what the walls look like.** The wall outline pen is
   0.5 mm on the sheet (`stroke-width` 250 at 1:500). On the house's 300 mm wall (0.6 mm on the
   sheet) the two outline strokes cover 0.5 mm, leaving 0.1 mm of poché. The plan's wall averages
   `#454442` (300 dpi); the swatch averages `#e6e1d8`.

**Scale.** Causes 1 and 2 hold at every paper scale. A small test plan with the same three
materials, drawn at 1:100 and at 1:500 on A3, gives the same tiles on the sheet (600/120/312 units
at 1:100, 3000/600/1560 at 1:500) and the same 3.92 × 2.04 mm poché swatch. Only cause 3 depends
on the scale: at 1:100 the same outline leaves 2.5 mm of a 3 mm wall as poché.

**Side finding, not this card's.** The poché stripe is drawn at `x = 0` of its tile, so the tile
clips half of its 0.126 mm pen. The measured stripe coverage is about 5.7 %, close to half of the
pen's 10.5 %.

### 1.3 Options

**A. The PDF draws the patterns (backend parity).** pdfkit 0.20.2 has tiling patterns
(`doc.pattern(bbox, xStep, yStep, stream)`). The PDF writer would draw each legend swatch, and each
ground surface over its tint, with the pattern the SVG `<defs>` carries. Walls keep their flat
poché base. The pattern source must be the same builders (`META` in `src/hatches.ts`), never a
second copy. Their markup uses a small vocabulary (`line`, `circle`, `rect`, `path`), which the PDF
writer can translate.

- Compiler path: expected 0 B if the work stays in `src/export/pdf.ts`; `playground/src` imports
  no `toPdf`. The implementing PR measures it with `npm run size:embed` before and after (RM-D57).
- `describe()` and `lint()`: unchanged. Corpus SVG digests: unchanged (the PDF is not in a digest
  row). No language form, so no byte-identity law. A test pins that the three swatches differ in
  the PDF.
- It turns "identical" into "the same as the SVG": paving and tarmac are then told apart by their
  marks alone (contrast 1.06), which is weak on a screen.

**B. Swatches that match the plan (legend only, SVG and PDF).** Paint the plan's tint under every
ground swatch, not only `sand` and `soil`, so the swatch shows what the plan shows.

- Compiler path: tens of bytes (estimate; `outdoor.ts` and `sheet-tables.ts` are core).
- Moves the legend SVG of every corpus sheet with a ground swatch that has no tint today: 16
  sheets, including `courtyard-family`, `courtyard-house`, `garden-courtyard`, `garden-house` L1,
  `hillside-villa` L1, `ferry-terminal` L1/L2 and the nine `showcase/drafting-sheets*` variants.
  Each row is re-measured by the SVG-swap proof in `docs/testing.md` § 3. `describe()`, `lint()`
  and sheet fits do not move.
- It does not make paving and tarmac different: both kinds take the one `paving` tint. Changing
  the frame zoom does not help either, because the zoom also thins the strokes.

**C. A tint of its own for `tarmac`.** `driveway` would draw on a darker flat tint on the plan and
in its swatch. A flat luminance step is the only cue that survives a 96 dpi raster and the PDF's
flat fills. A target, not a colour: contrast of at least 1.3 against the `paving` tint in every
built-in theme.

- Reverses a recorded decision: the `Theme` comment in `src/theme.ts` keeps "three, not eleven"
  ground tints, because "the eye reads from the hatch anyway". At 1:500, item (2) shows it does
  not.
- Adds a theme key. `theme { key: value }` overrides keys by name, so the key becomes authorable,
  and an unknown key warns (`W_UNKNOWN_THEME_KEY`). That is a public surface (`Theme` is exported, and
  `node scripts/compat-check.mjs` compares it) and needs a value in each
  built-in theme and in `theme from`.
- Compiler path: an estimated 60–120 B. The plan and legend SVG move on every corpus sheet that
  draws a driveway (12 sheets: `garden-house` L1, `hillside-villa` L1, `garden-courtyard`, the nine
  `drafting-sheets*`). `describe()`, `lint()` and sheet fits do not move.

**Cause 3 (walls at 1:500)** has one remedy in drafting practice: at 1:200 and smaller, walls are
drawn solid and the legend's wall row is a solid swatch. That changes every corpus plan drawn at
1:200 or smaller, which is a card of its own. Recorded here, not proposed.

### 1.4 Recommendation

A first. It fixes what the author actually saw (three identical PDF rectangles, and bays and aisle
the same colour on the PDF plan), costs no compiler-path bytes as far as can be read, and moves no
corpus digest. C is what makes paving and tarmac different at a glance, but it reverses a
palette decision and adds an authorable key, so it is the owner's call; if approved, B comes with
it (the tarmac swatch then shows its own tint). B on its own is not worth its corpus churn.

## 2. Item (3): utility-line labels at 1:500

The report (#1382): the full label ("Wasser, Abwasser, Strom, Ethernet (geplant)") "is about 21 m
long against a 4,5 m longest segment, so it ran over the garage and its room label … Even then
[with `"Leitungen"`] the label is centred on the segment, so its first letter sits under the
garage wall where the trench starts."

### 2.1 What the sheet draws

`routeLabelPrim` (`src/elements/route.ts`) centres the label beside the middle of the longest
segment. The text is turned upright and stands 1.2 dimension-font heights off the line, on the
side above the text as it reads. The dimension font is 2.5 mm on the sheet (1250 units at 1:500).
The trench's segments are 4500, 3500 and 1730 mm, so the label sits on the first one, which starts
at the garage's north face.

| Plan, label | Ink length on the sheet | × segment | First glyph | Over |
|---|---|---|---|---|
| published (north up), `"Services"` | 10.29 mm | 1.14 | 321 mm past the segment's start, west of the garage | nothing |
| published, `"Leitungen"` | 11.95 mm | 1.33 | 736 mm past the start | nothing |
| published, the full label | 53.54 mm | 5.95 | 11.1 m past the start | two bay labels and an area figure |
| first version (north down), `"Leitungen"` | 11.95 mm | 1.33 | 736 mm inside the garage outline, across its north wall line where the roller door is | the garage |
| first version, the full label | 53.54 mm | 5.95 | 11.1 m past the start | wall poché, four bay labels, the strip's label and the garage's area figure |

"Over" counts wall poché and the plan's unrotated texts, sampled on the label's ink box. Every
label tried, even `"Services"`, is longer than its segment.

**Why the two versions differ.** The side and the reading direction follow the point order. A
vertical run written south to north reads bottom to top, with the label on its west side. Written
north to south, it reads top to bottom, with the label on its east side (`dim.ts` turns dimension
text upright by the same rule). In the mirrored first version, the east side is inside the
garage's width. That is the reported "first letter under the garage wall". In the published
north-up file, "Services" is clear.

**Nothing avoids or reports it.** The label placer reads a route as ground (`underLabels`): it never
moves a room's name for a route, and it never moves a route's label. `W_ANNOTATION_OVERLAP` does
not list a route label among its subjects (`src/lint/rules/annotations.ts`). Neither
`archlang lint` nor `archlang validate --stage drafting` reports anything on the variants above
beyond the plan's existing `W_ROOM_DISCONNECTED`.

### 2.2 Options

**A. Place the label clear, with no new syntax.** Try a fixed list of places and keep the first
one whose ink box is clear of wall poché and of room and outdoor names:

1. Today's place.
2. The same segment, slid along until the label starts at the segment end that is farther from
   the obstacle.
3. The other segments, longest first, each centred.
4. The other side of the line.

When no place is clear, keep today's.

- Bounded and deterministic: at most `4 × segments` boxes, each tested with a fixed number of
  samples.
- The walls are not in `RenderCtx`. It needs either an append-only probe beside `floorAt`, or a
  pass beside `relocateLabels` that reads the wall hatch the way `W_ANNOTATION_OVERLAP` does.
- Compiler path: an estimated 150–350 B.
- `describe()` is unchanged: `routes[]` reports the label text, never its place. The label's ink
  feeds the margin and the sheet fit, so a moved label may move a sheet-fit verdict, which SR-D10
  allows. No corpus example shows a route, so corpus digests do not move. The published fixture
  keeps its place (step 1 is clear).

**B. The author picks the place: a language form.** Two spellings:

- `label "…" at <n>`: a segment number, as the card suggests.
- `label "…" at (x,y)`: the point form a room's label already has (`room … [label "…" [at
  (x,y)]]`, `spec.llm.md`). The label takes the angle of the segment nearest the point.

The point form is better if either is made. A segment number changes meaning when a point is
inserted before it. A point reads in the plan's own frame and reuses a parse the language already
has.

- It is a new language form, so it is a `[语法]` card (README § 2.5). It needs this design, a
  byte-identity law pinned by test (no example writes it, so the corpus stays identical) and an
  `E_*` code with a byte span for a point too far from the route.
- Spec room: about 40–70 characters on the `route` line. The spec has about 306 left under its cap
  (29,543 of 29,849 UTF-16 units, measured on the committed file; `test/llm-spec-drift.test.ts`
  measures the rendered spec).
- Compiler path: an estimated 80–200 B.
- `describe()`: unchanged unless the owner wants the place echoed.

**C. Tell the author: a drafting advisory.** Add the route label as a subject of
`W_ANNOTATION_OVERLAP` when it is printed over wall poché, a room's or outdoor's name or area
figure, or runs past its route's ends.

- It is a drafting-layer rule, so it may read the sheet (ADR 0032). It reuses an existing code,
  so it adds no new catalogue entry.
- `lint()` moves only on plans that show a labelled route, and no corpus example does.
- Compiler path: an estimated 100–200 B (the playground runs lint: `playground/src/compiler.ts`).
- It fixes no drawing. It points the author to what gerontec did: a short label, with the details
  in `notes`.

### 2.3 Recommendation

A, then C for what A cannot clear: no new syntax, no corpus digest moves, and each moves only
plans that show a labelled route. Together they cost an estimated 250–550 B of the compiler path's
remaining headroom (about 737 B). RM9.116 (4) asks the next compiler-path card to re-baseline the
budget first (RM-D165), so A and C wait for that step. B only if the owner wants the author to
control the place; then in the point form.

**Outcome (RM-D223, #1549):** A shipped; C did not and should not be retried as written. `show route`
is pinned as a pure drawing switch: `lint()` is the same whether a route is shown or hidden
(`test/route-byte-identity.test.ts`). A warning that exists only when the route is shown breaks that
pin, and relaxing it is the owner's call (card RM9.122 (4)).

## 3. Questions for the owner

Questions 1, 2 and 4 were answered by delegated rulings RM-D222, RM-D223 and RM-D224 (`rulings.md`
§6.91): no tarmac tint for now, no new label syntax, and the parking plan stays a test fixture.

1. **A tint of its own for `tarmac` (§1.3 C).** It reverses the "three, not eleven" ground-tint
   decision and adds an authorable theme key. It moves 12 corpus sheets' SVG and needs a colour in
   every built-in theme. Yes or no.
2. **Author-placed route labels (§2.2 B).** This is a new language form. Is it wanted at all? If
   so, `at (x,y)` (the room-label form) or the card's `at <n>`?
3. **Solid walls at 1:200 and smaller (§1.3, cause 3).** Open a card, or leave it recorded?
4. **The site parking plan in `examples/`.** The MIT licence and the author's README allow it. It
   would add a corpus row. Keep it as a test fixture only (today), or promote it?

Every other step here (§1.3 A, §2.2 A and C) is a drawing or drafting-layer change under existing
rules. Each still states its compiler-path bytes in its PR.
