# Editor audit of ArchLang 1.80.0

Tested `c46b0d14a83b48662c330ecaf4a7b727dd92441f` (origin/main at checkout) on Linux, Node 24.22.3, npm 11.19.1. This branch contains only this report and two local scripts. No product files changed.

**Fourteen findings.** The first four deserve attention before relying on automated edits. An accepted rename changes the room's inferred use, a line-ending mismatch corrupts a workspace edit, and two preferred fixes can leave more compiler errors than the input. The one exception below escapes a public API. The server catches it and continues serving requests.

## Replay

Run from the repository root. The scripts use the built public API and the bundled VS Code language server over stdio. They keep documents and edits in memory. No running editor or network service is required after setup.

```sh
npm ci --no-audit --no-fund
npm run build
npm run build --prefix editors/vscode
timeout 150s node --max-old-space-size=512 report/scan.mjs --examples --spans
node report/repro.mjs positions
node report/repro.mjs
```

Each finding also has a standalone command below. It prints the complete input as a JSON string and the relevant response fields. The two long runs of `k` are displayed as counts. Positions are zero-based UTF-16, with the end excluded. For example, `1:8–11` covers three units on the second line. A code list under `compile` includes warnings. The scripts report mismatches as data, so a successful process exit alone says nothing about correctness.

### Coverage and independent checks

The two sweeps generated **2,921 distinct inputs**. Individual replays, recompiled edits, alternate cursor positions and repeated runs are excluded. Counts apply only to the selected input families.

| Inputs | Check | Observed |
| ---: | --- | --- |
| 256 | Two placements on one storey, a same-named room on another. Render the intended source directly for each of three renames. Compute bounding boxes with signed extents and quarter turns. | All 768 sets of edits and resulting boxes matched. Included 0/90/180/270°, x/y mirrors and no mirror, Chinese plan and storey names, empty labels, comments, and both ends of tokens. |
| 256 | Predict the vocabulary word boundary in each qualified room id. Check `describe().rooms[].uses` against that prediction. | 170 accepted changes of use with missing or empty labels. The 86 named controls held. |
| 256 + 256 | Compare distances to a semicircle and a straight wall by hand. Check a straight-wall midpoint separately. | All 256 competing-wall fixes introduced an error. All 256 straight midpoints matched. |
| 192 | Set the wall height to sill − 1, sill, or sill + 1 mm. Use both explicit and default sills. Apply the preferred action and ask again. | 128 invalid results. Of these, 107 offered a preferred edit identical to the current text. |
| 256 | Use a one-argument outer function and two-argument inner one. Check scope, parameters, exact rename sites and interpolated labels. | 256 wrong signatures and 256 premature loop variables. Definitions, edits and labels matched. |
| 1,305 | Truncate or splice at seeded offsets, including non-ASCII identifiers, unfinished strings, ranges and nested expressions. Probe depths 255/256/257, coordinates around ±33,554,432 mm and a 120,000-character comment. Check spans against the original string. | Five inputs produced out-of-bounds spans. Three ended at an opening quote and two at a backslash. No exception in this set. See the separate length probe in finding 6. |
| 144 | Send real requests. Calculate positions from known line prefixes and apply returned edits using `TextDocument.applyEdits`. Compare to a freshly generated document. | All 48 LF and 48 CRLF cases passed. All 48 CR-only cases missed definition, hover and rename. |

After removing plan titles and normalizing line endings, the core sweep alone still contained **2,729 distinct bodies**. The first six rows use `report/scan.mjs` with xorshift32 seed `0x5eed0505` and a uniqueness assertion. The last uses `report/repro.mjs positions`. No run timed out or exhausted memory under the stated limits. I tested server messages and applied edits, without driving the VS Code UI.

**Duplicate screen.** I used `npm run -s lookup` for roadmap and backlog ids and `git grep` across `docs/backlog.md` and all six tracked `cards.md` files, including Chinese terms. Related records excluded from the count are LS.1, LS.2, M.11, NR.4, RR.2, SR.13, PS0.24, RM9.53, RM9.186, RM9.436, RM9.458, RM9.524, RM9.538, RM9.551, RM9.560, RM9.561, RM9.564 and RM9.583. PS0.24 was read directly in the plan-soundness table. Renaming a binding to a name already in use is explicitly allowed by `src/lsp.ts:811–812`.

