# Export audit at 10a7d3bc9083014d91edd401111dfebcfe036de6

**9 distinct source drawings, 5 affected.** Each source counts once across formats, levels, views and repeat runs. Counts cover the reproducible corpus under `report/`. An affected source has at least one confirmed failure. No product changes.

## Reproduce

Run from the checkout root using Node 24.22.3, npm 11.19.1 and Python 3.12 with PyMuPDF 1.26.6 and Pillow 13.0.0. Each case below links the complete minimal source. All names and geometry were made for this audit.

```sh
npm ci
npm run build
python3 -B report/run.py
```

Every per-case command below runs the following commands with the linked file on stdin. The driver keeps the output in memory. `FAIL` means the independent check observed the discrepancy. An unexpected CLI failure or unreadable file stops the run.

```sh
node dist/cli.js describe - --json --facts walls
node dist/cli.js compile - -f svg -o -
node dist/cli.js compile - -f png -o - --width 1072
node dist/cli.js compile - -f pdf -o -
node dist/cli.js compile - -f dxf -o -
node dist/cli.js compile - -f txt -o -
```

[The DXF reader](report/cad.py) uses only the Python standard library. It reads code/value pairs, header, tables, blocks and model space, resolves INSERT transforms and dimension blocks and reflects CAD Y once. All coordinates below use page axes in mm unless marked otherwise. It checks declared layers and metric headers. No repository DXF helper or exporter imports. PDF evidence comes from the delivered bytes via MuPDF. TXT is a coarse location check. Fixed examples use no randomness.

## Deduplication

