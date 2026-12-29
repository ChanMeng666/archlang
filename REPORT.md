# ArchLang documentation audit

Base `origin/main` at `10a7d3bc9`. Run from the root after `npm ci` and `npm run build`. Node v24.22.3 on Linux. No random sampling. The fixed seed for generated cases is 38. Only this report and its replay scripts are in scope for changes.

## Link check

`node report/links.mjs` checks 208 tracked Markdown files in docs plus the two root documents (208 total). It resolves 4,985 local links and image references including 4,016 Markdown fragments. Root-relative site images resolve under `docs-site/public`. The scanner includes explicit HTML IDs and uses the repository's GitHub heading algorithm. External URLs are listed separately with `--list`.

## Confirmed findings

Each case below gives the stdin for `node dist/cli.js describe - --json` unless it names a different command. Output excerpts omit unrelated fields. Run `node --import tsx report/findings.mjs` for the command dispatcher and the same inputs. Severity is medium where a consumer would branch on a wrong result or hit a blocked documented step, low for a local reference or navigation error. Duplicate searches use `docs/plans/product-roadmap/cards.md`, including closed cards.

### Medium · M3 · Naming the wall leaves all three off-wall warnings in place

```arch
plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } door at (2000,500) width 900 }
```

Run the describe command above, then append `wall w` after `900` and rerun. Repeat with `wall exterior`, and with `window` and `opening` in place of `door`. Also run `node dist/cli.js explain W_DOOR_OFF_WALL` and the corresponding two codes. All nine describe runs exit 0. The diagnostic code is unchanged in each row.

| Element | Original, by id, by category | Using `on w at center width 900` |
|---|---|---|
| door | W_DOOR_OFF_WALL | [] |
| window | W_WINDOW_OFF_WALL | [] |
| opening | W_OPENING_OFF_WALL | [] |

`docs/error-codes.md:4674,5909,7406` offers “or name its host with `wall <id|category>`” as an independent fix. Expect no off-wall warning. The name selects a wall for the test. The point remains 500 mm off its centreline and 400 mm beyond its face. Moving to (2000,0) or using the attachment syntax clears it. See `src/error-catalog/openings.ts` (the three entries), `src/fix-producers.ts:offWallFix`, `src/cli/commands-meta.ts:cmdExplain` and `scripts/gen-error-codes.ts:renderErrorCodes`. No duplicate. RM9.675 and RM9.682 concern hints at corners and ties. This case has one straight segment and a unique nearest point.

### Medium · M4 · Omitting the position works only for windows on a room edge

```arch
plan "P" { room id=a at (0,0) size 3000x3000 walls from rooms exterior 200 partition 100 door on a.top width 900 }
```

The grammar at `docs/language-reference.md:1544` says `door|window|opening … on <room>.<edge> [at <pos>] width <mm>`. Expect success for all three. Actual exit 2, `E_OPENING_DATUM`, “Door \"door_1\" has no position”, likewise for `opening`. Only `window` exits 0. Adding `at center` before width clears both errors, in agreement with the prose at 1566–1568.

The same omission prevents copying the proposed adjacency fix from `docs/error-codes.md:1528` or `node dist/cli.js explain E_INTENT_NOT_ADJACENT`. Run `node --import tsx report/findings.mjs` with its required hall-to-bathroom edge. The second minimal case is

```arch
plan "P" { room id=a at (0,0) size 3000x3000 uses hall room id=b right-of a size 3000x3000 uses bath walls from rooms exterior 200 partition 100 }
```

Actual `validateIntent` result includes `E_INTENT_NOT_ADJACENT`. Appending the example `door between a and b` gives `E_PARSE` for missing width. Supplying `width 900` alone gives `E_OPENING_DATUM`. `door between a and b at center width 900` gives exit 0 and zero violations. See `src/attach.ts:parseAttachTarget`, `src/opening-relation.ts:positionOnRun`, `src/error-catalog/intent.ts` and `src/intent.ts:validateIntent`. No duplicate found.

### Medium · M5 · The CLI help omits the second import directory

```arch
plan "P" { import "lib.arch": p p() }
```

In the working directory put `plan "Lib" { component p() { room at (0,0) size 3000x3000 } }` in `lib.arch` and create an empty subdirectory `local`. With the plan above on stdin run `node dist/cli.js describe - --import-root local --json`. The isolated version is `node --import tsx report/hosts.mjs`. Actual exit 0, `ok: true`, `totals.rooms: 1`, `diagnostics: []`.

`node dist/cli.js describe --help` and `docs/cli-reference.md:117` and the other copies of the shared flag say “a module outside it … is refused with a diagnostic, never read”. That predicts `E_IMPORT_OUTSIDE_ROOT`. The language reference at 833–837 correctly says the entry directory is also included. This is documented local file behavior. See `src/manifest.ts:IMPORT_ROOT_FLAG`, `src/cli/help.ts:renderCommandHelp`, `scripts/gen-cli-reference.ts:flagTable` and `src/cli/io.ts:makeNodeWorld`. No duplicate found.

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

### Low · L5 · The orientation explanation points living and dining rooms to the bedroom code

```arch
plan "P" { site { street north } room id=a at (0,0) size 4000x4000 uses living walls from rooms exterior 200 partition 100 door on a.left at center width 900 swing outward }
```

Run `node dist/cli.js lint - --json`, then substitute `dining`, then `bedroom`. Actual exit 0 each time. Only diagnostic for living and dining is `W_HABITABLE_NO_WINDOW`. Only the bedroom gets `W_BEDROOM_NO_WINDOW`. In the context of all three room uses, `docs/error-codes.md:6194` and `node dist/cli.js explain W_ROOM_NOT_EQUATOR_FACING` say “a room with NO window is `W_BEDROOM_NO_WINDOW`'s report”. The correct split is at lines 4172 and 5345. See `src/error-catalog/rooms.ts`, `src/lint/rules/site.ts:roomNotEquatorFacing.check`, `src/lint/rules/room-contents.ts:habitableNoWindow.check` and `src/lint/rules/per-room.ts:perRoomRules.check`. No duplicate found. RM9.718 concerns a living room with a sliding door and the explanation of a different code.

## Catalog checks

`node --import tsx report/catalog.mjs --all` parses the 342 headings directly from `docs/error-codes.md`. The human and JSON forms of `explain` matched for all 342, comparing shared fields and checking the human category and expectation guidance. All 277 published before/Fixed pairs raised the intended code and cleared it with zero errors afterwards. The script reports all additional warning codes, including 58 pairs with newly visible warnings. Many spatial rules become applicable only after the source resolves. A fragment clearing its named error makes no promise of lint silence. JSON examples use `planFromJson`, modules use a virtual file system, named profiles and overlays follow the example. The remaining 65 entries need separate context.

`node --import tsx report/contexts.mjs` supplies 55 before/after checks for the remaining entries including all 14 intent codes. `node --import tsx report/hosts.mjs` supplies nine more. All 64 triggered and cleared the target with no new errors on the selected remedy. The optional dependency checks simulate an absent module in a subprocess and use the installed renderer or the SVG alternative. The rate limiter is a local Worker stub followed by the local compile alternative. No hosted quota was consumed. M3 and M4 above test additional remedies that fail. The final entry, `W_LABEL_LIMIT`, was checked separately using the existing drawing-meter fixture and reducing the room count. It cleared without errors. No large input added here.