## Findings

### 1. Renaming an empty-label room inside a placed component changes its use

**Wrong result · silent.** Run `node report/repro.mjs use`.

```arch
plan "P" {
component c() { room id=kitchen at (0,0) size 3000x3000 label "" }
place c() as west at (0,0)
}
```

**Observed.** Rename `kitchen` to `x_kitchen`. The server replaces `1:24–31`. Both compiler diagnostic lists are `[]`. In both the public API and CLI `describe`, the room changes from `["west.kitchen",[]]` to `["west.x_kitchen",["kitchen"]]` (id, uses). Lint adds `W_ROOM_NO_FIXTURE` and `W_HABITABLE_NO_WINDOW`.

**Expected.** Refuse with a reason and no edits. The rename promise in `editors/vscode/README.md:36` excludes a room that “would be read differently under the new id”. An empty label gives the room its id as its name (`src/element-name.ts:5–15`). The id is qualified in an instance (`docs/language-reference.md:622–623`). The underscore separates words while the dot stays in the first token (`src/vocabulary.ts:33–39`).

**Cause and fix.** `src/lsp-ids.ts:116–121,235–243,415–423,452–460` tests the two local names and compares resolver diagnostics and reference positions. Both local names read as kitchen. The actual reader uses the full id (`src/analyze/room-uses.ts:20–22`). Compare `readAs` on every affected unlabelled room's resolved id before and after, pairing by instance, storey and declaration. Test both rename directions, two differently transformed placements, an omitted label, `label ""` and a nonempty label.

### 2. CR-only line endings send the use edit to the declaration line

**Wrong result · corrupts source.** Run `node report/repro.mjs cr`. The exact string is `"plan \"P\" { let w = 3000\rroom at (0,0) size w x 3000\r}"`.

**Observed.** Definition at `1:19` is `null`. Renaming at `0:15` to `side` returns `0:15–16` and `0:43–44`. The protocol document library clamps the latter to the end of line 0. The result contains `let side = 3000side` and still has `size w x 3000`. Diagnostics change from `[]` to `[E_PARSE,E_UNKNOWN_REF]`.

**Expected.** Definition should target `0:15–16`. The second edit belongs at `1:19–20`. See `editors/vscode/README.md:35–36` and the server's own `TextDocument` implementation, `node_modules/vscode-languageserver-textdocument/lib/umd/main.js:307–322`, which recognizes CR, LF and CRLF.

**Cause and fix.** Both conversions in `editors/vscode/src/diagnostics.ts:68–95` count only LF. Use the document's `positionAt` and `offsetAt` in the adapter, reusing one document per request. Test all three terminators with emoji before the declaration, an interpolation and an actual workspace edit. This fails independently of NR.4's lexer rule for a trailing kind word.

### 3. Lowering the head to the sill keeps the original error and adds another

**Wrong result · preferred quick fix.** Run `node report/repro.mjs head`.

```arch
plan "P" {
wall id=w exterior thickness 200 height 900 { (0,0) (4000,0) }
window on w at center width 900 head 2100
}
```

**Observed.** `[E_OPENING_ABOVE_WALL]` leads to a preferred `head 900` replacement. Recompile gives `[E_SILL_ABOVE_HEAD,E_OPENING_ABOVE_WALL]`. The next preferred edit replaces `head 900` with `head 900`. The hand-written control `sill 0 head 900` gives `[]`.

**Expected.** Withhold the head-only fix when there is no height strictly above the sill and at or below the wall. The default sill is 900, equality leaves no opening, and the head must fit the host (`docs/language-reference.md:5156,5436–5437`). A machine-applicable edit must be “safe to apply unattended” (`docs/adr/0011-machine-applicable-fixes.md:37–39`).

**Cause and fix.** `src/datum.ts:345–366,382–396` resets the invalid pair to defaults during recovery, then offers the wall height without checking the actual sill or progress. Require the proposed head to exceed the effective original sill and to change the written value. Test 899, 900 and 901 mm with the default sill, plus explicit sills and a second action request. RM9.551 covers the separate sill removal or exchange action.

### 4. The preferred off-wall fix measures an arc by its chord

**Wrong result · preferred quick fix.** Run `node report/repro.mjs arc project` for both manifestations.

