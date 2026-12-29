# Playground audit · hunt 30

Tested the production build of `f405442b7e857c0c6115d27964a78286b5cf5f1a` on Linux with Node 24.22.3. Changes are limited to this report, browser scripts and screenshots.

**16 drawings, 11 affected.** Nine drawings exposed **9 distinct new issues** (6 P2, 3 P3). Two other drawings each exposed one issue grouped with existing roadmap work. One intermittent console message remains unconfirmed. No P1 observed.

I compared triggers and outcomes against [cards.md](docs/plans/product-roadmap/cards.md) before ranking the remaining failures. Multiple manifestations of one cause share an entry. P1 means lost work or a wrong deliverable, P2 a broken operation with recovery, P3 a local presentation or interaction defect. Finding IDs are stable across pushes.

## Replay

Run from the repository root. The scripts serve only the local static build on an ephemeral loopback port, use fresh browser contexts and print observations. The harness prints seed 30. Inputs, coordinates and keystrokes are fixed, with no random sampling. A zero exit means the interaction completed. Compare stdout to the expected result below to check a fix.

```sh
npm ci
npm run build
npm run playground:build:only
npx playwright install chromium firefox webkit
node report/completion.mjs
```

Prefix commands with `BROWSER=firefox` or `BROWSER=webkit` for those engines. Use `CHROMIUM=/path/to/chromium` to select a local executable. Tested system Chromium 156.0.8078.79 (Playwright's Chromium CDN returned 403), Firefox 157.0 and WebKit 27.2. WebKit used Debian 13 runtime libraries unpacked locally, including libGLESv2, with `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1` because the system library cache omits local libraries.

## What ran

Each row counts only observed failures on the named checks. Repeated loads, edit and undo sequences, changing line endings, multiple levels and extra browsers do not increase the count. T10 and T15 are different documents with 10 and 15 storeys. The bundled gallery selection counts as one drawing and is referenced only by its picker name. The additional diagnostic-only input R exercises contribution and recovery (17 source cases including R).

| Drawing | Checked in `report/` | Findings |
| --- | --- | --- |
| A | completion, keys, links, inspect, drop | F01, F05, F06, F08 |
| I, L | links | F02 on both |
| D | links, including an imported fixture | None observed |
| S | arrivals | F03 |
| B | walls, files | F06 at 390 px |
| W, C | walls | None observed |
| T10, T15 | narrow, zoom | F04, F06 on both |
| J | inspect, strip | F07 with CRLF |
| K | strip | F09 |
| P, Two-bed flat | drop | None observed |
| G | leader | D01 |
| H | blank | D02 |

Run the whole audit from a shell after the build above. `files.mjs` uses Poppler's `pdftotext`. Set `SHOTS=1` only when refreshing the selected Chromium screenshots. A stock Playwright browser installation with its host dependencies needs no local WebKit override.

```sh
set -e
for engine in chromium firefox webkit
do
  for case_name in completion links arrivals narrow keys inspect strip leader blank files drop walls
  do
    BROWSER="$engine" node "report/$case_name.mjs"
  done
done
node report/zoom.mjs
```

All three engines ran the 390 px cases. Only Chromium ran the real 200% browser zoom check. In headless Firefox, 3D reported `THREE.WebGLRenderer: Error creating WebGL context.` It exercised the no-model state. F07 and F09 were verified in Chromium and WebKit only.

## New findings

### F01 · P2 · Completing a keyword inside itself breaks valid source

[Run](report/completion.mjs) `node report/completion.mjs` on all three engines. Put the caret at `ro|om`, Ctrl+Space, select **room** with the arrow keys and press Enter. Then Ctrl+Z.

```arch
plan "A" {
  room id=a at (0,0) size 3000x2000
}
```

```text
word 13 17 room caret 15
accept room -> roomom id=a at (0,0) size 3000x2000 1 error.
Showing the previous plan.
undo room id=a at (0,0) size 3000x2000 stale 0
```

Expected one `room` and zero errors. [The editor contract](src/lsp.ts#L868) says “An editor can request the identifier span with `onWord`, reusing this same tokenization for its replacement range.” Replacing [13,17) with the same four characters preserves this plan. [archCompletionSource](playground/src/arch-completion.ts#L37) receives both endpoints from `completion` but passes the end to CodeMirror only for dotted names and certain single suggestions. Here it replaces [13,15) and leaves `om`. Undo works.

**Card check** · No exact match. RM9.561 covered doubled dotted prefixes, RM9.583 subtraction and RM9.664a room edge suffixes. This is a bare statement keyword with no punctuation.

### F02 · P2 · A local identifier named `import` disables editor ↔ plan navigation

[Run](report/links.mjs) `node report/links.mjs`. On each engine place the caret inside `room`, return to line 1 and click the room floor at (2400,1000) mm. [Screenshot](report/identifier.png).

```arch
plan "I" {
  room id=import at (0,0) size 3000x2000
}
```

```text
ordinary 13:46 marks 2 clicked room id=a at (0,0) size 3000x2000 card Jump to source
identifier 13:51 marks 0 clicked plan "I" { card No source location is available for this room.
variable 33:70 marks 0 clicked plan "L" { card No source location is available for this room.
library fixture plan "D" { marks 0
library 52:85 marks 2 clicked room id=a at (0,0) size 4000x3000 card Jump to source
```

Expected the local polygon to highlight and a click to select line 2, range [13,51). The [playground README](playground/README.md#features) says “click a shape to reveal its statement in **Source**, or put the caret on a statement to highlight what it drew on the current storey.” This source contains zero import statements. A variable called `import` causes the same failure. The control using the bundled bathroom component correctly ignores a library fixture and selects the local room.

[hasImport](playground/src/mark-span.ts) matches a standalone word anywhere in code. [sourceRanges](playground/src/compile-worker.ts) checks actual AST imports and supplies no import map here. [marksIndex and spanOf](playground/src/mark-live.ts) then reject even the current file's spans.

**Card check** · No match. RM9.240(9) concerns jumps into imported shapes, RM9.692 and RM9.725 concern wall selection. This plan has neither an import nor a wall.

### F03 · P2 · Facts asks for an exterior door on a reachable upper floor

[Run](report/arrivals.mjs) `node report/arrivals.mjs` on any of the three engines. Open Facts, switch from L1 to L2 and expand Raw describe JSON. [Screenshot](report/stairs.png).

```arch
plan "S" {
  level 1 {
    room id=a at (0,0) size 5000x5000
    wall exterior thickness 150 { (0,0) (5000,0) }
    door id=inlet at (1200,0) width 900 wall exterior
    stair id=s at (2000,1000) size 1000x3000 dir up
  }
  level 2 {
    room id=b at (0,0) size 5000x5000
    stair id=s at (2000,1000) size 1000x3000 dir down
  }
}
```

```text
L1 [ 'adepth 1 · ↔ 840 mm' ]
L2 {"entrances":[],"hasEntrance":false,"edges":[],"rooms":[{"id":"b","depthFromEntrance":1,"reachable":true,"bottleneckClearWidth":1000}]}
cards 0 No way in from outside — add a door on an exterior wall the street reaches to model reachability.
```

Expected one reachable room **b**, depth 1, clear width 1000 mm. The only way in is through the ground floor door and the matching stair stops. [Analysis](docs/analysis.md#L896) says “the upper storey of a house with one front door reads `false`” for `hasEntrance`, and “each arrival room that a shaft a person arrives by there (below) stops in, at either end, is `reachable` at `depthFromEntrance: 1`”. [renderAccessGraph](playground/src/describe-panel.ts#L27) returns early on that first boolean, hiding the modeled route and prescribing a door that is unnecessary. The JSON is correct.

**Card check** · Related to RM9.528(3), which fixed `hasWayIn` in lint. The remaining failure is specific to the Facts renderer. No card found for that renderer.

### F04 · P2 · Plan and Facts push upper storeys off the page

[Run at 390 × 844](report/narrow.mjs) `node report/narrow.mjs` on all three engines. [Run at 200%](report/zoom.mjs) `node report/zoom.mjs` in full headless Chromium. The latter uses a fresh profile with browser zoom level log(2) / log(1.2), a 1280 × 900 window and no viewport override. It measured 640 × 406 CSS pixels, device pixel ratio 2, visual viewport scale 1. [390 px screenshot](report/level-10.png).

```arch
plan "T" {
  level 1 { room id=a at (0,0) size 3000x2000 }
  level 2 { room id=a at (0,0) size 3000x2000 }
  level 3 { room id=a at (0,0) size 3000x2000 }
  level 4 { room id=a at (0,0) size 3000x2000 }
  level 5 { room id=a at (0,0) size 3000x2000 }
  level 6 { room id=a at (0,0) size 3000x2000 }
  level 7 { room id=a at (0,0) size 3000x2000 }
  level 8 { room id=a at (0,0) size 3000x2000 }
  level 9 { room id=a at (0,0) size 3000x2000 }
  level 10 { room id=a at (0,0) size 3000x2000 }
}
```

Ten levels put a **whole** button out of view. The wider zoom case repeats the same room up to L15. Output columns give CSS viewport width, DPR, last button and its horizontal edges, centre hit tests, group overflow and body scroll width.

```text
plan 390 1 L10 428 472 visible centers 8/10 visible 476
facts 390 1 L10 428 472 visible centers 8/10 visible 476
3d 390 1 L10 474 518 visible centers 3/11 auto 390
plan 640 2 L15 658 702 visible centers 14/15 visible 706
facts 640 2 L15 658 702 visible centers 14/15 visible 706
```

Expected page width ≤390 and ≤640 respectively. [Layout](playground/README.md#L101) promises “44 px touch targets and no sideways scroll.” The first left edge is 14, so L10 starts at 14 + 9 × (44 + 2) = 428. Tab and Enter reached L10, shifting the view. [mountLevelSwitcher.set](playground/src/level-switcher.ts) builds one row. [chrome.css](playground/src/styles/chrome.css#L539) leaves `.lv-group` unconstrained. The bounded scroller in [walk3d.css](playground/src/styles/walk3d.css#L507) and [panels.css](playground/src/styles/panels.css#L2442) only applies with 3D active.

**Card check** · No switcher overflow match. RM9.445 is about the room card, RM9.720 about finding PNG. RM9.240(11) asks for device coverage.

### F07 · P2 · Show source from 3D loses the selection on CRLF links

[Run](report/inspect.mjs) `node report/inspect.mjs` on Chromium or WebKit. Open directly in 3D without the editor, Inspect → choose room a → Show source. The script runs this same text with LF and CRLF, each in a fresh context. [CRLF result](report/crlf.png).

```arch
plan "J" {
  wall exterior thickness 150 { (0,0) (3000,0) }
  room id=a at (0,0) size 3000x2000
}
```

```text
LF   [ true, 'room id=a at (0,0) size 3000x2000', '  room id=a at (0,0) size 3000x2000' ]
CRLF [ false, '', 'plan "J" {' ]
```

The three fields are editor focus, selection and active line. Expected the same line 3 selection in both. Counting characters gives [64,97) in CRLF and [62,95) in the editor after two CRs are removed. [The position mapping contract](playground/src/mark-span.ts#L126) says “Source opens on LF text even when a shared drawing was made from CRLF.” [inspectionDock.source](playground/src/inspect3d.ts#L228) hands the original text and range to the [3D source callback](playground/src/main.ts#L1543), which requires literal equality with the new editor document before calling `selectRange`. The [2D handler](playground/src/edit-mode.ts#L274) maps line endings with `spanInText`.

**Card check** · No match. RM9.664a and RM9.708 concern rewriting source. This failure occurs without editing. Firefox could not create a WebGL context for this comparison.

### F09 · P2 · A room in a strip loses both directions of 3D navigation

[Run](report/strip.mjs) `node report/strip.mjs` in Chromium or WebKit. Put the caret inside the line 4 room, use **Find in 3D**, then pick room a in Inspect. The control J (F07, LF) places the same room directly. [Screenshot](report/strip.png).

```arch
plan "K" {
  wall exterior thickness 150 { (0,0) (3000,0) }
  strip right at (0,0) gap 0 height 2000 {
    room id=a size 3000
  }
}
```

```text
plan "J" 2D 62:95 room id=a at (0,0) size 3000x2000
Find L1 · Room · a ready
Show source 1
plan "K" 2D 107:126 room id=a size 3000
Find Choose an element… Place the cursor on an element drawn in 3D.
Show source 0 No local declaration for this part.
```

Expected **Find in 3D** to select a and one **Show source** button targeting [107,126). [Language reference](docs/language-reference.md#L2236) says “`strip` is pure sugar: it expands to ordinary absolute-placed rooms during resolve”. The [inspection test](playground/e2e/preview3d.spec.ts#L2437) requires both directions for room floors. The only floor is 3 × 2 = 6 m² in either case. Saving K as `strip.arch` and running `npm run cli -- describe strip.arch --json` also returned `"ok": true`, room a and `"area_m2": 6`.

[statements and detail](playground/src/inspect-data.ts#L101) index nested bodies and conditional branches but skip `strip.rooms`. Without a matching statement, the local range is lost. Both [locate and the Show source action](playground/src/inspect3d.ts#L297) depend on that range. Compare [sourceRanges](playground/src/compile-worker.ts#L407), which visits each strip room for 2D imports.

**Card check** · No exact match. [RM9.494](docs/plans/product-roadmap/cards.md#rm9-494) covered the same index for conditional branches. Here the skipped AST field is the strip's room list. F07 has a working button and fails later, after newline normalization.

### F05 · P3 · Output tabs do not move focus with the arrow keys

[Run](report/keys.mjs) `node report/keys.mjs` on all three engines. Use this same minimal file for F05 and F06.

```arch
plan "A" {
  room id=a at (0,0) size 3000x2000
}
```

Focus Plan in the desktop Output view tablist and press Right. Refocus Plan and press Tab.

```text
Right tab-preview tab indices [ 0, 0, 0, 0 ]
Tab tab-preview3d
```

Expected Right to focus 3D and Tab to leave the tablist. The [WAI-ARIA tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/#keyboardinteraction) specifies “Moves focus to the next tab” for Right Arrow. The controls remain reachable through repeated Tab presses. [index.html](playground/index.html#L403) declares a tablist with four tabs. The [tab loop in main.ts](playground/src/main.ts#L216) handles clicks and selection, with no arrow navigation or roving tab index. Compare the tab handling in [make-own.ts](playground/src/make-own.ts#L302).

**Card check** · No match. RM9.522 covers diagnostic rows. Gallery Escape and room-list Escape returned focus to `planPicker` and `ri-toggle` respectively.

### F06 · P3 · The shared-plan Dismiss button has half the promised target height

[Run](report/keys.mjs) `node report/keys.mjs` on F05's three-line plan via a shared hash. With Plan active at 390 × 844 all three engines report `Dismiss [ 69, 22 ]`. [The same measurement with touch enabled](report/narrow.mjs) is `Dismiss 69 22`. On B the [wall script](report/walls.mjs) records the same 69 × 22 px. The T15 zoom case gives 69 × 21 CSS px. The button is visible in the [F04 screenshot](report/level-10.png).

Expected width and height ≥44 CSS px per [Layout](playground/README.md#L101), so 22 px of height are missing. [createSharedNotice](playground/src/shared-notice.ts#L81) uses `.shared-notice-dismiss`. [panels.css](playground/src/styles/panels.css#L281) pads it by 3 px vertically and raises the narrow text size without a target minimum. The [existing size check](playground/e2e/layout.spec.ts#L225) includes the separate status dismiss button.

**Card check** · No match for the shared notice. RM9.522's narrow-screen issue concerns 3D warnings.

### F08 · P3 · Inspect is enabled when 3D has refused the plan

[Run](report/inspect.mjs) `node report/inspect.mjs` on any of the three engines. The first case is the wall-free file below, opened in 3D. Click Inspect. [Screenshot](report/refused.png).

```arch
plan "A" {
  room id=a at (0,0) size 3000x2000
}
```

```text
refused No 3D preview: The plan has no walls, so there is nothing to raise. Inspect visible true enabled true
Inspect expanded false panel visible false
```

Expected zero actionable inspection buttons while there is no model. [ARIA button guidance](https://www.w3.org/WAI/ARIA/apg/patterns/button/) says “When the action associated with a button is unavailable, the button has aria-disabled set to true.” [refuse](playground/src/preview3d.ts#L686) unbinds the dock and hides the other model tools. [inspectionDock.bind and open](playground/src/inspect3d.ts#L192) leave the launcher enabled but return immediately without a binding. Refusing the wall-free model is expected.

**Card check** · No match. RM9.353 addresses inspection UX broadly, RM9.522 deals with warnings obscuring controls.

## Existing cards and related cases

### D01 · P3 · Clicking a room label's dot selects the demolition wall

**Exact match** · [RM9.725, first bullet](docs/plans/product-roadmap/cards.md#rm9-725). Excluded from new findings.

[Run](report/leader.mjs) `node report/leader.mjs` in all three engines. Click the centre of the leader dot for Equipment. [Selected wall after closing the room card](report/leader.png).

```arch
plan "G" {
  room id=a at (0,0) size 300x400 label "Equipment"
  room id=b at (300,0) size 4000x3000
  wall partition thickness 200 status demolish { (150,0) (150,1200) }
}
```

```text
dot true 13:62
selected [ '  wall partition thickness 200 status demolish { (150,0) (150,1200) }' ]
```

Expected line 2. The dot at (150,200) mm belongs to room a, range [13,62), and lies in the wall's 50–250 mm horizontal band. [The README](playground/README.md#L81) says “Doors, windows, furniture and room labels keep their own clicks.” [The scene definition](src/scene.ts#L239) identifies this circle as the end of the label leader. [mountInteract](playground/src/interact.ts#L252) treats all non-text room marks as floor hits. [wallAt](playground/src/wall-overlay.ts#L11) then wins over the dot's own span.

### D02 · P3 · An empty label leaves the Facts room unnamed twice

**Related card, counted conservatively with existing work** · [RM9.590(4)](docs/plans/product-roadmap/cards.md#rm9-590) records the inconsistent empty-label fallback in core functions. These two playground renderers were outside the listed files. Both expose that same convention, counted once here.

[Run](report/blank.mjs) `node report/blank.mjs` on all three engines. Open Rooms with Enter, Escape, then Facts. Compare the access card and Takeoff row before and after removing just `label ""`. [Screenshot](report/blank.png).

```arch
plan "H" {
  room id=a at (0,0) size 3000x2000 label ""
  wall exterior thickness 150 { (0,0) (3000,0) }
  door at (1500,0) width 900 wall exterior
}
```

```text
Rooms a
access [ '' ] takeoff [ '', '10000', '9850', '5.78' ]
omitted access [ 'a' ] takeoff [ 'a', '10000', '9850', '5.78' ]
```

Expected the identifier a in both places. The [playground's roomName](playground/src/room-facts.ts#L34) defines “The room's name: its label, else its id.” [Analysis](docs/analysis.md#L274) says “An empty label names no room.” The sole source room has perimeter 2 × (3000 + 2000) = 10000 mm, so this is its row. [renderAccessGraph](playground/src/describe-panel.ts#L30) and [mountTakeoff.update](playground/src/takeoff-panel.ts#L177) each use `r.label ?? r.id`, which keeps the empty string.


## Additional observations

- [Files](report/files.mjs) · `node report/files.mjs` requires Poppler's `pdftotext`. Chromium, Firefox and WebKit downloaded two levels each in SVG, PNG, PDF and DXF. L1/L2 raw JSON gave centreline areas 12 and 6 m² (4000 × 3000 and 3000 × 2000 mm). With the appropriate wall marked in each storey, SVGs contained the selected room and neither `data-span` nor `pg-wall-mark`. Nonblank PNGs measured 4000 × 3254 and 4000 × 3080. PDF text read “LEVEL 1 — Lower” and “LEVEL 2 — Upper”. With a 150 mm wall on the upper edge, L2 net is 3 × (2 − 0.075) = 5.775 m², printed as 5.8. Both DXFs contained AC1015 and EOF. Each had exactly one closed `A-AREA` polyline. The independent shoelace calculation on its four vertices returned `12` and `6` m² respectively, with XDATA `["a","A"]` and `["b","B"]` ([DXF contract](docs/language-reference.md#L6279)). These spot checks cover identity, geometry and content. They leave individual pixel and CAD rendering differences open.
- There is no file picker or JSON download button in this build. The script parses **Facts → Raw describe JSON** and intercepts Copy short link on loopback. All three engines produced exactly one POST with source identical after inflation. No live service was contacted. The first WebKit PNG run blocked its own blob through the test harness. Restricting the route filter to HTTP(S) resolved that artifact.
- [File drop, gallery and contribution](report/drop.mjs) · `node report/drop.mjs` in all three engines. A synthetic DataTransfer drop into the cleared editor loaded plan P from a CRLF .arch file, normalized newlines and showed 4 × 2 = 8 m². Ctrl+Z after Format and Undo after switching to the bundled Two-bed flat restored P. For R the chord is 3000 mm, longer than the 1000 mm diameter, deliberately triggering a diagnostic. Cancel sent zero requests. Send made one locally intercepted request with `contribute: true` and identical source. Diagnostic Undo and reload both returned P. This covers client payloads only.
- [Wall hits](report/walls.mjs) · `node report/walls.mjs` in all three engines. On B at 1360 and 390 px the point (3100,900) through timber selected the dashed wall, path `M0 900L4000 900`. Moving to the room marked four SVG nodes. Switching storeys cleared that selection. The exterior wall on L2 selected `M0 0L3000 0` from either side. Deleting the last brace cleared stale highlights and Ctrl+Z restored L2. On W, a 100 mm standing wall covers the middle of a 200 mm demolition wall. At y=700 the standing wall won, at y=780 only the demolition wall remained. On C the room text kept its own click.

## Unconfirmed

- **U01** · One WebKit run of `BROWSER=webkit node report/walls.mjs` logged `ResizeObserver loop completed with undelivered notifications.` A repeated run with the same B, W and C inputs (in [building.mjs](report/building.mjs) and [walls.mjs](report/walls.mjs)) completed without this message. No wrong selection or layout failure tied to that event. No isolated input, responsible callback or severity established. Excluded from counts.
