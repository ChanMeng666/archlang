# ArchLang documentation audit

**19 confirmed findings after deduplication, 8 medium and 11 low.** No high-severity finding confirmed. There are 16 findings with a plan and three link defects. One of the 19, M8, is a remaining occurrence of closed card RM9.186. The other 18 have no matching card found in `docs/plans/product-roadmap/cards.md`. Recurrences across generated pages, help and the catalog count once.

Base `origin/main` at `10a7d3bc9`, Linux, Node v24.22.3. Run from the repository root after `npm ci` and `npm run build`. The replay scripts use seed 38 for case order and no random sampling. To keep a report-only branch, the scripts use the built compiler, the CLI dispatcher and the repository's own documentation tools. Input and output files for command tests are temporary.

## Counts and replay

**55 distinct minimal plans and controls, 33 counterexamples and 22 controls** in `node --import tsx report/findings.mjs`. The script prints the breakdown by finding. This is a deliberately selected reproduction set. For example, six different attempts to name a wall in M3 illustrate one error. The three navigation issues need no input plan. The following broader checks have different units and overlap. Their counts must not be added to estimate distinct drawings.

| Corpus | Executed | Result |
|---|---:|---|
| All tracked `.arch` files under docs | 26 | 0 compile errors |
| Plan-form Markdown blocks outside the catalog | 119 | 113 compile, 6 templates or proposals reject |
| Of those, runnable `arch` fences including a level selector | 82 | 0 errors, 0 missing selected pages |
| Plans embedded in README JavaScript | 2 | Both compile |
| Other block / inline candidates outside the catalog | 132 / 655 | 84 / 415 reject in an otherwise empty plan |
| Catalog source blocks | 619 | 342 examples and 277 published corrections, see catalog results below |
| Generated language reference probes | 1,487 | 0 mismatches against qualified expectations |
| Help examples | 99 | 98 successes, one expected strict lint refusal |

`node report/examples.mjs --json` emits the file, line, kind, diagnostic codes, first failure and available lint/totals for each of **934** source candidates outside the catalog. Use `--inventory` to list the fenced blocks as well. This is a syntax screen, including grammar, partial statements, proposed syntax, negative examples and short code spans that can also be prose. The 505 raw rejections are **not** 505 defective examples. The six rejected plan blocks are the two placeholders in `docs/language-reference.md:42,326`, and design examples in `feet-and-inches.md:44`, `roof-wall-ring.md:17` and `rooms-and-walls-by-face.md:24,83` under the product roadmap. None is presented as a working standalone plan in the current language.

`node --import tsx report/lessons.mjs` made 131 additional checks. All passed, including 14 fragments given the missing rooms, modules, variables or walls, the six measured-room trials with independently computed areas, the entry edit and lock results, the cabin comparison, multi-level file output, and all 27 combinations of minimum, authored value and maximum for the three example sliders.

## Links

`node report/links.mjs` reads 206 tracked Markdown files under docs plus the two root documents. It resolves 4,985 local links and image references including 4,016 Markdown fragments. Root-relative site images resolve under `docs-site/public`. It includes explicit HTML IDs and uses the repository's GitHub heading algorithm. Three missing fragments share one cause (L1).

`node report/links.mjs --list` lists 519 distinct external URLs. With `--online` the script groups them into 444 public HTTPS requests without fragments. Of these, 262 returned HTTP 200, one returned 404 (L4), one returned 403, and 180 failed at transport. Results are time-dependent. Of the 262 successful requests, 23 had fragments that required manual or dynamic checks. The playground hashes and changelog IDs were verified locally. `node report/links.mjs --github-lines` verified 21 line references across 19 GitHub files using the pinned source line counts. For the final two pages, `--comments` checks the HTML, which can omit comments. The complete issue comment lists confirmed both links for issue 1370 (including 7798461627, absent from HTML) and ruled out the cited ID on issue 2062 (L11).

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

### Medium · M6 · Silence from the off-wall check does not prove centreline placement

```arch
plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } door at (1000,300) width 900 window at (3000,300) width 900 }
```

Actual exit 0, `diagnostics: []`. At y = 301 mm both `W_DOOR_OFF_WALL` and `W_WINDOW_OFF_WALL` appear. A wall-free control with a room and two off-site openings also gives no warnings (see M6 in the script). Rule 4 of `spec.llm.md:12–13` says “on its centerline” or these warnings. Here the centreline is y = 0 and the face y = 100. The test allows 100 + 200 = 300 mm and skips plans with no walls. This affects whether a checker can infer valid placement. M3 concerns what to do once a warning exists. See `scripts/gen-llm-spec.ts:1025–1026`, `src/geometry.ts:onWallReach` and `src/fix-producers.ts:offWallFix`. No duplicate. The projection discussion in cards.md:5775 concerns drawing and analysis agreement.

