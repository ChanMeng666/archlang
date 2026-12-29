# Playground audit · hunt 30

Tested the production build of `f405442b7e857c0c6115d27964a78286b5cf5f1a` on Linux with Node 24.22.3. Only this report and its reproducers change.

**Checkpoint · 11 authored plans exercised, 7 affected, 8 distinct findings.** Count each starting plan once across engines, edits and repeat visits. Match by failure and trigger against [cards.md](docs/plans/product-roadmap/cards.md) before ranking. P1 means lost work or wrong deliverable, P2 a broken operation with recovery, P3 a local presentation or interaction defect.

## Replay

Run from the repository root. The scripts serve only the local static build on an ephemeral loopback port, use fresh browser contexts and print observations. All cases are fixed (seed 30). A zero exit means the interaction completed. Compare stdout to the expected result below to check a fix.

```sh
npm ci
npm run build
npm run playground:build:only
npx playwright install chromium firefox webkit
node report/completion.mjs
```

Prefix commands with `BROWSER=firefox` or `BROWSER=webkit` for those engines. Use `CHROMIUM=/path/to/chromium` to select a local executable. Tested system Chromium 156.0.8078.79 (Playwright's Chromium CDN returned 403), Firefox 157.0 and WebKit 27.2. WebKit used Debian 13 runtime libraries unpacked locally, including libGLESv2, with `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1` because the system library cache omits local libraries.

## Confirmed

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

Expected Right to focus 3D and Tab to leave the tablist. The [WAI-ARIA tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/#keyboardinteraction) specifies “Moves focus to the next tab” for Right Arrow. This is a keyboard convention, not a claim that the controls are entirely inaccessible. [index.html](playground/index.html#L403) declares a tablist with four tabs. The [tab loop in main.ts](playground/src/main.ts#L216) handles clicks and selection, with no arrow navigation or roving tab index. Compare the tab handling in [make-own.ts](playground/src/make-own.ts#L302).

**Card check** · No match. RM9.522 covers diagnostic rows. Gallery Escape and room-list Escape returned focus to `planPicker` and `ri-toggle` respectively.

### F06 · P3 · The shared-plan Dismiss button has half the promised target height

[Run](report/keys.mjs) `node report/keys.mjs` on F05's three-line plan via a shared hash. With Plan active at 390 × 844 all three engines report `Dismiss [ 69, 22 ]`. [The same measurement with touch enabled](report/narrow.mjs) is `Dismiss 69 22`. The button is visible in the [F04 screenshot](report/level-10.png).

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

## Additional observations

- [Files](report/files.mjs) · `node report/files.mjs` requires Poppler's `pdftotext`. Chromium, Firefox and WebKit downloaded two levels each in SVG, PNG, PDF and DXF. L1/L2 raw JSON gave centreline areas 12 and 6 m² (4000 × 3000 and 3000 × 2000 mm). SVGs contained the selected room and no `data-span`. Nonblank PNGs measured 4000 × 3254 and 4000 × 3080. PDF text read “LEVEL 1 — Lower” and “LEVEL 2 — Upper”. With a 150 mm wall on the upper edge, L2 net is 3 × (2 − 0.075) = 5.775 m², printed as 5.8. Both DXFs contained AC1015, A-AREA, the expected room ID/label pair and EOF. This checks content and identity, not every pixel or CAD entity.
- There is no file picker or JSON download button in this build. The script parses **Facts → Raw describe JSON** and intercepts Copy short link on loopback. All three engines produced exactly one POST with source identical after inflation. No live service was contacted. The first WebKit PNG run blocked its own blob through the test harness. Restricting the route filter to HTTP(S) resolved that artifact.
