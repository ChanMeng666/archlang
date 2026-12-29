# Playground audit · hunt 30

Tested the production build of `f405442b7e857c0c6115d27964a78286b5cf5f1a` on Linux with Node 24.22.3. Only this report and its reproducers change.

**Checkpoint · 1 authored plan exercised, 1 affected, 1 distinct finding.** Count each starting plan once across engines, edits and repeat visits. Match by failure and trigger against [cards.md](docs/plans/product-roadmap/cards.md) before ranking. P1 means lost work or wrong deliverable, P2 a broken operation with recovery, P3 a local presentation or interaction defect.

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