### Medium · M7 · A positive top-level literal can have no slider

```arch
plan "P" { grid 100 let D = 100 let N = 2 let W = 3000 room at (0,0) size W x 3000 }
```

Run `node --import tsx report/findings.mjs`. Actual `compile` diagnostics are empty. The playground's `extractKnobs` returns only `[["N",1,3,1],["W",1800,4200,100]]` (name, min, max, step). There is no D control. `docs/whats-new.md:626` promises “every top-level `let` whose value is a positive number literal gets a slider, from 40 % below to 40 % above the written value, on the plan's grid”. D would need a step in a 40 mm half-range, smaller than the 100 mm grid. N actually moves by one, ±50%. See `playground/src/knobs.ts:extractKnobs`, `knobRange`, `countName`. No duplicate. RM9.49 covers exact value input and area changes.

### Medium · M8 · Reading SVG or fix spans as bytes selects the wrong text

```arch
plan "房" { room id=a at (0,0) size 3000x3000 }
```

Run `node dist/cli.js compile --help` and `node dist/cli.js compile - --annotate -o -`. Actual exit 0, `data-span="11:44" data-arch-id="a"`. The help and `docs/cli-reference.md:114,191,227,338` say “source byte span”. A half-open UTF-8 byte range would be `13:46`. The character 房 uses one UTF-16 unit but three UTF-8 bytes. A consumer following the flag description starts two bytes early and loses the last two bytes. The real contract in `docs/language-reference.md:6525,6536,6558–6569` uses UTF-16. The token for room is 11–15 and the id is 19–20 in the script, also two less than their byte offsets.

Run `node --import tsx report/findings.mjs` for the token and the related spans. Prefix the **second** line below with one BOM. Each line is a separate file.

```arch
plan "房" { window fixed at (0,0) width 900 hinge left }
plan "P" { height 0 }
plan "房" { for i in 0..501 { let a = 1 / 0 } }
```

Actual edit range `11:53` for `E_WINDOW_KIND_CLAUSE` (UTF-8 would be `13:55`). Actual starts 12 for `E_HEIGHT_RANGE` and 42 for the limit marker after 500 ordinary errors (UTF-8 would be 14 and 44). The BOM also takes three UTF-8 bytes. The same unit error occurs in `docs/backlog.md:2644`, `docs/whats-new.md:694`, `docs/agents/architecture.md:14`, `docs/agents/module-map.md:476`, and ADRs 0007:11 and 0011:21,30. See `src/manifest.ts:ANNOTATE_FLAG`, `src/cli/help.ts:flagTable`, `src/backends/svg.ts:renderSvg`, `src/lexer.ts:lex`, `src/id-spans.ts:idSpanOf`, `src/elements/window.ts:window.resolve` and `src/diagnostics.ts:capDiagnostics`. **Duplicate of the offset issue in RM9.186**, marked done. These locations still state it.

### Low · L1 · Three dependency links point inside the wrong file

This is one generator defect. No plan participates. A neutral control for any plan-independent check in this report is `plan "P" { room at (0,0) size 3000x3000 }` in `p.arch`.

Run `node report/links.mjs`. Actual output, excluding totals

```text
anchor docs/plans/product-roadmap/cards-index.md:327 #rm9-383
anchor docs/plans/product-roadmap/cards-index.md:442 #rm9-461
anchor docs/plans/product-roadmap/cards-index.md:454 #rm9-314
```

Following the dependency in RM9.315, RM9.463 or RM9.475 cannot reach the named card. The index has rows for these targets but no matching IDs. Expect `cards.md#rm9-383`, `cards.md#rm9-461` and `cards.md#rm9-314`. The actual anchors are in `docs/plans/product-roadmap/cards.md` at lines 4507, 5139 and 4020. The Card column already uses the correct path. `scripts/gen-roadmap-index.ts` → `parseCards`, `renderCardsIndex` copies the Depends field into a different document without rebasing its fragments. No matching index-link repair card found in `cards.md`.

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

### Low · L4 · The oblique-keeps branch link no longer opens

No plan dependency, same control as L1. Run `curl -q -sSL -w '%{http_code}\n' https://github.com/LB-Mike/archlang/tree/feat/oblique-keeps`. Actual response twice, `<title>File not found · GitHub</title>`, HTTP 404. The “branch” link in `docs/plans/plan-soundness/cards.md:311` is supposed to reach a revision for review. This is a direct link, no product function or generator. No duplicate found. This says nothing about whether a private copy exists.

### Low · L5 · The orientation explanation points living and dining rooms to the bedroom code

```arch
plan "P" { site { street north } room id=a at (0,0) size 4000x4000 uses living walls from rooms exterior 200 partition 100 door on a.left at center width 900 swing outward }
```

