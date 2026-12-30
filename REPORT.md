# Accessibility and multilingual rendering audit

Base `c2530c28cc38a9fe687ca706f669f84ff6177678` (origin/main). Node 24.22.3, npm 11.19.1, Linux, Chromium 156.0.8078.79 via the project's Playwright 1.64.1. Run from the repository root after `npm ci` and `npm run build`. Set `CHROMIUM` if the executable is not `/usr/bin/chromium`. Use Python 3 with wcwidth for the grid and facts scripts. Additional dependencies for format rendering are listed below. The generated rectangles use seed 48. The other tests use fixed inputs. The scripts print their inputs and observations. Assertions pin the observations on this revision. A later fix may change the output or stop a replay. Counts refer to the reproducible corpus, excluding exploratory work, repetitions, format variants and browser states.

## Deduplication

Compared [cards](docs/plans/product-roadmap/cards.md) and the root REPORT.md on the following wip/codex/hunt branches before ranking. “New” in each item means no matching issue in either the cards or **any of the 13 available reports**. Related work is identified separately. A missing comparison stays unknown.

| Hunt | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 | 42 | 43 | 44 | 45 | 47 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Tip | 48d00c5b6 | 3fd17c3c5 | 124bd1a8a | 8c671aedd | 8d6066a0a | 498092189 | 31c462ac3 | c460a2685 | 4f9aad7ab | 6142162ef | c3e218861 | db4e40d1b | 9d8e05832 |

Hunt 46 (`002a89893`) had only its start commit and no report. No claim of novelty against it. Excluded hunt 36 C1 / RM9.779 (flag accepted on other formats), hunt 34 K2 (Chinese text past the page edge), and the explicitly documented default ID reuse.

## Counts

**105 distinct synthetic plans, 29 affected.** Twenty-seven have a finding below and two reproduce a known schedule bug only. Affected means a confirmed discrepancy on at least one tested surface, including T2 and a tracked schedule issue. Counts exclude U items.

| Replay | Plans | Affected | Breakdown |
|---|---:|---:|---|
| `node report/accessible.mjs` | 6 | 3 | Both sides of A1 get the wrong name when second, and C exhibits A2. D, E and Order are controls. |
| `node report/grid.mjs` | 17 | 9 | Four of five pairs in T1, five of twelve single rooms in T2. |
| `node report/lines.mjs` | 10 | 6 | Four of six notes in M1, two of four room names in M2. |
| `node --import tsx report/formats.mjs` | 23 | 6 | Three more T2, one more M2 and two already tracked schedule cases. |
| `node report/facts.mjs` | 49 | 5 | A3 plus four more T2 cases among 48 generated plans. |

Separately, three site routes × two zoom levels. Two routes had issues in three of six route/zoom combinations. The built-in playground example is a page fixture, excluded from the synthetic plan counts. **Ten findings** after deduplication, six P2 and four P3. Seven concern generated output and three concern the sites. P2 means wrong or inaccessible information or navigation. P3 means a localized readability or documentation gap.

## Confirmed findings by severity

### P2 · W1 · Nineteen invisible Tab stops in the closed Guide sidebar

New. RM9.231 groups the navigation links. RM9.754 is the playground's tab strip.

Run `node report/sites.mjs` on the local docs build, route `/guide`, at 200% (see browser setup below). Leave Menu closed. Tab through “On this page” then press Tab again. The GET STARTED toggle takes focus at x=−288, width 256. The sidebar has opacity 0, right edge x=0 and inert=false. The next link is also offscreen. **19** consecutive stops inside that closed sidebar precede the visible heading permalink. At 100% the sidebar is open on screen and the first toggle starts at x=32.

