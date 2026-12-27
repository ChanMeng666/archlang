# PDF and PNG export audit

The largest errors I measured were inside apparently successful exports. A nominal 200 mm edge measures 197.56 mm in the PDF, a two-character label lost its first character, and a PNG sent to stdout started with an npm progress message. The 12 findings below come from focused reproductions. The separate generated sweep passed all its assertions.

**Revision** `c46b0d14a83b48662c330ecaf4a7b727dd92441f` on `origin/main` at branch creation. All source line numbers refer to this tree. Linux, Node 24.22.3, npm 11.19.1, pdfkit 0.20.2, resvg-js 2.6.2 and archlang-font-cjk 1.0.1. The only tracked additions are this report and its scripts.

## Reproduction and coverage

Run from the repository root. `drawing.mjs` requires Poppler's `pdftotext`. The dependency probe needs a writable parent directory with no other installation of these renderers in its module search path. It copies the build to a temporary sibling, uses npm offline with local `file:` dependencies and install scripts disabled, then deletes its temporary directory.

```sh
npm ci --no-audit --no-fund
npm run build
node report/sweep.mjs
node report/drawing.mjs
node report/cli.mjs
node report/dependencies.mjs
```

The following two commands are **large memory probes**. Run separately on Linux with cgroup v2 and at least 12 GiB available. A parent monitors free memory and stops the child below 4 GiB of headroom or after 180 seconds.

```sh
node report/limit.mjs --rounding
node report/limit.mjs --large
```

| Sample | Independent check | Observed |
| --- | --- | --- |
| 2,048 distinct generated plans, seed `0x060024` | Read PDF page counts, MediaBoxes, scale matrices and room paths, plus PNG IHDR. Use ISO 216 dimensions and the input geometry. | 2,240 PDF pages and 2,240 PNGs, zero failed assertions. Reruns use the same seed and do not increase the count. |
| 1,536 plans placing a component twice, including 192 with levels 2 and 0 in reverse order | Reflect the corner first, rotate it by quarters, then translate. Compare both resulting boxes to the PDF paths. Check page order, common scale, empty labels, Chinese names and unsupported characters. | Both copies and the expected page sizes matched. The ordinary scale sample used denominators 50–500 and a 0.1 mm printed-length tolerance. |
| 512 automatic scales on A0–A4, both orientations | For a shallow room, compare its width with (sheet width − 30 mm) × denominator, at the boundary and 1 mm on either side. Test 50, 100, 200, 500 and final overflow. | Expected scale, overflow warning and page width all matched. PNG height was checked within 0.52 px for viewport rounding. |
| Separate controls | Compute a bare 4,000 × 3,000 room with 680 mm margins. Check the unscaled PDF cap, A4 denominator limit and combined-level count. | 5,360 × 4,360 pt and px. Bare 30 m room capped at 14,400 pt. A4 accepted 112,977 and rejected 112,978. Combined PNG accepted 24 storeys and refused 25. |
| Empty SVG at the pixel limit and one column over | 40,000 × 25,000 = 1,000,000,000. Decode IHDR on success. | Exact limit succeeded, 3,926,793 bytes, about 7.54 GiB peak RSS. 40,001 × 25,000 raised `PngTooLargeError`. |

The public APIs were imported from `dist/index.js`. The CLI runs used `node dist/cli.js`. For `--json=brief` runs without `-o`, I checked the CLI response. I used separate file, stream or API runs to measure the actual artifacts. No uncaught ArchLang exception or runaway render was observed in these runs. The large synthetic raster does not establish a memory bound for arbitrary drawings.

**Deduplication.** Used `npm run -s lookup` and `git grep` across `docs/backlog.md` and all tracked `cards.md` files. Excluded M.23, SR.24, SK.2, U.11, RM9.41, RM9.535, RM9.556, RM9.566, RM9.582, RM9.590 and RM9.612. In particular, the known PDF dependency fix naming resvg is RM9.566. Separate files per storey are intentional (`docs/language-reference.md:5120–5122`).

