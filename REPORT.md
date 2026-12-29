# Export audit at 10a7d3bc9083014d91edd401111dfebcfe036de6

**4 distinct source drawings, 2 affected.** Each source counts once across formats, levels, views and repeat runs. Counts cover the reproducible corpus under `report/`. An affected source has at least one confirmed failure. No product changes.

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

Compared against [cards.md](docs/plans/product-roadmap/cards.md) at the revision above before ranking. RM9.535 fixed the no-paper limit and ordinary dashes. RM9.641 covers scale precision, glyph fallback and wall seams per [CHANGELOG](CHANGELOG.md#unreleased). Neither covers these two cases. The normal-width and no-paper controls pass. Severity P2 denotes a visible or interoperability error with a usable workaround. P3 denotes a narrower drafting edge case.

## Confirmed, highest severity first

The first code in each heading is the script identifier.

### P1 · P2 severity · Scaled overflow exceeds the PDF page limit

[oversize.arch](report/cases/oversize.arch) · `python3 -B report/run.py oversize unscaled`

- Actual output includes `W_SCALE_OVERFLOW`, `bbox_outer = 260000 × 200`, `fits = false`. The SVG is 5230 × 841 mm. DXF has two 260000 mm faces on A-WALL-EXTR. PDF 1.3 has a MediaBox of **14825.197 × 2383.937 pt**, UserUnit 1. MuPDF opens it. Consumers enforcing the 14400-unit limit cannot use the whole page at this size. No claim of observed clipping in Acrobat.
- The [paper contract](docs/language-reference.md#when-it-does-not-fit) says “Nothing is clipped” and “the page grows past the paper”. The [PDF paragraph](docs/language-reference.md#what-paper-mode-changes-in-the-output) calls 14,400 pt “the longest page a PDF reader opens”. PDF 1.3 Reference, Appendix C, limits a page side to 14,400 units. The 260000/50 = 5200 mm wall alone needs 14740.157 pt. Including 30 mm of margins gives 5230 × 72/25.4 = 14825.197 pt. The scale arithmetic is correct. The file needs an explicit representability check or a compatible page encoding that preserves physical scale. A fit warning alone leaves an out-of-range PDF.
- [unscaled.arch](report/cases/unscaled.arch) gives **14400 × 3661.998 pt** for the same wall. In `src/export/pdf.ts`, `toPdf` applies `MAX_PAGE_PT` only without a paper page. Related to RM9.535(3), a distinct branch of the calculation.

### P2 · P3 severity · Zero-width demolition lines become continuous PDF hairlines

[zero.arch](report/cases/zero.arch) · `python3 -B report/run.py zero normal`

- One demolition wall, axis (0,0)–(4000,0), faces at y = ±100. `wall_status.counts.demolish = 1`. SVG has `stroke-width="0"` and `stroke-dasharray="0 0"`. DXF retains four DASHED lines on A-WALL-DEMO as expected for its independent pens. PDF emits `0 w`, `[] 0 d`, `S`. At 1072 × 312, the central crop (240,110)–(850,200) has red range **255–255 in PNG, 224–255 in PDF**. It includes the two long faces at rows 136 and 176 and no page furniture.
- [Theme](docs/language-reference.md#theme) defines `lineWeight` as a “multiplier on all stroke widths”. SVG 1.1 §11.4 makes a zero-width stroke invisible. PDF 32000-1 §8.4.3.2 makes zero the thinnest device line. A zero times 11.2 stroke should leave the background untouched. [normal.arch](report/cases/normal.arch) gets red 27–255 in both, with PDF dash [38.4 25.6].
- `src/export/pdf.ts` · `drawNode` and `applyPaint` retain the stroke, turn off the all-zero dash and ask PDFKit to stroke at zero width. RM9.535(1) fixed ordinary dashes. It does not address the zero-pen case.
