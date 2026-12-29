# ArchLang editor investigation, round 35

**The highest-impact new finding is F01.** Rename silently rewrites two unrelated sites on a different storey even though both SVG and describe stay equal. K01 shows a documented policy choice that does change the drawing, from 6 to 9 m².

I tested core 1.83.0 and the 0.69.0 language server from `10a7d3bc9083014d91edd401111dfebcfe036de6` on Linux with Node 24.22.3. All examples here are original. From the repository root run

```sh
npm ci
npm run build
npm run vscode:build:only
node report/probes.mjs
```

There are **11 confirmed findings** (F01–F10 and F12), **five known limits or policy conflicts** (K01–K05) and one observation with unresolved client impact (F11). The counts combine symptoms with the same cause and retain the identifiers from the incremental reports. None of the K entries is counted as a new defect.

Each entry links the complete minimal input. Offsets are zero-based, half-open UTF-16 intervals in those files, with the final newline removed. The probes launch the bundled server over stdio. Feature promises below come from the [extension README](editors/vscode/README.md#features). Positions are (line, character), both zero-based. Files under `report/cases` are read with LF before a probe makes its specified line-ending changes. P1 means a silent change to the authored plan, P2 a broken operation or a wrong edit needing repair, P3 misleading information. I grouped symptoms by cause before ranking.

Card numbers below refer to [cards.md](docs/plans/product-roadmap/cards.md) at the tested revision. I checked RM9.53, RM9.560–561, RM9.583, RM9.642, RM9.649, RM9.664a, RM9.679, RM9.712, RM9.746 and RM9.753, including the [changelog](CHANGELOG.md) where the cards delegate their detail. RM9.712 is about position-word ids, and RM9.753 F01 concerns the playground client.

## Counts and method

**400 distinct valid plans, 216 with a specific reproduced mismatch.** This includes 20 plans showing the deliberately broad second-room list (K04). Excluding K04 leaves **196/400**. Every plan also encountered the unavailable references method and at least one insertion that failed under the literal all-items check. Those two universal results are reported separately. This is a targeted corpus, so these fractions do not estimate prevalence in real projects.

```sh
node report/sweep.mjs
node report/partial.mjs
node report/slots.mjs
node report/boundary.mjs
node report/controls.mjs
```

[corpus.mjs](report/corpus.mjs) uses seed **350035**, 20 families × 20 variants, Chinese, emoji, tabs, LF, CRLF, CR-only and mixed separators. Each source has independently marked symbol sites. The runner checks source uniqueness and initial compilation. The 18 linked files below are separate reductions and controls, excluded from the 400. The table counts each affected plan once. F08 and F09 were found in focused probes outside the table.

| Distinct affected plans | Condition |
| ---: | --- |
| 20 | Wrong definition and extra rename sites on the same plans (F01) |
| 20 | Wrapped room edge (F02) |
| 20 | Inactive room (F03) |
| 20 | No definition or rename from inside a resolved interpolation (F07) |
| 20 | Component parameter still offered just beyond the brace (F10) |
| 20 | Same room on both sides of a door (K04) |
| 16 | Wrong line detail (F04). Four CR-only controls agree |
| 20 | Room id described as a function (F05) |
| 20 | Completion in an interpolation comment (F06) |
| 40 | Missing help for strip and zone statements (F12) |
| **216** | **Total** |

[sweep.mjs](report/sweep.mjs) sent all seven requests at **36,380** caret positions over stdio, including the ends of lines and files. The independent UTF-16 counter treats a tab as one unit, an emoji as two, and each CRLF as a single break. It skips the interiors of surrogate pairs and CRLF. Formatting is document-wide and was requested at each stop. Each distinct result was formatted again.

- **Completion.** 1,883,780 items applied, 653,620 distinct resulting sources compiled after deduplication within each document. **1,764,080** item applications had compiler errors. Of 7,920 explicit server edits, 6,360 failed. A separate run of `node report/slots.mjs wrap` accounts for all 6,360 in F02, across 20 plans × 6 caret positions × 53 items. For items without an edit, the runner replaces the entire ASCII word at the caret or inserts at an empty span. This deliberately tests even suggestions in whitespace, numbers, unrelated statements and unfinished clauses, without client filtering. For example, a bare keyword may still need arguments. The raw failure count is sensitive to that policy. Only specific reproducible slot or range failures are ranked.
- **Symbols.** 1,180 marked caret positions, 2,280 rename responses containing edits, 560 distinct renamed documents and 200 explicit refusals. The runner compares complete sets of ranges, including unmarked extra sites. It recompiles each result and compares SVG, all SVG pages and serialized `describe` after mapping the fresh standalone token `q` back to the original name. All returned edits preserved these normalized outputs. F01 fails the independent range check. The 20 missing responses on marked sites were refusals at the use in F07. No returned set omitted a marked use. All 36,380 references requests returned method-not-found.
- **Formatting and quick fixes.** All 36,380 formatter responses yielded the original drawing and description after recompilation. No second pass changed the result. 980 quick-fix offers on 20 plans, all for `W_ALIAS_MATCH`. After applying each distinct edit the plan compiled and the target warning disappeared.
- **Incomplete input.** [partial.mjs](report/partial.mjs) separately exercised the same seven operations at EOF for every distinct proper prefix on those caret boundaries, including empty input. 19,617 texts, 137,319 requests, 19,617 unsupported references, 140 explicit rename refusals inside interpolations (the same message as F07), zero unexpected errors. A refusal on incomplete text alone is excluded from the findings. Prefixes are excluded from the plan count.

### Incremental editing and workspace controls

[controls.mjs](report/controls.mjs) returned `{ local: 2, imports: 3, versions: 24, quickfix: 12, oldFixes: 0 }`. Two open documents defining different components named `c` navigated and renamed locally with equal SVG and describe. With the library also open, named call, named placement and whole-file alias placement all compiled against a virtual world and returned null from the server (K02).

Across LF, CRLF, CR-only and mixed endings, incremental updates inserted a typo, a room named Powder and an off-wall door, then applied the corresponding fixes. All 12 preferred edits matched the published ranges, recompiled and cleared their target (`E_PARSE`, `W_ALIAS_MATCH`, `W_DOOR_OFF_WALL`). Echoing the previous diagnostic after each change returned zero stale fixes.

### Repository checks

`docker-init -s -- npm run check:quick` passed during the investigation (33 selected files, 35 + 2,243 tests, exit 0). No timeout reruns were necessary. I checked the expanded scripts with `node_modules/.bin/biome check report` and ran their individual commands above. The full suite, desktop extension host and CI are outside these checks.

## P1 · Silent changes

### F01 · P1 · A component joins an unrelated storey's variable to its only caller

[levels.arch](report/cases/levels.arch) • `node report/probes.mjs levels` • `node dist/cli.js describe report/cases/levels.arch --json`

On the `n` in the component, go to definition returns `[75,76)` in level 0. Rename to `v` edits `[[75,76],[103,104],[130,131],[48,49]]`. Both versions compile. Areas stay at 6 and 12 m² and both SVG and describe compare equal. A semantic comparison alone misses **two extra edits**.

Only level 1 calls `c()`. Its 4000 × 3000 room proves it uses the 4000 declaration at `[130,131)`. Level 0 draws its own 2000 × 3000 room and never calls the component. The only edits needed are `[130,131)` and `[48,49)`. Applying just those also yields `errors=[]`, `equalSVG=true`, `equalDescribe=true`.

In `src/lsp-scope.ts`, `resolveNames.read` chooses the first storey binding for a late read and joins every other one by name. `src/lsp.ts` uses that choice in `definition` and the group in `renameBinding`. No matching card found. RM9.560 covers sibling scopes and shadowing. The two-storey test in `test/lsp-rename.test.ts` has **both** storeys call the component.

### K01 · P1 impact · Reusing a built-in function name changes floor area

[capture.arch](report/cases/capture.arch) • `node report/probes.mjs capture`

Rename `f` to `abs`. Actual edits are `[[17,18],[64,65]]`, errors are `[[],[]]`, areas are `[[6],[9]]`, and both comparisons return false. Originally `abs(2000) = 2000` and `f(2000) = 3000`. After the edit the unchanged first call also adds 1000. The [built-in functions section](docs/language-reference.md#built-in-functions) specifies that “a `let` of the same name shadows one”. The requested invariant would require a refusal to preserve 6 m².

`src/lsp.ts` → `renameBinding` checks whether the sites are still names, leaving capture to the author. RM9.560 explicitly retains renaming to a name in use. See also “a name already in use is the author's call” in `test/lsp-rename.test.ts`. This is a concrete cost of that policy.

## P2 · Editing and navigation

### F02 · P2 · A line break after `against` loses the room and overwrites its edge

[edge.arch](report/cases/edge.arch) • `node report/slots.mjs edge`

This valid placement has exactly one room, `a`. At (3,4), the start of `a.top`, the server sends **53** items beginning `units, grid, height`. All 53 explicit edits fail compilation. Selecting `room` replaces (3,4)–(3,9) with `room` and returns `E_FURN_AGAINST`. The README promises “Completing the room in `against bay.top` or `door on bay.top` keeps `.top`.” The original `a.top` compiles, so `a` should be available and its edge preserved.

`src/lsp.ts` → `referenceItems` drops a selector separated by a line break. `editors/vscode/src/handlers.ts` → `createHandlers.completion` preserves the suffix only for items marked as rooms. Related to RM9.649 and RM9.664a, which cover suffix handling. The test “ends the reference slot” in `editors/vscode/test/handlers.test.ts` deliberately stops at a **blank** new line. Here the line already has a valid room edge.

### F03 · P2 · A disabled branch supplies a room for a live fixture

[inactive.arch](report/cases/inactive.arch) • `node report/slots.mjs inactive`

At (3,19) in `in a centered`, the list is `["a","b"]`. Accepting `b` in place of `a` changes no other text and produces `E_PLACE_REF`. The original has zero errors. Zero executions of `if false` make zero rooms named `b`. Only `a` can own the bed. [E_PLACE_REF](docs/error-codes.md#e_place_ref) describes “Furniture placed in an unknown or unplaced room.”

`src/lsp.ts` → `declaredNames` and `referenceItems` use token declarations and level/component scopes. The code includes even a statically false arm. No exact card found. RM9.642 covers scope recovery and conditional expression syntax, a different case.

### F07 · P2 · A resolved room datum in an interpolated fixture label has a one-way rename

[datum.arch](report/cases/datum.arch) • `node report/boundary.mjs datum`

The plan compiles and the label is `"3000"`. At (2,33) on `a` in `{a.right}`, definition returns null and rename to `q` returns `-32803` with “inside a string's `{…}` is not followed to the element it names”. From the declaration, the server edits **both** [21,22) and [80,81), recompiles without errors and still yields `"3000"`.

The only room starts at x = 0 and is 3000 mm wide. Its right edge is exactly 3000. The lookup succeeded, so the use should navigate to [21,22) and give the same two edits. In `src/lsp.ts`, `definition` and `renameOutcome` gate id lookup on `identAt`, while the outer token is a string. `src/lsp-ids.ts` → `buildIndex` does have this use. Related to RM9.53. The refusal in `test/lsp-id-rename.test.ts` uses a room label before rooms resolve. Here a furniture label reads a resolved edge. No separate card found for this asymmetry.

### F08 · P2 · An unfinished room jumps forward to a function that is out of scope

[future.arch](report/cases/future.arch) • `node report/boundary.mjs future`

With the last dimension missing (`E_PARSE`), the width at (3,23) jumps to [71,72) and shows `let n(v) = …`. Completion there already says `let n = …`. Adding just ` 2000` after `x` changes definition to [17,18) and hover to the outer value. The area is 6 m².

The [language reference](docs/language-reference.md#L571) says “a name must be defined before it is used (no forward references).” At the read, only the outer 3000 is defined, and 3000 × 2000 / 1,000,000 = 6. In `src/lsp.ts`, `bindingAt` on recovered text picks the smallest enclosing scope without checking declaration order, unlike `visible`. This is a recovery case of RM9.560's earlier-read rule. RM9.583 addresses completion, which is already correct here.

### F09 · P2 · A variable named `furniture` turns the next statement into a fixture category

[context.arch](report/cases/context.arch) • `node report/boundary.mjs context`

At the start of `room` (3,2), 202 items, no `room`. Accepting `wc` over the word gives `E_PARSE`. Renaming only the binding and read to `widthValue` gives 55 items including `room`, with no `wc`. Both unedited plans compile. The previous line binds n to 3000. The next statement is a room in both cases. The README places “fixture categories after `furniture`” in the element's category slot.

`src/lsp.ts` → `closesFurniturePrefix` only checks the preceding spelling and excludes `set`, so even a value read triggers the special list in `completion`. No matching card found. RM9.583 concerns a declaration that occurs too late.

### F10 · P2 · A component parameter remains visible just outside the closing brace

[scope.arch](report/cases/scope.arch) • `node report/boundary.mjs scope`

The valid call at (0,57) immediately follows `}`. The 55 suggestions include `n` as “parameter n of c”. Applying it over `c` produces `E_UNKNOWN_COMPONENT`. Adding one space between brace and call yields 54 suggestions at (0,58), without `n`. The call is outside the component in both versions. The README promises parameters “declared in this file that are in scope”.

`src/lsp-scope.ts` → `resolveNames` uses the component span as the parameter scope. `src/lsp.ts` → `visible` uses the inclusive end in `inSpan`, counting the first position beyond the closing brace. RM9.642 concerns scope recovery, but this example parses cleanly. No matching card found.

### K02 · P2 · No workspace definition for a named import

[main.arch](report/cases/main.arch) + [lib.arch](report/cases/lib.arch) • `node report/probes.mjs imports` • `node dist/cli.js describe report/cases/main.arch --json`

With both files open, the call returns `definition=null` and the server publishes `E_IMPORT_NOT_FOUND,E_UNKNOWN_COMPONENT,W_EMPTY_PLAN`. Definition in the library itself gives `[21,22)`. A world containing the library gives `errors=[]`. The CLI reports `"ok": true` and a 6 m² room. The only imported `c` is the component at `lib.arch[21,22)`, the target under the requested workspace behavior.

`editors/vscode/src/server.ts` → `withDoc` supplies one document. `createHandlers.definition` in `editors/vscode/src/handlers.ts` always returns the requesting URI and `src/lsp.ts` → `definition` takes no world. Exact duplicate of [LS.2](docs/backlog.md#ls2--the-editor-does-not-resolve-import--todo), explicitly separated by RM9.53. The extension README says “The editor checks the open file without resolving `import`.”

### K03 · P2 · Find All References is unavailable

[capture.arch](report/cases/capture.arch) • `node report/probes.mjs references`

The initialize result omits `referencesProvider`. A direct `textDocument/references` request returns `-32601 Unhandled method textDocument/references`. For `f` with `includeDeclaration=true` the requested result would contain two locations, declaration `[17,18)` and call `[64,65)`. Rename independently returns these two sites.

`SERVER_CAPABILITIES` and `createHandlers` in `editors/vscode/src/handlers.ts` have no references entry. `editors/vscode/src/server.ts` registers no `onReferences`. No matching card found. RM9.53 covers definition and rename. Find All References is absent from the README feature list, so this is a capability gap.

### K04 · P2 impact · The declared room list permits a self-pair

[pair.arch](report/cases/pair.arch) • `node report/slots.mjs pair`

At (4,21) after `between a and`, the list is `["a","b"]`. Replacing `b` with `a` changes a clean compile to `E_WALL_BETWEEN_NOT_ADJACENT`. The only shared boundary lies at x = 3000 between rooms a and b. A room shares no partition with itself. For compile-safe choices the second slot must exclude a. See [E_WALL_BETWEEN_NOT_ADJACENT](docs/error-codes.md#e_wall_between_not_adjacent).

`src/lsp.ts` → `referenceSlot` and `referenceItems` reuse the full list. No exact card found. RM9.53 is related and `test/lsp-ref-completion.test.ts` explicitly expects “the room ids again” after `and`. This conflicts with the requested stronger property.

### K05 · P2 impact · Switching a fixture category can remove its only source of dimensions

[category.arch](report/cases/category.arch) • `node report/slots.mjs category`

At (0,21) replacing `bed` with each offered category gives **72 failures out of 202**. One example is `sofa` → `E_FURN_SIZE`. The original compiles without a written size. [E_FURN_SIZE](docs/error-codes.md#e_furn_size) requires a positive size, “written, or its kind's catalogued footprint.” The requested property would require offering only the 130 passing choices here, or including dimensions with the others.

`src/lsp.ts` → `closesFurniturePrefix` and `fixtureCategoryItems` list the vocabulary, explicitly including words with no default size. No matching card found. This is a limitation of vocabulary completion under the compile-after-insertion criterion.

## P3 · Incorrect or missing information

### F04 · P3 · The completion line number disagrees with the definition in mixed endings

[lines.arch](report/cases/lines.arch) • `node report/slots.mjs lines` • The script makes the prefix exactly `plan "中😀" {\r\n\t\r\troom id=a`, then LF before the furniture.

At (3,18) the detail is `room · line 2`. Definition returns (2,8)–(2,9), offsets [24,25). CRLF ends line 1, the first tab and bare CR occupy line 2, and the second tab plus `room id=` puts the name at column 8 on **line 3**. The emoji occupies two UTF-16 units. The jump is correct.

`src/lsp.ts` → `declaredNames` takes the lexer line, and `referenceItems` prints it. `src/diagnostics.ts` → `sourceLineBreak` intentionally counts only LF if present. The VS Code handler uses the document line index for locations. No exact card found. RM9.649 and RM9.664a addressed CR-only files. This result concerns the raw document sent by an LSP client.

### F05 · P3 · Hover describes a room id as a built-in function

[hover.arch](report/cases/hover.arch) • `node report/slots.mjs hover`

At (0,19) definition returns [19,22), the declared room `abs`. Hover returns `abs(x) → number` and “Built-in function.” There is one room and zero function calls. Suppress the function help here or describe the room. The extension README defines hover as “documentation for the element or keyword under the cursor.”

`src/lsp.ts` → `hover` falls through to `isBuiltin` without the id check in `definition`. Related to the `constructor` case in RM9.560, but this is a real built-in in the wrong context. No matching open card found.

### F06 · P3 · A comment within an interpolation still gets completion

[comment.arch](report/cases/comment.arch) • `node report/slots.mjs comment`

Immediately after `#x` at (0,63) the list contains `min,max,abs,sqrt,floor,ceil,round,len,str,n`. Replacing `#x` with `#ignored` leaves SVG and describe identical. The README says “Nothing is offered in a comment or a label's own words”. Expect zero items.

`src/lsp.ts` → `completion` checks only outer lexer comments. `textAt` counts braces, while `src/expr.ts` → `parseTemplate` lexes the inner expression separately. **Partial duplicate of completed RM9.561**, isolated here to nested trivia.

### F12 · P3 · Valid statement heads are missing from both completion and hover

[zone.arch](report/cases/zone.arch) • `node report/boundary.mjs zone`
[strip.arch](report/cases/strip.arch) • `node report/boundary.mjs strip`

At (0,11) on the first statement, each request returns `errors=[]`, `count=53`, `offered=false`, `hover=null`, `area=9`. Both statements create a 3000 × 3000 room. [spec.llm.md](spec.llm.md#structure) documents `zone <id> ["Label"] [fill "#rrggbb"] { … }` and `strip <right|left|down|up> at (x,y) gap <mm> …`. The extension README offers keyword completion and “documentation for the element or keyword under the cursor”. Both words belong in a plan body and should have help there.

`src/lsp.ts` → `completion` and `hover` share `SETTING_KW`, `CONTROL_KW` and the element registry. The statement heads fall outside all three. No exact card found. RM9.679 adds the `fill` clause after a zone header, leaving the header word itself uncovered.

## Unconfirmed and client-dependent behavior

### F11 · Possible P3 · An unexpected emoji becomes two diagnostics on half characters

[emoji.arch](report/cases/emoji.arch) • `node report/boundary.mjs emoji` • The script sets the first break to CRLF and the second to LF.

On the raw emoji after the tab, the server publishes two `E_PARSE` messages, `Unexpected character "\ud83d"` on (1,1)–(1,2) and `Unexpected character "\ude00"` on (1,2)–(1,3). The quoted emoji in the title is valid. The bad token is one U+1F600 consuming **two** UTF-16 units. A character-level diagnostic would name 😀 on (1,1)–(1,3). The two published ranges together cover exactly those units. The [language reference](docs/language-reference.md#L6536) explicitly says “let a span cover half an emoji”. The split is confirmed. Whether the UI should combine the markers remains open.

This originates upstream in `src/lexer.ts` → `lexImpl`, which takes a single code unit in its unknown-character branch. `editors/vscode/src/diagnostics.ts` → `lspDiagnostics` and `visibleRange` pass both ranges through. RM9.186 documents offset units and RM9.746 F4 covers syntax errors **inside** strings. No matching card found for this outside-string case.

### Client word ranges and platform coverage

No desktop VS Code or Windows session was available. The wire results verify the server and its edits. For items with no `textEdit`, the actual word boundaries, suffix replacement and suggestion filtering depend on client settings. The insertion counts above use the documented experiment, and do not predict how often a person will see or accept those items. The Windows file system and the editor's line-ending normalization on open were outside this run. No server exceptions remained unexplained.