## Paper and scale

### 1. A correct PDF page size hides a 2.44 mm scale error

**Severity — Wrong result.** Run `node report/drawing.mjs`.

```arch
plan "P" { paper A4 scale 1:100000 room at (0,0) size 20000000x10000000 }
```

**Observed.** No diagnostics. Poppler extracts `1:100000`. The PDF contains the following operators, with unrelated lines omitted.

```text
/MediaBox [0 0 841.889764 595.275591]
0.000028 0 0 0.000028 0 0 cm
0 0 m
20000000 0 l
```

The edge is 560 pt, or 197.555556 mm. At the allowed A4 maximum of 1:112977, the same edge measures 176.388889 mm against 177.027183 mm expected.

**Expected.** 20,000,000 / 100,000 = 200 mm. All PDF physical lengths here are computed from PDF points at 72 pt/in. `docs/language-reference.md:151–154,170–171,467–469` says “a drawing is issued at the scale printed in its own title block” and gives the A4 limit.

**Cause and minimal fix.** `src/export/pdf.ts:721,727,764` uses the full scale for page size but passes one small factor to `doc.scale`. pdfkit 0.20.2 rounds each matrix operand to six places (`node_modules/pdfkit/js/pdfkit.js:221–225,3044–3057`). For very small factors split the transform into two well-resolved factors, for example 0.001 and 1000 × k. Preserve the effective transform for patterns.

**Regression.** Measure the transformed segment at both denominators within 0.01 mm. Verify the MediaBox and extracted title independently.

### 2. A zero in the written scale silently enables auto-fit

**Severity — Wrong result.** Run `node report/drawing.mjs`.

```arch
plan "P" { paper A4 scale 1:0 room at (0,0) size 4000x3000 }
```

**Observed.** `diagnostics: []`, PDF stamp `1:50`, printed edge 80.000122 mm. `scale 0:1` does the same. Both export paths return bytes.

**Expected.** Report an unusable ratio at the scale declaration. `docs/language-reference.md:55,125–127,151–152` reserves auto-fit for an omitted scale and says an authored scale is “never silently overridden”. `src/sheet.ts:521–529` requires both terms to be positive. `src/finish.ts:794–801` already distinguishes an unusable declaration.

**Cause and minimal fix.** `src/parser.ts:1491–1504` accepts zeros. `src/ir/sheet.ts:396–399` lets the unusable value through and `src/sheet.ts:544–548` treats the resulting null as omission. Validate a present paper ratio before auto-fit and return a source diagnostic.

**Regression.** Exercise zero on each side, both zero, a valid positive ratio and omission. Only omission should select an automatic scale.

### 3. A positive enlargement prints as 1:0

**Severity — Wrong result.** Run `node report/drawing.mjs`.

```arch
plan "P" { paper A4 scale 25000:1 room at (0,0) size 0.006x0.004 }
```

**Observed.** The only diagnostic is `W_LENGTH_IN_METRES`. The PDF edge measures 149.9999999994 mm, consistent with the written enlargement. Poppler extracts `SCALE` and `1:0`. The SVG feeding PNG also contains `1:0`.

**Expected.** The stamp must describe the transform, e.g. `25000:1` or `1:0.00004`. See `docs/language-reference.md:151–154` and the effective-scale rule in `src/ir.ts:2984–2987`.

**Cause and minimal fix.** `src/ir/sheet.ts:249–250` calls `toFixed(4)` on 1/25000. Preserve the positive ratio when the normalized value would round to zero, using plain decimal digits or the original terms.

**Regression.** Extract the stamp for `25000:1` and `10000:1`, parse it and compare it with the physical length ratio. Reject a zero term in the resulting stamp.

### 4. PNG loses the entire room at that enlargement

**Severity — Wrong result.** Run `node report/drawing.mjs` with the following input and `renderPng(scene, { width: 594 })`.

