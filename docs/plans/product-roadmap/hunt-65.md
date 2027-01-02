# HUNT-65: the published 1.91.0, by every other way in

A search for errors only; no code is changed. Nothing was run from the source tree. What was run is what an outsider gets
on 2027-01-02: from npm `@chanmeng666/archlang` 1.91.0, `@chanmeng666/archlang-mcp` 0.2.82, `@chanmeng666/archlang-3d` 0.24.0,
`@chanmeng666/archlang-markdown` 0.4.1 and `@chanmeng666/arch-plan` 0.1.7; from PyPI `archlang` 1.0.0; and the live pages of
`archlang.uk` and `playground.archlang.uk`. "Since" was tried on 1.90.0, MCP 0.2.81, 3D 0.23.0 and `arch-plan` 0.1.6.

**No two ways in drew a different plan.** There are nine findings. One is a check that says less through one door than through
another, one is a build that stops, and the rest are messages, figures and examples. All that could be tried on the older
versions is in them too, so none is a loss 1.91.0 brought.

## Findings

### 1 · Two answers for one plan, P2 · MCP `lint` does not say that it skipped the checks

```arch
plan "One" {
  room id=r at (0,0) size 3000x3000 label "Ward 7"
  walls from rooms exterior 200 partition 100
  door on r.bottom at center width 900
}
```

- **CLI** (`archlang lint one.arch`): `lint coverage: skipped room checks, reachability, privacy checks, daylight and room
  contents for 1 room with no classified use ("Ward 7").`, then `✓ ok`. With `--json` the same is in `coverage`.
- **MCP** (`lint` with the same text): `{"ok":true,"diagnostics":[],"source_hash":"…"}` and nothing else.
- **Expected:** the MCP reply says it too, at least when something was skipped. An agent with no shell has no other way to
  learn it, and the tool's own description says "`ok:true` with an empty list means no warning".
- **Why it matters:** write `uses bedroom` on the same room and `lint` reports `W_BEDROOM_NO_WINDOW`. The empty list means
  "not looked at", and only one of the two doors says so.
- **Also:** `validate` is silent about it through both doors, in JSON and in words. That is the command both guides call the
  gate.
- **How often:** in 38 repository examples with two statements taken out, 29 CLI replies carried `coverage` and no MCP reply did.
- **Since:** MCP 0.2.81 or earlier.
- **Known?** No card found.

### 2 · A build that stops, P2 · The library in a Cloudflare Worker

```js
import { compile } from "@chanmeng666/archlang";
export default {
  fetch: () => new Response(compile(`plan "S" { room at (0,0) size 3000x2000 }`).svg),
};
```

