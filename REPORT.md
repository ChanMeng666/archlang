# ArchLang documentation audit

Base `origin/main` at `10a7d3bc9`. Run from the root after `npm ci` and `npm run build`. Node v24.22.3 on Linux. No random sampling. The fixed seed for generated cases is 38. Only this report and its replay scripts are in scope for changes.

## Link check

`node report/links.mjs` checks 208 tracked Markdown files in docs plus the two root documents (208 total). It resolves 4,985 local links and image references including 4,016 Markdown fragments. Root-relative site images resolve under `docs-site/public`. The scanner includes explicit HTML IDs and uses the repository's GitHub heading algorithm. External URLs are listed separately with `--list`.

## Confirmed findings

Each case below gives the stdin for `node dist/cli.js describe - --json` unless it names a different command. Output excerpts omit unrelated fields. Run `node --import tsx report/findings.mjs` for the command dispatcher and the same inputs. Severity is medium where a consumer would branch on a wrong result or hit a blocked documented step, low for a local reference or navigation error. Duplicate searches use `docs/plans/product-roadmap/cards.md`, including closed cards.

### Medium · M1 · A ground level alone produces a heights block

```arch
plan "P" { site { ground -100 } room at (0,0) size 3000x3000 }
```

Exit 0, `"heights":{"storey_height":3000,"elevation":0,"ground":-100,"walls":[]}`. With the same input, `node dist/cli.js compile - -f json -o -` omits `storey_height`. This breaks the stated test for the presence of the block, including its use as evidence of an authored storey height.

`docs/language-reference.md:5299,5516–5518` predicts no height keys except after “at least one `height`, `sill` or `head` clause”. The same reference at 5369, 5407 and 5468 gives exceptions. `spec.llm.md:54` also groups the summary block and opening details together. The summary has a broader condition than the opening fields and Plan JSON. See `src/describe.ts:summarizeStorey`, `src/datum.ts:plansAuthorHeights`, `src/plan-json/to-json.ts:resolvedToJson` and the height template in `scripts/gen-llm-spec.ts`. No duplicate found. The slab/clear projection discussion in cards.md:6836 does not address the false condition.

### Medium · M2 · Wrong code for a height inside a level

```arch
plan "P" { level 1 { height 2700 room at (0,0) size 3000x3000 } }
```

Exit 2, `E_PARSE`, `Unknown statement "height"`. Both `spec.llm.md:93` and `docs/language-reference.md:5308` promise `E_LEVEL_MIX`. That code's remedy in the catalog says to move a statement **inside** a level. This case requires moving the height out to the header, e.g. `level 1 height 2700 { … }`. See `src/parser.ts` methods `#parseLevel`, `#readBodyStatement` and `#checkLevels`, and the level template in `scripts/gen-llm-spec.ts`. No duplicate found.

### Low · L2 · Vertical clauses can precede other clauses

```arch
plan "P" { wall id=w exterior thickness 200 height 2700 status new { (0,0) (4000,0) } window on w at center width 1200 head 2000 sill 800 }
```

Exit 0, `"walls":[{"id":"w","height":2700}]` in heights, `"sill":800,"head":2000` on the window, no diagnostics. `docs/language-reference.md:5309,5317–5321` says wall height is “last before the wall's body” and “`sill` precedes `head`”. Both restrictions would exclude this input. The general clause-order rule at 1131–1140 correctly allows the window. See `wall.parse` in `src/elements/wall.ts`, `window.parse` in `src/elements/window.ts` and `src/datum.ts:openingHeightClauses`. No duplicate found. RM9.110 concerns retaining walls.

### Low · L3 · Zero is outside the valid storey height interval

```arch
plan "P" { height 0 room at (0,0) size 3000x3000 }
```

Exit 2, `E_HEIGHT_RANGE`, “a height must be greater than 0 and no more than 100000 mm (100 m)”. The `height` line in `spec.llm.md:54` gives “E_HEIGHT_RANGE outside 0–100000”. The correct interval for this setting is (0, 100000] mm. `docs/language-reference.md:5582` excludes zero except for window sills. See `scripts/gen-llm-spec.ts:284` and `src/datum.ts:isDrawableHeight`, `heightRangeDiagnostic`. No duplicate found.

### Low · L1 · Three dependency links point inside the wrong file

This is one generator defect. No plan participates. A neutral control for any plan-independent check in this report is `plan "P" { room at (0,0) size 3000x3000 }` in `p.arch`.

Run `node report/links.mjs`. Actual output, excluding totals

```text
anchor docs/plans/product-roadmap/cards-index.md:327 #rm9-383
anchor docs/plans/product-roadmap/cards-index.md:442 #rm9-461
anchor docs/plans/product-roadmap/cards-index.md:454 #rm9-314
```

Following the dependency in RM9.315, RM9.463 or RM9.475 cannot reach the named card. The index has rows for these targets but no matching IDs. Expect `cards.md#rm9-383`, `cards.md#rm9-461` and `cards.md#rm9-314`. The actual anchors are in `docs/plans/product-roadmap/cards.md` at lines 4507, 5139 and 4020. The Card column already uses the correct path. `scripts/gen-roadmap-index.ts` → `parseCards`, `renderCardsIndex` copies the Depends field into a different document without rebasing its fragments. No matching index-link repair card found in `cards.md`.

### Low · L4 · The oblique-keeps branch link no longer opens

No plan dependency, same control as L1. Run `curl -q -sSL -w '%{http_code}\\n' https://github.com/LB-Mike/archlang/tree/feat/oblique-keeps`. Actual response twice, `<title>File not found · GitHub</title>`, HTTP 404. The “branch” link in `docs/plans/plan-soundness/cards.md:311` is supposed to reach a revision for review. This is a direct link, no product function or generator. No duplicate found. This says nothing about whether a private copy exists.

## Catalog checks

`node --import tsx report/catalog.mjs --all` parses the 342 headings directly from `docs/error-codes.md`. The human and JSON forms of `explain` matched for all 342, comparing shared fields and checking the human category and expectation guidance. All 277 published before/Fixed pairs raised the intended code and cleared it with zero errors afterwards. The script reports all additional warning codes, including 58 pairs with newly visible warnings. Many spatial rules become applicable only after the source resolves. A fragment clearing its named error makes no promise of lint silence. JSON examples use `planFromJson`, modules use a virtual file system, named profiles and overlays follow the example. The remaining 65 entries need separate context.