```arch
plan "P" { paper A4 scale 25000:1 room at (0,0) size 0.006x0.004 }
```

**Observed.** The 594 × 420 PNG has zero pixels of the room fill `#fbfaf7`. The SVG path into the rasterizer has `viewBox="0 0 0.01 0.01"` and polygon coordinates `0,0 0.01,0 0.01,0 0,0`. The PDF retains the 0.006 × 0.004 rectangle. The small-length warning gives no indication that the raster has lost a room.

**Expected.** A 150 × 100 mm rectangle at two pixels per sheet millimetre should occupy 300 × 200 px before annotations. See `docs/language-reference.md:151–154,166–169,6057–6060` on preserving the drawing, the plan-mm viewBox and rasterization.

**Cause and minimal fix.** `src/backends/png.ts:142–143` rasterizes the SVG produced by `src/backends/svg.ts:29–30,172,494`. Rounding to hundredths of a model millimetre collapses both y coordinates. Increase coordinate and viewBox precision when that rounding would erase visible geometry at the requested scale.

**Regression.** Decode the PNG and check the filled rectangle's pixel bounds against 300 × 200 with a one-pixel tolerance. Include an ordinary 1:50 control.

## Glyphs and storeys

### 5. One line mixing Chinese and Czech silently loses a supported glyph

**Severity — Wrong result.** Run `node report/drawing.mjs`.

```arch
plan "P" { room at (0,0) size 4000x3000 label "室Č" }
```

**Observed.** Both optional renderers and the CJK font are installed. Neither exporter reports a warning. Fontkit reads the following glyph IDs from the actual font files. Zero means the missing glyph.

| Character | Roboto | ArchLang CJK Sans |
| --- | ---: | ---: |
| 室 | 0 | 6331 |
| Č | 2348 | 0 |

The PDF room text is `[<00000001> 0] TJ`. Poppler extracts only `Č`. In the 800 px PNG, 311 pixels differ in their red channel from a direct render of the SVG with both faces supplied. All differences lie inside the label at x=386–413 and y=312–329. Both single-character controls match the direct render. For `室室Č` the PDF loses the other character (`[<000100010000> 0] TJ`, extracted `室室`) and the PNG matches the two-face control.

**Expected.** Both characters should draw and be selectable in PDF. `docs/language-reference.md:6054,6062–6072` explicitly includes Czech and Chinese. This is a single unwrapped line, independent of SR.24.

**Cause and minimal fix.** `src/backends/font.ts:348–368` counts coverage in each face and chooses a single winner per string, but records missing characters only when both faces lack them. A tie leaves the CJK font out of the PNG font list (`src/backends/png.ts:118–121`). PDF selects one face for the entire line (`src/export/pdf.ts:567–582,748–754`). Register the fallback whenever it supplies a needed glyph. For PDF, split only lines that need both faces into runs and anchor them using their combined advance.

**Regression.** Check both mixed strings in both directions, the single-face controls and a genuinely unsupported character. Assert nonzero glyph indices, extracted text, and decoded label pixels with both fonts available.

### 6. When the CJK package is absent the suggested remedy is reversed for two characters

**Severity — False positive.** Run `node report/dependencies.mjs`. It renders the following plan for each character separately, first without the optional face and then with it.

```arch
plan "P" { paper A4 room at (0,0) size 4000x3000 label "𠮷" }
```

```arch
plan "P" { paper A4 room at (0,0) size 4000x3000 label "→" }
```

| PDF and PNG, exit 0 | Roboto / CJK glyph ID | Package absent | Package present |
| --- | --- | --- | --- |
| 𠮷 U+20BB7 | 0 / 0 | `W_CJK_FONT_MISSING`, install the package | `W_GLYPH_UNSUPPORTED` |
| → U+2192 | 0 / 430 | `W_GLYPH_UNSUPPORTED`, “no font ArchLang embeds can draw” | No warning |
| 室 U+5BA4, control | 0 / 6331 | `W_CJK_FONT_MISSING` | No warning |