```arch
plan "P" {
wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 2000 cw }
wall id=y partition thickness 100 { (0,-1000) (4000,-1000) }
door sliding at (2000,-400) width 900
}
```

**Observed.** The preferred fix for `W_DOOR_OFF_WALL` is `door sliding on w at 50% width 900`. It introduces `E_DOOR_KIND_CURVED`. The manual `on y at 50%` compiles with `[]`. In the second probe, keep only the arc and replace the door with `window at (1500,-500) width 900`. The preferred `37.5%` lands at (1234.633, −1847.759) mm.

**Expected.** The straight wall is 600 mm away. The semicircle is 2,000 − 400 = 1,600 mm away and cannot host that door. The chord is just 400 mm away. For the window, the ray from (2000, 0) through (1500, −500) is 45° into a 180° sweep. Its projection is at **25%**, (585.786, −1414.214) mm. See `docs/language-reference.md:2088–2091,2509–2512` and the single-nearest-wall rule in `docs/adr/0011-machine-applicable-fixes.md:37–42,71–75`.

**Cause and fix.** `src/fix-producers.ts:190–207,212–226,250–266` uses straight segments both to choose a wall and to compute a percentage. Use `distPointToWallSegment` and `segmentLength` from `src/geometry.ts:451–453,490–492`, plus the closest point's clamped angular distance along the sweep. Withhold preferred status if the host is incompatible or the nearest point is ambiguous. Pin both examples and a mixed straight/arc chain.

### 5. Completing the room part of a valid edge deletes the edge

**Wrong result.** Run `node report/repro.mjs edge`.

```arch
plan "P" {
room id=bay at (0,0) size 3000x3000
furniture chair against bay.top size 400x400
}
```

**Observed.** At `2:26` (after `ba`), the `bay` item replaces `2:24–31` with `bay`. Applying this edit turns `against bay.top` into `against bay`. Compilation changes from `[]` to `[E_FURN_AGAINST]`.

**Expected.** A room-name candidate should replace `2:24–27`, leaving `.top`. The grammar requires `against <room>.<edge>` (`docs/language-reference.md:2651,2740`). Mid-word completion is supported in `src/lsp.ts:693–697`.

**Cause and fix.** `editors/vscode/src/handlers.ts:173–178,223–233` uses the whole dotted range for every candidate. `src/lsp.ts:649–661` returns bare room ids here. Choose the range per item and slot. Keep full replacement for `s1.landing` (RM9.561), and preserve an existing edge suffix for a room suggestion. Test actual accepted edits inside `bay.top` and `door on bay.top`.

### 6. A long identifier throws during rename on unfinished input

**Crash of the API call.** Run `node report/repro.mjs long32767 long32768`. The complete input generator is `'plan "P" {\nlet ' + 'k'.repeat(n) + ' = 1\nroom at ('`. Rename at offset 15 to `u`.

**Observed.** At 32,767 letters the API returns one edit `[15,32782) → u`. At 32,768 it throws `SyntaxError` with suffix `/g: Regular expression too large`. The bundled server returns JSON-RPC `-32603` and answers the next hover request. The threshold is for the tested Node version.

**Expected.** The unrelated incomplete room contains no use of the old name. Return the declaration edit `[15,32783) → u` or a controlled refusal. See `src/lsp.ts:808–821,827–838` for the public result contract and `test/lsp-rename.test.ts:313–325` for errors involving other names.

**Cause and fix.** `src/lsp.ts:907–910` interpolates the entire identifier into a regular expression whenever any unread text exists. Use fixed-size boundary checks on literal matches or scan identifier tokens in those spans, including interpolations. Test both lengths on an incomplete statement, with the old name present and absent in unread text, and check the actual RPC response.

### 7. A comment makes a resolved room reference look uneditable

**False positive.** Run `node report/repro.mjs against`.

```arch
plan "P" {
room id=bay at (0,0) size 3000x3000
furniture chair against # bay
 bay.top size 400x400
}
```

**Observed.** Definition on `bay.top` finds `1:8–11`. Renaming to `pod` returns `-32803` with “Not renamed: a reference to "bay" has no position that can be edited.” Changing just `# bay` to `# ---` returns the two correct edits. Both the original and a manual rename preserving the comment compile with `[]`.