Expected zero stops in an entirely invisible closed menu. [WCAG 2.2 SC 2.4.7](https://www.w3.org/TR/WCAG22/#focus-visible) requires “a mode of operation where the keyboard focus indicator is visible.” The whole focused box ends 32 px outside the screen. `docs-site/.vitepress/config.ts` registers the custom `theme/components/VPSidebarItem.vue` (toggle template and VPLink). The parent in VitePress's `dist/client/theme-default/components/VPSidebar.vue` uses opacity and translateX below 960 px. Neither removes the children from tab order.

### P2 · W2 · The first-visit tip conceals all six playground toolbar buttons at 200%

New. RM9.238 introduced the tip. RM9.754 concerns different controls and layouts.

Run `node report/sites.mjs` on playground `/` with a fresh profile. At 200% Tab past “Dismiss this tip” without activating it. Zoom out has focus at (320,263), 44 × 44 CSS px. The tip covers x=8–632, y=249.4–311.4. The Zoom out centre hits the tip text. Zoom in, Fit, Fullscreen, Checks and Paths also receive keyboard focus underneath the tip. All 54 samples (3 × 3 per control) hit the tip or its children. The screenshot shows no toolbar or focus ring. At 100% none of those points hits the tip.

Expected a visible focused control, per [WCAG 2.2 SC 2.4.11](https://www.w3.org/TR/WCAG22/#focus-not-obscured-minimum), “not entirely hidden due to author-created content”. The tip can be dismissed separately. `playground/index.html` → `.knobs-tip` (z-index 7) and `playground/src/styles/panels.css` → `.pz-toolbar` both anchor 8 px above the bottom in this layout. `mountKnobsTip` in `playground/src/knobs-tip.ts` controls eligibility and dismissal.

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

### P2 · A3 · Clear dimensions disappear from the accessible drawing

New. RM9.585 / U.9 cover dimension design. A.1 covers speaking automatic chains. The room's added line belongs to the room, unlike the unowned chain figures described in the next sentence of the reference. The accessibility gap is the loss of the measurements whichever node owns them.

Run `node report/facts.mjs`. It pipes this input to `node dist/cli.js compile - --accessible --annotate -o -` and `node dist/cli.js describe - --json`.

```arch
plan "Test" { dims auto rooms clear room id=r at (0,0) size 4000x2000 label "Hall" walls from rooms exterior 200 partition 100 }
```

The SVG places `3800 × 1800 mm` inside a tspan whose parent text has `aria-hidden="true"`. The room button says only `Room Hall`. Chromium, after the documented root role change to group, exposes `Dimension 4000 millimetres` and `Dimension 2000 millimetres`, with neither clear figure anywhere in the accessibility tree. Both the caption and describe give Hall (6.84 m² net). That area alone cannot identify the two lengths.

Expected access to the inner measurements as well as the axis chain. Subtract 100 mm on each edge to get 3800 and 1800. The [language reference](docs/language-reference.md#keyboard-and-screen-reader-operability-annotate--accessible) says “A figure `dims auto` draws is read as a length” and lines 3082–3084 specify the extra line. `src/elements/room.ts` → `roomStampPrim` groups it with the area, `src/backends/svg-drawing.ts` → `renderSvgWith` hides that secondary room text and `src/describe/spoken.ts` → `SPOKEN.dims` only names unowned figures.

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

Expected one line at 126 in each case. [Language reference, lines 1846–1855](docs/language-reference.md#room) says “A name that fits on one line is drawn exactly as before.” The room has 4000 − 2 × 100 = 3800 mm clear. The script measures a separate SVG text copy, preserving the face, weight and anchor. `src/label-placement.ts` → `wrapLabels` reads 49 × 126 × 0.62 = 3827.88 for the first spelling with separate accents. `src/text-metrics.ts` → `textWidth` counts UTF-16 units and `inkWidth` also charges the mark. `src/label-fit.ts` → `fitLabels` consequently reduces the second name. The longer paired example in the format matrix also wraps across PDF, PNG and DXF.

### P3 · W3 · Area text on the playground drawing measures 4.112 to 1

New. Run `node report/sites.mjs` on the default playground `/` at 100% or 200%. The first visible room's 25.5 m² text uses #7a7a7a on #fbfaf7 with a rendered text box about 11.3 CSS px high at 100% and 4.2 at 200% after automatic fit. The small text is below [WCAG 2.2 SC 1.4.3](https://www.w3.org/TR/WCAG22/#contrast-minimum)'s 4.5 to 1 threshold. The script linearizes each sRGB channel and divides lighter relative luminance + 0.05 by darker + 0.05. This is live area information, also available by opening the room card. `src/theme.ts` → `DEFAULT_THEME.areaLabel` and `roomFill`, `src/elements/room.ts` → `render` and `roomFloorFill`. For a one-room check independent of the page fixture, use the Test input and compile command in A3. Its area fill and room background have the same two values.

### P3 · A2 · An authored description disappears in the illustrative view

New, documentation discrepancy on a deprecated option. Run `node report/accessible.mjs` (author and iso), or pipe the following to `node dist/cli.js compile - --accessible --view iso -o -`.

```arch
plan "C" { accTitle "Map" accDescr "One hall." room at (0,0) size 3000x2000 label "Hall" }
```

Actual title `Map`, description `An illustrative isometric view of C, looking from the south-west and above.` Chromium agrees. Without the view flag the description is `One hall.` [Language reference, lines 341–345](docs/language-reference.md#accessible-metadata-acctitle-accdescr) says “`accDescr` overrides the auto-derived one-sentence caption ... in the SVG `<desc>`.” The expected override has no documented view exception. `src/view/iso.ts` → `toIso` honors accTitle but unconditionally calls `isoCaption`. Its intention to avoid measured claims makes documenting the exception a possible resolution.

## Rendered format checks and existing issues

Run `node --import tsx report/formats.mjs --proof` with the optional npm packages installed (`@chanmeng666/archlang-font-cjk` 1.0.1, `@resvg/resvg-js` 2.6.2 and `pdfkit` 0.20.2). Python 3 uses wcwidth 0.9.4, PyMuPDF 1.26.6, Pillow 13.0.0, ezdxf 1.4.5 and its drawing dependencies (Matplotlib 3.10.8 here). The optional local `report/formats-local.png` shows the centre of each label, cropped for inspection. Use the logged full strings and coordinates for edge checks. The DXF column uses ezdxf’s default viewer face after decoding DXF Unicode escapes. It is one CAD rendering, with no claim about AutoCAD.

All 23 inputs use `plan "Sample" { schedule rooms room id=r at (0,0) size 4000x2000 label "<name>" walls from rooms exterior 200 partition 100 }`. Exact strings are printed by the script. SVG text content, describe label and area-qualified caption agree. Room outline 4 × 2 = 8 m², net 3.8 × 1.8 = 6.84 m², drawn stamp 6.8 m².

| Sample | Observed |
|---|---|
| Chinese, Japanese, Korean + 12 | SVG measured 427, 427 and 407 mm. `inkWidth` gives 428.53 for each. PNG and PDF show the names, including mixed 室Č. DXF text decodes correctly. Its viewer shows boxes for the CJK letters. |
| Arabic, Hebrew, Thai + 12 | Readable in SVG. PDF and PNG report W_GLYPH_UNSUPPORTED and show boxes. For Arabic and Hebrew the 12 appears left of the boxes in PNG and right in PDF. CAD preserves the logical string. This viewer shows unjoined Arabic and missing Thai glyphs. |
| 12 + Arabic or Hebrew + 34 | In SVG the digit runs are visually adjacent on the left, ordered 12 then 34. PDF separates them with boxes. See U3. |
| Café, ガ and 각 vs decomposed forms | Chromium widths in each pair agree (448 with 12, 126 and 116 mm). PDF and PNG draw the first two pairs. The Jamo spelling alone gives three boxes and a warning. |
| 👩‍💻 + 12, five joined emoji | SVG uses the host emoji face. PNG and PDF warn. DXF text for one cluster is `?\u200d?`, consistent with [DXF text](docs/language-reference.md#output-formats) replacing non-BMP characters. T2 also affects the TXT rows of these two and Thai (22, 14 and 23 cells). |
| Long names and clipping | 20 Chinese characters give seven plus `...` in the schedule and nine plus `~` in 24-column TXT. The 99-character spaced Latin name breaks over three room lines. Its schedule entry remains whole. The two-word accent pair confirms M2. |

**Duplicate · P2 · schedule area overprint.** Same command and template, minimal test here `"W".repeat(25)`. Chromium measures the uncut name ending at x=2047 while the 8.00 figure begins at 1710, no overlap diagnostic. The name extends 337 mm past that start. The 99-character run reaches x=4762. The [room schedule](docs/language-reference.md#sheet-tables--room-schedule--legend) specifies separate NAME and AREA columns. `src/sheet-tables.ts` → `clipWide` skips both names. Already in RM9.714 / RM4.1 N.6, no matching finding in the 13 available reports. These two inputs are counted as visibly affected, excluded from new findings.

The font limitations above are documented in [the language reference, lines 6438–6448 and 6499–6503](docs/language-reference.md). They are excluded from the issue count. RM9.641 addressed mixed fonts, and the 室Č control passes.

## Browser setup and controls

After the core build, run `npm run playground:build:only`, `npm run docs:build:only`, then `node report/sites.mjs --proof`. Playwright serves requests directly from the two build directories and blocks external resources. The optional flag saves local screenshots in report/. Fresh Chromium profiles use actual page zoom at 100% and 200%, with reduced motion. For 1280 × 800 physical pixels, innerWidth × innerHeight and devicePixelRatio were 1280 × 800 at 1 and 640 × 400 at 2. No horizontal document overflow on the three routes. These are keyboard, geometry, computed style and browser accessibility tree observations. No physical screen reader was used.

At both settings, Rooms → Enter → Tab → Enter opened the first room card with focus and Escape returned focus to Rooms. Using Shift+Tab to return to the tip, pressing Enter on Dismiss and tabbing forward exposed the Zoom out button at both zoom levels. At 200% on Guide, Enter on Menu opened the sidebar, Tab reached GET STARTED at x=32 and Escape restored focus to Menu. W1 occurs with the menu left closed. The docs home page's first 22 keyboard stops were visible. The range input kept its focus outline through ArrowRight and ArrowLeft. The contrast screen found no low pairs among the simple opaque HTML foreground/background samples (10 distinct pairs on playground, 22 each on docs home and Guide). The playground badge measured 5.365 and Guide search text 5.739 where present. This sampling excludes gradients, images, complicated compositing and disabled controls. SVG area text was measured separately.

`node report/facts.mjs` also runs 48 seeded synthetic rectangles with a door and a window and twelve label variants. It checks net and outline areas independently, caption and entrance wording, unique DOM IDs, one primary per ID, button roles and tabindex, spoken chain values and TXT names and opening markers. All 48 passed these specific checks. Independently, the wcwidth check in the same script found four more T2 cases. Boxes 7, 19, 31 and 43 each display ห้อง on a 63-cell row in a 64-cell grid. W3 is a site observation, with no contrast sweep over generated drawings.

## Unconfirmed as defects

- **U1 · P3 if unique names are required.** New observation. `node report/accessible.mjs`, D, runs `node dist/cli.js compile - --accessible --annotate -o -` on `plan "D" { room at (0,0) size 3000x2000 label "1" room at (3000,0) size 2000x2000 }`. Both buttons are called `Room 1`, including in Chromium after promoting the root to a group. The caption distinguishes `1 (6 m²), Room 1 (4 m²)`. Replacing the first label by `""` yields Room 1 and Room 2. The [control naming rules](docs/language-reference.md#keyboard-and-screen-reader-operability-annotate--accessible) specify the authored label and a dense ordinal for unnamed rooms. Both rules are met. There is no promise of uniqueness across these categories. See `drawScene` in `src/scene-build.ts`, `a11yName` in `src/backends/svg-drawing.ts` and `roomNames` in `src/describe/spoken.ts`.
- **U2 · Possible P3 · Repeated speech.** New observation. Run `node report/accessible.mjs`, input C in A2 without `--view iso`. Chromium exposes name `Map One hall.` and description `One hall.` on the image. This follows the documented two-token aria-labelledby plus native SVG desc in `src/backends/svg-drawing.ts` → `renderSvgWith`. A single reading of “One hall.” would suffice. The accessibility tree does not prove what a particular reader speaks.
- **U3 · Possible P3 · Mixed numbers and RTL text.** New observation. Run the format command and input template above with `12 غرفة 34` or `12 חדר 34`. Chromium puts both numbers together on the left, with 12 before 34. Digit starts in mm are 1711, 1781, 1886, 1956 for Arabic and 1708, 1778, 1883, 1953 for Hebrew. With an RTL paragraph base, UAX #9 resolves the entire expression as an RTL run with internal number runs. The 34 would appear on the left and 12 on the right. `src/backends/svg-drawing.ts` → `serialize` supplies no direction on the text. The input has no explicit paragraph direction either. There is no basis for choosing one intended reading here. This differs from T1, where the source fixes the physical sides.

## Controls

`node report/accessible.mjs` also checks a reverse-declared two-storey source. Pages read 1 then 2, 6 m² each and 12 m² together. Both descriptions match area-qualified describe. Separate SVGs have unique IDs. Under default prefixes two inline drawings repeat arch-title, arch-desc, A-FLOR and A-ANNO-TEXT. The first title wins, as documented on lines 6798–6807. The API promises no per-drawing prefix for layer or hatch pattern IDs.

## Verification

The core, playground and docs builds passed. All six entry scripts completed with seed 48 or literal inputs. For repeatable browser sizing, the scripts use local Chromium and a temporary profile outside the repository. The assertions and measurements above apply to the tested versions and installed fonts.

`docker-init -s -- npm run check:quick` selected ten test files. Biome passed and all 94 generated artifacts matched. The first run exited nonzero. I reran only the affected files, with the original time limits.

- `npx vitest run test/workspace-seams.test.ts --poolOptions.forks.maxForks=1` passed 7/7. The concurrent browser run had put a transient Chromium SingletonCookie link under report/. The site replay now uses the system temporary directory and passed again.
- `npx vitest run test/lint-accessible-wc-side-wall.test.ts --poolOptions.forks.maxForks=1` passed 24/24. Four initial timeouts affected the classroom-block pre-fix, library shipped, museum pre-fix and all-shipped-examples checks.

Across the initial run and the two isolated reruns, all 281 selected tests passed at least once. No product or existing test files were changed. No full suite or CI run was used as evidence.