**Expected.** Report the rare ideograph as unsupported even without the package. Offer the optional face for the arrow. `docs/error-codes.md:4165–4171,5069–5075` explicitly assigns “a rare ideograph” outside both faces to the unsupported case. `src/backends/font.ts:388–392` reserves the install hint for characters the package would have drawn.

**Cause and minimal fix.** `src/backends/font.ts:394–399` guesses coverage from `isCjkCodePoint` in `src/text-metrics.ts:116–118`. Use compact coverage ranges generated from the shipped subset when that face is absent. Keep the direct cmap check when installed.

**Regression.** Check the six cells above in both formats and verify that each install hint actually clears the warning.

### 7. Several CLI output modes drop missing-glyph warnings

**Severity — Wording (missing warning).** Run `node report/cli.mjs`, which uses this complete input as stdin and as `owl.arch`.

```arch
plan "P" { paper A4 room at (0,0) size 4000x3000 label "🦉" }
```

| Invocation after `node dist/cli.js` | Observed |
| --- | --- |
| `compile - -f png -w 320 -o -` | Exit 0, 320 × 226, stderr starts with `warning[W_GLYPH_UNSUPPORTED]` and names U+1F989 |
| `preview - -w 320 -o -` | Exit 0, 320 × 226, empty stderr |
| `preview - --review -w 320 -o -` | Exit 0, 320 × 267, empty stderr. File output with `--json` reports the warning. |
| `batch owl.arch -f pdf -w 320` or `batch owl.arch -f png -w 320` | Exit 0, only the success line, empty stderr. Both `--json` runs contain `W_GLYPH_UNSUPPORTED`. |

A further case drops the warning even in JSON. With no such file present, run the following command.

```sh
printf '%s\n' 'plan "P" { import "🦉.arch" as foo }' | node dist/cli.js compile - -f png --error-svg --json=brief
```

The CLI returns exit 2 with only `E_IMPORT_NOT_FOUND` and `W_EMPTY_PLAN`. The card contains the unsupported character. Passing the error SVG directly to `renderPngFromSvg` reports `W_GLYPH_UNSUPPORTED` and produces an 800 × 315 PNG.

**Expected.** `docs/language-reference.md:6069–6072` says “the CLI names it with a warning”. Preserve the binary stdout and the original success or source-error status. Put the warning on stderr for human output and in diagnostics for JSON.

**Cause and minimal fix.** In `src/cli/commands-render.ts:743–745,824–826` emit warnings before returning from each stdout branch, following the compile control at lines 342–346. The batch success loop at lines 919–923 should emit the diagnostics it already holds for each input. In `src/cli/serialize.ts:550–561` pass an `onDiagnostic` collector for PNG cards and append those warnings.

**Regression.** Capture both streams for the table above. Check the PNG signature at offset zero, one warning per affected input, no human warning under `--quiet` and the original exit 2 on the error card.

### 8. Export warnings omit the affected storey

**Severity — Wording (missing location).** Run `node report/cli.mjs` or this command.

```sh
printf '%s\n' 'plan "P" { paper A4 level 7 { room at (0,0) size 4000x3000 label "A" } level 2 { room at (0,0) size 4000x3000 label "🦉" } }' | node dist/cli.js compile - -f pdf -w 320 --json=brief
```

**Observed.** `pages` lists 2 and 7. The single `W_GLYPH_UNSUPPORTED` object has only `code`, `severity`, `message` and `fix`. No field or text identifies level 2. Giving both rooms the owl still leaves just one unlocated warning. PNG behaves the same way. The file runs produced the correct `floor.L2` and `floor.L7` artifacts for both formats.

**Expected.** Identify level 2 in the first case and both affected storeys in the second. `docs/language-reference.md:5122–5124` says “Diagnostics aggregate across storeys and each carries a `level`”.

