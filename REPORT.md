# Playground audit · hunt 30

Tested the production build of `f405442b7e857c0c6115d27964a78286b5cf5f1a` on Linux with Node 24.22.3. Only this report and its reproducers change.

**Checkpoint · 7 authored plans exercised, 3 affected, 2 distinct findings.** Count each starting plan once across engines, edits and repeat visits. Match by failure and trigger against [cards.md](docs/plans/product-roadmap/cards.md) before ranking. P1 means lost work or wrong deliverable, P2 a broken operation with recovery, P3 a local presentation or interaction defect.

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
