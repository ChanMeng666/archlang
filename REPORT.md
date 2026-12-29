# Local review of embedded and shared plans

Baseline `f405442b7e857c0c6115d27964a78286b5cf5f1a`. Linux, Node 24.22.3, npm 11.19.1. All inputs are original. All checks run locally. No product edits.

## Triage and count

I compared symptoms with [the roadmap cards](docs/plans/product-roadmap/cards.md) before ranking them. An implementation card alone does not cover a new failure. The entries below group the same failure across hosts. P1 means silent loss or substitution of an output, P2 a broken workflow or wrong content, P3 a narrower presentation or diagnostic error.

**51 distinct inputs, 14 affected** (A, H, U, Q, C, L, B, P, N, T1048577, D, M, T65536, W). **16 findings** (1 P1, 9 P2, 6 P3). Count each key in the source table once, including deliberately invalid sources. A repeated placement, alternate host or second level does not add a plan. Only confirmed issues count.

The highest-impact case is A1. A successful job can publish one floor in place of a different plan. The ID collision in M5 requires separately rendered fragments. A single Markdown document and separate web component shadow roots passed the isolation checks.

| Severity | Findings and affected input keys |
| --- | --- |
| P1 | A1 (A, L) |
| P2 | W1 (D, M, T65536), W2 (W), S1 (T1048577), A2 (A, H), A3 (A), M1 (U), M2 (Q), M5 (H, B), E1 (A) |
| P3 | S2 (N), S3 (A), E2 (H), M4 (P, L, B), M3 (C), M6 (L) |

## Replay

Run from the repository root. The cache flag below uses the preloaded cloud npm cache. On another machine use the path to a populated cache. The checks print observations, so a clean process exit alone does not mean the product passed.

```sh
npm ci --offline --cache=/workspace/.npm-cache --no-audit --no-fund
npm run build
npm run build -w packages/markdown
npm run build -w packages/web-component
npm run build -w packages/mcp-worker
node report/markdown.mjs
node report/actions.mjs
node report/element.mjs
node report/links.mjs
node report/local-viewer.mjs
```

Fixed seed 29. The Markdown probe runs markdown-it and calls the remark transformer on mdast code nodes, as in the package tests. It does not infer behavior of a particular MDX deployment.

The Action probe extracts the compile and render steps from the two checked-out YAML files. It uses Bash, `use-local`, a temporary directory and the real CLI. No upload, commit or push step runs. The full links are parsed as strings. There is no browser navigation to them.

Browser probes use Playwright with local Chromium 156.0.8078.79 (`CHROMIUM` overrides `/usr/bin/chromium`). Documents and responses come from memory, with all unmatched requests blocked. Dimensions are CSS pixels, with the browser's default fonts. The dark test page has a 320 × 568 viewport, zero body margin and a `#121212` background.

[links.mjs](report/links.mjs) bundles the browser codec and the actual Copy full link listener with esbuild. Unused editor and export imports are stubbed. Chromium writes to an in-memory clipboard substitute. It also runs the pure storage decoder. No storage request or short-link creation occurs.

[local-viewer.mjs](report/local-viewer.mjs) uses the built Worker module's `fetch` locally in Node and the [repository's MCP host helper](packages/mcp-worker/e2e/host.ts) in Chromium. The helper intercepts its synthetic host and sandboxed frame URLs in memory. The Worker provides `ui://archlang/viewer` through MCP and separately serves `/svg/` images. The HTML redirect for playground short links belongs to a different Worker. This run covers local behavior without a live client, edge cache or rate-limit bindings.

## Minimal sources

Read each row as a separate `.arch` file. Only C uses escape notation for line endings, with each `\r` standing for one U+000D. The backslash in Q is literal.