**Cause and minimal fix.** `src/cli/serialize.ts:106–110,576–598` collects warnings without passing the page number and deduplicates on code and message alone. Attach the selected level to render diagnostics and include it in the deduplication key.

**Regression.** Assert the affected level set for one bad page, two bad pages and `--level` selecting only a clean page. Keep single-storey diagnostics unchanged.

## PNG size and recovery

### 9. Rounding the viewport before zoom rejects a 727 MP raster

**Severity — False positive.** Run `node report/limit.mjs --rounding` for the measured control. This is the corresponding CLI command on the audited revision.

```sh
printf '%s\n' 'plan "P" { paper A4 room at (0,0) size 4000x3000 }' | node dist/cli.js compile - -f png --width 1 --scale 32000 --json=brief
```

**Observed.** Exit 3, `error_kind: "arguments"`.

```text
this PNG would be 32 000 × 32 000 pixels, and a PNG may hold 1 000 000 000: set a smaller width or scale, for example `--width 4000 --scale 1`
```

**Expected.** The SVG viewport actually says `width="1" height="0.71"`. Multiplying each by 32,000 gives 32,000 × 22,720 = 727,040,000 pixels. Bypassing the size check and rendering that SVG directly with resvg produced exactly those dimensions. At zoom 320 the CLI itself returns 320 × 227. `docs/language-reference.md:6075–6080` allows 1,000,000,000 pixels.

**Cause and minimal fix.** `src/backends/png.ts:61–63,123–135` multiplies the already integer-valued resvg getters (1 × 1) by the zoom and takes ceilings. The rasterizer scales the fractional viewport before rounding. Carry the unrounded viewport through the size check and apply the renderer's unit conversion and rounding once. Keep the check before allocation.

**Regression.** Test the size calculation with 1 × 0.71 at 32,000, 40,000 × 25,000 at 1 and one column over. Verify the low-zoom case against IHDR. The arithmetic checks need no large allocations in CI.

### 10. The width recommended for a multi-storey PNG still fails

**Severity — Wording (unusable recovery).** Run `node report/cli.mjs`, or run the following commands from the root.

```sh
plan='plan "P" { paper A4 scale 1:10 level 1 { room at (0,0) size 1000x1000 } level 2 { room at (0,0) size 1000x300000 } }'
for w in 50000 4000 256
do
  printf '%s\n' "$plan" | node dist/cli.js compile - -f png --json=brief --width "$w"
done
```

| Width | Actual outcome |
| ---: | --- |
| 50,000 | Exit 3, “50 000 × 35 354 pixels”, suggests `--width 4000` |
| 4,000 | Exit 3, “4 000 × 404 501 pixels”, suggests `--width 2223` |
| 256 | Exit 0, pages 1 and 2, 1,659 and 184,421 bytes, expected `W_SCALE_OVERFLOW` |

**Expected.** One suggested width that works for every requested page. `docs/language-reference.md:6077` promises “the message names a width that fits”. Lines 151–160 allow a page to grow. The second page is 2,970 × 300,342 model mm. At width 4,000 it needs over 1.61 billion pixels.

**Cause and minimal fix.** `src/cli/serialize.ts:578–589,604–605` stops at the first rejected page. `src/backends/png.ts:60–69` sees only that aspect ratio. Before rasterizing an all-level export, compute each page's safe width and report the smallest one. Keep the single-level calculation for `--level`.

**Regression.** Replay the suggested width on this plan in both storey orders. Verify that the advice works across the entire selection. A small injected pixel budget can keep the test cheap.

### 11. Bad raster arguments silently fall back or become internal failures

**Severity — Wrong result for ignored values, wording for error classification.** Run `node report/cli.mjs`. One complete command is below. The table replaces the two raster flags in that command.

```sh
printf '%s\n' 'plan "P" { paper A4 room at (0,0) size 4000x3000 }' | node dist/cli.js compile - -f png --width 10 --scale 0.01 --json=brief
```

