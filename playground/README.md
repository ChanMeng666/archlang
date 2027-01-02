# ArchLang Playground

A Vite + CodeMirror 6 web app that edits `.arch` source and shows the compiled SVG
floor plan live, entirely client-side. **Not published** — it's a dev/demo app that
consumes the built core (`../dist/index.js`). Deployed at
[playground.archlang.uk](https://playground.archlang.uk).

## Features

- **View mode by default:** a visit opens on the drawing alone (the default example's, written into
  `index.html` at build time by `scripts/gen-static.mjs`, so it is there before any JavaScript).
  The desktop header (ruling PG-D6) is one row: the brand, which is the page's one h1 ("ArchLang
  Playground" as real text; its mark and wordmark link to the docs site, its stamp to this front
  page, and the two links are not counted among the header's controls), the plan gallery, **Source** (edit mode: the editor beside the
  drawing), **Share & export ▾**, **⋯** (More) and **Make your own**. There is no intro band: the page's
  lede, the headline from site-shared/doors.json, is small text at the right of the stage's
  foot, beside the facts line, in the served bytes. `&edit` in the hash
  (`#z=…&edit`, or `#edit`) opens edit mode; `arch link` and the docs' "Open in playground" add it,
  and a link copied here does not. The compiler, the editor, the panels, three.js, the GLB writer
  and the PDF exporter (pdfkit) are their own chunks, loaded on first use (the compiler also when the browser is idle,
  never under Save-Data or 2g).