| Key | Source |
| --- | --- |
| A | `plan "A" { room id=r at (0,0) size 3000x2000 }` |
| H | `plan "H" { room id=r at (0,0) size 3000x2000 walls from rooms exterior 200 partition 100 }` |
| U | `plan "U" { room id=r at (0,0) size 3000x2000 label "url(#A-FLOR)" }` |
| Q | `plan "A\" B" { room id=r at (0,0) size 3000x2000 }` |
| C | `plan "C" {\r?\r}` |
| L | `plan "L" { level 1 { room id=r at (0,0) size 3000x2000 label "Low" } level 2 { room id=r at (0,0) size 3000x2000 label "High" } }` |
| C2 | Same as C with LF in place of each CR, used for the error-card control. |
| B | `plan "B & <أ> שלום" { room id=r at (0,0) size 3000x2000 label "ABC & <אב> مرحبا 7" }` |
| D | `plan "D" { ? }` |
| P | `plan "P" { paper A4 room id=r at (0,0) size 3000x2000 }` |
| W | `plan "W" { room id=r at (0,0) size 800000x400000 }` |
| M | A followed by LF, `#` and 48 ASCII `x` characters. |
| N | D preceded by one U+FEFF byte order mark (BOM). |
| G0…G31 | A with a unique generated title, including mixed scripts, punctuation and directional isolates. See [corpus.mjs](report/corpus.mjs) for the exact generator. |
| Tn | A followed by LF, `#é` and enough ASCII `x` characters to reach n UTF-8 bytes. n is 65,536 or 1,048,576, each with offsets −1, 0 and +1. |

## Confirmed findings

### P1 · A1 · Success conceals a lost drawing

Run `node report/actions.mjs`. The minimal pair is A as `floor.L1.arch` and L as `floor.arch` with `files: "*.arch"`. The probe includes two unrelated files for A2. Actual output in C.UTF-8 order follows.

```text
compile {"exit":0,"line":"archlang local: 4 compiled, 0 failed, 5 SVG file(s) written."}
collision {"paths":["a b.svg","c#d.svg","floor.L1.svg","floor.L1.svg","floor.L2.svg"],"disk":["a b.svg","c#d.svg","floor.L1.svg","floor.L2.svg"],"sameAsA":false,"low":true}
```