| Flags | Actual outcome |
| --- | --- |
| `--width bad`, `--width 0`, `--scale bad`, `--scale 0` or `--scale -1` | Each exits 0 with `{"ok":true,"format":"png","written":false,"bytes":8960,"diagnostics":[]}` |
| `--width -1` or `--width 1e80` | Exit 1, `internal`, “SVG has an invalid size” |
| `--width 10 --scale 0.01` | Exit 1, `internal`, “Target size is zero (please do not set the width/height/zoom options to 0)” |

**Expected.** A malformed number or impossible raster should identify the offending argument and exit 3 with `error_kind: "arguments"`. Both supplied values in the last case are positive, but 10 × 0.01 = 0.1 px rounds to zero. Advise increasing width or scale. See `docs/cli-reference.md:53–61,99–100` (“bad usage”, “For `arguments`, correct the request”) and `docs/language-reference.md:6075–6080` on refusal for oversize requests.

**Cause and minimal fix.** `src/cli/io.ts:384–400` converts with `Number(raw)`. Truthiness in `src/backends/svg.ts:476–480` and the fallback at `src/backends/png.ts:123` silently default several values. Other invalid sizes reach resvg before or during rasterization and fall through `src/cli/serialize.ts:614–617,711–715`. Validate explicit raster numbers as finite and positive in the CLI. Check representability and final nonzero dimensions before drawing and classify these failures as arguments.

**Regression.** Parameterize the table, assert no artifact and exit 3. Include a successful `--width 10 --scale 0.5` control and keep omitted options working.

## Optional renderers

### 12. The installer's stdout corrupts the PNG stream and the JSON response

**Severity — Wrong result.** Run the following complete command in the built checkout.

```sh
node report/dependencies.mjs
```

The script starts with an isolated CLI without the renderer. It supplies the following stdin and runs `compile - -f png -w 320 --install -o -` and, in the separate pdfkit setup, `compile - -f pdf --json=brief --install`.

```arch
plan "P" { paper A4 room at (0,0) size 4000x3000 label "A" }
```

**Observed.** Both successful installs exit 0. The PNG signature `89504e470d0a1a0a` starts at offset 26. The preceding bytes were `"\nadded 1 package in 237ms\n"`. The PDF JSON had `"\nadded 1 package in 248ms\n"` before its opening brace. Timing varies. A second PDF run with the package already installed had no prefix.

**Expected.** A PNG signature at byte zero and a single parseable JSON value for the JSON invocation. `docs/cli-reference.md:8–10,96,110–112,142–143` specifies “structured result on **stdout**, human messages on **stderr**” and shows `--install --json` together.

**Cause and minimal fix.** `src/cli/serialize.ts:76–86` gives the child package manager inherited stdout. Send the child's stdout to stderr, for example with `stdio: ["inherit", 2, 2]` in non-quiet mode. Preserve the exit status and quiet behavior.

**Regression.** Start without each renderer, exercise an actual install that prints a line, then parse the whole JSON output and check binary signatures at byte zero. Include the successful second invocation.

### Verified installation limitation, excluded from the count

**Wording.** `node report/dependencies.mjs` also runs the same PDF command and input from a child project while the CLI is installed outside that project. npm reports `added 1 package`. A resolver rooted in the project finds pdfkit, yet both the immediate retry and a fresh invocation exit 1 with `PDF export needs the optional dependency 'pdfkit'. Install it: npm install pdfkit`. Installing alongside the CLI succeeds.

`src/cli/serialize.ts:67–74,80–85,94–96` already documents the best-effort limitation. The installer runs in the working directory and `src/export/pdf.ts:683–687` imports from the exporter. When those locations differ and retry fails, name the resolution mismatch and give the matching instructions from `docs-site/install.md:117–129` for a global or project install. Test with a CLI outside the project and a project-local CLI. U.15 and SK.2 are related records.