- **Actual:** `wrangler dev` (4.177.0) with a new `wrangler.toml` stops: `Could not resolve "fs"` and `Could not resolve "url"`.
- **Expected:** it builds, or [Embed](https://archlang.uk/embed) has a row for it. The table "What the bundler needs for a
  browser build" names Vite, webpack, Next.js, Rollup and esbuild, and no page of the docs says what a Worker needs.
- **What works:** `compatibility_flags = ["nodejs_compat"]`. With it `compile`, `describe`, `lint` and `toDxf` all run.
  Wrangler's own message names the flag, so a reader can get there.
- **Cause:** the PNG and PDF exporters load the two Node modules, the same two the esbuild row is about.
- **Since:** 1.90.0 or earlier (the same two errors from esbuild, which wrangler uses).
- **Known?** No card found. `packages/mcp-worker` has its own build and does not meet this.

### 3 · A message that cannot be used, P2 · The 3D command does not say where a plan is wrong, and sends you to another program

```arch
plan "B" {
  room id=a at (0,0) size 4000x0 label "A"
}
```

- **Actual** (`archlang3d build b.arch`, and the same for `view` and `elevation`): ``E3D_PLAN_ERRORS: The plan does not resolve
  (E_ROOM_SIZE); fix it with `arch validate` first.``
- **Expected:** the line and the sentence, as `archlang compile` gives them: `Room "a" must have a positive size`, at 2:3. And a
  command that exists: `npx archlang validate b.arch`.
- **Followed as written:** on Linux `arch validate b.arch` runs the coreutils program and prints `arch: extra operand
  'validate'`. The core's own help and its `doctor` both warn of that. After
  `npm i -g @chanmeng666/archlang-3d` alone there is no `archlang` command either, only `archlang3d`.
- **In `--json`** the message is there, with a `span` in characters and no line.
- **Since:** 3D 0.23.0 or earlier.
- **Known?** No card found. Finding 7 of [HUNT-63](hunt-63.md) is about `--help` of the same command, which is still so.

### 4 · A message that cannot be used, P3 · MCP `edit` refuses with one word where the CLI gives a sentence

Take this plan and call `edit` with `room: "a"`, `old: "3000"`, `set: "size.w=3.2m"` and the right `expected_hash`:

```arch
plan "A" {
  room id=a at (0,0) size 3000x3000
}
```

- **Actual:** `{"ok":false,"error_kind":"arguments","written":false,"reason":"invalid-literal", …}`, with no `error`.
- **Expected:** the sentence the CLI prints for the same refusal.

  | `reason` | What the CLI adds | What MCP adds |
  |---|---|---|
  | `invalid-literal` | widths are whole millimetres above zero, in digits only | nothing |
  | `changed-number` | --old is not the number written now: read the plan again | nothing |
  | `room-id` | no single room is written with this `id=`: write a unique `id=` on the room first | nothing |
  | `unsupported-field` | --set takes `size.w=` and the new width; no other field can be edited | nothing |
  | `parameter` | the width reads the name `W`: pass `--via W` | `"parameter":"W"`; the tool's description explains it |
  | `lock-changed` | a locked element would change, and which | the ids |
  | `unsupported-shape` | (not compared) | only a rectangle with its own `at` and `size` can be edited |

- **Since:** MCP 0.2.81 or earlier.
- **Known?** No card found.

### 5 · A wrong kind of value, P3 · The library says nothing, or something unrelated

```js
import { readFileSync } from "node:fs";
import { compile } from "@chanmeng666/archlang";

compile(readFileSync("plan.arch"));          // TypeError: s.charCodeAt is not a function
compile(source, { theme: "blueprint" });     // the default colours, no diagnostic
compile(source, { theme: "nope" });          // the same
```

- **The first** is the usual slip in Node: `"utf8"` left out. Expected: a `TypeError` that says the source must be a string.
  `undefined` gives `Cannot read properties of undefined (reading 'length')`.
- **The second** is how `<arch-plan theme="blueprint">` and the language's own `theme blueprint` are written. The
  library wants `THEMES.blueprint` and drops a string. `<arch-plan>` does answer: `unknown theme "nope" (known: blueprint, mono, …)`.
- TypeScript refuses all three, so this reaches only those who write JavaScript.
- **Python, the same slip:** `archlang.compile(b"…")` raises `AttributeError: 'bytes' object has no attribute 'encode'`.
- **Since:** 1.90.0 or earlier.
- **Known?** No card found.

### 6 · Advice already followed, P3 · "Install pdfkit" where pdfkit is installed

- **Steps:** `npm install @chanmeng666/archlang`, which brings `pdfkit` and `@resvg/resvg-js` into `node_modules`, then call
  `toPdf(scene)` or `renderPng(scene)` in a page, or in a Worker with `nodejs_compat`.
- **Actual:** `PDF export needs the optional dependency 'pdfkit'. Install it: npm install pdfkit`, and the same for PNG.
- **Expected:** that this export needs Node. [The JavaScript page](https://archlang.uk/javascript) says so ("PNG and PDF output
  are the exceptions"); the message sends the reader to do what is done.
- **Since:** 1.90.0 or earlier.
- **Known?** No card found.

### 7 · Text · The standalone element is more than twice the size the docs give

| File | Docs | Measured |
|---|---|---|
| `https://archlang.uk/arch-plan.standalone.js` | about 1.5 MB, about 520 KB gzipped | 3,584,219 bytes, 1,333,534 with `gzip -9` |
| `dist/arch-plan.standalone.js` of 0.1.7 | the same | 3,297,724 bytes, 1,215,554 with `gzip -9` |

- **Where:** `docs-site/embed.md` and `packages/web-component/README.md`. A reader chooses between the two builds by this
  figure. A figure a build writes would not go stale.
- **Since:** 0.1.6 or earlier (3,218,546 bytes).
- **Known?** No card found.

### 8 · Text · MCP answers name commands the caller may not have

- `impact` with `set: "Q=1"` answers `` `--set Q=…`: "Q" is not a top-level `let` of this plan ``, and its `fix` says to "compare two whole
  files with `archlang impact plan.arch --against old.arch`". The tool has `set` and `against` of its own.
- `E_PARSE`, the commonest error there is, says "Compare the statement against `archlang spec`'s one line for that keyword". The tool
  for that is `reference`.
- `repair` on a text that does not parse: "fix the syntax errors first (`archlang compile --json`)".
- **How often:** of the 361 codes `explain` answers through MCP, 41 name a shell command or a flag in their cause or fix. A few of
  them can only come up on the command line.
- **Since:** MCP 0.2.81 or earlier.
- **Known?** In part. RM9.162 put the long guide (`archlang://context`) into the words of the tools. The diagnostics were not in it.
  Finding 8 of [HUNT-63](hunt-63.md) is the same matter in Python.

### 9 · Text · The JavaScript page's examples stop in a `.ts` file

- **Steps:** paste either program of [the JavaScript page](https://archlang.uk/javascript) into a `.ts` file and check it with `strict`.
- **Actual:** it stops at `toDxf(scene)`, `toPdf(scene)` and `renderPng(scene)`: `Argument of type 'Scene | undefined' is not assignable to
  parameter of type 'Scene'`. The first one also asks for the types of `studio`'s parameters, as any JavaScript would.
- **Expected:** the type is right, since a plan with errors has no scene. The page calls them Node scripts, and
  further down says the package has TypeScript types. An `if (!scene)` would serve both. Without it, in the second program a mistake in the
  plan gives `Cannot destructure property 'width' of 'scene' as it is undefined` and not the mistake.
- **Since:** 1.90.0 or earlier, by its declarations.
- **Known?** No card found.

## Seen, not counted

- `compile -o plan.xyz` in the CLI writes SVG under that name, and `archlang3d build -o plan.xyz` a GLB. Both say `wrote` or `✓`.
- The Markdown plugin takes `output: "png"` as `"svg"`, and `as: "image"` on the markdown-it side does nothing. TypeScript was not asked.
- `validateIntent(source, { roms: 2 })` in the library is `ok: true` with nothing checked. The CLI and MCP refuse it with
  `/roms: unknown key`. `docs/intent.md` does show `intentFromJson` first, which refuses it.
- `archlang3d schema scene3d` prints an `$id` whose address is a 404, where those of Plan JSON and Intent open. The
  [schema policy](design/schema-policy.md) allows it: an `$id` is a name.
- MCP `describe` with `select: "foo"` asks "did you mean "ok"?".
- MCP `compile` draws a PNG 256 wide for `width: -1` and 4096 wide for `width: 99999`. The size is in the reply, and the table in the README says
  the range is clamped.
- Diagnostics of CLI `validate --json` carry a `stage` that those of MCP `validate` do not.
- `npx archlang` stops with "could not determine executable to run": that npm name is somebody else's, as `short-names/README.md` says.
- `require("@chanmeng666/archlang")` stops with `No "exports" main defined`. The embed page says it will. `await import()`
  works from CommonJS, in JavaScript and in `.cts`.

## What agreed

- **One plan, many exits.** The CLI and the MCP server on 38 damaged examples, one in four of them with a BOM and CRLF:
  `describe`, `suggest`, `reroll` and `ast` the same, `lint` apart from finding 1. On 33 more, `validate` apart from `stage`,
  and the plans that `finish`, `repair` and `fmt` write. On one plan the library gives the same SVG, `describe`, `lint` and DXF in Node and in
  Chromium, and Python the same SVG as the CLI.
  The hosted MCP server and the local one answered six tools alike on one plan.
- **Global and in a project.** The same SVG and the same GLB, `npx` with the scoped names, and `archlang-mcp` and `archlang-3d` through `npx`. `doctor` is right in both.
- **MCP, with the SDK's own client.** All 18 tools with good arguments, about 60 calls with wrong ones, every resource. 200 calls sent at once came
  back each with its own answer. After a cancelled call, and after 15 of 30 waiting calls were cancelled, the server went on. Texts of 1.5 and
  4.3 MB, and a message over 16 MiB, did what the README says. The `while` that never ends was refused.
- **Bundlers.** Vite 8.4.6, webpack 5.114.5, Rollup 5.2.1 and esbuild 0.28.2 with the settings on the embed page; also an esbuild CommonJS bundle for Node.
- **Types.** All names declared for `archlang` (274), `/link`, `/share`, `archlang-3d` (145), `/glb` and `/node` exist, and none is missing. Every package
  passes TypeScript 7.1.2 with `skipLibCheck` off. The results of `compile`, `describe`, `lint`, `finish`, `repair` and `applyFixes` on
  the shipped examples, whole and damaged, were held to schemas made from the declarations. The only differences came from the schema tool: how it reads
  `LevelSummary`, and `undefined` in a list, which JSON writes as `null`.
- **`<arch-plan>`.** Four builds (npm and the site, slim and standalone) with 12 elements each: by URL, in a `<pre>`, in a script, with errors, a missing
  file, themes, levels, empty. All as the embed page says. `render` fires after each change.
- **The embed page and the playground.** Links made by MCP `link` open the plan. A plan with errors shows them. A link cut short says so.
- **Markdown.** VitePress 1.6.4, Astro 7.5.8 and Docusaurus 3.10.2, set up by copying the README, draw both good plans and show the error of the third.
- **3D.** Every command of the README but video, with good and bad arguments; the same GLB on Node 18 and 22. Exit codes as written.
- **Python.** `level`, `timeout`, an empty text, a BOM, Chinese labels, a PATH without Node, four calls at once.
- **Node 18.** The core, the MCP server and the 3D `build` run on 18.20.8.
- **Examples in the docs.** Every whole `js` and `ts` program in the README, `docs/` and the docs site that needs no page to draw in runs, given a plan where it asks for one.

## What was not done

- jsDelivr could not be reached from here. The slim element was tried with the published package, bundled, in place of its `+esm` file, so
  what jsDelivr makes of 1.91.0 is not known. The demo page showed its "could not load" message, as it should then.
- Windows and macOS. Next.js, and bundles that carry PNG or PDF fonts. The GitHub Action. Video. VS Code. ChatGPT, claude.ai and other MCP hosts.
- An older npm with the Python package. An alternative registry.
- The repository's own tests, e2e and benchmarks; they are CI's.
