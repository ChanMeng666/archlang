# Local review of embedded and shared plans

Baseline `f405442b7e857c0c6115d27964a78286b5cf5f1a`. Linux, Node 24.22.3, npm 11.19.1. All inputs are original. All checks run locally. No product edits.

## Triage and count

I compared symptoms with [the roadmap cards](docs/plans/product-roadmap/cards.md) before ranking them. An implementation card alone does not cover a new failure. The entries below group the same failure across hosts. P1 means silent loss or substitution of an output, P2 a broken workflow or wrong content, P3 a narrower presentation or diagnostic error.

**49 distinct inputs, 10 affected** (A, H, U, Q, C, L, B, P, N, T1048577). Count each key in the source table once, including deliberately invalid sources. A repeated placement, alternate host or second level does not add a plan. Only confirmed issues count.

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
```

Fixed seed 29. The Markdown probe runs markdown-it and calls the remark transformer on mdast code nodes, as in the package tests. It does not infer behavior of a particular MDX deployment.

The Action probe extracts the compile and render steps from the two checked-out YAML files. It uses Bash, `use-local`, a temporary directory and the real CLI. No upload, commit or push step runs. The full links are parsed as strings. There is no browser navigation to them.

Browser probes use Playwright with local Chromium 156.0.8078.79 (`CHROMIUM` overrides `/usr/bin/chromium`). Documents and responses come from memory, with all unmatched requests blocked. Dimensions are CSS pixels, with the browser's default fonts. The dark test page has a 320 × 568 viewport, zero body margin and a `#121212` background.

[links.mjs](report/links.mjs) bundles the browser codec and the actual Copy full link listener with esbuild. Unused editor and export imports are stubbed. Chromium writes to an in-memory clipboard substitute. It also runs the pure storage decoder. No storage request or short-link creation occurs.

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

### P2 · E1 · The documented no-script fallback stays blank for the recommended markup

Run `node report/element.mjs` with A inside `<arch-plan><script type="text/plain">…</script></arch-plan>` and the CSS from [the embed guide](docs-site/embed.md#the-arch-plan-element). Chromium with JavaScript disabled returned `{"visibility":"visible","width":0,"height":17,"text":""}` after 3.25 seconds. Bare text and the plugin's `pre` both displayed all of A.

The guide says “The animation shows the text again after three seconds” immediately after recommending a plain-text script to preserve special characters. Making the parent visible leaves the child script undisplayed. The recipe needs readable fallback text or an explicit limitation. This is a documentation issue in `arch-plan-reveal` and the inline example. [ArchPlanElement.connectedCallback](packages/web-component/src/arch-plan.ts) cannot supply fallback content before registration. No duplicate found. EMB.4 covers credit and the docs reference-page fallback concerns a different host.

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

## Controls and open questions

- The codec sweep returned `{"seed":29,"distinct":49,"valid":45,"mismatches":["N","T1048577"]}` on canonical round trips. Mismatches include deliberate size refusals. C, C2, D and N exercise diagnostics. Node read Chromium's compressed output for every source within the 1 MiB cap. T65536 passed the storage decoder and T65537 gave `source_too_large`. The raw legacy form is uncompressed and explicitly has no inflation check. L retained `level=2` and `3d` and dropped `edit`.

- Two H elements, default and blueprint, each resolved `poche` and both name references in their own shadow root. B preserved the exact UTF-8 label and name in the DOM and Chromium accessibility snapshot. This does not establish visual bidirectional ordering on every font stack. D, L at level 9 and an intercepted HTTP 404 all gave `role="alert"`. D said `E_PARSE 1:12 Unexpected character "?"` and the 404 said `arch-plan: could not fetch /absent.arch (HTTP 404)`.
- A rendered as static Markdown had no title. Its snapshot was `- img: 6.0 m² N 0 0.5 m`. The [core reference](docs/language-reference.md#compilation-result) explicitly makes accessible metadata opt-in. No plugin guarantee found for default HTML.
- Timing question, excluded. After assigning D to the text of an element showing A, immediately awaiting `updateComplete` still returned title A. The next `render` event correctly reported D's parse error. The getter in [arch-plan.ts](packages/web-component/src/arch-plan.ts) covers the latest scheduled update, and the mutation observer may still be waiting to schedule one.

- For C the compile step exited 2 with `::error file=bad.arch,line=2,col=1,title=E_PARSE::Unexpected character "?"`. For C2 the render step with `error-svg` enabled exited 0 with `0 block(s) rendered, 1 failed across 1 file(s).`
- Both storey snippets lack a level parameter. The [playground selector](playground/src/levels.ts) defaults to the lowest storey. The recipe promises the same plan, leaving the initial storey unspecified. Excluded from findings.

- H twice in one Markdown render with accessible output gave `arch-1-arch-title`, `arch-1-arch-desc`, `arch-1-poche` and the corresponding three `arch-2-` IDs. Each resolves inside its own SVG. L with `level=2` drew High and gave alt `L, level 2`. Missing `level=3` listed 1 and 2.
- Unconfirmed as a contract violation. With L and `title="A static view" level=2` both plugins leave code. With `level="2 " level=1` the error quotes an empty level. The documented examples do not establish which quoted metadata with whitespace is supported. These are excluded from the count.