**Expected.** Edit `[19,22)` and `[78,81)` only. Comments are never references (`src/lsp-ids.ts:11–15`, `editors/vscode/README.md:36`).

**Cause and fix.** `src/elements/furniture.ts:132–137,364–366,1405–1414` records the precise edge token but also reads the datum through the entire clause. `src/lsp-ids.ts:86–94,169–176,192–195` finds a second spelling in raw comment text and blocks the name. Use the recorded edge token for the lookup and retain the broader span for diagnostics. Test the comment above and an unrelated `let bay` used in `offset bay`.

### 8. Starting a component on the plan's opening line leaks its private ids

**Wrong result.** Run `node report/repro.mjs scope`.

```arch
plan "P" { component c() { room id=lo at (0,0) size 3000x3000 }
room id=bay at (0,0) size 3000x3000
furniture chair in bay centered size 400x400
}
```

**Observed.** Completion just before `bay centered` gives `["lo","bay"]`. Substituting `lo` changes a clean compile to `[E_PLACE_REF]`.

**Expected.** Only `["bay"]`. The component is never called. The editor promises ids in their own component or level (`editors/vscode/README.md:34`). See also `src/lsp.ts:491–500,624–630` and `test/lsp-ref-completion.test.ts:61–84`.

**Cause and fix.** `src/lsp.ts:513–524,635–640` identifies a block by the first token of the line containing its opening parenthesis. That token is `plan`. Identify the owner by the local `component NAME (` token sequence and matching parenthesis, independent of preceding statements. Test this example with and without a line break before `component`, also while the last statement is incomplete.

### 9. The loop variable is offered while its own range is being evaluated

**Wrong result.** Run `node report/repro.mjs loop`.

```arch
plan "P" {
let n = 2
for i in 0..n { column at (i*1000,0) size 200x200 }
}
```

**Observed.** At the start of `n` after `..`, the variable items are `["let n = …","for i in …"]`. Replacing the upper bound by `i` changes `[]` to `[E_UNKNOWN_REF]`.

**Expected.** Only `n` is bound there. `src/ir/expand.ts:674–698` evaluates the iterable before binding each item in the child scope. The completion contract only offers names in scope (`editors/vscode/README.md:34`).

**Cause and fix.** `src/lsp-scope.ts:206–211` assigns the entire statement span to the loop variable and `src/lsp.ts:762–770` uses that span for availability. Record the body bounds separately. Check completion before the upper bound and inside the body, including an outer variable also named `i`. This concerns the offered list even when binding resolution works.

### 10. Signature help picks the outer function while definition finds the inner one

**Wrong result.** Run `node report/repro.mjs signature`.

```arch
plan "P" {
let f(a) = a
if true { let f(x,y) = x+y room at (0,0) size f(1000,2000) x 3000 }
}
```

**Observed.** At `2000`, the sole signature is `let f(a)`, with parameter `a` and `activeParameter: 1` outside the list. The callee's definition is `2:14–15`. Compilation gives `[]` and the room is 3,000 mm wide.

**Expected.** `let f(x, y)`, with `y` active. Inner bindings shadow outer ones, and a one-argument function could not accept both arguments (`docs/language-reference.md:523–524,547–560`, `editors/vscode/README.md:38`).

**Cause and fix.** `src/lsp.ts:1052–1058,1068–1075` retains a spelling and checks components and the first matching function globally. Keep the callee position and use the resolved occurrence for a parsed call. For a partial call, choose the nearest visible binding of the right kind. Test nested functions of unequal arity, a same-named component and a cursor just after the comma.

### 11. A published lint warning has an applicable edit but no quick fix

**Wrong result.** Run `node report/repro.mjs lint`.

```arch
plan "P" {
room at (0,0) size 3000x3000 label "Powder"
}
```

**Observed.** With default settings the server publishes `W_ALIAS_MATCH`. Public `lint` supplies `alias-uses`, machine-applicable, inserting ` uses wc` at `[54,54)`. An explicit full-document quick-fix request with the published diagnostics returns `[]`. The manual insertion compiles cleanly and clears this warning.

**Expected.** Offer the single preferred action to add `uses wc`. See the live diagnostics and quick fixes in `editors/vscode/README.md:32,39`, “The LSP surfaces the same suggestions as quick-fixes” in `docs/adr/0011-machine-applicable-fixes.md:79–82`, and the fix in `src/lint/rules/alias-match.ts:75–85`.