Run `node dist/cli.js lint - --json`, then substitute `dining`, then `bedroom`. Actual exit 0 each time. Only diagnostic for living and dining is `W_HABITABLE_NO_WINDOW`. Only the bedroom gets `W_BEDROOM_NO_WINDOW`. In the context of all three room uses, `docs/error-codes.md:6194` and `node dist/cli.js explain W_ROOM_NOT_EQUATOR_FACING` say “a room with NO window is `W_BEDROOM_NO_WINDOW`'s report”. The correct split is at lines 4172 and 5345. See `src/error-catalog/rooms.ts`, `src/lint/rules/site.ts:roomNotEquatorFacing.check`, `src/lint/rules/room-contents.ts:habitableNoWindow.check` and `src/lint/rules/per-room.ts:perRoomRules.check`. No duplicate found. RM9.718 concerns a living room with a sliding door and the explanation of a different code.

### Low · L6 · The garage lift summary incorrectly requires a head for vertical lift

```arch
plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } door garage on w at center width 2400 lift vertical }
```

Actual exit 0, `diagnostics: []`, `lift.kind: "vertical"`, `overhead_depth_mm: 0`. Replacing vertical with standard or high 300 produces exit 2 and `E_DOOR_LIFT`. The summary at `docs/error-codes.md:47,803` and `node dist/cli.js explain E_DOOR_LIFT` says “A garage door's `lift` needs a `head`”. Its cause at 805 and `docs/language-reference.md:2547–2556` correctly exempt vertical lift. See `src/error-catalog/openings.ts` and `src/elements/door.ts:resolveLift`. No duplicate found.

### Low · L7 · Furniture turns outside the four listed numbers can be valid

```arch
plan "P" { furniture wc at (0,0) rotate -90 }
```

Actual exit 0, no diagnostics, `furniture[0].rotate: 270`. Also 450 gives 90 and 360 gives the default. The control 45 gets `E_FURN_ROTATE`. `docs/furniture.md:52–54` says “any other value is `E_FURN_ROTATE`”. The cause at `docs/error-codes.md:1214` and `node dist/cli.js explain E_FURN_ROTATE` says “not one of 0, 90, 180, or 270 degrees”. `docs/language-reference.md:2729,2734` and `spec.llm.md:78` show the same closed list. It is the angle modulo 360 that must be in this set. See `src/elements/furniture.ts:furniture.resolve`, `mod360`, `src/error-catalog/furniture.ts` and `scripts/gen-llm-spec.ts`. No duplicate found.

### Low · L8 · Negative north bearings fail before the range check

```arch
plan "P" { north -30 room at (0,0) size 3000x3000 }
```

Actual exit 2, `E_PARSE`, `Expected a north direction (up|down|left|right|<degrees>) but found "-"`. At −33,554,433 the code is still `E_PARSE`. The positive endpoint 33,554,432 passes and the next degree gives `E_OUT_OF_RANGE`. `docs/language-reference.md:509–512` groups north and hatch angle under “±33,554,432 degrees” with `E_OUT_OF_RANGE` outside. The actual lower bound for a written numeric north bearing is 0, as `spec.llm.md:50` says. See `src/parser.ts:#parseNorth`. No duplicate found.

### Low · L9 · The compiler does not suggest a room width in the diagnostic frame

```arch
plan "P" {
room id=a at (0,0) size 0x4000
}
```

Run `node --import tsx report/findings.mjs` (calls `formatDiagnostic(source, compile(source).diagnostics[0])`). Actual

```text
error[E_ROOM_SIZE]: Room "a" must have a positive size
  --> 2:1
  |
2 | room id=a at (0,0) size 0x4000
  | ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
```

The frame in `docs/language-reference.md:6547–6555` underlines only the six characters of the size and shows “did you mean 3000x4000?”. With this shorter ID the size starts at column 25. The actual compiler spans the entire statement and supplies no help line. A caller could synthesize a different diagnostic to format. See `src/elements/room.ts:rectSize` and `src/diagnostics-format.ts:formatDiagnostic`, including the example in the latter's comment. No duplicate found.

### Low · L10 · Absolute fixture placement can omit size

```arch
plan "P" { furniture wc at (0,0) }
```

Run `node dist/cli.js compile - -f json -o -`. Actual exit 0, `"width":400,"height":700`. Replacing wc with sofa gives exit 2, `E_FURN_SIZE`. The absolute form in the grammar at `docs/language-reference.md:2729` requires `size <w>x<h>` even for wc. The correct condition is absence of a catalogued footprint, as in `docs/furniture.md:29,74–79`. See `src/elements/furniture.ts:furniture.resolve` and `missingSizeDiagnostic`. No duplicate found.

### Low · L11 · A roadmap citation opens issue 2062 without the cited comment

