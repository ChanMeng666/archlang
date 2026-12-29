# Local review of embedded and shared plans

Baseline `f405442b7e857c0c6115d27964a78286b5cf5f1a`. Linux, Node 24.22.3, npm 11.19.1. All inputs are original. All checks run locally. No product edits.

## Triage and count

I compared symptoms with [the roadmap cards](docs/plans/product-roadmap/cards.md) before ranking them. An implementation card alone does not cover a new failure. The entries below group the same failure across hosts. P1 means silent loss or substitution of an output, P2 a broken workflow or wrong content, P3 a narrower presentation or diagnostic error.

**6 distinct inputs, 3 affected** (U, Q, C). Each key in [cases.mjs](report/cases.mjs) is one source, including deliberately invalid sources. A repeated placement, alternate host or second level does not add a plan. Only confirmed issues count.

## Replay

Run from the repository root. The cache flag below uses the preloaded cloud npm cache. On another machine use the path to a populated cache. The checks print observations, so a clean process exit alone does not mean the product passed.

```sh
npm ci --offline --cache=/workspace/.npm-cache --no-audit --no-fund
npm run build
npm run build -w packages/markdown
npm run build -w packages/web-component
npm run build -w packages/mcp-worker
node report/markdown.mjs
```

Fixed seed 29. The Markdown probe runs markdown-it and calls the remark transformer on mdast code nodes, as in the package tests. It does not infer behavior of a particular MDX deployment.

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

## Confirmed findings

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

- H twice in one Markdown render with accessible output gave `arch-1-arch-title`, `arch-1-arch-desc`, `arch-1-poche` and the corresponding three `arch-2-` IDs. Each resolves inside its own SVG. L with `level=2` drew High and gave alt `L, level 2`. Missing `level=3` listed 1 and 2.
- Unconfirmed as a contract violation. With L and `title="A static view" level=2` both plugins leave code. With `level="2 " level=1` the error quotes an empty level. The documented examples do not establish which quoted metadata with whitespace is supported. These are excluded from the count.