**Cause and fix.** `editors/vscode/src/diagnostics.ts:115–118` publishes compile and lint findings, while `src/lsp.ts:980–1007` projects only resolution diagnostics. `editors/vscode/src/server.ts:107–110` passes no lint setting to actions. Share the existing action projector with enabled lint results, keeping range checks, file guards and the single-preferred rule across both sources. Test lint enabled and disabled and re-request after accepting the fix.

### 12. The server omits its rewrite action from initialization

**Wrong result · protocol metadata.** Run `node report/repro.mjs kinds`.

```arch
plan "P" {
column at (0,0) size 200x200
column at (1000,0) size 200x200
column at (2000,0) size 200x200
}
```

**Observed.** Initialization advertises `{"codeActionKinds":["quickfix"]}`. An explicit request restricted to `["refactor"]` returns `refactor.rewrite` with the title “Re-roll 3 statements into a `for` loop”. Applying it yields column x coordinates `[0,1000,2000]`.

**Expected.** Advertise `["quickfix","refactor.rewrite"]` or a covering parent. The shipped protocol declaration defines the list as “CodeActionKinds that this server may return” (`node_modules/vscode-languageserver-protocol/lib/common/protocol.d.ts:2548–2555`). The client uses this as `providedCodeActionKinds` (`node_modules/vscode-languageclient/lib/common/codeAction.js:94–95`). The observed defect is the inconsistent handshake. Menu visibility was not tested.

**Cause and fix.** Add `CodeActionKind.RefactorRewrite` to `editors/vscode/src/handlers.ts:94` to match lines 324–336. Keep the automatic-request cost guard. Update `editors/vscode/test/handlers.test.ts:87` and `editors/vscode/test/stdio.test.ts:140` to require coverage of every kind returned on explicit invocation.

### 13. An unfinished string can push a diagnostic beyond the document

**Wrong result · position.** Run `node report/repro.mjs eof escape`. Both inputs end immediately at the displayed character, with no trailing newline.

| Input | Length | Raw compiler result | Published end of the missing-brace range |
| --- | ---: | --- | --- |
| `plan "P" { room at (0,0) size 1 x "` | 35 | `E_TYPE [34,36)` | `0:36` |
| `plan "P" { let x = "\` | 21 | `E_PARSE [19,22)` and `[22,22)` | `0:22` |

**Expected.** Use `[34,35)` for the first string, `[19,21)` for the second and a zero-width EOF position at 35 or 21. A span is a “half-open range … into the source string” (`src/diagnostics.ts:11–15`). The protocol clamps a character past line length (`node_modules/vscode-languageserver-types/lib/umd/main.d.ts:112–113`), so clients can mask the wire overrun. No crash occurred in these two probes.

**Cause and fix.** `src/expr.ts:673–676` adds a closing quote even when absent. `src/lexer.ts:366–369,382–385` advances twice for a final backslash. `editors/vscode/src/diagnostics.ts:98–105` widens even an EOF point past the physical line. Use the actual token end, guard escape consumption at EOF, and widen only when a source character exists on that line. Pin both raw spans and published ranges, also on an empty last line.

### 14. Keyword documentation is incomplete and gives the loop meaning of furniture placement

**Wording and missing suggestions.** Run `node report/repro.mjs hover`.

```arch
plan "P" {
height 3000
level 1 {
room id=bay at (0,0) size 3000x3000
furniture chair in bay centered size 400x400
}
}
```

**Observed.** The plan compiles with `[]`. Hover returns `null` on both `height` and `level`. Neither is in the plan-level completion list. Hover on `in bay` says “Separates the loop variable from its iterable in a `for`.”

**Expected.** Offer and describe the default storey height and the storey block. In this clause `in` names the room that owns and positions the chair. See `editors/vscode/README.md:33–34`, `docs/language-reference.md:67,5050–5052,2773–2778`.

**Cause and fix.** `src/lsp.ts:55–84,289–293,746–747` uses static keyword maps. Add the missing entries and choose the meaning of `in` using the enclosing statement. Test both keywords in a clean plan, and compare the furniture hover with a genuine `for i in 0..2`.