Compared against [cards.md](docs/plans/product-roadmap/cards.md) at the revision above before ranking. RM9.535 fixed the no-paper limit and ordinary dashes. RM9.641 covers scale precision, glyph fallback and wall seams per [CHANGELOG](CHANGELOG.md#unreleased). The two PDF cases below exercise other paths. RM9.738 already covers K1, which is kept as a reproduction and excluded from the new issue count. The normal-width and no-paper controls pass. Severity P2 denotes a visible or interoperability error with a usable workaround. P3 denotes a narrower drafting edge case.

## Confirmed, highest severity first

### P2 · D1 · A dashed walk becomes a continuous line in CAD

[walk.arch](report/cases/walk.arch) · `python3 -B report/run.py walk` adds `--overlay circulation` to the SVG, PNG, PDF and DXF commands.

- The one 900 mm door leads into one 4000 × 3000 room. The [documented walk](docs/language-reference.md#circulation) measures 1300 mm in `describe`. The matching LINE runs from (1950,150) to (1950,1450) on A-ANNO. Its group 6 is absent and the layer's group 6 is **CONTINUOUS**. SVG prints `stroke-dasharray="53.76 33.6"` and PDF uses `[53.76 33.6] 0 d`.
- The path should retain a broken line type so it can be distinguished from continuous drafting ink. Independent check from the 4200 mm outer span gives the thin pen 4200 × 0.0016 = 6.72 mm and the walk's 8 and 5 pen units give 53.76 mm ink and 33.6 mm gap. A named CAD approximation could differ in pitch. A solid line has no gaps.
- `src/overlays/circulation.ts` · `circulationOverlayNodes` supplies only `paint.dash`. `src/export/dxf.ts` · `emit` uses `dxfLineType(node.lineType)` alone. No matching card found. RM9.535(1) addresses the converse in PDF.

### P2 · D2 · A single room exceeds the CAD extended-data limit

[metadata.arch](report/cases/metadata.arch) · `python3 -B report/run.py metadata`. The one label is 2730 copies of 室. No tables or walls are required.

- `describe` retains 2730 characters. The CLI emits one A-AREA LWPOLYLINE with 66 group-1000 strings, each ≤250 ASCII bytes. They reassemble correctly in this reader. Their **16388 bytes** exceed AutoCAD's 16 KB extended-data limit per entity even before record overhead. This is an interoperability risk, with no claim that a particular reader discarded a specific tag.
- [Room outlines in DXF](docs/language-reference.md#exports) specifies the JSON pair. Autodesk AutoLISP Reference, `xdsize` and `xdroom`, limits total xdata to 16 KB per object. `["a",""]` costs 8 bytes and each JSON escape `\u5ba4` costs 6. Thus 8 + 2730 × 6 = 16388 > 16384. One fewer character gives 16382 payload bytes. An interoperable export needs to stay within the aggregate limit or report the loss.
- `src/export/dxf.ts` · `DxfBuilder.roomArea`, called by `toDxf`, splits the JSON per string without checking the total. RM9.272 considers control codes, copies and the work limit. RM9.715 concerns page clipping. Neither addresses the per-entity capacity. This finding counts only the capacity issue.

### P2 · F1 · Scaled overflow exceeds the PDF page limit

[oversize.arch](report/cases/oversize.arch) · `python3 -B report/run.py oversize unscaled`

- Actual output includes `W_SCALE_OVERFLOW`, `bbox_outer = 260000 × 200`, `fits = false`. The SVG is 5230 × 841 mm. DXF has two 260000 mm faces on A-WALL-EXTR. PDF 1.3 has a MediaBox of **14825.197 × 2383.937 pt**, UserUnit 1. MuPDF opens it. Consumers enforcing the 14400-unit limit cannot use the whole page at this size. No claim of observed clipping in Acrobat.
- The [paper contract](docs/language-reference.md#when-it-does-not-fit) says “Nothing is clipped” and “the page grows past the paper”. The [PDF paragraph](docs/language-reference.md#what-paper-mode-changes-in-the-output) calls 14,400 pt “the longest page a PDF reader opens”. PDF 1.3 Reference, Appendix C, limits a page side to 14,400 units. The 260000/50 = 5200 mm wall alone needs 14740.157 pt. Including 30 mm of margins gives 5230 × 72/25.4 = 14825.197 pt. The scale arithmetic is correct. The file needs an explicit representability check or a compatible page encoding that preserves physical scale. A fit warning alone leaves an out-of-range PDF.
- [unscaled.arch](report/cases/unscaled.arch) gives **14400 × 3661.998 pt** for the same wall. In `src/export/pdf.ts`, `toPdf` applies `MAX_PAGE_PT` only without a paper page. Related to RM9.535(3), a distinct branch of the calculation.

### P3 · F2 · Zero-width demolition lines become continuous PDF hairlines

[zero.arch](report/cases/zero.arch) · `python3 -B report/run.py zero normal`

- One demolition wall, axis (0,0)–(4000,0), faces at y = ±100. `wall_status.counts.demolish = 1`. SVG has `stroke-width="0"` and `stroke-dasharray="0 0"`. DXF retains four DASHED lines on A-WALL-DEMO as expected for its independent pens. PDF emits `0 w`, `[] 0 d`, `S`. At 1072 × 312, the central crop (240,110)–(850,200) has red range **255–255 in PNG, 224–255 in PDF**. It includes the two long faces at rows 136 and 176 and no page furniture.
- [Theme](docs/language-reference.md#theme) defines `lineWeight` as a “multiplier on all stroke widths”. SVG 1.1 §11.4 makes a zero-width stroke invisible. PDF 32000-1 §8.4.3.2 makes zero the thinnest device line. A zero times 11.2 stroke should leave the background untouched. [normal.arch](report/cases/normal.arch) gets red 27–255 in both, with PDF dash [38.4 25.6].
- `src/export/pdf.ts` · `drawNode` and `applyPaint` retain the stroke, turn off the all-zero dash and ask PDFKit to stroke at zero width. RM9.535(1) fixed ordinary dashes. It does not address the zero-pen case.

### P3 · K1 · A translated door loses a hundredth and its DXF text override (duplicate)

[tie.arch](report/cases/tie.arch) and [origin.arch](report/cases/origin.arch) · `python3 -B report/run.py tie origin`

- Both report width 900.005. Moving the room 2000 mm right changes the SVG, PDF and DXF anonymous dimension block from **900.01 to 900**, while all three schedules stay at **900.01**. The native DIMENSION loses group 1. The received points are x = 4450.0025 and 3549.9975 at y = −100, versus 2450.0025 and 1549.9975 before translation.
- Both decimal differences equal 900.005 mm. At the half-hundredth they must yield 900.01 under [RM9.738](docs/plans/product-roadmap/cards.md#rm9-738) D1/D2, which covers this exact rounding path. The [DXF dimension contract](docs/language-reference.md#exports) specifies an override for a fractional reading.
- `src/scene-build.ts` · `emitChain`, `src/elements/dim.ts` · `dimTextPrim` subtracts the endpoints before formatting, `src/num-format.ts` · `makeNumFmt` rounds, `src/export/dxf.ts` · `writePart` infers a whole reading from the printed digits. Already tracked, counted once.

## Unconfirmed or contract-dependent observations

**U1 · Empty cased opening outside the CAD viewport** (potential P3, excluded). [passage.arch](report/cases/passage.arch) · `python3 -B report/run.py passage`. The 4000 mm opening consumes its host, so `describe` has a 12000 mm outer span and TXT marks the rightmost third. Its empty OPENING-4000 INSERT lands correctly at (8000 + 12000)/2 = 10000. CAD header x spans only 0…1000 and the viewport ends at 1026.31582. There is no visible missing ink. The [DXF contract](docs/language-reference.md#exports) says “the opening view holds” the extents but does not settle whether to include invisible references. `src/elements/opening.ts` · `cadPart` supplies the reference, `src/export/dxf.ts` · `toDxf` skips `isUnpaintedCover` in the extent pass before `openingView`. Related to RM9.536 and RM4.2/J18, neither explicitly addresses the combined case.
