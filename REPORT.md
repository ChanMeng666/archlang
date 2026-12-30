# Accessibility and multilingual rendering audit

Base `c2530c28cc38a9fe687ca706f669f84ff6177678` (origin/main). Node 24.22.3, npm 11.19.1, Linux, Chromium 156.0.8078.79 via the project's Playwright. Run from the repository root after `npm ci` and `npm run build`. Set `CHROMIUM` if needed. Seed 48 throughout. Scripts print their synthetic inputs and observations. Counts refer to the reproducible corpus, excluding exploratory work, repetitions, format variants and browser states.

## Deduplication

Compared [cards](docs/plans/product-roadmap/cards.md) and the root REPORT.md on the following wip/codex/hunt branches before ranking. “New” in each item means no matching issue in either the cards or **any of the 11 available reports**. Related work is identified separately. A missing comparison stays unknown.

| Hunt | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 | 42 | 43 | 47 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Tip | 48d00c5b6 | 3fd17c3c5 | 124bd1a8a | 8c671aedd | 8d6066a0a | 498092189 | 31c462ac3 | c460a2685 | 4f9aad7ab | 6142162ef | 9d8e05832 |

No remote branch for 44. At inspection 45 (`4c6aaaa65`) and 46 (`002a89893`) had only start commits and no report. No claim of novelty against those three. Excluded hunt 36 C1 / RM9.779 (flag accepted on other formats), hunt 34 K2 (Chinese text past the page edge), and the explicitly documented default ID reuse.

## Counts

Six distinct plans in `report/accessible.mjs`, three affected. Both sides of A1 receive the wrong name when second, and C exhibits A2. The other three are D, E and Order. A2 is counted as a contract discrepancy.

### P2 · A1 · Distinct legal prefixes can still name the wrong drawing

New. RM9.346 introduced the combined grid. The Markdown integration item M5 in cards concerns reuse of the same prefix across fragments.

Run `node report/accessible.mjs`. These are the two stdin inputs in order, using `node dist/cli.js compile - --accessible -o -` plus `--combine-levels --acc-id-prefix a` for A and `--acc-id-prefix L1-a` for B. Inline both outputs in that order.

```arch
plan "A" { level 1 { room at (0,0) size 3000x2000 } }
plan "B" { room at (0,0) size 3000x2000 label "Hall" }
```

Actual duplicate IDs are `L1-a-title` and `L1-a-desc`. In Chromium's accessibility tree **both** images are named `A "A" — a 1-room floor plan, 6 m² on room outlines total: Room 1 (6 m²).` B's separate description still names Hall. Reversing the order gives both images B's name. B in isolation has the expected name `B "B" — a 1-room floor plan, 6 m² on room outlines total: Hall (6 m²).` Using `b` for B also passes.

[Language reference, lines 6798–6806 and 6955–57](docs/language-reference.md#what-the-embedder-still-owns) says “Several plans inlined in one document must each pass their own `accessible: { idPrefix }`”. Both prefixes survive cleaning and truncation unchanged. Each drawing should resolve to its own title and facts. The undocumented overlap comes from `combineLevels` / `scopeIds` in `src/cli/combine-levels.ts` prepending `L1-` to A's IDs and ID references, entering the namespace that `accIdPrefix` / `renderSvgWith` in `src/backends/svg-drawing.ts` gives B.

### P3 · A2 · An authored description disappears in the illustrative view

New, documentation discrepancy on a deprecated option. Run `node report/accessible.mjs` (author and iso), or pipe the following to `node dist/cli.js compile - --accessible --view iso -o -`.

```arch
plan "C" { accTitle "Map" accDescr "One hall." room at (0,0) size 3000x2000 label "Hall" }
```

Actual title `Map`, description `An illustrative isometric view of C, looking from the south-west and above.` Chromium agrees. Without the view flag the description is `One hall.` [Language reference, lines 341–345](docs/language-reference.md#accessible-metadata-acctitle-accdescr) says “`accDescr` overrides the auto-derived one-sentence caption ... in the SVG `<desc>`.” The expected override has no documented view exception. `src/view/iso.ts` → `toIso` honors accTitle but unconditionally calls `isoCaption`. Its intention to avoid measured claims makes documenting the exception a possible resolution.

## Unconfirmed as defects

- **U1 · P3 if unique names are required.** New observation. `node report/accessible.mjs`, D, runs `node dist/cli.js compile - --accessible --annotate -o -` on `plan "D" { room at (0,0) size 3000x2000 label "1" room at (3000,0) size 2000x2000 }`. Both buttons are called `Room 1`, including in Chromium after promoting the root to a group. The caption distinguishes `1 (6 m²), Room 1 (4 m²)`. Replacing the first label by `""` yields Room 1 and Room 2. The [control naming rules](docs/language-reference.md#keyboard-and-screen-reader-operability-annotate--accessible) specify the authored label and a dense ordinal for unnamed rooms. Both rules are met. There is no promise of uniqueness across these categories. See `drawScene` in `src/scene-build.ts`, `a11yName` in `src/backends/svg-drawing.ts` and `roomNames` in `src/describe/spoken.ts`.
- **Repeated speech** remains unverified. C without a view exposes name `Map One hall.` and description `One hall.` in Chromium. This follows the documented two-token aria-labelledby plus native SVG desc in `renderSvgWith`. It does not prove what a particular reader speaks.

## Controls

`node report/accessible.mjs` also checks a reverse-declared two-storey source. Pages read 1 then 2, 6 m² each and 12 m² together. Both descriptions match area-qualified describe. Separate SVGs have unique IDs. Under default prefixes two inline drawings repeat arch-title, arch-desc, A-FLOR and A-ANNO-TEXT. The first title wins, as documented on lines 6798–6807. The API promises no per-drawing prefix for layer or hatch pattern IDs.