No plan dependency, same control as L1. Run `node report/links.mjs --comments`. Actual for issue 2062

```text
https://github.com/ChanMeng666/archlang/issues/2062 7 comment IDs
issuecomment-8007600893 not in HTML
issuecomment-8007601540 present
```

The link in `docs/plans/product-roadmap/cards.md:5174` (RM9.464) cites the report that used `rise up pitch 1 eaves 3700`. The public GitHub issue comments list, checked across all pages, includes [the report with that exact workaround](https://github.com/ChanMeng666/archlang/issues/2062#issuecomment-8007601540). It contains no comment 8007600893. The ID 8007601540 is also in `docs/plans/product-roadmap/feedback-social.json:5483`. To verify independently, list the IDs from `GET /repos/ChanMeng666/archlang/issues/2062/comments?per_page=100`. Expect the citation to open the report. A direct Markdown link, no generator or product function. No duplicate. RM9.464 implements the flat roof feature and contains the faulty citation.

## Reference and output checks

- `node report/reference.mjs` shuffles all 1,487 cases with seed 38. All passed the explicit predictions in this script. It reads 119 furniture table rows and checks all 202 names in six forms, including the 90° turn and an explicit-size control. The other 275 check metric and imperial conversions, arithmetic, range endpoints, grid ties, settings, sheet limits, indexing, position, use, placement, materials, heights, slabs, clear heights, grades, roofs, stairs and door/window combinations. For 19 defaults it compares the SVG with the explicit spelling. The predictions incorporate the qualifications above. The separate findings script tests the disputed wording.
- `node --import tsx report/claims.mjs` made 128 comparisons, including the README programs and their negative controls, the recognition conversion, abridged studio facts, egress, cabin CSV, German sheet, stairs and hob edits, the repair lesson and 11 CLI demonstrations. All matched on the stated fields. The program snippets run against the local build with disposable output paths. TypeScript call examples get local inputs. The script also decoded and compiled all 18 shared plan links (15 distinct hashes) and checked 13 changelog fragments against the checkout.
- `node --import tsx report/help.mjs --all` read 34 help screens (top, 30 commands and 3 aliases), checked 219 flag rows and ran all 99 advertised command examples with local fixtures. 98 exited 0. The strict accessibility lint example exited 2 with `W_PATH_TOO_NARROW`, as expected for this fixture. It uses an installed renderer, skips the install switch, expands placeholders locally, supplies stdin directly, stops watch after first output and never sends the command strings to a shell.

## Catalog checks

`node --import tsx report/catalog.mjs --all` parses the 342 headings directly from `docs/error-codes.md`. The human and JSON forms of `explain` matched for all 342, comparing shared fields and checking the human category and expectation guidance. All 277 published before/Fixed pairs raised the intended code and cleared it with zero errors afterwards. The script reports all additional warning codes, including 58 pairs with newly visible warnings. Many spatial rules become applicable only after the source resolves. A fragment clearing its named error makes no promise of lint silence. JSON examples use `planFromJson`, modules use a virtual file system, named profiles and overlays follow the example. The remaining 65 entries need separate context. Each was tested with one applicable remedy. The script does not establish that every alternative in every paragraph works.

`node --import tsx report/contexts.mjs` supplies 55 before/after checks for the remaining entries including all 14 intent codes. `node --import tsx report/hosts.mjs` supplies nine more. All 64 triggered and cleared the target with no new errors on the selected remedy. The optional dependency checks simulate an absent module in a subprocess and use the installed renderer or the SVG alternative. The rate limiter is a local Worker stub followed by the local compile alternative. No hosted quota was consumed. M3 and M4 above test additional remedies that fail. The final entry, `W_LABEL_LIMIT`, was checked separately. It cleared without errors. The stress fixture is omitted.

## Local verification

`npm ci`, `npm run build`, `npm run docs:build` and `docker-init -s -- npm run check:quick` passed. The first quick run detected an extra API consumer from the audit's source import. Switching the script to the build and running `npm run gen:surface` restored the generated page to the original bytes. No product or generated file is part of the delivery.

## Unconfirmed and limits

- The 403 response and 180 curl code 56 transport failures are inconclusive. They are not counted as broken. Use `node report/links.mjs --online` for the per-target list.
- The scanner attempts all ArchLang fences and the selected inline candidates. Some fragments have no declared environment or describe a future design. They are not standalone acceptance tests. Output comparisons cover the scripted claims above. Passing syntax alone cannot confirm every adjoining sentence or every combination of settings in the reference. The reference matrix records the exact tested cases.
- Command checks are local Linux runs. Installation on a clean host, external accounts, paid services, release operations, real Windows/VS Code integration and browser-only interactions were not exercised. Non-ArchLang source excerpts, diagrams and pseudocode without runnable inputs were not treated as plans.
