# Accessibility and multilingual rendering audit

Base `c2530c28cc38a9fe687ca706f669f84ff6177678` (origin/main). Node 24.22.3, npm 11.19.1, Linux, Chromium 156.0.8078.79 via the project's Playwright. Run from the repository root after `npm ci` and `npm run build`. Set `CHROMIUM` if needed. Seed 48 throughout. Scripts print their synthetic inputs and observations. Counts refer to the reproducible corpus, excluding exploratory work, repetitions, format variants and browser states.

## Deduplication

Compared [cards](docs/plans/product-roadmap/cards.md) and the root REPORT.md on the following wip/codex/hunt branches before ranking. “New” in each item means no matching issue in either the cards or **any of the 11 available reports**. Related work is identified separately. A missing comparison stays unknown.

| Hunt | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 | 42 | 43 | 47 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Tip | 48d00c5b6 | 3fd17c3c5 | 124bd1a8a | 8c671aedd | 8d6066a0a | 498092189 | 31c462ac3 | c460a2685 | 4f9aad7ab | 6142162ef | 9d8e05832 |

No remote branch for 44. At inspection 45 (`4c6aaaa65`) and 46 (`002a89893`) had only start commits and no report. No claim of novelty against those three. Excluded hunt 36 C1 / RM9.779 (flag accepted on other formats), hunt 34 K2 (Chinese text past the page edge), and the explicitly documented default ID reuse.

## Counts

56 distinct plans, 24 affected. Affected means a confirmed discrepancy on at least one tested surface, including T2 and a tracked schedule issue. Counts exclude U items.

| Replay | Plans | Affected | Breakdown |
|---|---:|---:|---|
| `node report/accessible.mjs` | 6 | 3 | Both sides of A1 get the wrong name when second, and C exhibits A2. D, E and Order are controls. |
| `node report/grid.mjs` | 17 | 9 | Four of five pairs in T1, five of twelve single rooms in T2. |
| `node report/lines.mjs` | 10 | 6 | Four of six notes in M1, two of four room names in M2. |
| `node --import tsx report/formats.mjs` | 23 | 6 | Three more T2, one more M2 and two already tracked schedule cases. |

### P2 · T1 · In a bidi viewer the TXT plan exchanges the two room names

New. RM9.526 covered polygon ownership in the model. Here the raw character offsets are correct and the displayed locations are reversed.

Run `node report/grid.mjs` (requires Python 3 with wcwidth, tested 0.9.4). The minimal pair used for `node dist/cli.js compile - -f txt --cols 48 --charset ascii -o -` is

```arch
plan "Pair" { room at (0,0) size 3000x2000 label "אב" room at (3000,0) size 3000x2000 label "גד" walls from rooms exterior 200 partition 100 }
```

Actual raw label row in logical order, escaped to avoid the same reversal here

```text
||         \u05d0\u05d1          ||         \u05d2\u05d3          ||
```

A plain Chromium `<pre>` renders the first name at x=261.0–275.1 CSS px and the second at 86.1–96.6. A central wall bar is at 174.9–182.7. With `חדר 12` and `חדר 34`, 12 starts at 247.3 and 34 at 70.5. With `غرفة 12` and `غرفة 34`, they start at 250.5 and 70.5. The digits within each number keep their order. English A 12 and B 34 read correctly.

