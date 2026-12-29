# Local review of embedded and shared plans

Baseline `f405442b7e857c0c6115d27964a78286b5cf5f1a`. Linux, Node 24.22.3, npm 11.19.1. All inputs are original. All checks run locally. No product edits.

## Triage and count

I compared symptoms with [the roadmap cards](docs/plans/product-roadmap/cards.md) before ranking them. An implementation card alone does not cover a new failure. The entries below group the same failure across hosts. P1 means silent loss or substitution of an output, P2 a broken workflow or wrong content, P3 a narrower presentation or diagnostic error.

**7 distinct inputs, 6 affected** (A, H, U, Q, C, L). Count each key in the source table once, including deliberately invalid sources. A repeated placement, alternate host or second level does not add a plan. Only confirmed issues count.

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
```

Fixed seed 29. The Markdown probe runs markdown-it and calls the remark transformer on mdast code nodes, as in the package tests. It does not infer behavior of a particular MDX deployment.

The Action probe extracts the compile and render steps from the two checked-out YAML files. It uses Bash, `use-local`, a temporary directory and the real CLI. No upload, commit or push step runs. The full links are parsed as strings. There is no browser navigation to them.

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

## Confirmed findings

### P1 · A1 · Success conceals a lost drawing

Run `node report/actions.mjs`. The minimal pair is A as `floor.L1.arch` and L as `floor.arch` with `files: "*.arch"`. The probe includes two unrelated files for A2. Actual output in C.UTF-8 order follows.

```text
compile {"exit":0,"line":"archlang local: 4 compiled, 0 failed, 5 SVG file(s) written."}
collision {"paths":["a b.svg","c#d.svg","floor.L1.svg","floor.L1.svg","floor.L2.svg"],"disk":["a b.svg","c#d.svg","floor.L1.svg","floor.L2.svg"],"sameAsA":false,"low":true}
```

[The recipe](actions/compile/README.md#usage) says “A plan with `level` blocks writes one SVG per storey” and “The SVG is exactly what `archlang compile` writes on your own machine”. The two inputs require 1 + 2 = 3 distinct drawings. Only two remain for the pair. Both README snippets use the same first image, now showing Low even for A. A conflicting destination should fail visibly or yield distinct files. [run.mjs](actions/compile/run.mjs) `outputFor` and the top-level file loop collect CLI results without checking for a previously used storey path. No duplicate found. EMB.1 checked display of separate images. The basename caveat in `arch-render` is about a different action.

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

### P3 · M3 · CR-only source points to the wrong line in remark

Run `node report/markdown.mjs` with C in a remark code node.

```text
C {"core":[2,1],"remark":"E_PARSE 1:12 Unexpected character \"?\""}
```

The first line has ten characters and one CR. The question mark starts line 2, column 1 under the [core line rule](src/diagnostics.ts) “In a CR-only file, CR ends a line.” The [plugin options](packages/markdown/README.md#options) promise diagnostics “as `<arch-plan>` lists them”. [render.ts](packages/markdown/src/render.ts) `lineCol` splits only at LF in `formatDiagnostics`. This applies when the host preserves CR. No duplicate found. RM9.664a concerns editor formatting and preview selection.

## Controls and open questions

- For C the compile step exited 2 with `::error file=bad.arch,line=2,col=1,title=E_PARSE::Unexpected character "?"`. For C2 the render step with `error-svg` enabled exited 0 with `0 block(s) rendered, 1 failed across 1 file(s).`
- Both storey snippets lack a level parameter. The [playground selector](playground/src/levels.ts) defaults to the lowest storey. The recipe promises the same plan, leaving the initial storey unspecified. Excluded from findings.

- H twice in one Markdown render with accessible output gave `arch-1-arch-title`, `arch-1-arch-desc`, `arch-1-poche` and the corresponding three `arch-2-` IDs. Each resolves inside its own SVG. L with `level=2` drew High and gave alt `L, level 2`. Missing `level=3` listed 1 and 2.
- Unconfirmed as a contract violation. With L and `title="A static view" level=2` both plugins leave code. With `level="2 " level=1` the error quotes an empty level. The documented examples do not establish which quoted metadata with whitespace is supported. These are excluded from the count.