- **Plan gallery (ruling PG-D2):** the header's one way to choose a plan. Its trigger names the
  plan on screen (`▦ Furnished Flat ▾`); it opens a grid of thumbnail cards under the example
  groups, each card a plan's clean name with any trailing parenthetical as a small grey tag
  (`plan-label.js`), then the playground-only samples ("Try Checks": a plan with one finding, and a plan to edit one room). Every example card is a real
  link to its static page, written into `index.html` at build time, so it works with no script
  and crawlers follow it; with script a plain click opens the plan here (a modified click keeps
  the link's meaning). The arrow keys, Home and End move through the grid, typing filters it by
  name, Escape closes it. Its thumbnails load on the first open, not before. On a phone it opens
  as a full-width two-column sheet.
- **One entry point per function (ruling PG-D3):** view mode has no tab row and no status row; the
  stage's **Plan | 3D** switch is its one view control. `&3d` in the hash (`#z=…&3d`, or `#3d`)
  opens on the 3D preview, the hash keeps it while the 3D preview is on screen, and a full link
  copied then keeps it too (a short link opens on the drawing). Edit mode's output pane has one
  row of four tabs, **Plan · 3D · Facts · Checks**, which replace the switch there: **Facts** is
  Describe and Takeoff (two sections, from the same `describe()` data; the takeoff loads on first
  open), **Checks** is the review findings, Lint (profile, Repair, Suggest, Finish results) and
  Intent. Left and Right move focus, Home and End go to the first and last tabs, and Tab
  leaves the row. Press Enter or Space to open the focused tab. In **Facts**, the access graph
  names the first stair, elevator or escalator that brings you to a floor, even if the floor has
  no outside door. When you arrive this way, balcony doors appear with their rooms. Both the
  graph and Takeoff use the room ID for an empty or omitted label. **Inspect** is disabled
  when 3D refuses a plan or loses its WebGL context.
  The **storey switcher** has one home, top-left on the stage under Plan | 3D, in both
  modes, driving every view. A faded edge indicates more storeys in that direction unless
  forced colors are active. The **status** shows only while the plan is compiling (once that is
  slow enough to notice) or broken, or for a moment after an action: a dismissible notice on the
  stage and a dot on **Source**. Its live region is `#statusLive`, a visually hidden copy of the
  notice's text directly under `<body>`, so it is heard in every layout, the phone's Code view
  included.
- **One menu per kind of action (ruling PG-D5):** **Share & export** opens with **Download PNG**.
  The **Share** group holds Copy short link and Copy full link (with ADR 0034's note beside them),
  **Embed**, Copy SVG, Copy PNG and Image to share (card EMB.4). The **Download** group also offers
  SVG · PDF · DXF · TXT · GLB (GLB is the whole plan, written in the page with its
  note that the browser does not validate it; it works whether or not the 3D view was opened, and
  loads the 3D chunk and the writer on the first click, as PDF loads pdfkit and the core's vector exporter: the same drawing `archlang compile -f pdf` writes, made in the page). **⋯** (More) holds the
  render theme and a11y, **Format / Finish / Saved** (they open the editor first), and the links
  (agents, docs, guide, reference, spec, example plans, npm, GitHub, ArchCanvas). **Make your own**
  holds every way to get a plan of your own and "Continue this plan with your AI": **Open in
  Claude ↗**, **Open in ChatGPT ↗** (the plan's share link in the host's URL, as the note beside
  them says; a plan too long is copied instead; an edit drops them to the bare host) and **Copy for
  LLM**. The stage toolbar is **− + Fit ⛶ · Check for problems · Walking paths**, one row on a phone too.
- **Editor:** syntax highlighting, inline lint (from the compiler's `diagnostics`),
  and **autocomplete** (reuses the core `completion()` language service).
  After a zone id or label, completing `fill` inserts a quoted colour or keeps the one you wrote.
  A room named `zone` can start a new line after `door between` and still get room choices after `and`.
- **Preview:** live SVG with **pan / zoom / fit** and a floating toolbar; a **facts
  strip**, one line from `describe()`: the rooms, the other spaces by the names on the drawing,
  the floor area inside the walls (the Facts tab also has the area to wall centre lines), and why the
  other spaces are not counted as rooms ("Entry is a hall, so it is not counted as a room"; a narrow
  line shows it when it is tapped or focused). **Change a number** has a slider for each number at the
  top of the plan, with one box beside it that shows the value and takes a typed one; and a
  **Walking paths** toggle (Paths) that overlays the human-**circulation** routes
  (`compile(..., { overlays: ["circulation"] })` — entrance→room walks + pinch markers); beside it
  a **Check for problems** toggle (Checks) that rings what compile and lint warn about, as `arch preview --review`
  does (2D only: it leaves with the drawing in the 3D view; in view mode its findings list floats
  over the drawing, in edit mode it is the Checks tab's first section).
  The Checks lists in plan and 3D views and the Lint panel label matched warnings
  **Expected** and strip control characters from the displayed reason.
- **IDE-parity actions:** **Format** (idempotent, comment-preserving source rewrite),
  **Repair furniture** (runs the deterministic `arch repair` corrector and shows the
  change log), and clickable diagnostics.
- **Editor ↔ plan linking** — click a shape to reveal its statement in **Source**, or put the
  caret on a statement to highlight what it drew on the current storey. Hover a room for its area
  and size. Only statements in this file can be selected, even when the plan imports components.
  A stale preview has no highlight.
- **Walls** — any line of a `wall` statement highlights its share of the drawn wall, including
  joined ends and mitred corners. A free end stops at its last point. A thin line follows the
  centreline across openings and overlaps, with dots at the coordinates you wrote. The dots
  keep their size as you zoom. At small scales the light line thins so the purple band stays
  visible. One statement can draw several copies. `walls from rooms` highlights all its walls,
  including courtyard walls and partitions. A fully open boundary has no wall to highlight.
  At overlaps the thicker wall owns the fill and gets the click. For equal thicknesses,
  the drawing settles new and existing walls at square T joints and in-line joints first.
  Drawing order breaks remaining ties. Click inside a dashed demolition
  outline to select that wall, even over a patterned room floor. The room card still opens.
  Doors, windows, furniture and room labels keep their own clicks. A label's line and dot
  select its room even inside the outline. The highlight stays out of downloads.
  The centreline and dots appear as soon as the coordinates arrive. A click previews
  the thickest written run under the pointer. The editor waits for the joined faces
  or the fallback before jumping to the statement.
  Loading the wall module and waiting for its worker share an eight-second limit. A timeout
  during the wall join leaves the centreline and dots available. Click along the written
  run to select it. If the coordinates never arrived, the wall has no highlight. Other
  shapes remain selectable. The playground remembers the last four timeouts by source,
  storey and loaded libraries. Undo or switch storeys to reuse those results without
  another wait. If the module fails to load, click a wall again to retry.
  Only when the worker cannot start does the page compute the centreline and dots
  itself. It never joins wall bodies on the page.
- **Embed:** an **Embed** button builds an `<iframe>` snippet pointing at the
  chrome-less viewer page (`embed.html`), which reads a plan from the `#z=` hash.
- **Persistence & sharing:** autosaved draft + named **snapshot history** in
  `localStorage`; a **compressed permalink** (`#z=` deflate-raw, still reads legacy `#src=`), and
  on request a **short link** (`/s/<id>`, the plan stored on the server; ADR 0034) that opens the
  same plan. `embed.html` reads `#s=<id>` too. Writers emit unpadded base64url. Both inline
  forms also accept standard base64 (`+` and `/`) and optional trailing padding (`=` or `==`)
  from other encoders. Whitespace and other stray characters are invalid. Short-link storage
  still requires unpadded base64url. A leading byte order mark is part of the source.
  An unreadable inline link shows a warning above the saved draft or default plan, or above
  the embedded viewer's demo plan. Oversized links keep their separate size warning.
  Above 1 MiB of UTF-8 source, **Copy full link**, **Copy short link**, **Embed** and
  **Start from this plan** offer **Download .arch** without copying or posting the plan.
  A picked storey survives a reload and a full link
  (`&level=N`). A short link opens the drawing and adds `#level=N` only above the lowest storey.
  The fragment stays in the browser, so every storey shares the same server id. From **All**,
  a full link reopens all storeys in 3D and a short link opens the lowest drawing. A draft
  reopened without a readable plan link remembers a pick only for that draft in that history entry.
- **Live source from a framing page (dev server only):** a page served from this machine
  (`localhost`, `127.0.0.1` or `[::1]`) that frames `npm run dev` can send it the plan with
  `postMessage({ type: "archlang-source", source })`, e.g. on every save of a file it follows. The
  first plan opens fitted to the view; a later one is taken like an edit, so zoom, storey and view
  stay. Once it listens, the playground sends `{ type: "archlang-ready" }` to its parent page, also
  after a reload. A message from any other page or host is ignored. The plan replaces the draft
  saved for that local address. The deployed playground refuses to be framed by another origin
  (`public/_headers`), so the build leaves this out (`live-source.ts`, loaded behind
  `import.meta.env.DEV`).
- **Export (Share & export):** **Download PNG** saves the selected storey's drawing without
  adding a credit line. **Copy PNG** puts it on the clipboard. Exports strip the `data-span`
  annotations, so downloaded files stay clean. **Image to share** previews a PNG
  with one "Drawn with ArchLang" line added under the drawing, which the
  user can turn off before saving. No other export carries a credit (RM-D201). If terrain or
  `keep site` checks fail to load, the drawing stays visible but these exports are blocked.
  If the reader arrives late, the current plan is checked again automatically. Reload to retry
  a failed request. Copy and Download PNG need no further code once a shared plan is open.
- **Layout:** draggable resizable split, Default plus five named render themes, every lint profile `LINT_PROFILES` lists (`src/lint/ruleset.ts`); responsive —
  at ≤900px view mode is the drawing full screen, and edit mode shows one of
  **Code / Plan / 3D / Facts / Checks** at a time under a sticky switcher, its one view control
  there (Checks: the diagnostics over the Checks tab's content), with 44 px touch targets and no
  sideways page scroll. A long row of storeys scrolls inside its own strip to show the selected floor.
- **Phones and performance (`archlang-lab/plans/playground-mobile-perf/`, MP1–MP6, MP8, MP9):**
  - A phone page is one screen tall (`100svh`). The header is at most two rows (one on a phone on
    its side). Text is at least 12 px, and inputs are 16 px so iOS does not zoom.
  - A plain visit compiles nothing at boot. The default plan's drawing, its facts line and its data
    (`#planData`: the source, `describe()` output and the warning count) are written into the page
    by `scripts/gen-static.mjs`. The compiler loads on first use, or is imported, with nothing
    compiled, when the browser is idle. It is never loaded early under Save-Data or 2g. A failed
    load is forgotten, so the next use tries again.
  - In view mode, a shared plan can draw before `describe()` loads, including plans with terrain
    or `keep site`. The page and the compile worker use the same site reader URL. The worker sends
    the facts after the drawing (`html[data-facts="pending"]` until then, `failed` if the chunk
    did not load). If both loads fail, the stage shows both warnings.
  - Every render's compile, describe and lint run in a module Web Worker (`compile-worker.ts`), and
    so does a dragged slider's.
    - Sequence numbers drop stale replies, so the last edit wins.
    - If the worker cannot be made, fails to load, or gives no answer within 8 s, the page compiles
      instead.
    - `html[data-compiler]` says which one is compiling (`worker` or `page`), and
      `html[data-rendering]` marks a render on its way.
    - A render asked for the drawing already on screen, with nothing in flight, compiles nothing.
      So a plan switch compiles once: its own render fits the new plan, and the editor's debounced
      render after it finds that drawing on screen (or still in the worker).
  - The 3D view draws only while it can be seen: not under a dialog, a menu or the Embed sheet, not
    off-screen, not in a hidden tab. Its drawing buffer is capped at 1.5× on touch screens, and a
    lost WebGL context says so and redraws when it is restored.
  - Gallery thumbnails are lean cuts of the `compile()` SVG (`scripts/lean-thumb.mjs`, at most
    16 KB each since ruling SR-D7), cached for a day by `public/_headers`.

The app is written in **TypeScript** (`src/*.ts`). Note that `npm run build` does **not**
typecheck it — Vite strips types with esbuild without checking them. Run `npm run typecheck`
(in this workspace) or the repo-root `npm run typecheck:all` for that; both are in CI. The
typecheck resolves the bare `archlang` specifier to `../dist/index.d.ts`, so build the core
first (`npm run build` at the repo root).

## Module layout (`src/`)

The playground is TypeScript; every module below is `.ts` except the generated grammar.

| File | Role |
|------|------|
| `main.ts` | app entry, the view path (the startup chunk) — modes, the output tabs and the Plan \| 3D switch, the status, render pipeline, permalink, facts, storeys, lazy loading of everything below it |
| `shell.ts` | the header's Source toggle, the Share & export and More (⋯) menus (one open at a time; neither opens a tab) and the Make-your-own dialog (it forwards the sheet's chat links and Copy for LLM to actions.ts) |
| `checks-panel.ts` / `checks-overlay.ts` | the Checks layer (lazy): the review rings over the drawing and their findings list, over the drawing in view mode, docked in the Checks tab in edit mode |
| `level-switcher.ts` / `levels.ts` | the one storey switcher, on the stage under Plan \| 3D |
| `compiler.ts` / `describe-core.ts` | separate chunks for drawing and describing a plan. The main page loads the drawing code on first use or when idle, and the describing code once a plan is drawn (the facts follow the drawing). The embed loads only the drawing code. |
| `keep-measures-core.ts` / `keep-measures-page.ts` | what checks a plan's `keep` statements and draws its tables, in a chunk of its own. The embed loads it for a plan that needs it, and says so if it does not load. |
| `tools-core.ts` / `tools-page.ts` | the main page's door to that chunk, and to a second one that checks an edit before it is offered. The embed offers no edits and never loads the second. |
| `compile-worker.ts` | the compile job (`runCompileJob`: compile, describe, lint for one render request) and its client (`createCompileClient`): a module Web Worker, one request in flight and one waiting, an 8 s watchdog, and the page as fallback (card MP6) |
| `facts-line.js` | the facts line's words, plain JavaScript so `scripts/gen-static.mjs` writes the same line into the served page from Node |
| `edit-mode.ts` | edit mode, loaded on first entry: the editor, diagnostics, Describe (the Facts tab), Lint (Repair, Suggest) and Intent (the Checks tab) |
| `editor-setup.ts` | CodeMirror instance: extensions, theme, linter, completion |
| `arch-language.js` | **GENERATED** by `scripts/gen-grammars.ts` — StreamLanguage + linter. **Do not hand-edit** (CI fails on drift); edit `src/grammar/tokens.ts` and run `npm run gen:grammars`. |
| `arch-completion.ts` | CodeMirror `autocompletion` over the core `completion()` (hand-written) |
| `preview.ts` / `pan-zoom.ts` | SVG preview + circulation Paths overlay; CSS-transform pan/zoom/fit controller |
| `interact.ts` | hover-room tooltip + click-to-source (annotated shapes and wall hits) |
| `wall-paths.ts` / `wall-overlay.ts` | on-demand `resolvePlan` worker for the selected storey, joined wall hit testing and the screen-only overlay |
| `source-mark.ts` / `mark-span.ts` / `mark-live.ts` | Map the caret and line endings to source ranges and mark the statement in the editor and drawing. The built-in drawing and live renders report whether they import other files. With imports, links require a matching local declaration on the visible storey. |
| `actions.ts` | header actions: **Format**, **Finish** (core `finish()`, one undo step, log in the Checks tab's Lint section) and Saved (More); **Repair furniture**; the Share & export menu's copy-link, **Embed**, Copy SVG / PNG and the downloads (GLB through the 3D chunk and `glb-export.ts`); the sheet's **Open in Claude / ChatGPT** and **Copy for LLM** |
| `llm-prompt-text.ts` / `llm-prompt.ts` | the **Copy for LLM** payload (source + `describe()` facts with courtyard assumptions + diagnostics), loaded with `describe()`; the short chat prompt and chat-host URL of **Open in Claude / ChatGPT** |
| `make-own.ts` | the Make-your-own sheet (lazy): the doors from `site-shared/doors.json`, "Continue this plan with your AI" (the chat links, their note, **Copy for LLM**), the two top asks |
| `glb-note.ts` | the GLB note's words beside Share & export → GLB (startup-safe: no writer, no three.js) |
| `embed-snippets.ts` | the Embed dialog's iframe and Markdown snippets (an example's hosted drawing, or a plain link) |
| `embed.ts` / `viewer.ts` | the chrome-less `embed.html` page and its viewer runtime |
| `facts-strip.ts` / `describe-panel.ts` / `takeoff-panel.ts` / `lint-panel.ts` / `intent-panel.ts` / `diagnostics-panel.ts` | the `describe()`/`lint()` fact & diagnostic panels (the facts line; the Facts and Checks tabs' sections; the diagnostics drawer) |
| `mobile-views.ts` | the ≤900px Code / Plan / 3D / Facts / Checks view switcher of edit mode, which replaces the tab row there (`main[data-mview]`; each view but Code opens its tab) |
| `share.ts` | reads inline `#z=` deflate-raw permalinks and legacy `#src=` on both pages |
| `embed-share.ts` | fetches stored plans for `#s=<id>` short links and supplies the embedded viewer's short attribution |
| `share-attribution.ts` / `shared-notice.ts` | the playground's gallery check and the dismissible strip for attribution or a failed link |
| `share-write.ts` | writes a link: the `#z=` encoder, the `&edit` mode flag and the `&3d` view flag; asks the Worker for a short link |
| `preview3d.ts` / `plan3d.ts` / `glb-export.ts` | the 3D preview (lazy: three.js and archlang-3d), the plan → Mesh3D path it shares with Share & export → Download GLB, and the GLB writer (its own lazy chunk) |
| `social-png.ts` | Share & export → Image to share: the PNG with an optional credit band, previewed in a dialog (its own chunk) |
| `embed-dialog.ts` / `embed-snippets.ts` | Share & export → Embed: the dialog (its own chunk) and the snippets it offers |
| `press-core.ts` / `press-panels.ts` | what Format, Finish, Repair and the DXF and TXT downloads run, and the panels Finish and Repair fill, loaded on the press or when their menu opens |
| `raster-export.ts` | PNG rasterisation and the download helper behind Share & export |
| `pdf-export.ts` | Download PDF's lazy door: the core's vector `toPdf` on pdfkit's browser build, with the bundled face |
| `snapshots.ts` / `storage.ts` | named snapshot history UI + defensive `localStorage` helpers |
| `gallery.ts` / `plan-label.js` | the header's plan gallery (opens a plan in place, marks the current one, filters, keyboard), and the label → name + tag split it shares with `scripts/gen-static.mjs` |
| `examples.ts`, `escape.ts` | example plans, HTML-escape helper |
| `live-source.ts` | dev server only: takes the plan from a local page that frames the playground (`archlang-source` messages) |
| `styles/*.css` | the shell's styles, split by concern: `tokens.css` (the shared "Compile Boundary" brand tokens, byte-identical with the docs site), `chrome.css` (the cool light source-world header + the compile-seam divider), `editor.css`, `panels.css` (sheet-world output panels), `embed.css` (the chrome-less viewer) |

## The Worker (`worker/`)

The site is static assets plus one script, `worker/index.ts` (`main` in `wrangler.jsonc`), which
runs only for `/s/*` and `/api/*` (`assets.run_worker_first`): short links, stored in Workers KV
(`worker/app.ts`, `worker/share-core.ts`), and their 1200×630 card images, `/s/<id>.png`
(`worker/preview.ts`: the plan's `compile()` SVG rasterised by `@resvg/resvg-wasm` with the core's
Roboto; ADR 0034, `docs/hosting-and-domains.md`). wrangler
bundles it at deploy, against the built core. Locally: `wrangler dev --local` from this directory
after `npm run playground:build`; never `wrangler deploy` (CI deploys).

## Run

```bash
# from the repo root
npm run build                      # build the core into dist/ (the playground imports it)
npm install --prefix playground
npm run dev --prefix playground    # dev server with HMR
# or: npm run build --prefix playground && npm run preview --prefix playground
```

`vite.config.js` aliases `archlang` → `../dist/index.js`, so rebuild the core
(`npm run build`) after changing `src/`.

## How highlighting works — StreamLanguage, not Lezer

`src/arch-language.js` provides a CodeMirror 6 `StreamLanguage` that mirrors
`src/lexer.ts` token-for-token, plus a `HighlightStyle` and a `linter`.

The implementation plan floated a **Lezer** grammar. We deliberately use
`StreamLanguage` instead, because:

- ArchLang's lexer is **hand-written** (the single source of truth). A Lezer LR
  grammar would be a *second*, parallel definition that silently drifts from the
  real lexer.
- A correct LR grammar for the full language (expressions, points, dimensions,
  `let`/`component`) is brittle: a parse error anywhere degrades highlighting,
  whereas the stream tokenizer is robust and only ever classifies tokens.
- The acceptance — *highlighting + inline lint from `diagnostics`* — is fully met
  by `StreamLanguage`, with far less machinery and no grammar-compilation step.

The tmLanguage grammar in [`../editors`](../editors) covers the static
GitHub/TextMate highlighting case; this StreamLanguage covers the live editor.

## Lint

`archLinter()` runs `compile(source).diagnostics` and maps each `Diagnostic`'s
`span` (source offsets) to an editor range with its severity and `code`. Errors
keep the last good SVG preview; warnings render and annotate.