Expected the first on the left (centre 1500 mm < partition 3000 mm), the second on the right (4500 mm > 3000 mm), as in SVG. `src/backends/ascii.ts` → `renderAscii`, pass 4, emits names and neutral spaces and bars together without directional separation. The neutral partition sits inside a single RTL run under [UAX #9, N1 and L2](https://www.unicode.org/reports/tr9/). Applies to viewers that perform bidi layout. A terminal that displays raw code-point order has a different limitation.

### P2 · A1 · Distinct legal prefixes can still name the wrong drawing

New. RM9.346 introduced the combined grid. The Markdown integration item M5 in cards concerns reuse of the same prefix across fragments.

Run `node report/accessible.mjs`. These are the two stdin inputs in order, using `node dist/cli.js compile - --accessible -o -` plus `--combine-levels --acc-id-prefix a` for A and `--acc-id-prefix L1-a` for B. Inline both outputs in that order.

```arch
plan "A" { level 1 { room at (0,0) size 3000x2000 } }
plan "B" { room at (0,0) size 3000x2000 label "Hall" }
```

Actual duplicate IDs are `L1-a-title` and `L1-a-desc`. In Chromium's accessibility tree **both** images are named `A "A" — a 1-room floor plan, 6 m² on room outlines total: Room 1 (6 m²).` B's separate description still names Hall. Reversing the order gives both images B's name. B in isolation has the expected name `B "B" — a 1-room floor plan, 6 m² on room outlines total: Hall (6 m²).` Using `b` for B also passes.

[Language reference, lines 6798–6806 and 6955–57](docs/language-reference.md#what-the-embedder-still-owns) says “Several plans inlined in one document must each pass their own `accessible: { idPrefix }`”. Both prefixes survive cleaning and truncation unchanged. Each drawing should resolve to its own title and facts. The undocumented overlap comes from `combineLevels` / `scopeIds` in `src/cli/combine-levels.ts` prepending `L1-` to A's IDs and ID references, entering the namespace that `accIdPrefix` / `renderSvgWith` in `src/backends/svg-drawing.ts` gives B.

### P2 · M1 · The notes table prints a vowel on another line

New. RM9.714 / backlog N.6 concern text running out of cells. This cut changes the contents of a syllable even with ample horizontal room.

Run `node report/lines.mjs`. The minimal Thai input at the default wrap boundary is `plan "Line" { notes "<56 lowercase i characters>กิ" room at (0,0) size 4000x2000 }`. The script prints literal stdin for `node dist/cli.js compile - -o -`. The first SVG text ends with ก (U+0E01) at y=2788. The next text, y=2924, is just U+0E34. Substituting Arabic beh + fatha or Hebrew bet + dagesh isolates U+064E or U+05BC. After 55 i's, 👩‍💻 becomes U+1F469 on one line and U+200D U+1F4BB on the next.

[Notes](docs/language-reference.md#sheet-tables--room-schedule--legend) allows a 57-character line. The 57th UTF-16 unit falls inside the final grapheme. A break before the cluster fits the entire cluster on line two. [UAX #29 GB9 and GB11](https://www.unicode.org/reports/tr29/#Grapheme_Cluster_Boundary_Rules) and an independent Intl.Segmenter check put no boundary at the actual cut. Latin combining acute and kana voicing mark controls stay together. `src/sheet-tables.ts` → `scanNote`, `cutAt`, `isMark` back up for only selected marks after `src/text-metrics.ts` → `fitEnd` counts the available units.

### P3 · T2 · Marks and composite emoji pull the right wall inward in TXT

New against the comparison set. A known implementation limit in `src/backends/cell-width.ts` lines 8–16. RM9.585 addressed Chinese width, which passes here.

Run `node report/grid.mjs`. The Thai case uses `node dist/cli.js compile - -f txt --cols 24 --charset ascii -o -` with

```arch
plan "P" { room at (0,0) size 4000x2000 label "กิ" walls from rooms exterior 200 partition 100 }
```

Actual row `||         กิ         ||` has 23 display cells. Each other row has 24. Nine spaces on either side plus four bars plus a base letter with a zero-width vowel make 9 + 9 + 4 + 1 = 23. Substituting `بَ` or `בּ` also yields 23. With `👩‍💻` or `👍🏽`, eight spaces on either side and a two-cell cluster give 22. These are independent `wcwidth.wcswidth` readings, dependent on terminal support. A straight wall must end at column 24 on every row. Plain A, decomposed Latin, Chinese, voiced kana, decomposed Hangul, a variation sequence and the flag control all do.

`cellChars` / `cellsOf` in `src/backends/cell-width.ts` allocate cells for nonspacing marks outside the short allowlist and count both emoji parts. `renderAscii` in `src/backends/ascii.ts` then reserves too little padding.

### P3 · M2 · A decomposed accent can double the line count or shrink a name by 29%

New. RM9.556 concerns CJK table and title widths. The room itself has enough space in all four trials here.

Run `node report/lines.mjs` on `plan "Fit" { room id=r at (0,0) size 4000x2000 label "<name>" walls from rooms exterior 200 partition 100 }`. The exact name is `("e\u0301".repeat(12) + " " + "e\u0301".repeat(12))` or `"e\u0301".repeat(32)`. Controls use U+00E9 instead of each pair.

| Input | NFC result | Decomposed result | Chromium single line at full size, both spellings |
|---|---|---|---|
| Two words | 1 line × 126 | 2 lines × 126 | 1715.85 mm, x=1142.08–2857.92 |
| One word | 1 line × 126 | 1 line × 89.6 | 2241.11 mm, x=879.44–3120.56 |

Expected one line at 126 in each case. [Language reference, lines 1846–1855](docs/language-reference.md#rooms) says “A name that fits on one line is drawn exactly as before.” The room has 4000 − 2 × 100 = 3800 mm clear. The script measures a separate SVG text copy, preserving the face, weight and anchor. `src/label-placement.ts` → `wrapLabels` reads 49 × 126 × 0.62 = 3827.88 for the first spelling with separate accents. `src/text-metrics.ts` → `textWidth` counts UTF-16 units and `inkWidth` also charges the mark. `src/label-fit.ts` → `fitLabels` consequently reduces the second name. The longer paired example in the format matrix also wraps across PDF, PNG and DXF.

### P3 · A2 · An authored description disappears in the illustrative view

New, documentation discrepancy on a deprecated option. Run `node report/accessible.mjs` (author and iso), or pipe the following to `node dist/cli.js compile - --accessible --view iso -o -`.

```arch
plan "C" { accTitle "Map" accDescr "One hall." room at (0,0) size 3000x2000 label "Hall" }
```

Actual title `Map`, description `An illustrative isometric view of C, looking from the south-west and above.` Chromium agrees. Without the view flag the description is `One hall.` [Language reference, lines 341–345](docs/language-reference.md#accessible-metadata-acctitle-accdescr) says “`accDescr` overrides the auto-derived one-sentence caption ... in the SVG `<desc>`.” The expected override has no documented view exception. `src/view/iso.ts` → `toIso` honors accTitle but unconditionally calls `isoCaption`. Its intention to avoid measured claims makes documenting the exception a possible resolution.

## Rendered format checks and existing issues

Run `node --import tsx report/formats.mjs --proof` with the optional npm font and renderers installed. Python 3 uses wcwidth 0.9.4, PyMuPDF 1.26.6, Pillow, ezdxf 1.4.5 and its drawing dependencies. The optional local `report/formats-local.png` shows the centre of each label, cropped for inspection. Use the logged full strings and coordinates for edge checks. The DXF column uses ezdxf’s default viewer face after decoding DXF Unicode escapes. It is one CAD rendering, with no claim about AutoCAD.

All 23 inputs use `plan "Sample" { schedule rooms room id=r at (0,0) size 4000x2000 label "<name>" walls from rooms exterior 200 partition 100 }`. Exact strings are printed by the script. SVG text content, describe label and area-qualified caption agree. Gross outline 4 × 2 = 8 m², net 3.8 × 1.8 = 6.84 m², drawn stamp 6.8 m².

| Sample | Observed |
|---|---|
| Chinese, Japanese, Korean + 12 | SVG measured 427, 427 and 407 mm. `inkWidth` gives 428.53 for each. PNG and PDF show the names, including mixed 室Č. DXF text decodes correctly. Its viewer shows boxes for the CJK letters. |
| Arabic, Hebrew, Thai + 12 | Readable in SVG. PDF and PNG report W_GLYPH_UNSUPPORTED and show boxes. For Arabic and Hebrew the 12 appears left of the boxes in PNG and right in PDF. CAD preserves the logical string. This viewer shows unjoined Arabic and missing Thai glyphs. |
| 12 + Arabic or Hebrew + 34 | In SVG the digit runs are visually adjacent on the left, ordered 12 then 34. PDF separates them with boxes. No explicit base direction in the input, so no assertion about the intended position of the leading number. |
| Café, ガ and 각 vs decomposed forms | Chromium widths in each pair agree (448 with 12, 126 and 116 mm). PDF and PNG draw the first two pairs. The Jamo spelling alone gives three boxes and a warning. |
| 👩‍💻 + 12, five joined emoji | SVG uses the host emoji face. PNG and PDF warn. DXF text for one cluster is `?\u200d?`, consistent with [DXF text](docs/language-reference.md#output-formats) replacing non-BMP characters. T2 also affects the TXT rows of these two and Thai (22, 14 and 23 cells). |
| Long names and clipping | 20 Chinese characters give seven plus `...` in the schedule and nine plus `~` in 24-column TXT. The 99-character spaced Latin name breaks over three room lines. Its schedule entry remains whole. The two-word accent pair confirms M2. |

**Duplicate · P2 · schedule area overprint.** Same command and template, minimal test here `"W".repeat(25)`. Chromium measures the uncut name ending at x=2047 while the 8.00 figure begins at 1710, no overlap diagnostic. At least 337 mm of excess relative to that start. The 99-character run reaches x=4762. The [room schedule](docs/language-reference.md#sheet-tables--room-schedule--legend) specifies separate NAME and AREA columns. `src/sheet-tables.ts` → `clipWide` skips both names. Already in RM9.714 / RM4.1 N.6, no matching finding in the 11 reports. These two inputs are counted as visibly affected, excluded from new findings.

The font limitations above are documented in [the language reference, lines 6438–6448 and 6499–6503](docs/language-reference.md). They are excluded from the issue count. RM9.641 addressed mixed fonts, and the 室Č control passes.

## Unconfirmed as defects

- **U1 · P3 if unique names are required.** New observation. `node report/accessible.mjs`, D, runs `node dist/cli.js compile - --accessible --annotate -o -` on `plan "D" { room at (0,0) size 3000x2000 label "1" room at (3000,0) size 2000x2000 }`. Both buttons are called `Room 1`, including in Chromium after promoting the root to a group. The caption distinguishes `1 (6 m²), Room 1 (4 m²)`. Replacing the first label by `""` yields Room 1 and Room 2. The [control naming rules](docs/language-reference.md#keyboard-and-screen-reader-operability-annotate--accessible) specify the authored label and a dense ordinal for unnamed rooms. Both rules are met. There is no promise of uniqueness across these categories. See `drawScene` in `src/scene-build.ts`, `a11yName` in `src/backends/svg-drawing.ts` and `roomNames` in `src/describe/spoken.ts`.
- **Repeated speech** remains unverified. C without a view exposes name `Map One hall.` and description `One hall.` in Chromium. This follows the documented two-token aria-labelledby plus native SVG desc in `renderSvgWith`. It does not prove what a particular reader speaks.

## Controls

`node report/accessible.mjs` also checks a reverse-declared two-storey source. Pages read 1 then 2, 6 m² each and 12 m² together. Both descriptions match area-qualified describe. Separate SVGs have unique IDs. Under default prefixes two inline drawings repeat arch-title, arch-desc, A-FLOR and A-ANNO-TEXT. The first title wins, as documented on lines 6798–6807. The API promises no per-drawing prefix for layer or hatch pattern IDs.
