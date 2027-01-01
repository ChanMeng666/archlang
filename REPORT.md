# HUNT-58: do the DXF and PDF measure correctly once opened?

Base: `origin/main` at `c3bf5f5b9`, Linux, Node, `npm run build`. No product file was changed.

**Answer.** Yes, for everything that is measured. In 3,096 page pairs (one DXF and one PDF each) every printed dimension, scale, paper size, page count, wall, arc, door, window, layer and room area agreed with the source and with the other file. The three confirmed problems are about what is drawn around the geometry: theme colours and text height in the PDF, and the sheet furniture missing from the DXF.

| # | Severity | Problem |
| --- | --- | --- |
| [F1](#f1) | P2 | PDF: a theme colour written `rgb(…)` or `hsl(…)` is lost without a message. Walls turn black, floors white, room names almost invisible |
| [F2](#f2) | P3 | PDF: every string sits about 0.2 em too low. A Chinese dimension text touches its dimension line |
| [F3](#f3) | P3 | DXF: no north arrow, scale bar or title block, although the reference says all three export to DXF |
| [U1](#u1) | Unconfirmed | DXF: dash lengths ignore the plot scale |

## What ran

| Set | Cases | Page pairs | Refused | Pages with a measuring mismatch |
| --- | ---: | ---: | ---: | ---: |
| All 68 files under `examples/`, each as written, with no paper, and on A0 to A4 at 1:20, 50, 100, 200, 500 and automatic (portrait and landscape in turn) | 2,176 | 2,496 | 0 | 0 |
| Random plans, seeds 58000 to 58599, own expected values | 600 | 600 | 0 | 0 |

F2 is in every one of these pages and F3 in every DXF of them that has sheet furniture. Neither is counted in the last column. F1 needs a colour function in the theme, which no example uses, so it came from separate probes.

Two independent pairs of readers opened the files: a DXF reader and a PDF content-stream reader written for this hunt (`report/readers.py`), and ezdxf 1.4.5 plus MuPDF 1.28.7. Compared on each page:

- **Dimensions.** Random: 6,633 `DIMENSION` entities, and 1,502 hand-placed ones whose length the generator worked out itself. Examples: 76,512. The printed number, the group 42 value, the distance between the definition points, ezdxf's own measurement and the line drawn in the PDF agree.
- **Scale and paper.** Random: 495 pages with a paper, all at the stated scale and the ISO size, one page per file. The PDF writes its scale factor to six decimals, which is 0.005 % off at 1:500 (0.06 mm across an A0 sheet). Examples: 2,396 pages, same result.
- **Geometry.** Random: 102,801 DXF strokes, found again in the PDF and the other way round (room outlines, which the PDF fills and does not stroke, were checked against the area loops instead), plus 819 doors, 826 windows and 266 curved walls against the generator's values. Examples: 3,409,868 strokes.
- **Text.** Same strings in SVG, DXF and PDF, Chinese, accented and combining letters included. Random: 29,723 strings. Examples: 300,249.
- **Layers, extents, file health.** Every layer and line type used is declared, `$EXTMIN` and `$EXTMAX` hold the drawing, and the ezdxf audit reports nothing.
- **Room outlines on `A-AREA`.** 228 rooms in the examples as written: polygon plus bulge area equals `describe()` to 0.01 m². Across the random plans and the examples as written or without a paper, all 11,652 straight loop edges lie on a drawn `A-FLOR` line.
- **Hatches.** DXF pitch and angle against the SVG pattern: five wall materials at three scale and angle pairs, and eight room floors.
- **Hand probes.** 22 small plans: rotated and mirrored components, angled walls, all door and window kinds, feet and inches, coordinates near 30 km, 1:1 and 1:2500, remodel statuses, ground surfaces.

### Differences that are documented, so not reported

- Emoji become `?` in DXF, and characters missing from the embedded fonts are reported by `W_GLYPH_UNSUPPORTED` in PDF.
- Wall poché is a flat fill in PDF, and so is `floor boards` (ruling RM-D192 and the changelog).
- The fill of a curved wall is cut in 7.5° steps in both files. The visible faces are true arcs.
- `gallery-l` prints `2000` where the points are 1999.992 mm apart: the example writes `text "2000"` itself, on coordinates rounded to 0.01 mm.
- Room-loop polylines exist only in DXF, and a file with no entities carries no extents.

Left out because cards already cover them: labels, title blocks and scale bars that leave the page (RM9.715), transparent PDF colours (RM9.899), the walk overlay's continuous DXF line (hunt-34).

## Confirmed

<a id="f1"></a>
### F1 · P2 · A PDF silently loses `rgb()` and `hsl()` theme colours

**Input** (`functions.arch`)

```
plan "T" {
  theme { wallStroke: "rgb(200,0,0)" roomFill: "hsl(0 100% 40%)" roomLabel: "rgb(0,0,200)" }
  room at (0,0) size 4000x3000 label "Hall"
  walls from rooms exterior 200 partition 100
}
```

**Run.** `archlang compile functions.arch -f pdf -o functions.pdf --json`, and the same with `-f png`.

**Actual.** Exit 0 and `"diagnostics": []` for both.

| | PNG | PDF |
| --- | --- | --- |
| Wall outline | red | black: the stream strokes without setting a colour |
| Floor | (204, 0, 0) | (255, 255, 255) |
| "Hall" | blue | (233, 228, 219) on white, hardly readable: the wall fill left over from the previous shape |

The same plan with `#c80000`, `#cc0000` and `#0000c8` is right in both files. `rgba(…)`, `rebeccapurple`, `transparent` and `currentColor` fail in the same way. `transparent` walls come out black. `crimson`, `RED`, `#c00` and `none` work.

**Expected.** The PDF draws the colours the SVG and PNG draw, or says it cannot. [Theming](docs/language-reference.md#theming) says "A `theme { … }` directive overrides colours, line weight, and font" and "Colours are strings", with no limit on how the string is written and no exception for PDF. By hand, `hsl(0 100% 40%)` has red 0.4 + 1 × 0.4 = 0.8, which is 204 of 255, and green and blue 0.4 - 0.4 = 0, which is the PNG's pixel.

**Where.** `src/export/pdf.ts`: `fillColor`, `strokeColor`, `applyPaint` and `drawText` pass the string straight to pdfkit, which ignores a colour it cannot read and keeps the last one.

<a id="f2"></a>
### F2 · P3 · PDF text sits lower than in the SVG, PNG and DXF

**Input** (`text.arch`)

```
plan "T" {
  paper A4
  scale 1:50
  room at (0,0) size 4000x3000
  dim (4000,0)->(0,0) offset 600 text "约四米"
  dim (4000,0)->(0,0) offset 1100 text "4000"
}
```

**Run.** `archlang compile text.arch -f pdf -o text.pdf`, and `-f png --width 2000`. Both pages are 2,000 px wide (the PDF through `pdftocairo`), 1 px = 7.4 mm in the plan.

**Actual.** Plan y of the ink, where a larger y is lower on the page:

| Text | Dimension line at y | PNG ink | PDF ink | Gap on paper, PNG | Gap on paper, PDF |
| --- | ---: | --- | --- | ---: | ---: |
| 约四米 | -600 | -741 to -629 | -711 to -607 | 0.45 mm | 0, touching |
| 4000 | -1100 | -1231 to -1142 | -1209 to -1119 | 0.74 mm | 0.30 mm |

**Expected.** The same height in both. The SVG asks for `dominant-baseline="central"` at the text's own point (y = -687.5 for the first), and the comment in `drawText` says it means to "centre on the baseline point".

**How widespread.** All of it. The PDF baseline is 0.55 em below the anchor for Roboto and 0.66 em for the Chinese font, on all 29,448 strings placed in the random set and all 298,367 placed in the examples. Numbers, room names, tables and title-block values all sit low.

**Where.** `src/export/pdf.ts`, `drawText`: `const y = at.y - size * 0.5` centres a box one em high, then the baseline is put a whole font ascent below its top (`CJK_ASCENT_EM` is 1.16). Ascent minus half an em is the offset measured.

<a id="f3"></a>
### F3 · P3 · The DXF has no north arrow, scale bar or title block

**Input** (`sheet.arch`)

```
plan "T" {
  title { project "Annex" drawn_by "AB" date "2027-01-01" }
  paper A4
  scale 1:50
  north up
  room at (0,0) size 4000x3000 label "Hall"
}
```

**Run.** `archlang compile sheet.arch -f dxf -o sheet.dxf --json`.

**Actual.** Exit 0, `"diagnostics": []`. Besides the hidden area loop the file holds four lines and two texts, `Hall` and `12.0 m²`; ezdxf reads the same. The PDF also has `N`, `0`, `1 m`, `PROJECT Annex`, `DRAWN BY AB`, `DATE 2027-01-01` and `SCALE 1:50`. A reader of the DXF cannot tell which way north is or who drew it.

**Expected.** The [language reference](docs/language-reference.md) opens with "dimensions, a north arrow, scale bar, and a title block — exportable to **SVG, DXF, PDF, or PNG**", and its DXF section does not take any of them back. Leaving out the scale bar looks deliberate (a comment in `src/export/dxf.ts` says "The CAD file leaves the scale bar to the plotted sheet"). So the fix may be one sentence in the reference, or the north arrow and title block in the file.

**Where.** `src/export/dxf.ts`, which writes the scene's nodes but not its sheet furniture.

## Unconfirmed

<a id="u1"></a>
### U1 · DXF dashes do not follow the plot scale

A `status demolish` wall on `A4`, measured on paper after plotting at the plan's own scale:

| Scale | SVG and PDF dash / gap | DXF dash / gap |
| --- | --- | --- |
| 1:50 | 1.08 / 0.72 mm | 4.0 / 2.0 mm |
| 1:500 | 1.08 / 0.72 mm | 0.4 / 0.2 mm |

At 1:500 a 0.2 mm gap is close to or below the width of the line, so the outline may plot solid. `LTYPES` in `src/export/dxf.ts` fixes 200/-100 mm, and no `$LTSCALE` is written. It is unconfirmed because no document promises a dash length in DXF, CAD users often set `LTSCALE` themselves, and no CAD program was available here to plot it.

## Not checked

- No AutoCAD, LibreCAD or QCAD: the DXF was read by programs, never plotted.
- Pen widths on paper were not compared systematically between DXF and PDF.
- Hatch line positions inside the PDF were compared by eye and by a rough pixel match only.
- 1,882 example strings and 275 random ones were compared as text but not by position, because the PDF splits them or the same words are written with characters it lacks.
- The two sets above were compiled in one process through `compile`, `toDxf` and `toPdf` with the options the CLI passes. Only the reported problems were rerun through the CLI itself.
- `npm run check:quick`, the test suite and the docs build were not run: no product or docs file changed.

## Rerun

```sh
npm ci && npm run build
python3 -m pip install ezdxf pymupdf pillow numpy   # and poppler's pdftocairo
python3 -B report/findings.py                       # F1 to F3 and U1, in a new directory
O=$(mktemp -d)
for i in 0 1 2 3; do node report/dump.mjs random "$O/r" $i 4 600 & done; wait
for i in 0 1 2 3; do node report/dump.mjs examples "$O/e" $i 4 & done; wait
python3 -B report/check.py "$O/r" --ez
python3 -B report/rooms.py "$O/r"; python3 -B report/rooms.py "$O/e"
node report/areas.mjs
node report/probes.mjs "$O/p"; python3 -B report/check.py "$O/p" --ez; python3 -B report/hatches.py "$O/p"
python3 -B report/check.py "$O/e" --ez              # the slow one, about 7 minutes on 4 cores
```

`check.py` lists three things that are not mismatches: `PDF-not-DXF` (the scale bar and title block of F3), `DXF-not-PDF` on `A-ANNO-TEXT` circles (134 leader dots, which the PDF fills and does not stroke; a separate pass found all 134 as filled discs in the right place) and `DIM` on `gallery-l`. The hand probes also list six edges of filled shapes (a legend swatch and a walk marker), one tab shown as a space, and one scale-bar label off the page (RM9.715). Any other heading needs a look.

As a control, moving the end of one wall line by 3 mm and one wall arc's radius by 5 mm in a finished DXF made the checker report each of them.
