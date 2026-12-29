# First use on the public sites

[PS-F1](../product-roadmap/cards.md#ps-f1) · Stage 0 · 11 December 2026

An automated operator could change a room and recover on all 12 specified paths.
**No first-time visitors were observed.** Whether someone understands the drawing,
discovers either edit control or can read the new dimension unaided remains open.
The 11 December walkthrough covered the existing interface. Its timings describe
the operator's actions. A separate performance experiment follows below.

## What to watch first

- From [First Room](https://playground.archlang.uk/examples/first-room.html),
  choose **Open in the editor**. The plan opens with **Source** off. At 1280, 390,
  320 and 640 CSS pixels the operator had to expose the source separately. All
  50 static pages link to a full plan fragment without the edit flag. Keep this
  distinct from a shared link deliberately opened for viewing.
- On a phone, try **Source** before assuming the creation sheet is a blocker.
  It needs no sheet scrolling. **Make your own → Edit this plan here** is below
  four other choices. Both routes worked. Watch which one a visitor looks for.
- Ask what changed. On the 320 px view the new dimension had a 5 px high text
  box at the initial fit. Being inside the viewport says little about legibility.
  Watch for zooming, reading the outer dimension or trusting the old picture after an error.
- A reader who finds the units on the reference page has completed a lookup.
  Leaving there provides no evidence of a failed edit.

These are questions for the next observation. No page has qualified for a PS-F2
change based on these measurements alone.

## Repeating the task with net room labels

Keep the measurements below as the original baseline. For a new observation,
record the deployed revision and check its area basis first. Under RM-D203
the **First Room** bedroom label shows **13.6 m² → 15.0 m²** net for the
same edit. Use these labels for steps 1–4 on that build. Undo restores 13.6 m².
The old labels of 15.1 and 16.6 m² round the centreline areas.

Verify before scoring. Run
`archlang describe examples/showcase/first-room.arch --json --select rooms`
and repeat on a copy with only `4200x3600` changed to `4600x3600`.
Compare `net_area_m2` (13.60 → 14.96) with `area_m2` (15.12 → 16.56).
Compile both sources and check the displayed labels. Keep the original
timings separate from observations on a different build.

## What counts as success

Start with either the [home page](https://archlang.uk/) or the
[Playground](https://playground.archlang.uk/) in a fresh context. Keep the
two starting points separate. The operator followed a known route. Do not show
these instructions to a new visitor.

1. On the home route, follow the Playground link under the two primary choices.
   On both routes, find **Living / Kitchen** on Laneway House, the plan the root
   opens. Pick **First Room**, then identify **Bedroom**, 4200 × 3600 mm and 15.1 m².
   On 11 December the root opened Riverside House, and the **Label** timings below
   sample its **Living**.
2. Open **Source** or use **Make your own** and its local editing action.
   Change only the 2 in `4200x3600` to 6. On a narrow screen return to Plan.
   Require 4600 and 16.6 m² on the drawing. The outer dimension changes from
   4400 to 4800. Opening the editor earns no credit for this step.
3. Append `!` after the closing brace. Check `E_PARSE` and the live message
   “1 error. Showing the previous plan.” Undo once. Require the error to clear
   and the revised drawing labels to return.
4. Choose **Share & export → Copy full link**. Open that fragment in another tab and
   check the changed dimensions. In the original tab undo the size edit.
   Check the original labels and area. Compare the first ten drawing text nodes
   at recovery, reopening and restoration. File identity is a separate check.
5. Separately find the unit definition and a place to report a problem. An
   issue submission, an account or a private plan is unnecessary for this check.

### Operator observations

Each row is one traversal using Chrome 159 on Windows. Time starts before creating
the page. Numbers are cumulative milliseconds, including navigation, automation,
render waits and tab switching. **Label** is the first sampled Living text with
nonzero height. **Room** is Bedroom with 4200. **Open** is activation of the
editing action, **Code** is editor focus, **Change** is the new dimension and
area, **Error** is the reported parse failure, **Undo** is recovery, **Link**
is the reopened drawing and **Reset** is the restored original. These are
observation times with no human reading or decision time.

| Width | Start | Edit via | Label | Room | Open | Code | Change | Error | Undo | Link | Reset |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1280 | docs | source | 4122 | 6511 | 6555 | 6926 | 8008 | 8785 | 9107 | 10624 | 11815 |
| 1280 | docs | sheet | 3399 | 5492 | 6038 | 6537 | 7427 | 8207 | 8543 | 10012 | 11161 |
| 1280 | direct | source | 910 | 2352 | 2460 | 3064 | 3863 | 4631 | 4975 | 6264 | 6705 |
| 1280 | direct | sheet | 962 | 2717 | 3083 | 3493 | 4484 | 5252 | 5587 | 6921 | 8095 |
| 390 | docs | source | 3243 | 5210 | 5324 | 5804 | 6575 | 7478 | 7853 | 11399 | 18923 |
| 390 | docs | sheet | 2318 | 3424 | 5465 | 5861 | 6424 | 7304 | 7706 | 11373 | 13169 |
| 390 | direct | source | 1088 | 2983 | 3086 | 3587 | 4316 | 5196 | 5597 | 8713 | 15564 |
| 390 | direct | sheet | 824 | 2125 | 4263 | 4607 | 5213 | 6117 | 6490 | 8650 | 15678 |
| 320 | docs | source | 2558 | 4202 | 4295 | 4696 | 5499 | 6409 | 6795 | 9038 | 16131 |
| 320 | docs | sheet | 2356 | 3834 | 5868 | 6253 | 6862 | 7713 | 8065 | 10609 | 17404 |
| 320 | direct | source | 877 | 2073 | 2149 | 2469 | 3022 | 3881 | 4251 | 6403 | 13580 |
| 320 | direct | sheet | 854 | 2364 | 4674 | 5226 | 6063 | 6996 | 7359 | 9321 | 16314 |

Desktop used Tab, Enter, arrow keys and editing keys at 1280 × 800. From the
picker, Source took one Tab. The sheet took four Tabs to its trigger and another
15 to its local edit action. At 390 × 844 and 320 × 844 the operator used touch
emulation, swipes and keyboard input. The on-screen keyboard and physical phones
remain untested. The clipboard was captured in memory. The runs allowed public
site reads and blocked API requests. No plan was stored on the sharing service.

The fixed procedure recovered 12/12 deliberate errors, reopened 12/12 links
and restored 12/12 originals. No external help was requested. Each cell has one
sample. Timing differences between rows cannot establish an improvement.

**Failed attempts before the fixed procedure.** Home in the editor moved to the
first non-space character. The operator selected “0” instead of “2” twice and
stopped before changing it. One phone trial stopped at “Couldn't load the
compiler — try again or reload” while selecting First Room. The cause is unknown.
In an earlier 12-path rehearsal, six home attempts targeted the wrong link
container and one keyboard attempt failed to reach the gallery filter by tabbing
forward. Five completed. The final route used the focused gallery card and Right
Arrow. A separate attempt reached the filter with one Shift+Tab from the
focused card. Unaided discovery remains open. None of these
attempts is a quote or a failure rate from visitors.

### Page measurements

Bottom, Plan panel and Text come from separate reads with reduced motion
requested. Sheet scroll comes from the timed operator runs above, which
used the browser's default motion setting.
Coordinates are in CSS pixels. **Bottom** gives the lower edges of the ChatGPT
and prompt choices, then of the Playground link. **Text** gives the rounded
box heights of Bedroom, 16.6 m² and 4600 after following the static example,
exposing Source and editing. The shorter 640 × 400 viewport probes reflow only.

| Viewport | Bottom | Plan panel | Text | Sheet scroll from home / direct |
| --- | --- | --- | --- | --- |
| 1280 × 800 | 774 / 774 / 812 | 1280 × 721 | 15 / 11 / 10 | keyboard focus |
| 390 × 844 | 457 / 585 / 653 | 390 × 664 | 10 / 7 / 6 | 1070 / 1070 px |
| 320 × 844 | 499 / 627 / 695 | 320 × 648 | 8 / 6 / 5 | 1453 / 1433 px |
| 640 × 400 | 371 / 499 / 537 | 640 × 266 | 5 / 4 / 3 | separate reflow check |

Two upward swipes moved the sheet about 1.32 of its 810 px inner screens at
390 and 1.79 / 1.77 at 320. Source required zero. Both primary choices fit at
1280 and 390. The desktop Playground link crossed the fold. The panel filled
the desktop width. This does not measure the fraction of readable drawing ink.

## Entry and task register

The 73 documentation URLs and 52 Playground URLs below each returned HTTP 200
and declared their own canonical URL. The map was checked against the site
navigation, `docs-site/sync-docs.mjs`, `playground/src/examples.ts`, redirects,
`site-shared/doors.json`, the README and the package and editor listings.
Each row shares a task. Unless a result is given, only delivery was checked.
Individual tutorial outcomes, installations and work in other clients remain
open because the exercise used public pages and an isolated browser.

### Documentation

Paths are relative to `https://archlang.uk`. Each non-ADR page also has a
raw Markdown entry at its path plus `.md` (use `/index.md` for the root).
All 36 raw responses returned 200. Reading them through an agent remains open.

| Paths | Reader's question and next action | Evidence or remaining check |
| --- | --- | --- |
| `/`, `/start` | How can I get a plan without installing anything? Choose a route or open the drawing. | Home routes above. Start lists Playground. No external generation. |
| `/guide`, `/reference`, `/spec`, `/cli`, `/javascript` | What units or syntax do I need? Find the definition or relevant command. | Guide and reference say millimetres. Guide gives a top-left origin, x right and y down. API and command use remain open. |
| `/errors`, `/common-mistakes`, `/says-no` | Why did this fail? Find the code and recover. | Located `E_PARSE` and exercised Undo. Other diagnoses still need tasks. |
| `/examples`, `/gallery`, `/showcase` | Which plan fits my task? Pick an example and inspect its source. | Linked asset checks and the static example route below. Other choices remain open. |
| `/edit-one-room`, `/relational`, `/furniture` | What else moves when I change a room or object? Inspect the constraints and compare the result. | Size task above. No independent constraint or furniture task. |
| `/analysis`, `/intent`, `/check-a-floor-plan` | Does the plan meet my brief? Look up a check and interpret it. | Opened Facts and Checks. Brief assessment remains open. |
| `/from-an-image`, `/import` | Can I start with an existing plan? Identify the supported input and review step. | No uploads or conversions. |
| `/3d`, `/axonometric`, `/embed` | How can I show this elsewhere? Choose a view or embedding method. | Desktop 3D preview opened. The live element demo loaded. Integration remains open. |
| `/agents`, `/mcp`, `/floor-plan-with-a-coding-agent`, `/floor-plan-tools-for-ai-agents` | Which tool fits my client? Find setup and a way to check its answer. | Prompt copied locally. No installation or model call. |
| `/floor-plans-as-code`, `/floor-plan-dsl`, `/vs-mermaid` | Is this the right tool? Compare an example with the desired output. | Reading and choice remain open. |
| `/text-to-dxf-floor-plan` | Can I use the result in CAD? Find the export route and limits. | DXF control enabled. Downstream acceptance remains open. |
| `/extend`, `/whats-new` | Can I extend it and what changed? Follow the package or release reference. | Package metadata checked. No extension was installed. |
| `/terms`, `/privacy` | What does sharing store? Read the conditions before choosing a link. | Checked the share notice. Policy comprehension remains open. |
| `/adr` and the records below | Why was a design chosen? Find its decision and consequences. | Index and records loaded. Individual rationale lookups remain open. |

The decision records share the prefix `/adr/`. Append each of these suffixes.

- `0001-handwritten-parser-vs-lezer`, `0002-optional-dep-geometry`
- `0003-expand-time-scripting`, `0004-relational-placement-not-optimizer`
- `0005-no-invisible-architect`, `0006-solver-as-explicit-transform`
- `0007-opt-in-source-annotation`, `0008-circulation-as-facts`
- `0009-ai-first-context-and-distribution`, `0010-compile-boundary-design-system`
- `0011-machine-applicable-fixes`, `0012-mcp-shim-discoverability`
- `0013-repair-trajectory-dataset`, `0014-one-light-world`
- `0015-cli-as-agent-interface`, `0016-component-instances-and-frames`
- `0017-fixture-semantics-three-flags`, `0018-zero-dep-wall-joinery`
- `0019-cloudflare-workers-hosting`, `0020-algebraic-core`
- `0021-plan-first-view-deprecated`, `0022-exact-decisions-and-bounded-input`
- `0023-plan-symbol-drawing-language`, `0024-finish-as-explicit-transform`
- `0025-furnish-as-explicit-transform`, `0026-hosted-mcp-worker`
- `0027-net-internal-area`, `0028-rooms-primary-derived-walls`
- `0029-furniture-relations`, `0030-3d-as-downstream-package`
- `0031-core-exports-for-downstream-consumers`, `0032-taste-separate-score`
- `0033-keep-invariants`, `0034-playground-short-links`
- `0035-room-label-leaders`, `0036-no-local-bridge-agents-reach-archlang-through-text`
- `0037-feet-and-inches-as-a-plan-unit`

### Playground

Paths are relative to `https://playground.archlang.uk`. The root `/` opens
Laneway House (Riverside House on 11 December). The index `/examples/` leads to 50 static pages. Append
each slug below and `.html` to `/examples/`. Each page contained a drawing,
a source block and an editor link. Only First Room was followed through the
edit task from this template. Omitting `.html` on First Room returned 404.

- `riverside-house`, `first-room`, `laneway-house`, `one-room`, `garden-loft`
- `tiny-house`, `studio`, `hillside-villa`, `city-apartment`, `garden-cottage`
- `garden-courtyard`, `courtyard-home`, `renovation`, `two-bed`, `attached`
- `bungalow`, `courtyard-house`, `courtyard-family`, `townhouse`, `two-storey`
- `turning-stair`, `furnished-flat`, `sheet-notes`, `remodel`, `garden-house`
- `studio-office`, `cafe-bakery`, `health-centre`, `library-pavilion`, `ferry-terminal`
- `museum`, `aquarium`, `library`, `transit-hall`, `clinic`
- `practice-office`, `corner-cafe`, `classroom-block`, `gallery-l`, `hexagon-pavilion`
- `terrace-row`, `kit-of-parts`, `row-houses`, `relational`, `parametric`
- `knob-flat`, `accessible`, `drafting-sheets`, `themed`, `materials`

### Other ways in

| Entry | Task and result |
| --- | --- |
| [README](../../../README.md), [support](../../../SUPPORT.md), [contributing](../../../CONTRIBUTING.md) | From More → GitHub, find Discussions for general feedback or Issues for bugs. The issue chooser led to sign-in when signed out. Report steps, expected and actual results and environment. A synthetic example suffices. Nothing was posted. |
| [Issue 1383](https://github.com/ChanMeng666/archlang/issues/1383) | Open and unassigned on 11 December, with a [maintainer invitation](https://github.com/ChanMeng666/archlang/issues/1383#issuecomment-7604088277). Group outdoor areas by zone with subtotals and a total, keeping them out of room and floor area. Recheck before claiming. No assignment was made. |
| [npm core](https://www.npmjs.com/package/@chanmeng666/archlang) and the same scope's `archlang-mcp`, `archlang-3d`, `archlang-font-cjk` and `arch-plan` | Find the CLI, connector, preview, font or web element. Five registry READMEs were present. Installation and first use remain open. |
| [VS Code](https://marketplace.visualstudio.com/items?itemName=ChanMeng.archlang), [Open VSX](https://open-vsx.org/extension/ChanMeng/archlang), [skills](https://skills.sh/ChanMeng666/archlang) | Find a client integration and its setup. Listings responded. File preview, diagnostics, installation links and client permissions remain open. |
| ChatGPT, claude.ai, coding agents and the hosted connector in [the entry list](../../../site-shared/doors.json) | Find the no-install link, prompt or connector URL. Checked the link and local copy action. Client sign-in and returned plans are outside this run. |
| `/llms.txt` on both hosts, docs `/llms-full.txt`, `/plan.schema.json`, `/intent.schema.json`, `/archlang.gbnf`, `/arch-plan-demo`, `/arch-plan.js` and `/arch-plan.standalone.js` | Find machine-readable help or embed a plan. These resources responded. No agent ingestion or third-party host was tested. |
| [Docs aliases](../../../docs-site/public/_redirects) and [Playground aliases](../../../playground/public/_redirects) | Recover a former URL. All 17 permanent redirects responded with 301. The examples directory served its index. Both index aliases, the embed shell, 404 and download links were checked separately. |

### States and access

- **Keyboard and touch.** The docs skip link targeted `#VPContent`. The creation
  dialog took focus and Escape restored it to the trigger. A filter with no
  matches reported the empty state. Escape closed the picker and restored focus.
  No page-level horizontal overflow was measured on either landing page at the
  four widths above. Screen readers, real browser zoom, physical devices and
  full tab order still need review.
- **Without scripts.** The home page kept its ChatGPT link, selectable prompt
  and Playground link. The default plan showed Living. Reference, example and
  npm links remained available. First Room showed its source and drawing.
  Editing needs JavaScript. The light design, five header controls, default
  drawing and both primary routes were left intact.
- **Viewing.** Switching Riverside House to L2 showed Reading room and Landing
  on desktop and both phone widths. On a separate desktop run, Zoom increased
  the stage scale from 0.08273 to 0.10342. Fit restored 0.08273. Paths added
  33 path, line or polyline elements. Turning it off restored the original
  SVG content. Switching back from the 3D preview hid the canvas and showed
  the plan SVG again. On L2, Facts mentioned no exterior entrance while
  Checks reported no soundness warnings. How readers distinguish those scopes
  is open. The six download controls became enabled after compilation.
- **Gallery buttons outside the sitemap.** Under Try Checks, **Flat with one
  thing to fix** showed one finding, `W_BEDROOM_NO_WINDOW`, with advice to add
  a window. **Edit one room** had no findings and linked back to the warning
  sample. Enabling accessible output added an SVG title and a description
  listing three rooms and their areas. The locked-room edit remains untested.
- **Direct links.** A legacy `#src=` link opened First Room in the Playground
  and in `/embed.html`. Both showed Bedroom, 4200 and 15.1 m². A broken source
  fragment reported two errors and offered **Show in source**. Stored links
  at `/s/<id>` and through `#s=` still need a separate service check.
- **Mode and embed links.** The README has eight links to seven distinct
  plan fragments. Decoding matched Riverside House, City Apartment, Courtyard
  Home, Garden Cottage and Row Houses, with 3D preview links for the first
  two. On desktop, `#edit` opened the default source and `#3d` opened the
  preview. City Apartment with `#z=…&3d&edit` showed the editor and preview.
  Copy full link kept `3d` and dropped `edit`. Reopening showed the same
  plan in the preview with Source off. In `/embed.html#z=…&editable=1`,
  changing First Room to 4600 mm updated the embedded area to 16.6 m².
  The other README plans were decoded only. Host-site embedding is untested.
- **Recovery and sharing.** Emptying the editor reported two errors and retained
  all 134 SVG text entries in the Riverside House preview. After
  Undo, those entries still matched. The malformed fragment
  `#z=broken!` showed Riverside House at the sampled instant. No explicit
  error was visible there. Blocking the short-link request produced “Short
  link unavailable: full link copied”. A full link with `&edit` attached
  initialized the editor. Stored links, public previews, real clipboard
  permissions, exports and save conflicts remain open.
- **Finding help.** From an already open Playground, More → Language reference
  reached the unit answer in 1535 / 1546 / 1498 ms at 1280 / 390 / 320.
  Locating the GitHub link separately took 233 / 535 / 401 ms. These timers
  exclude reading the repository and sending feedback.

## First-time visitor record

No participants were contacted. The [first-contact review](README.md#7-definition-of-done)
also remains open. Give the visitor only the starting address. Before suggesting
a control, record what they think they can do, what comes next and what they
expect to receive. Then request a room change, recovery and feedback lookup.
Record the spontaneously chosen path before any prompted comparison.

| Sample | First mistaken words | Stuck control | Help requested | Recovered / attempted | Elapsed to label, edit, change, recovery, end |
| --- | --- | --- | --- | --- | --- |
| New visitors, n = 0 | Unknown | Unknown | Unknown | Unknown | Unknown |

Keep one anonymous row per attempt, including stops, device, starting URL and
edit route. Never treat missing observations as zero failures. Revisit only the
affected page when a visitor's first misunderstanding demonstrably blocks that
task. Repeat the same route and check the rest of the flow before claiming a gain.

After the timed task, ask what changed, what stayed the same and how the visitor
can tell. Record their answer separately. Distinguish finding the control and
reading the label from interpreting the area, identifying an adjacent change
or noticing a new check. A successful scripted edit cannot answer those questions.

## First edit on the examples page

On 12 December 2026, an offline experiment compared `879997dc9` with the same build
plus the four-file change from `ac9416998`. It reused precomputed totals for
exact matches to the 50 original sources. A new edit still called `describe()`.
The change remains experimental. The measurements predate the subsequent core
changes to ground and wall facts.

Across eight alternating mobile pairs, following the link from `/start` to
`/examples` took less main-thread time in every pair. The first digit change
took longer in every pair (median paired difference +60 ms). That clock starts
before selecting the digit and stops when automation reads the new SVG label.
Direct cold and warm visits gave different results. The first analysis of
edited text cost more in isolated probes. Selection, timer scheduling and the
wait after the DOM update also varied.

For a new comparison, pin both builds to one revision. Repeat the link journey,
edit First Room from 4200 to 4600 mm, restore 4200, then go Back and Forward.
Check the net area, drawn dimension and decoded playground link at each edit.
Measure direct loads separately. Record the time to select the digit, the
input event, analysis and visible result. A screenshot gives an upper bound
on confirmation. The private archlang-lab index lists the raw observations
under the 12 December first-edit study. If absent from the default checkout,
use the lab's `git worktree list` to locate the performance handoff.