[The recipe](actions/compile/README.md#usage) says “A plan with `level` blocks writes one SVG per storey” and “The SVG is exactly what `archlang compile` writes on your own machine”. The two inputs require 1 + 2 = 3 distinct drawings. Only two remain for the pair. Both README snippets use the same first image, now showing Low even for A. A conflicting destination should fail visibly or yield distinct files. [run.mjs](actions/compile/run.mjs) `outputFor` and the top-level file loop collect CLI results without checking for a previously used storey path. No duplicate found. EMB.1 checked display of separate images. The basename caveat in `arch-render` is about a different action.

### P2 · W1 · Error and save text push controls outside the MCP frame

Run `node report/local-viewer.mjs` with D, or with M and “Show .arch original to save by hand”. The host offers no file save. Measurements in the 320 px frame follow.

| State | Document width | Copy button right edge | Width after allowing breaks on that pre |
| --- | ---: | ---: | ---: |
| M under Show the text | 320 | 308 | — |
| M under manual save | 382 | 382 | 320 |
| T65536 under manual save | 473153 | 473153 | 320 |
| D after a compile error | 584 | 584 | 320 |

D says `The plan did not compile.` and `E_PARSE Unexpected character "?" (line 1, col 12)`. Its raw JSON includes a 66-character unbroken token. For ordinary controls and text WCAG 2.2 SC 1.4.10 gives a 320 px reflow benchmark. With 12 px padding the right edge should stay within 320 − 12 = 308. The last column is a temporary style measurement in the browser. The width returns to 320 without changing any text.

[page.ts](packages/mcp-worker/src/viewer/page.ts) `mountViewer` → `showText` and `showManual` populate [viewer.html](packages/mcp-worker/src/viewer/viewer.html) `#fallback` and `#manual-text`. The grid column grows with an unbreakable token. Only `#source-text` has `overflow-wrap: anywhere`. No duplicate found. EMB.6 introduced saves, RM9.166 covered download behavior, and EMB.8 requests real client testing. M4 concerns an independent Markdown wrapper.

### P2 · W2 · Fit and Zoom out both leave the sides of a large plan hidden

Run `node report/local-viewer.mjs` with W in the same frame. It compiles without errors. Both controls returned the same measurements.

```text
W fit {"stage":294,"svg":536,"room":400,"transform":"translate(-121px, 42px) scale(0.0005)"}
W out {"stage":294,"svg":536,"room":400,"transform":"translate(-121px, 42px) scale(0.0005)"}
```

For a drawing without paper the [viewer check](packages/mcp-worker/e2e/viewer.spec.ts) expects Fit to fill 95% of the stage on the limiting axis. Its viewBox is 1,072,000 × 672,000. Here the scale should be 0.95 × 294 / 1,072,000 ≈ 0.00026054, for a 279.3 px drawing. Instead the room alone loses (400 − 294) / 2 = **53 px on each side**. In [view.ts](packages/mcp-worker/src/viewer/view.ts), `createView` → `frame` and `zoomAt` both use `clamp` with a 0.0005 floor. No duplicate found. RM9.50, RM9.165 and EMB.7 cover framing, browser tests and zoom generally. None names the lower bound blocking Fit.

### P2 · S1 · Copy full link reports success for a link the same page refuses

Run `node report/links.mjs`. T1048577 is one byte beyond the boundary. T1048576 is the control.

```text
T1048576 copy {"message":"Link copied","flags":["3d"],"read":"same"}
T1048577 copy {"message":"Link copied","flags":["3d"],"read":{"refused":"too_large"}}
```

The larger source compiles successfully. The reader's limit is 1024 × 1024 = 1,048,576 bytes. The extra character is inside a comment. The writer should detect that refusal before announcing success. The [actions code](playground/src/actions.ts) describes the full link as the fallback “which always works”. `mountActions` calls [updateHash and encodeSrc](playground/src/share-write.ts) and writes the URL without checking the limit enforced by [readHash](playground/src/share.ts).

No duplicate found. RM9.643 is close. Its [changelog entry](CHANGELOG.md) says “CLI and MCP `link` refuse sources over 1 MiB of UTF-8 before issuing URLs.” This reproduces in the browser writer.

### P2 · A2 · The compile summary loses images with a space or hash in the path

Run `node report/actions.mjs` with A as `a b.arch` or H as `c#d.arch`. The summary's image fragments were `![a b](a b.svg)` and `![c#d](c#d.svg)`. Parsing the first produced `"src":null`. The second gave `"src":"c#d.svg","path":"/c"`.

[The README recipe](actions/compile/README.md#put-the-plan-in-your-readme) says the path “works in the root `README.md`”. Each should produce one image targeting the file on disk, `a%20b.svg` or `c%23d.svg`. An unescaped space ends a bare Markdown destination and `#` starts a URL fragment. [run.mjs](actions/compile/run.mjs) interpolates `svg` directly in the job-summary loop. No duplicate found. EMB.1 did not test these names. The Markdown path escaping in [the changelog](CHANGELOG.md) covers the CLI writer.

### P2 · A3 · A matching Markdown file silently disappears from the render step

Run `node report/actions.mjs` with one `arch` fence containing A in `a b.md` and `files: "a*.md"`. The [render action](.github/actions/arch-render/action.yml) exits 0 with `arch-render: no Markdown files matched 'a*.md'.`

The `files` input accepts “A glob”. Exactly one file matches, since `*` can match the two characters ` b`. One image and one rewritten file are expected. In the render step `for pat in ${INPUT_FILES}` expands the glob once, then `for f in $pat` splits its result into two words. No duplicate found in EMB.15 or EMB.1.

### P2 · M1 · ID scoping changes printed room names

Run `node report/markdown.mjs` with U in an ordinary `arch` fence. Both default HTML paths print the modified label.

```text
U {"core":["url(#A-FLOR)"],"md":["url(#arch-1-A-FLOR)"],"remark":["url(#arch-1-A-FLOR)"]}
```

The one room has the literal label `url(#A-FLOR)`. [The plugin options](packages/markdown/README.md#options) specify prefixing “each plan's ids (and the references to them)”. A text node references nothing. As an independent check, the following returns `"ok": true`, `"diagnostics": []` and `"label": "url(#A-FLOR)"`.

```sh
node --input-type=module -e "import { cases } from './report/cases.mjs';process.stdout.write(cases.U)" | npm run -s cli -- compile - --json
```

[render.ts](packages/markdown/src/render.ts) `scopeSvgIds` replaces URL strings across the whole SVG in `scoped` → `renderArchFence`. No duplicate found. EMB.2 introduced the plugins and RM9.397 covers host isolation.

### P2 · M2 · A quote cuts off the accessible name in remark image mode

Run `node report/markdown.mjs` with Q and `as: "image"`.

```text
Q {"core":"A\" B","alt":"A\\"}
```

The [Docusaurus recipe](packages/markdown/README.md#docusaurus-remark-mdx) promises “the plan's name its alt text.” Decoding the escaped quote gives four characters `A" B`, also the core SVG title. Only two characters survive in the alt text. [remark.ts](packages/markdown/src/remark.ts) `planName` stops at the first quote after the opening delimiter. `convert` uses that capture directly. No duplicate found in EMB.2, RM9.416 or RM9.550.

### P2 · M5 · Joining Markdown fragments gives the second drawing the first drawing's name

Run `node report/element.mjs` with H followed by B and the compiler's `accessible: true` option. Join two calls to `md.render` without a shared environment, or concatenate two transformed remark trees. This is a host integration problem. The same inputs in a single document work.

| Output for the second drawing | Title ID | Matches on page | Accessible name begins with |
| --- | --- | ---: | --- |
| One document, either plugin | `arch-2-arch-title` | 1 | `B & <أ> שלום` |
| Separate fragments, either plugin | `arch-1-arch-title` | 2 | `H "H" — a 1-room floor plan` |
| Separate markdown-it calls with one shared env | `arch-2-arch-title` | 1 | `B & <أ> שלום` |

The second SVG still contains `<title>` text `B & <أ> שלום`. In Chromium both its resolved ID and its accessibility snapshot point to H. [The plugin options](packages/markdown/README.md#options) say the index is “its place on the page”. Two separately built drawings on one final page still need two distinct title IDs, as the [core reference](docs/language-reference.md#compilation-result) explains.

[markdown-it.ts](packages/markdown/src/markdown-it.ts) `nextIndex` counts by env identity. [remark.ts](packages/markdown/src/remark.ts) `remarkArch` initializes `count: 0` per tree. [render.ts](packages/markdown/src/render.ts) `scoped` reuses the default prefix. The host needs a distinct `idPrefix` per fragment or a shared counter. This boundary is missing from the recipes. No duplicate found in EMB.2, RM9.397 or RM9.416.

### P2 · E1 · The documented no-script fallback stays blank for the recommended markup

Run `node report/element.mjs` with A inside `<arch-plan><script type="text/plain">…</script></arch-plan>` and the CSS from [the embed guide](docs-site/embed.md#the-arch-plan-element). Chromium with JavaScript disabled returned `{"visibility":"visible","width":0,"height":17,"text":""}` after 3.25 seconds. Bare text and the plugin's `pre` both displayed all of A.

The guide says “The animation shows the text again after three seconds” immediately after recommending a plain-text script to preserve special characters. Making the parent visible leaves the child script undisplayed. The recipe needs readable fallback text or an explicit limitation. This is a documentation issue in `arch-plan-reveal` and the inline example. [ArchPlanElement.connectedCallback](packages/web-component/src/arch-plan.ts) cannot supply fallback content before registration. No duplicate found. EMB.4 covers credit. The dropped RM9.267 concerns static drawings on the reference page.

### P3 · S2 · The playground drops a leading BOM during a round trip

Run `node report/links.mjs` with N.

```text
N {"fromNode":"lost first","own":"lost first","legacy":"lost first","core":true,"storageReader":"lost first"}
N before and after [{"span":{"start":12,"end":13},"col":12},{"span":{"start":11,"end":12},"col":12}]
```

[The playground test](playground/test/share.test.ts) requires “encode -> decode round-trips the source”. [The core decoder test](test/share-codec-web.test.ts) says it “keeps a leading BOM in the string the compiler indexes”. U+FEFF is three UTF-8 bytes and one UTF-16 code unit. The first error span should start at 12. The displayed column stays 12. Node and the core web reader preserve all 17 bytes.

[readHash](playground/src/share.ts) uses the default BOM handling on both compressed and legacy input. [decodePayload](playground/worker/share-core.ts) does too. [decodePlanHashWeb](src/cli/share-codec.web.mjs) explicitly keeps the mark. No duplicate found. RM9.168 concerned lexer acceptance.

### P3 · S3 · Base64url validation differs between readers

Run `node report/links.mjs` with A, replacing the sole `_` in its Node token with `/`. The source bytes are unchanged.

```text
A alphabet {"standardChars":true,"core":true,"playground":true,"storageReader":"bad_payload","invalid":"bad_payload"}
```

[share-codec.web.mjs](src/cli/share-codec.web.mjs) documents `bad_payload` “for text that is not base64url”. The URL-safe alphabet uses `_` at index 63. `fromBase64Url` maps the URL-safe spelling to standard Base64 and passes the other spelling straight to `atob`. `decodePlanHashWeb` therefore returns success and [readHash](playground/src/share.ts) also accepts it. [b64urlToBytes](playground/worker/share-core.ts) correctly refuses it. No duplicate found. RM9.643 covered size and import semantics.

### P3 · E2 · The optional credit is hard to read on a dark host

Run `node report/element.mjs` with H and `credit`. The link computes to `rgb(107, 107, 107)` at `11px` on the page background. The contrast is **3.515 to 1**. For grayscale channels 107 and 18, set `Y(v) = ((v/255 + 0.055)/1.055)^2.4`. The ratio is `(Y(107)+0.05)/(Y(18)+0.05)`, below the 4.5 required for normal text by WCAG 2.2 SC 1.4.3. This is an accessibility assessment of that combination. Host overrides can change the result.

[arch-plan.ts](packages/web-component/src/arch-plan.ts) `CREDIT_STYLE` sets a foreground without a background in `ArchPlanElement.#render`. No duplicate found. EMB.4 introduced the opt-in credit.

### P3 · M4 · Markdown output expands a narrow document

Run `node report/element.mjs` with P as default inline SVG, L with `level=9` or B with `output: "element"` and scripting off. The respective document widths were **1123, 517 and 651** on a 320 px viewport. P as a live element measured 320. The L diagnostic read `error level="9" is not a storey of this plan (its levels are 1, 2)`.

In a host with no layout rules, 297 mm × 96 / 25.4 = 1122.52 px for P. Expected page width is at most 320, with wrapping or scrolling inside the block where necessary. Overflow was 803, 197 and 331 px. WCAG 2.2 SC 1.4.10 provides the 320 px reflow benchmark for prose including the diagnostic. A drawing can require two dimensions. The P observation concerns page layout, with no claim that the drawing itself must reflow.

[render.ts](packages/markdown/src/render.ts) `renderArchFence` returns physical-size SVG or unwrapped `pre` with no containment. This affects the stock output on an unstyled host. No duplicate found. EMB.1 checked images on GitHub, EMB.2 introduced the plugins. Neither covers this host.

### P3 · M3 · CR-only source points to the wrong line in remark

Run `node report/markdown.mjs` with C in a remark code node.

```text
C {"core":[2,1],"remark":"E_PARSE 1:12 Unexpected character \"?\""}
```

The first line has ten characters and one CR. The question mark starts line 2, column 1 under the [core line rule](src/diagnostics.ts) “In a CR-only file, CR ends a line.” The [plugin options](packages/markdown/README.md#options) promise diagnostics “as `<arch-plan>` lists them”. [render.ts](packages/markdown/src/render.ts) `lineCol` splits only at LF in `formatDiagnostics`. This applies when the host preserves CR. No duplicate found. RM9.664a concerns editor formatting and preview selection.

### P3 · M6 · A quoted level loses its entire value at the markdown-it hook

Run `node report/markdown.mjs` with L. The hook returned `{"level":"2"}` for `level="2" level=1` and `{"level":""}` for `level="2 " level=1`. The latter also displayed `error level="" is not a storey of this plan (its levels are 1, 2)`.

[The render option](packages/markdown/README.md#options) says “Apart from removing surrounding quotes, the hook receives the author's text without validation.” The first quoted value consists of a 2 and a space. Its expected length is two, even if the renderer rejects it as a storey. [render.ts](packages/markdown/src/render.ts) `splitInfo` tokenizes by whitespace and `levelOf` drops quoted text containing whitespace. [markdown-it.ts](packages/markdown/src/markdown-it.ts) `archMarkdownIt` exposes that result through `context.level`. No duplicate found. RM9.550 and RM9.566 concern storey selection.

## Controls

- The Worker image pass used the 48 cases up to 65,537 bytes. `GET totals {"200":43,"413":1,"422":4}`. All 43 successes matched the local compiler's SVG byte for byte. T65537 gave `E_INPUT_TOO_LARGE`, and C, C2, D and N gave `E_PARSE`. A pinned B returned 200, HEAD returned zero body bytes, a matching validator gave 304, a malformed token and the non-URL alphabet from S3 both gave 400, and a missing DXF storey gave 404.
- Inside the MCP viewer, the source panel preserved all 65,536 bytes of T65536. L displayed High when given level 2. With a dark system preference the viewer stayed white. B with `accessible: true` retained its mixed-script title and label in the accessible name. With scripts off the viewer displayed both “Waiting for a compile result.” and “This viewer needs JavaScript. The compile result's text carries the same drawing and diagnostics.” The second sentence explains the limitation.
- The codec sweep returned `{"seed":29,"distinct":51,"valid":47,"mismatches":["N","T1048577"]}` on canonical round trips. Mismatches include deliberate size refusals. C, C2, D and N exercise diagnostics. Node read Chromium's compressed output for every source within the 1 MiB cap. T65536 passed the storage decoder and T65537 gave `source_too_large`. The raw legacy form is uncompressed and explicitly has no inflation check. L retained `level=2` and `3d` and dropped `edit`.
- Two H elements, default and blueprint, each resolved `poche` and both name references in their own shadow root. B preserved the exact UTF-8 label and name in the DOM and Chromium accessibility snapshot. This does not establish visual bidirectional ordering on every font stack. D, L at level 9 and an intercepted HTTP 404 all gave `role="alert"`. D said `E_PARSE 1:12 Unexpected character "?"` and the 404 said `arch-plan: could not fetch /absent.arch (HTTP 404)`.
- For C the compile step exited 2 with `::error file=bad.arch,line=2,col=1,title=E_PARSE::Unexpected character "?"`. For C2 the render step with `error-svg` enabled exited 0 with `0 block(s) rendered, 1 failed across 1 file(s).`
- H twice in one Markdown render with accessible output gave `arch-1-arch-title`, `arch-1-arch-desc`, `arch-1-poche` and the corresponding three `arch-2-` IDs. Each resolves inside its own SVG. L with `level=2` drew High and gave alt `L, level 2`. Missing `level=3` listed 1 and 2.
- With L at level 9 and `onError: "throw"`, the strict mode control gave `ArchFenceError` and named `local.md`.

## Unconfirmed issues, excluded from the totals

These are reproducible observations with an unresolved expectation. No matching failure was found on the roadmap.

| Probe | Observation and reason for exclusion |
| --- | --- |
| `node report/element.mjs` and `node report/local-viewer.mjs`, A | Static Markdown and the default MCP viewer gave `- img: 6.0 m² N 0 0.5 m` with no plan name. The [core reference](docs/language-reference.md#compilation-result) makes accessible metadata opt-in. Neither host clearly promises a default name. Related to EMB.2 and EMB.8. |
| `node report/element.mjs`, A then D | Immediately after assigning D to `textContent`, `await el.updateComplete` still gave title A. The next `render` event reported D's error. The getter in [arch-plan.ts](packages/web-component/src/arch-plan.ts) covers the latest scheduled update. The mutation observer can still be waiting to schedule one. The guide gives no timing contract for this sequence. |
| `node report/actions.mjs`, L | Both floor snippets have `"level":null`. [selectPage](playground/src/levels.ts) defaults to the lowest storey. [The recipe](actions/compile/README.md#put-the-plan-in-your-readme) promises the same plan, leaving the initial storey unspecified. RM9.352 concerns the playground's own links. |
| `node report/markdown.mjs`, L | `title="A static view" level=2` left code in both plugins. [takesFence](packages/markdown/src/render.ts) treats the isolated word `static` as a flag. The [README](packages/markdown/README.md) does not define a title grammar for that flag. Related to EMB.2 and RM9.550. |
