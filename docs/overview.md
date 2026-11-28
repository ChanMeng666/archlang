<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../brand/archlang-wordmark.svg" />
  <img src="../brand/archlang-wordmark-black.svg" alt="ArchLang" width="440" />
</picture>

### Floor plans as code — text in, a precise architectural drawing out.

**A deterministic DSL and compiler for floor plans: write (or have an LLM write) `.arch` source and
it compiles to SVG/DXF/PDF with linting and geometric validation — diffable, version-controllable,
reproducible.** Open source (MIT). Zero-dependency, and built so an
**AI agent can verify its own plan without ever looking at an image**.


**[▶ Live Playground](https://playground.archlang.uk)** · **[📖 Docs](https://archlang.uk)** · **[⌨ CLI reference](https://archlang.uk/cli)** · **[📦 npm](https://www.npmjs.com/package/@chanmeng666/archlang)** · **[🧩 VS Code](https://marketplace.visualstudio.com/items?itemName=ChanMeng.archlang)**

</div>

## Use it from your coding agent

```bash
npx skills add ChanMeng666/archlang                      # the ArchLang skills, for any agent that reads skills
claude mcp add archlang -- npx -y @chanmeng666/archlang-mcp   # or the MCP server (Claude Code shown)
/plugin marketplace add ChanMeng666/archlang                # or, inside Claude Code: the skills + the hosted MCP server as one plugin (plugins/archlang)
/plugin install archlang@archlang
```

Claude Desktop: each [GitHub Release](https://github.com/ChanMeng666/archlang/releases) carries the MCP server as a one-click `.mcpb` extension (`archlang-mcp-<version>.mcpb`), built by `npm run build:mcpb`.

Then ask in plain language; the agent writes the `.arch`, compiles it, and checks it with `lint` and `describe`:

- *"Design a one-bedroom flat of about 54 m²: a 32 m² living/kitchen, a 10 m² bedroom and a 10 m² bathroom, with the front door on the north wall."*
- *"Draw a two-storey, two-bedroom house, 8 m × 6 m, with a stair linking the floors, and give me one SVG per storey."*
- *"Export that plan as DXF."*

See [floor plans agents wrote from one-paragraph briefs](https://archlang.uk/gallery), each with its brief and source.

<!-- AGENT-FIRST NOTICE -->
> [!IMPORTANT]
> ### 🤖 Read this with your AI agent — don't read it by hand.
> This repo is written agent-first. Point Claude Code, GitHub Copilot, Cursor, or any agent at it:
> *"Read the README and AGENTS.md, then help me run / extend this."*
> Structure + [`AGENTS.md`](../AGENTS.md) are optimized for agent comprehension.
<!-- /AGENT-FIRST NOTICE -->

## 👀 See it

Here is a **whole program**, and below it **the actual drawing it compiles to** — not a mock-up.
Not one coordinate in it places a door, a window or a piece of furniture: every opening is pinned to
a distance along a *named wall*, every fixture resolves against a room or a wall, and the bath and
bedroom are laid out by a `strip`. `site { street north }` names the two facades the plan turns
on — the front door faces the lane, the glazing faces the garden.

```arch
# A one-bedroom laneway cottage — 49 m² that reads as one program.
#
# Nothing here is positioned by hand. Every opening is pinned to a run distance along a
# named wall (`on <wall> at <pos>`), every fixture resolves against a room or a wall
# (`in <room> anchor …`, `against wall …`), and the bath/bedroom pair is laid out by
# `strip`. `site { street north }` names the two facades the plan turns on: the door
# faces the lane, the glass faces the garden.
plan "Laneway House" {
  units mm
  grid 50            # partitions are 100 thick, so a `flush` fixture lands on a …50
  north up
  dims auto all
  site { street north }

  wall id=w_lane   exterior  thickness 200 { (0,0) (7500,0) }
  wall id=w_east   exterior  thickness 200 { (7500,0) (7500,6500) }
  wall id=w_garden exterior  thickness 200 { (0,6500) (7500,6500) }
  wall id=w_west   exterior  thickness 200 { (0,0) (0,6500) }
  wall id=w_hall   partition thickness 100 { (4200,0) (4200,6500) }
  wall id=w_bath   partition thickness 100 { (4200,2500) (7500,2500) }

  room id=r_live at (0,0) size 4200x6500 label "Living / Kitchen" uses living kitchen
  strip down at (4200,0) gap 0 width 3300 {
    room id=r_bath size 2500 label "Bath"    uses bath
    room id=r_bed  size 4000 label "Bedroom" uses bedroom
  }

  door id=d_front  on w_lane at 2100 width 900 hinge near start swing into r_live
  door id=d_garden sliding on w_garden at 2700 width 1800 slide left
  door id=d_bed    on w_hall at 5600 width 800 hinge left swing into r_bed
  # `w_hall` is walked lane→garden, so `slide right` sends the panel down the solid wall
  # below the jamb; `slide left` would aim it at 500 mm and trip `W_POCKET_RUN`.
  door id=d_bath   pocket on w_hall at 900 width 800 slide right

  window on w_west   at 2400 width 1200
  window on w_garden at 700  width 1000
  window on w_garden at 5850 width 1600
  window on w_east   at 1500 width 600

  furniture fridge       against wall w_west offset 3600 in r_live
  furniture stove        against wall w_west offset 1000 in r_live
  furniture kitchen_sink against wall w_west offset 2100 in r_live
  furniture counter      against wall w_west offset 400  in r_live
  # The rug is an UNDERLAY, drawn before the pieces that stand on it so the sofa and
  # table sit visibly on top rather than hiding it — anchored to the room, like
  # everything else here, never a coordinate.
  furniture rug   in r_live anchor bottom-left inset 400 size 2800x3400
  furniture id=t_dining table in r_live centered size 1300x900 label "Table"
  furniture sofa   in r_live anchor bottom-left flush inset 250 size 900x2000  label "Sofa"
  furniture bed    against r_bed.right size 1500x2000 label "Bed"
  furniture robe   in r_bed  anchor top-left     flush inset 200 size 1800x600  label "Wardrobe"
  furniture shower in r_bath anchor top-right    flush size 900x900
  furniture wc     against r_bath.bottom offset 750 size 400x700
  furniture basin  in r_bath anchor bottom-right flush size 600x450
  # The chairs are anchored to the room too, on the centred table's axis, 50 mm off its long
  # sides: their insets are the room's centre less and plus half the table's 900 mm depth, so a
  # deeper table needs these two numbers changed with it. (A `let` would carry them, but this
  # is the playground's default plan, and its built-in page draws no knobs.)
  furniture chair  in r_live anchor top inset r_live.cy - r_live.top - 450 - 550 size 500x500 facing t_dining
  furniture chair  in r_live anchor top inset r_live.cy - r_live.top + 450 + 50 size 500x500 facing t_dining
  # The stove's second landing, a worktop between it and the sink (last, so no id moves).
  furniture id=k_landing counter against wall w_west offset 1500 size 400x600 in r_live

  title { project "Laneway House" drawn_by "ArchLang" date "2026-08-16" }
}
```

<div align="center">

<a href="https://playground.archlang.uk/#z=rVddjhs3En7vU3yQHjyDaBSOZjSe2bUNeHcNLBDDu0gcBPukZjdLakYUKZDskbSGgTztAYKcYQ-QI-QoPklQZLd-xpPxPqyeWuyqr776ZfUQr-EsXVSkvHMrGGlpI3eoXYxyQfj00y-4vsPqt18RGxnhSaoAGVgJa-8WXq7GxbAY4p2LjbYLNOQJOmDtgo7aWVKodmikVWO8uSe_g1uTZUkW0pYFooOEby2UDlHamiCNswvIYggrV6SwkcbgrHQWL_jxFWTEi7ULr8rzESjBzvU2tp7gKThzTwFyIbUNkaHZNechE04xxFmpLV7w8StIWzfO49NP_y1HKHulZJDPzkeQViE2hErG5us-UmupPbtgpFZwbUS1K4YoQ_R6XY5RBh0JHxCiJ4qwzscGH8vkTkhoceMwl7VU3f-1kRax9ZaD-6d0pJzzxZClOhlOzyg9LYwM4ejNQnpFdlwklMHbLo1_d22gAT4UQGt1DFitCmDhtcJU4Og3xFr6mBIWID3hUgjERtfLEQJnp5ybNjTlPspGWsVEITlKU1Gg87FdF4DSqwDZcl6NKYBHg1EUyGHW6uVmxq4BoG0kr51Htm4pBEyEwAeciZE4x9nzqUgPH0-0SYb4tHavlx9upuIzjBzCpxlkvT_G2NCXeGQSj2s3_IRDKo60L7P29aTzIj08hsFF-j9gTI4cmXQwBXKnaPXSz4y-J-6yTDjofxNYccs2YWRFBoO3-p4b-Wt8o2PdkB2gDRRg8vEyH3L6uSmg3MYmxN6JhVxDYKNVbHB1xeQKrsUDh-RLMj05svoXGZsBCyZjLPNQjRQ6xuJILTdux7Fr4wLZb-40VlazuXc2giu7q0kZMeHIZZ53QoDnHMGS9AhR-oiwSfPMRoccuBPErq6C0YrFEnJ3xtjP99iXt0IkMYKheTwBST51tFKZyIjpzV71dk-LNU8JVaQK7vAya5Y8tTbSLEmlefLpPz9nNqnTy2zf60UTSwTiLk_TSVoyOYX8Nzij81RO0BUZt0kvfpSr6s89CnMpsXGtUZB6BR0TbSGwWuWpynVR_jD75z_--s2b97Nvv39Xjk_d7qrZ1UuKp97fnTh_RDvNFW2V22SFric51teHWE-EeCB3yAmnpJcTT8hNb6d7vJvP5LqZJCMup3u7LFYA89ZbnQbp3Gu1oG4Mn9w-HXM3nweKuOJka3sosANEiO6-R3gKgn35A4iuV2dB2-VTEKkTHoeoXWsj-S-y4BycQAzxviH4Nm0E0uL7d3978-3b1_8aQXm5saho7jzlKtSULzwZufWs4kjryIWbq3Iuua4SaJSVIb55cK-DrsyOZaNbw8vYkGcQiyb3pI5p08mrQF5IGI8nxAhGLzPNtGfkLYdMoLTqjGD5GBK1c15pKyONT-LCjh053O8blYvRrS5Su2rbByYPu1shtlfXqaAOOFq9jDOl0-qUfTtg1sShJ5X1L6-E2N4dJt97lh6clgxH6gus0o3fcZtMO253QmwnXEc9-HduLk-xu1HVl0AaQOPUmR29aY9xmMynCN5V1LNLaB276NaZGv9O6PWh4xG6vTmi94P0iuEeuN-4DfnOAI-YIwOZ6d7A3uu7B_nY1HjgpozNOAewr_Xnfdiuhdg-fwBQyaAtPifR5SDzOCJxI8T2Om1auWPqRmqft7XHChfRuVGq-SYXSHrPpfAsQG51GPEOuEpcwbshr9wJPGhFIW2gvOJygLOVHvlZ6PBgeK3gNlybNqCRZp5X287KXZ70itaxyXtkwldEa27AVMSWKF8xIa_Etl1V5AN7Zxe8-evYQMcxzl6jNLS_T2rp_Y71ViNUbeQ1JyR0vV-ndwvvWqueBSiay9bEtGPnfZ4drlpt4oW2WPOnDg-bAOuwtK4K4_PT4caxfqRfeJ7kEszn43qHi_6ZX17geipwgWlfCVz8fB3MZZ06uWvp_4-1r5K1r_BlY7mE0s3xLCBQ7WxaB3gcjvhDyfklI1YUN0RpyPafQemOODMyxJRT66AVVu6ewvn44cRazjrM_fXw1P00FUftcnrfFUDU0fBXxNq7H6mOn33lpNtiVu0weO3r5q20iwGUjITBRExuLsTtxeXNAB-Lj8Xv">
<img src="../examples/laneway-house.svg" alt="The floor plan the program above compiles to — click to open it in the live playground" width="620" />
</a>

**↑ `archlang compile laneway-house.arch` — that program, rendered.** The walls join and hatch
themselves, the hinged doors draw their own swing arcs, the sliding and pocket leaves draw panels
instead (a pocket door has no arc, because it has no swing), and `dims auto all` measures the
building it was given.

**▶ [Click the drawing](https://playground.archlang.uk/#z=rVddjhs3En7vU3yQHjyDaBSOZjSe2bUNeHcNLBDDu0gcBPukZjdLakYUKZDskbSGgTztAYKcYQ-QI-QoPklQZLd-xpPxPqyeWuyqr776ZfUQr-EsXVSkvHMrGGlpI3eoXYxyQfj00y-4vsPqt18RGxnhSaoAGVgJa-8WXq7GxbAY4p2LjbYLNOQJOmDtgo7aWVKodmikVWO8uSe_g1uTZUkW0pYFooOEby2UDlHamiCNswvIYggrV6SwkcbgrHQWL_jxFWTEi7ULr8rzESjBzvU2tp7gKThzTwFyIbUNkaHZNechE04xxFmpLV7w8StIWzfO49NP_y1HKHulZJDPzkeQViE2hErG5us-UmupPbtgpFZwbUS1K4YoQ_R6XY5RBh0JHxCiJ4qwzscGH8vkTkhoceMwl7VU3f-1kRax9ZaD-6d0pJzzxZClOhlOzyg9LYwM4ejNQnpFdlwklMHbLo1_d22gAT4UQGt1DFitCmDhtcJU4Og3xFr6mBIWID3hUgjERtfLEQJnp5ybNjTlPspGWsVEITlKU1Gg87FdF4DSqwDZcl6NKYBHg1EUyGHW6uVmxq4BoG0kr51Htm4pBEyEwAeciZE4x9nzqUgPH0-0SYb4tHavlx9upuIzjBzCpxlkvT_G2NCXeGQSj2s3_IRDKo60L7P29aTzIj08hsFF-j9gTI4cmXQwBXKnaPXSz4y-J-6yTDjofxNYccs2YWRFBoO3-p4b-Wt8o2PdkB2gDRRg8vEyH3L6uSmg3MYmxN6JhVxDYKNVbHB1xeQKrsUDh-RLMj05svoXGZsBCyZjLPNQjRQ6xuJILTdux7Fr4wLZb-40VlazuXc2giu7q0kZMeHIZZ53QoDnHMGS9AhR-oiwSfPMRoccuBPErq6C0YrFEnJ3xtjP99iXt0IkMYKheTwBST51tFKZyIjpzV71dk-LNU8JVaQK7vAya5Y8tTbSLEmlefLpPz9nNqnTy2zf60UTSwTiLk_TSVoyOYX8Nzij81RO0BUZt0kvfpSr6s89CnMpsXGtUZB6BR0TbSGwWuWpynVR_jD75z_--s2b97Nvv39Xjk_d7qrZ1UuKp97fnTh_RDvNFW2V22SFric51teHWE-EeCB3yAmnpJcTT8hNb6d7vJvP5LqZJCMup3u7LFYA89ZbnQbp3Gu1oG4Mn9w-HXM3nweKuOJka3sosANEiO6-R3gKgn35A4iuV2dB2-VTEKkTHoeoXWsj-S-y4BycQAzxviH4Nm0E0uL7d3978-3b1_8aQXm5saho7jzlKtSULzwZufWs4kjryIWbq3Iuua4SaJSVIb55cK-DrsyOZaNbw8vYkGcQiyb3pI5p08mrQF5IGI8nxAhGLzPNtGfkLYdMoLTqjGD5GBK1c15pKyONT-LCjh053O8blYvRrS5Su2rbByYPu1shtlfXqaAOOFq9jDOl0-qUfTtg1sShJ5X1L6-E2N4dJt97lh6clgxH6gus0o3fcZtMO253QmwnXEc9-HduLk-xu1HVl0AaQOPUmR29aY9xmMynCN5V1LNLaB276NaZGv9O6PWh4xG6vTmi94P0iuEeuN-4DfnOAI-YIwOZ6d7A3uu7B_nY1HjgpozNOAewr_Xnfdiuhdg-fwBQyaAtPifR5SDzOCJxI8T2Om1auWPqRmqft7XHChfRuVGq-SYXSHrPpfAsQG51GPEOuEpcwbshr9wJPGhFIW2gvOJygLOVHvlZ6PBgeK3gNlybNqCRZp5X287KXZ70itaxyXtkwldEa27AVMSWKF8xIa_Etl1V5AN7Zxe8-evYQMcxzl6jNLS_T2rp_Y71ViNUbeQ1JyR0vV-ndwvvWqueBSiay9bEtGPnfZ4drlpt4oW2WPOnDg-bAOuwtK4K4_PT4caxfqRfeJ7kEszn43qHi_6ZX17geipwgWlfCVz8fB3MZZ06uWvp_4-1r5K1r_BlY7mE0s3xLCBQ7WxaB3gcjvhDyfklI1YUN0RpyPafQemOODMyxJRT66AVVu6ewvn44cRazjrM_fXw1P00FUftcnrfFUDU0fBXxNq7H6mOn33lpNtiVu0weO3r5q20iwGUjITBRExuLsTtxeXNAB-Lj8Xv)** — it opens the
live playground with **this exact plan already loaded**. Change a number and watch it redraw;
the compiler runs in your browser, and the plan is not sent to a server.

</div>

> **Why a link and not a live embed?** ArchLang *does* ship an embeddable viewer — but
> **GitHub's markdown sanitizer strips `<iframe>`** (it comes back as escaped text, exactly like
> `<script>`), so no README on GitHub can host one. The embed works everywhere GitHub isn't:
> see [Embed a plan anywhere](#embed-a-plan-anywhere). Source:
> [`examples/laneway-house.arch`](../examples/laneway-house.arch).

## 🌟 Introduction

**ArchLang** is a small declarative language for floor plans. You *declare* a plan — walls, rooms,
doors, windows, furniture — and the compiler renders a clean, professional **SVG** (also DXF, PDF,
PNG, and a zero-dependency ASCII plan). It works the way Typst and LaTeX work for documents: the
source is the thing you keep, and the drawing is what the compiler makes of it.

Coordinates are integer **millimetres**, so output is **deterministic**: the same source always
produces byte-identical bytes, and changing one number changes exactly one thing. *"Make the bedroom
1 m wider"* is a one-number diff — not a re-roll of a raster image that silently redraws the kitchen
too.

The compiler is **pure TypeScript with zero runtime dependencies** and is isomorphic — the same code
runs in Node and in the browser, which is why the [playground](https://playground.archlang.uk)
is fully client-side.

> [ArchCanvas](https://github.com/archcanvas/archcanvas) is a hosted app built on ArchLang; ArchLang
> stands alone and is useful in any app or script.

## 💡 Why it is different

Most "AI floor plan" tools generate a **picture**. A picture cannot be checked, diffed, or reasoned
about — and neither the model nor you can tell whether the bathroom is actually reachable.

ArchLang generates a **program**, and then lets you interrogate it as **facts**:

| | Raster image generation | **ArchLang** |
|---|---|---|
| Output | pixels | a `.arch` program → SVG / DXF / PDF / PNG / TXT |
| Edit "widen the bedroom" | re-roll the whole image | change one number |
| Same input twice | different image | **byte-identical** output |
| "Is the bath reachable?" | look at it and guess | `archlang describe --json` → access graph |
| "Does it match the brief?" | eyeball it | `archlang validate --intent` → exit code |
| Wrong syntax | — | **errors returned as data, each carrying its own `fix`** |

That last row is the whole design: **`compile()` never throws.** It *returns* `diagnostics` with byte
spans and a machine-applicable fix, which is what makes a tight self-correction loop possible.

## 🤖 The agent loop

An agent can author a plan, correct itself, and **confirm the plan matches the brief without
rendering an image at all** — which is what makes ArchLang cheap to drive from a text-only model.

```mermaid
flowchart TD
    B([Brief]) --> S["<b>archlang context</b> — the whole language, one call"]
    S --> W["Write <b>.arch</b>"]
    W --> C{"<b>archlang compile --json</b>"}
    C -->|"ok: false"| F["<b>archlang fix</b><br/><i>each diagnostic carries its own fix</i>"]
    F --> C
    C -->|"ok: true"| D["<b>archlang describe --json</b><br/><i>rooms · areas · adjacency · access graph</i>"]
    D --> V{"<b>archlang validate --intent</b><br/><i>does it meet the brief?</i>"}
    V -->|"no"| G["<b>archlang suggest</b><br/><i>candidate door / window statements</i>"]
    G --> W
    V -->|"yes"| O([SVG · DXF · PDF · PNG])

    style B fill:#ede7f6,stroke:#6b3ae0,color:#1a1a1a
    style O fill:#e8f5e9,stroke:#2e7d32,color:#1a1a1a
    style C fill:#fff8e1,stroke:#7a6000,color:#1a1a1a
    style V fill:#fff8e1,stroke:#7a6000,color:#1a1a1a
    style D fill:#e8f5e9,stroke:#2e7d32,color:#1a1a1a
    style F fill:#fdecea,stroke:#b3261e,color:#1a1a1a
    style G fill:#fdecea,stroke:#b3261e,color:#1a1a1a
```

**Cold start in one command.** `archlang context` prints the entire agent context — language spec,
workflow skill, CLI reference and every diagnostic code — as one system-prompt-ready document (the
same [`llms-full.txt`](https://archlang.uk/llms-full.txt) the docs site serves). After
`npm i -g @chanmeng666/archlang` the command is `archlang <cmd>`; never a bare `arch`, which is the
coreutils command on Linux, macOS and Git Bash.

```bash
npx -y @chanmeng666/archlang context                       # EVERYTHING: spec + skill + CLI + error catalog
npx -y @chanmeng666/archlang context --section errors      # …or one section of it (about 180 KB in all; the catalog alone is about 75 KB)
npx -y @chanmeng666/archlang context --level starter       # one screen for a small model: the lead example, the loop, the commonest errors
npx -y @chanmeng666/archlang spec                          # just the language, one page
npx -y @chanmeng666/archlang help describe                 # one command, with worked examples
npx -y @chanmeng666/archlang compile plan.arch --json      # render → { ok, diagnostics, summary }
npx -y @chanmeng666/archlang fix plan.arch --dry-run       # the exact unified diff it would write, applying nothing
npx -y @chanmeng666/archlang describe plan.arch --json     # VERIFY, without an image
npx -y @chanmeng666/archlang validate plan.arch --strict   # the ship gate
```

Every command takes `--json` (result on stdout, messages on stderr) with deterministic exit codes
(`0` ok · `2` user-source error · `1` IO · `3` usage) — and a typo *earns* that `3`: `archlang lint
--jsn` exits 3 with `did you mean --json?` rather than quietly reading `--jsn` as a filename, and
`archlang comple` suggests `compile`.

**One manifest, no drift.** The per-command help (`archlang <cmd> --help`), the flag parser, and the
generated **[CLI reference](https://archlang.uk/cli)** are all rendered from the same
manifest — which is why they cannot advertise a flag a command doesn't take. `archlang manifest --json`
is that manifest as data, and `archlang <cmd> --help` is the cheap way to read one row of it.

Reads are bounded, so a big plan can't flood a context window: `describe --select`/`--room`,
`lint|validate --code`/`--severity`, `context --section`. Filtering what you *read* never changes
what *gates* — the exit code always weighs every diagnostic. And because `archlang fix` rewrites your
source, it prints the unified diff first and takes `--backup`.

See [`skills/archlang/SKILL.md`](../skills/archlang/SKILL.md).

<details>
<summary><b>Machine-native artifacts</b> — Plan JSON, a GBNF grammar, an intent schema, and an optional MCP server</summary>

<br/>

| Artifact | Use |
|---|---|
| [`/plan.schema.json`](https://archlang.uk/plan.schema.json) | Emit structured JSON, compile it with `archlang compile --from-json` |
| [`/archlang.gbnf`](https://archlang.uk/archlang.gbnf) | Constrain a local model to parseable output |
| [`/intent.schema.json`](https://archlang.uk/intent.schema.json) | Write the brief down as a contract; gate on it with `validate --intent` |
| [`/llms-full.txt`](https://archlang.uk/llms-full.txt) | The whole context bundle (`archlang context`) |

**MCP server (optional).** [`@chanmeng666/archlang-mcp`](../packages/mcp) is a stdio Model Context
Protocol shim over the library, listed on the official registry as `io.github.ChanMeng666/archlang-mcp`:

```bash
claude mcp add archlang -- npx -y @chanmeng666/archlang-mcp
```

Prefer the **CLI** when your agent has a shell — a CLI costs nothing in the context window until it
is called, whereas an MCP tool schema sits there permanently. The server exists so MCP-native hosts
can *discover* ArchLang. The core stays zero-dependency; the SDK lives only in that package
([ADR 0012](../docs/adr/0012-mcp-shim-discoverability.md)).

**In CI:** [`.github/actions/arch-render`](../.github/actions/arch-render) renders every ` ```arch `
fence in your Markdown to images in one step.

</details>

## ✨ Features

<details open>
<summary><b>It draws like an architect, not like a plotter</b></summary>

<br/>

Poché-hatched walls (by material), door **swing arcs**, window glazing, computed room areas,
dimension lines, layers, line weights, a north arrow, a scale bar and a title block. **Real drawn
symbols for every catalogued furniture kind** — 202 words across 119 families, the bathroom and
kitchen fixtures, the room furniture and the garden beside them, each with the detail that makes it
readable at plan scale (see [Furniture & Fixtures](../docs/furniture.md), or the
[`furnished-flat`](../examples/furnished-flat.arch) and
[`garden-house`](../examples/garden-house.arch) examples) — plus the two **drawing-only**
annotations a plan needs above and below the cut: `roof overhang 600` puts a dashed eaves line
around the building (an exact mitred offset of the wall ring, at any angle), and `void` puts a stair
well or an atrium on the floor plate. And `dims auto` synthesizes the dimension strings for you.

</details>

<details>
<summary><b>It checks architectural soundness, not just syntax</b></summary>

<br/>

`archlang lint` encodes tacit professional knowledge: a bathroom reachable only *through* a bedroom, a
wet room that isn't fully walled in, a door whose swing hits furniture or another door, a windowless
bedroom, an unenterable room, a too-narrow door, a bath/kitchen with no fixtures, and a room whose use
was merely *inferred* from an indirect label (`W_ALIAS_MATCH` — with a fix that pins the explicit
`uses`). All tunable via the ruleset.

</details>

<details>
<summary><b>It models how a person actually walks the plan</b></summary>

<br/>

`archlang describe` runs a clearance-eroded nav grid: per-room walk distance, the **narrowest pinch on
the way in**, and how circuitous the route is — with advisory lint for a too-tight
(`W_PATH_TOO_NARROW`) or roundabout (`W_CIRCUITOUS_PATH`) walk, and an opt-in
`archlang compile --overlay circulation` that draws the routes on top of the plan.

**Facts and advice — never an invisible auto-arranger** ([ADR 0005](../docs/adr/0005-no-invisible-architect.md)).
`archlang repair` is the one *explicit* corrector: it pushes furniture out of walls, doorways and swing
arcs, and emits a change log you review. `archlang finish` is the explicit completion step: it
furnishes the rooms that hold no furniture
([ADR 0025](../docs/adr/0025-furnish-as-explicit-transform.md)), then adds the `paper`, `scale`,
`dims auto`, `title`, `schedule rooms` and `legend` a plan lacks
([ADR 0024](../docs/adr/0024-finish-as-explicit-transform.md)). It deletes nothing.

</details>

<details>
<summary><b>Errors are data, and many carry a machine-applicable fix</b></summary>

<br/>

`compile()` **never throws** on bad source — it *returns* `diagnostics` with byte spans, a catalogued
`E_*`/`W_*` code, and a `fix`. Where the edit is mechanical, the diagnostic also carries applicable
`fixes` that `archlang fix` applies for you. `--error-svg` even turns a plan that *won't* compile into a
self-describing error card an agent can look at.

</details>

<details>
<summary><b>Parametric, scriptable, and still deterministic</b></summary>

<br/>

Values, arithmetic, arrays, `for`/`if`/`while` and pure functions — plus **relational placement**
(`right-of` / `below` / …) and room **strips**, resolved by deterministic topological arithmetic, not
an optimizer. All of it expands at compile time: no runtime, no clock, no I/O. Optional metric unit
suffixes (`4m` / `40cm` / `20mm`) fold exactly to millimetres at lex time.

</details>

<details>
<summary><b>It counts quantities, remodels and hands over a plan</b></summary>

<br/>

Each of these is a short section, with an example, on [What is new in 1.44 to 1.59](https://archlang.uk/whats-new).

- **Quantities.** `archlang takeoff plan.arch --format csv --waste 10` (or `describe --facts quantities`) prints wall lengths, room perimeters, net floor area and door and window counts, each figure named for its convention. [More](https://archlang.uk/whats-new#quantities-and-takeoff).
- **Locks.** `archlang impact new.arch --against old.arch --lock shell,front` exits 2 with `E_LOCKED_ELEMENT_CHANGED` when a locked element moved, resized or vanished. [More](https://archlang.uk/whats-new#locked-elements).
- **Remodels.** `wall … status existing|demolish|new`: a demolished wall is drawn dashed, with no poché, and counts in no area. [More](https://archlang.uk/whats-new#wall-status).
- **Feet and inches.** `12ft6in`, `12ft`, `6in` and `12ftx10ft` are lengths; the quote forms are refused with `E_IMPERIAL_FORM`. [More](https://archlang.uk/whats-new#imperial-lengths).
- **Review sheet.** `archlang preview plan.arch --review -o review.png` rings every warning on the plan, numbered, with close-ups. [More](https://archlang.uk/whats-new#review-sheet).
- **Walking routes.** `archlang compile plan.arch --overlay circulation` draws them, and the narrowest point, on the plan. [More](https://archlang.uk/whats-new#circulation-overlay).
- **Stacked storeys.** `keep stacked core on levels 1 2`, with `W_STAIR_UNMATCHED` and `W_SHAFT_FOOTPRINT_MISMATCH` beside it. [More](https://archlang.uk/whats-new#stacked-storeys).
- **Winders.** A quarter-turn landing of a block `stair` may end `winders 4`: tapered steps fanning from its inner corner. [More](https://archlang.uk/whats-new#winders).
- **Lint sources.** `archlang lint --rules` prints every threshold with its value, units and the document it comes from, and `--theme rendered` draws any plan in a named theme. [More](https://archlang.uk/whats-new#lint-rules-and-their-sources).

</details>

<details>
<summary><b>Five output formats · accessible SVG · IDE-grade tooling</b></summary>

<br/>

**SVG**, **DXF** and a **TXT** ASCII plan with zero dependencies; **PDF** (vector, selectable text)
and **PNG** (deterministic raster) via optional, lazily-loaded add-ons the default install never
pulls. `archlang compile --accessible` stamps the SVG with `<title>`/`<desc>` + `role="img"`
(`--acc-id-prefix` renames those ids, so several plans can share one page). Add the
library's `annotate` beside it — `compile(src, { annotate: true, accessible: true })`, an
option the CLI does not expose — and every room, opening and fixture becomes a named,
focusable control (`data-arch-primary`, `role="button"`, `aria-label`). What the embedder
still owns — the roving tab stop, selection state, and taking the controls back off for a
read-only render — is in
[the language reference](../docs/language-reference.md#keyboard-and-screen-reader-operability-annotate--accessible),
with the known screen-reader limitations beside it.

A full **LSP** (hover, completion, go-to-definition, rename, signature help), an `archlang fmt`
formatter, an `archlang explain <CODE>` catalog, a self-documenting CLI (`archlang <cmd> --help`, rendered
from the manifest, worked examples included), and a
[VS Code extension](https://marketplace.visualstudio.com/items?itemName=ChanMeng.archlang).

</details>

## 🚀 Quick start

```bash
npx -y @chanmeng666/archlang new -o plan.arch          # scaffold a starter plan
npx -y @chanmeng666/archlang compile plan.arch -o plan.svg
```

Or install it:

```bash
npm install @chanmeng666/archlang
```

**As a library** (zero dependencies, runs in Node *and* the browser):

```ts
import { compile } from "@chanmeng666/archlang";

const { svg, diagnostics } = compile(`
plan "Tiny" {
  units mm
  grid 50
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000 label "Studio"
  door at (2000,3000) width 900 wall exterior hinge left swing in
  window at (0,1500) width 1200 wall exterior
}`);

// compile() never throws — errors come back as data, each with a span and a fix.
if (diagnostics.some((d) => d.severity === "error")) console.error(diagnostics);
else writeFileSync("tiny.svg", svg);
```

**Also exported, all pure:** `describe()` (facts), `lint()` (soundness), `validateIntent()` +
`projectSubscores()` (does it match the brief?), `repair()`, `applyFixes()`, `suggestTopology()`,
`renderAscii()`, `toDxf()`, and the LSP core (`completion`, `hover`, …).

<details>
<summary><b>Develop this repo</b></summary>

<br/>

```bash
npm install          # one install bootstraps every workspace
npm run build        # build the library + CLI into dist/
npm run check        # typecheck + lint + the full test suite
npm run check:drift  # every generated artifact must match its source
npm run playground:dev   # build the core, then open the playground
```

</details>

## 🖼️ Gallery

Every one of these is a real, compiled example from [`examples/`](../examples) — and every drawing on
this page is **generated from its source by `npm run gen:example-svgs`**, so a picture here can
never drift from the compiler that made it. Click a drawing to open it in the playground, or the
name for the source.

**The showpiece** — the whole language on one sheet: `site` orientation, a polygon reading
nook, a bowed arc bay, all five door kinds, a shared stair shaft, a
void over the double-height living room, a roof overhang, and a mirrored pair of ensuite bathrooms
composed from one `component`. Every room is reachable, every doorway clears, and
`archlang validate` reports no warnings.

<div align="center">

<a href="https://playground.archlang.uk/#z=vVxdchtHkn7nKTLIB4MrgGyABAnSliM0FkdSjEZ2mPJ4IyYm0IXuAlDDRhemqpog7fDGHGLPsFfY9z3KnGQjM6v6Dw2QGsvmg4Sf7q-zsvI_s3AEH5cSbt9---N3726-uYF5JhZ2qdbwr3_-NwhwGz2wThv5CEuVZValEu5VlgnYKLcEkYNwTiRLmcJCGLGQfXBLCesMvzk4grky1g2cWuFtVjltwGm6JBP5ohALCXapiywFK-UJ3NxL8-iWKl-AzKwElYN8EKt1Ju0pKAs6lwdHwBekOpewkVn2JX5A3-EliL1Z6qz2BJ3Tl3YppTuB28LMRSItKAfyQZpEWWmvD44gtsrJGHpzdS8hlUbdyxQSvVoLayEXK2mP4f_-F-K1WEsTv4htIjIZv4jFg7T0dinTgj7J5ELmaQw9AUaK7OCIn-15Bk65TMIs08kdI_6kc3xwpu5Vvji10tyrRJ7aTMo1rnSj8oXtg9FZJlMo1sgWt0ROhGeCLWZOO5F5Eo3WK1jr7HGhcyIjWYrVXBqZQq71Hej5nBhlXZE-8i3CJDFsRJaBTBeI3RMw0xuZwkw8ljcwiYD4dBtef_vuPyHV2sCdylOLgkN7JIEY6ZbCwVLgKw0zSYxMoWczleJi1zq5k-50puY6S09nwuSnLEjHfVhnBe9njBsu0_jgCFI5F0XmcE_xGyOt64MUyRI2S2kkCJgVKkulgQ2JlUhcIbLsEdaFA-VOSNxjJDeGTOXSovxtSFLvZR9mMhGFrZ6IEpXLe4QzyjmZf0mcWkIqbWLUTMJg8HeLTDZyrY1jepERoPODI8BbH5k7yOSNylO9QeK_QlZ_DcLBV2ttv455sQLiOVGm9Ro3wDojpRvMRUJcV7MZyvIcdx53DhjPb3om72UGw_jUvxrF9LF1QpkYelasJKgUZtotga6wfa8XYu4Y4l4r4nJPQKqLWSYHS6kWSwcLsQaNbOgSAhS3OX29FPkihh5eJMW9tH1IjdjkYbeK9VoaIh4tCt-LCqZzmbsYXkC8zkQi4V___B9YKWO0gQcSX34jU1gLZUDPQea2UE7CTLgl0sEs-K-zCHeyMLlyhZEwFyuVKWlBJEZbC3fKJUuZn3pFm8kU7z0lXnqxO3XSGKQBaUvVyoIonEY5R76wRG40rEReiAzwgpODo4MjEqt1ph3Mjc69GPDuhcV_-Pb7j2_7Xnch18YtpclhKVfKrkl20eRaDfFMJHcxiDxFoyT_UQinzRRNbwzCSLr99tWfb4Cscc_qwi2P-7BZqmSJ8rpZPra3ia2yMAkpMyOTHHgWWHDijpEJDuYiEans46X0qWeON00wYwjrRHJnQWQ6X9RWfBJMKW6-hVyTwf4SDa7Os0e2pZAqIxOndG5PDshfHL4NHuYv6GEO4ecDgCJXzsJqdQCwMCqFYRQdAJAJhldDtPGpTcRaHgCQPYbh9RivIP5CsT4AaOwiXeeNJq38AIDN9QF-hTL1c9g4xqhtEH_wC155BK8qqfzu1bvvO6Wyj89d0jU6T-RJEHB_Ye8YhIWvkB9oCgi299B_PIa_BvH_Wwwqt07kTgnHTktY8rtpaqS1YoauRD9AD_mkNznb8Be0OHgBbmmkJOCNdDBXD6gY9vhLdtPCyNxBUjjLNpSo-oJxyGjNHgFNgXMyBSPRg-QJumV24oTL5CV4Gz26F8t8dIIv4z7EMp-u-M0xyTdJCVoi0nurUAAg0bkzIsGlEWRcOv1VYWWxGpAHPEHDG5_AB820Keuty7sPt-9e3xB0aU1Q69aFWWsrr1k1CNnLO4niWuaWl-LDBmbHFxZSmSirdN7H6CNx2SNkyqsHUvKFhSWuFKk4OYDaQ6t9RdkFZohKX9L_a2Ecr9ctVXKXS2tRnOFn6EX96Bh6w0lUezG6iPB1eJFk2kr4hWB5CelL-l84f79VP0nAWx_wDsjETGZweMMkHUJhpSXJJIgjiFVupYPhOIr7qKMQz7PCLuN-MFho58holWJz7f0ZCfEKFzwjA0A-nsIGhtbIVAEf37775k8338NSWxdkwy5llsVwFkWwWsFcG5D5qA_xZpqNpmhWYhhV35G0IPn22EObIs_RqtVsDkoTunJUDIoEy_3wkjxkQKIAZdAvFGOz1Ho5RuxcCiMN2j5Jhi_RWaZSaTluo4hGGHSZHEVg4CANLLS04PR68P27N28_XjcUyQMHqSOxJZMVePz-5o8fiXPQi4WDy3EUxTCTmd4cs_EV4THoLQKhHNpk6GJRknMNdhNMPdP24zdoyyxDseGl5928uv1IjOgHrmBk10MtLamlLWKdUMmdNMcn9EXlVj1FKmdBFHmypLh-PTAULACUosVCeRVFD1dkuOswM2FVDl0wmZwjShvmIooexlswmwTfkxrQ-pmGAT60zxxxeg0vYHgeBSW5jKKH8ygCo51wSF4g4gCCdX_5W_wR8vubv9y8hyFJosydeeRg7LpMoCgc6Xv3fZoqlPdTH7r0wccnvymRPpKEwzdGF3kK80xrc-ht2hEMBoOBl5LBZ_rzyN_mkg1dCgYFOtiAlVA53OusWMl-yKKq5CSTrnRJPn7pLYRJZR6sBqn-TC6VD2dqoZFPdJPCYLqHIdLN6zc3bBEFWLkWBmWEU6pEmSSTcb-CvZMphnwr6J2fR1F_GI1QypyG3vCiek8kx8kmxvhOOZgV2UJa-PaHjz---v71ScNXMGPlg5NG0fKDr0CbyVsApcc4Y5cRPuX3_NDwWY0u_xEuskGeEakqLBreCJJN9YjGXbQv9JpUBNf_sYoMC6cy5SgjWVxz1EHxqeWQj6KTuS4wfqIQz7tc2lhaMdvqwFhpHdnhPjLMB5CVw3cblcjjJts2U3z0NK8412Yd9Abjsfew9O8vXQCb5wHwK8-_TiD7NJC_vbcTCLkK0Bk5jOpAFwHnwsN4Pv4Rk5EButUKw0LPx7e4EVtc1PO5SuRU7nisD1jOI88HenHeSfxab1Jpppv9SJOARC9G-5CeoGkYBSh-1Y3F-dl9MrVPUsUAXqm60ciAT-19As9Fm9QZVt-mU4ylKLMCu1Z5M_lKZd7exvbGZUOKn6abfeISHt0koxtI7gOq3e8ZtANM3U9TdPP7wM6r-_n1DnVIVT69U-4ZAlVf5WQnFvpSeHKVkxrWDsLulPNgXTrfAcYsmzTFgPyqzxsXRhdrmbJfo_QHczFfKfxUx_oTlXl87n54618g6mHpUcqcYsoWnSOq0uABcOiE7x_QyoT84g1dfQicX_C9W5DBO1SQbKgqSLQjAfIHvtqnLP7eLUw2CkxmMCIlmejKHkY1Mr-jqwOZm2QbTlAsRnClJQlwZ5M2HF0d4LCeFZbtd5NY7sOMw_f8f5Ph7D4p2LsGLBQnTuSLTHKwgP7y9gYSbXJpauVbxakVpi4IidVcNBQl5qsPb97fvOZ13SvRLgVTsJNzWotxvKRyhDBS9P3ShONEGi2bVunJFqPYQQRI_3UZkTQdwxnF3L2zUaWS_kV5n2foLfLB7zg_YevBHCzzDp23NgjfP5yP6mkv70_4I2BGWHIZqAnut8pn00xrCY67f1ETUN7PwyY4I2wBc_zuqa7sHIvVqAX8mi5uATPCFrDPCCr5rwGPJy2V-hNffNgA9ghbyKEEWiJPWsijGvJHvviwlMA_cJjNCnfKitJHgaUuEcXKtDksnrpyoTHGjVIZSpOx7I7xeEjLQmGBhFNjMuzLn4Kzaio54LWDDE0uZSy-ci9zJw2HmyJJ8NuFEevl8bZoBxNZLny0Z-HBjL4VWeYFl6pCmCMUmUCH0oyWybzT2q6p7k5dgjUtxBV0Pfx7eRNXw9KXKQc3pfTgMi68omxU6pYwRA0ht8VZBnU5gNJtriCQefGq1sL2el_DJiVElgT4q4BeCyN3PaKm5EfwcaMhEcZSuF_2HhjUcpVYcL3NKxEVp2biEY0FjMjKcLUkxbYd1xEpkUAZEbZWwwZduNCD9OXq1kKD_-M__4481-iyzkwkJCyXc49OoKniLWHLcnnRwS7ejAZ76l5vC9GnBdw0Q6XwmYJwMLocR2Gzx1FUgraAPPxUPjhPGi-uzFdb2-kzGt5MrrAwsi5cCzr4Zf7j_h7TWAu9hcNwLVCKjMSGoIduA3rPzH_YIuyCO7sq4a52rxsDtUQbTx7BVOEusq9CIV3ZXrDfn7rtrOCrALWEDx8heLViWvwzAYM5roU6V927VMa0u5SuKh61mVI9xHdmmfoysEUOV-Sjxvkdw4e08NgTTjltCUQ3RYs3f48hQrkiWCzT0wrSl7rMJnjj_JsmZ5HK7RurPI1urd42BRGLIrtu9o68ITMbvJ-i4YovDXPvG7TX3KwO_dtm9xbrGo3G7xPmHotiCiuW0cnJWRlOVq1l5iiy_TKK4AUo-A8YDiveX_o1-iRm-77hcNLQpdbfEbBG7rz9Kmoq0db9IXTpSeE7A8e7wEbReVNpfhVYTYSxHLwNFtTgGWDDy2gfl-AIg3ejUvRZ3Wilf26qxqSpGiUcC2DfVzg3IYrtIO3s_KrhBRoiWVXOP2PptgJNpb1rRyB99C3HPppGHXtAycSaez0MqDB88JAssduPGLhxfbTNx1UnAHtcrQp-N9pM6ztkzTxQhNnIWZuisxZFLRBTLGBrWeNhBXJGGWeJUssGao0TPRfTrI6CPnd8UaGgAXkgx70bJdHzuZRTR61fzleRPZdVrIqKgp0S2IMizIr5W9JCWdr4chxQfNemZPLoch9V2MJvhp5I1Pl5tbZy0_aAKJFraKNE_clltTaEIbPyLLLc_RRHCEAsBDaqg6csHcl8ji0msgsMP_asq0O2RZwU0W8A0og72L-YlDRS9YGsFaH4BG5rGwtMTMq11gn0AaFcUJN1GMikiLPa4YvwgHrsUD3Afzq1Kr975gPGl_shrdP3srY_z4C8PN8PmSq73Ai79Jx4DuTFE5Bzo9IqgN_a-jLeC1y9jGoNxic4QCNM00TMVC7dM7DHdewn6FYWe8MN6b8inaw6l9Tev9oPMxPGOq2zGswEm6EX4xLm3BPziTBX488CM4yG3TgNmHabl2WkxXDfsgmCMQkg9fSpJmvmkSqG-zAqeQ0Ynf3mgBHqkCcUu3qMYWlOzlmiOjvf9BCfLXX00GlIodn45tC0cCHUXkw53aV_N6JeXx2cRc0C61m9zITXH24ZJMHOdkAZ9mVT5s5LY1Mr8XbcS576qXvbVqXIp5ku8oVkkKvK5HuUq7pi1pOY3SBD9BENx7ETJFRi9T0OMaEO8sCtgI02dzg9IGaFczSVTMMdVHjKBI6eUnsSxypX-l7arVEJlb68m2Y8TMLm_lkG7qouP0-Y-fIRo096xuX-Z3BKp1Zl3wO1dfB12WEm5Q3kRhE4rCSEYiCMTybwAKOTCFaHFRLeN2GYMwad1FDOgoDTwCp1wl2I_4ZU3zyrHCzuJSp7qgwP-f1OYxsjHtIMk9l-coM72RZZzwOAfnJHJhq7efSRL136pBhFqA-CkDkZ9Le4IlU6XFzr04ZpoIXIMhzBKodxm3O6tcGG32FCZASHP6A__B0GRMoRkQ86lOR4tokmvuZau7XBQhtyKdc85jrTNB-F3ZV1hoMGYbQktFr6PI4RioXtOWY_PIXZuVU4jwgr5WiWkyWWGjVhOMEPkGCZRc4LKz9lqKM9ztEc5KjNB4QhwDqfa439z8npqrlJ8rm_XV5OK3JJ-KK7E5xjMLoPZlybe5w8hSQ_YaqgE4Z1bWqf0bq_qA8CdNPE04vP6r3v65d7_d7ffH9uv5xHJ59eH6cuezvcNGy8f_eGwyoN8mvkN_WWaGk6D2_rx1u6-tBsF6v51kavrz7i6nuHoa21o31IUsNwY69m7EtGLbj3eGEFV2_utslTutF-rjWKWuQpfdhJXsc4uMxH9RbnQdVY6x7Y9x7FnwMoJ_f5TExoJeMYrH9KNVfiNroE91_icvFrmkXBAzv4vz8_hQPkKBDXNNU9G8U0ie7n2_2od1yaUzKo1SEOt1E5j6Y2HKWyYUV4VERaW47lIRWeqOtyRpfKYI3LyoNJHLXhUCzO9Opan9Bt9HarbybT0fN6sn_ww7ujMELN7_dt4HQ2arVlt9vCuAqfDpHe1EjYksjXfsmH-yXSc7Z8MmtfTSqxHR8w_8wX39aHw5-xstUWyWGP683Omtb5fWEtZtvJ4TjNVAzreseX7uqlNmYOyUhe4yglnh3AaJc2HM8vdZ5TYl_u_T3cSbm2QS887rzIMt82xnEInHRHG6eLBQ6bnp1E8ADnJyNYAR0u1DPrTJH4kz4rlab44RyPmB20x2k4YqtPFnSPFbzhK59gQNVG_ozB1VYn2Rtf6naEAAAry6POLhs1l-iyDhiloQbEHrfZdumEUnqrrUQG3Pd-OJigbkWzj7ijLUkKH-72zlr4WtIOKvCWdj-O1baNMsQC9y4YuqeF41WVO4TetTbXsgXDt4RQVeajOAzR0jG3x_LU0TVLdi7LYzI-nQi6SMO4VRehXx2tGGQyX7gljDHVCsktizJGwVhiwGegTuBZyu-oucuz0nxgss_UhgMPo2uPLfAjyqiFSY2eSe-EcKRXa4PAeGpDOlmd-8BzHUhfuz8v8xH3cDX6ND5qhMxDop8hCDKfjVqtabLYJQ4ewnhWY1rmq7LRW55z6kLoloZGj7HM69qSFY0bzcmO5uLnNwNd3S5q5O1snR2FUwt8RG5fc4p8x1NISu-Cot5LbdR-T9esOngz2tU1o3LT5Jlo9chlHyDyqt3Uu_hVgBRMj8d1CkddgI3YCGNAXwRqA1KJzs9L1rdiC9CLZZ8n8gnqt-wldvQTVfpyPrXUVaR_9tS2orL-Oir7JOf1ol_lofb0GrFUvt1p9EewAyk74apm4x5CzwKhk7L10OxBMnJH9_DJvkvFAxK5qh11Vcf2vrWra9sqjpcu28OOxrtZu4W6gxnbqFWbZJsPSgeRu8GUZiZTPH8pRVrzbJy7fIFH2fmUeEhSvS8hRSBG9f1QYJFT2b0cE0PVaBdvZzLd0UPyuVJg9WWjezgqG39lAFFh5uhHOMfai4mQPnKvN0c6EEuPukVlVUsIm1e1OSf1oi-htiWC6or41bMXP2ksvhavfPryx-PO5f8qzNEkHCR8GnMXU3cU06-G3YztxK513jmXitjitPvudYTt5AeMUBllvKhkkGKGXx6C21kU9jVNPvPmf-7Buw48xoqBnJFpkUiOzfAWf4iWkqJevPN3L5TzOkWo9q9_i30zhHIylb68b2RCV-X4RDU9gblRfaX0ExLX5U-x0Ojwx7fvbv3vR3jCfFHXa3eo0BYOt5AWqhz_EEEIRalCXP3ITB9m9NMgzIGFoZoylt8WskzlqqowKWYlCv9exyINaWfFm6fvDE0O_LkZXy17wBuiPlXE-kA5P_DZBU6v6aJHfxHm3n1AHuNFowqQf46GEddG_10mbuu3GDjyxcN309kjHL4yyfK9yBf-cxzDOBxFo4tBNBmMLg8J-ZeD_wc">
<img src="../examples/hillside-villa.svg" alt="Hillside Villa — a two-storey villa with an attached garage, ground floor shown" width="620" />
</a>

<b><a href="../examples/hillside-villa.arch">hillside-villa</a></b>

</div>

**The site plan** — the same language pointed at everything OUTSIDE the wall line: a surveyed lot
boundary, nine `outdoor` ground materials from lawn to swimming pool, a posted `fence` round the
water, a `garage` with the sixth door kind, and fourteen outdoor fixture families from the bins to
the trampoline. The ground is drawn and measured but is emphatically not floor area.

<div align="center">

<a href="https://playground.archlang.uk/#z=rVvdchu3kr7nU3RJF7GrKGb4J5FO-UKJaVsVR_TK8vFunTrFAWdADqLhgAEworSpVJ2H2GfYB9hH2Ec5T7Lb3cDMcEjJSSq-sPgz_aHRaPQ_T-E2kzD_fPtmPr-BVS7WNlNb-Nc__wsEuJ0-s04b-QgrsVH5I2S6tBJ0AQIGA3jA_zZgy2VplqKAXLsupEbsChAWROcUPl3dzmCbi-IVuEzCslR5qoo1KAuZyFegV6BcF0SR0vfaZdLwN8rC2uiySHud084pzO6leXQZ0srcSlAFyAex2ebSfktLWthlwiGZKqxKJeHtRJ5DrgrZg9tMWdCFxCfwK2SKWOQtKQsicaXI80dQ1pYyBWG7sMtUkgWSXaZzCVutCoeM40f3_d6wD7Y0K5FI-wpiq5yEf_3zvzunsETuhXmMYVs6Rsi1I3ZQgvjeZlK6LhT4UaxLl2ptYr9v2AgnjRK5BSseeXcSpdA5BftLKYyEjXRGgi7d3oYtXH3qQrySRSJj2GrrF99qnYMsklzb0shK5tYZKV3nFFZGF06sJR9HfxT2OOiDZw1W6sEhLWmDkhZWpSmUzei5tTCpLDwbj_i3cwp3yiWZLAJlTSHCV3y-N7PLN3D7fvZpBrfvb2YzeHv5w-0n-H72dn4zo2-vrt_hA_Dm5vLL1fW7HlwGQXnx4zFdz29BgNF68woUakPnFMTSysLh9jYQp9ImRi0lnJ39bHURf2Mhxsft3_8Rd_0zTjuR294q19oshJFisRnEJBT6HjdISt45hdgmmUzLXNKaNgYnlrmXoHIWkBpyUaSolhWyF2eNrQrrpEh7cIUHoZfWmTJxtJ33uG-8jtURqiLJy1Sm9KnVkCiTlLlwShd4_ncWj1SodeZAJEZbr7yoTd91TsH5ayLAOuFkCvd9sGqzzdVKJYRS38egRCznmgNbCQEvpBWPqlh3TllH8ZuNTmUOqZYWCu16cEnigHc38y-f6BA_Xr6bvdq_EsqyNalkzIrZBasRWrlMlw7irdhKE_NNYMKdpL0qVj2-zjtd5iksJdhE5DIFpxsq2oP3uC2voXQHWQmRs3eXN5fvZnDFfM5v389u4P3lh7cwf0uf3Mw-zC4_zXqsNnjVobTSIrRYy5gliyzcqSJF5sMylaJIkVo4eUfPn5Co4y8LXnZxO58vri9vbuZfYthIYenKKPcKxr0xbPx5dkGsBaqMhx70LmBDtm0rzJ1MIU6EiaGQMrWoUhbo8ioLMb3wrHZZyurBZcSsN_pWJqgEIu-cQi7FihXGiTuJ-ghJLnB3woHI8y4sZULvlaPFLcz_Nrt5j5fZCDLmLhMFWNQTVBVtUBS5QidQq1kqbCZTMDJxoljnsmnCmVlWOeFA30uTSZHC1uifmdMefEErjcBIhJzwdxaPXVl4M7u5-tvsTRd1EXZGOSe9PzLS6vxeGqRYSvYP5DNcppK7QloLerXqnIIUSQZkZIhnEgY5LCRQLgMyFj1ypqlR9xItYDDMKPhgQcOXMe2-c8pWCuRmmwmnEvI_yCbhBfUBUdidNOHesUhYZec3V7Pr28vbq_k1r77FC0Wm3DZuUXA41_Ob2_fdcFcKbfCMCsjkRtltJo301y2Wv5TCabPADZBSW126rDJE4SLdemOyyx75Nqt7PGa8Gqxe3sh_m6qCbQTKb6n_H2opU7KZJE1mlZZYiUSkDfckzb1KJCzxA-tEcmdB5Jqw6v35-1u9PyPB0w0tt9YJZWyweWX6yJog8JRNGhh55QMeWoiig0xY_KRz6rdbg1rYSgMcGnWf2dKGz8TgvSf1teIRRdlFEX9Z3MznPy2u57eL2b99vryd3yzeXv5wdf0u7jKvqRErh-LMZGmUdSoJV0ZZ5nAjpUP70Lxs6EDupTFlToGWYxa8qyS1-sYeSsmrll6tVCLxWlcXkHSJLEivQ4ui6UJH_x4t7Qn82gEoC3R2m00HYG1UCv0o6gCQqYbLiB1gIrayA2yQof-KHyENhHLbAUjVxoIonSb2RZ7Tw03v2gHI5VoWaacDwKcdvEcPYt5S_G1cK3NMLgoPmwJHlJ0u8IKJjYRUGbYf9juIq1iNkFV9ubfCULBHgV3Mh0jhnCruwqXaooF6IciMnaWa7M9WGvcYYj0C_eHs483840viQqSpZcherl0dB-D1Gk1GsPnf_wG-jctHjHMTBzbTMheJ7KFYMMhEuUO43iRH-qDefePDsD14EXWjl_BiMIii5iv6_yV-y686AL-xkD9lMs8hkYUzEndjWZ2agbwo4ANenn6_N4YHmMImOGE0jIJc1wOcw8YbLsLVBcVHTT1c5aK469EhO7iF1zCMIgj_TkE-YDisTW2bO_TsvcyhDyfvGgp-4oVDplylry1t4hAAbv2DAC8G4yjqjsYkhv704E0_8u9G0eG7Ib8jCP8Go2xJ2L_tsbJbZH0grVIUsNW89KMIfoUX55N6aXrtAQ9gBs_CTAc1DL1-Amb3PDe0pWlUc8Ov2yiy_3VmJlFDZJOjMGthjsIMGIZJR0cOgpQVvCVLX5tFhpgAGKY0JQpW_aeEwSiKHnAjALlYyhxO3os8P4H6H0V0hIGK_9gMsVsLkT_xCzVUiBcaDaPoAT-oFpqTfT3ZX4iNbgvYe9IamCX_FPAHerwFzBgt4NKpSjQNLfHAkyh6GDaBPzuVK_d4sgdc8oewS1rgId2rwCdRC3zcBP_RRwdvKDo4YfCA4UOG_QV8OEgLNPWBFkDsh_PmwYYoe497b4Y6bFdu93xct0rN2bByNIIRk08h7BbdDdFyVJ2-ThdMrwtgSyMcsQI7lboML0EE6IAk5HLlOBhmQFbUipM6_cBqTA-uNcREGGPEAjEGztVrRPGv9VYW7Dw4LULHxck7OnaPPlsg6OLHq-s3ix8-XH7-NONogkJbI1elFZTZoVnWWMEx63IjC-fTNMoEjLiXuYXPHylMZFxHvkZhpgc_i80Sg27eLWaShfYBtaawX3LsRgsXGoUgzUamSjhMLa2_-AEavbePqQ8yhMoNH80U0CkXMg8JUcgauh4Yl_eQ9LiyGKOsS7GW33AWkOjiXhbEzkobEIUvPomlvuflktJREHagDJ4P_6epFP3RYBy0YhhFUadF6Y0J5vHoJoRDyxcIplG0rzr0dAvBW40Gwvn4aYSGfTiFS9jq5E46Omo-9HDNOd8pNCTaGJXiLQnhOYuZjtb6aI7A-70hbDyyXsESfTvfHdaHF8pxggqTcUSqG_RuEkWwzUsMgEmdRJ7rnSgS-bItaLJknmne8YCkPKl2jK9Y7fDmeXa80UGV9GcUsppNmZ6RqaE1-C4J5wRGoeHZTNgjB87r4wvhYHQxflLk3rh5VthqkzAry2k48LRbyjbrAk7D8OB9J8z0ta5MbkMC57UE-udBzdjSuZ0OhTrcgO3y_a-uuODQThpfQtmWjm841tvipVrpPI2JAeLKIzfSPtDBUm7RX34Hgu0WWivYCmVqYqhZ9ySpTO56cC0VLumx7U7Kra1vIB4W1TE-oVxfvKTstCjznC4qHxqVM5ZYLiJLlMahVhZSAV3U1gucNAaFTfmexqrRndw6SHKJB4syQdG0T522BywR2Lvmo3595_ACtwhxkxCKIHuEw9GgPrhadw3Wt_gQd6pI9Y6iJVVUwcfe4tOL_cM_JAsRQJNsiqFarbRHqEJAssfwdLTn5o6QNdSzJhs0yAZBQSlNp3DdkXu_OI-i7vi88u4UmqCAUmUwZfQneHZ2dgZX7AbwNX1MVWYqVafS3rHvV0UwmiCKJMNEQG_PyCUjRV7ajBdCsT1c-N3USEut73ALqyNIS-2c3jBYEwl5Hh0gJRnuNARhw2EUdc-jOorBKCmKwGiszyJGY8FOC8rqlSAgXxEk48qCtnKN_hvGGGBa6WCAZ8wR8IAjYAZuuIEa2JTrmkNKIKJRxSLRo5ieAXD3CywLEMCYAthBHQriqaNgYA-ghbBDD22e3VsU9nYxDMygdrd1wDwizu8CmvSfAVoKq4rfCTSdBmmf-wN9CnWXsIL-HtR-NN1DakH527awWJ7Yw6MkzYOcV4JvuqOGUjkMcuAIV02U_kXg5DjKyqh0Lb-GQje6EtNXIBNdYsT4FcjB8HkUTiwW1KrhRCJiBZ9UCk4mYNqGaXPD7v5FfzxCSzWtqaeo3RUXVdljT5VU8piE9SdkAgYVAK5ei3c_XyF71yjpVTbv1D9wjUFWaEl2scBftxIxp-Bei_BF2oKSharjFNxsIzfQhWzE41RExRremdhhrJIJh89gEV2AUyFf2ArnsLLso3GLFTfa2vya8pxP72ezWxAhJqN6IDaNlat7NxjLvRpHdZOBnXuqNrKwGJkrLCKBdRgf6NWq2ZT6JqQ9Rq6koXZPTddsTSDdRuW5omaqpWDVF7d8sOUr9yp9vV5Q-R7qEj-noWMuppET8xa8lZ6_8QQnh5Bb4TLA8gm7V3Z9wxrRq9TIQx4CUPKZQ45t96rmwS6lwdM5lgyGowZPbylpRbKTJ0CXlOBQCRpBJ9MGKm905EGfAJD7AH2MTQICb-siABwVjNIA_o-vhJxTKeuiVQoZDhv7-ogER7aUo01sCfp82sYbBLwjh0-BG_g_jQrKPkPo8wfT5uHL5O7YwWMrFbgxG-D6Y8arbQnWOB6GzZrGR63zY9vj899TgzEVEC9GDcc7RNuC_1WVo-MK8ChMCljOx5R_T_pNuGHk0Q4BljJdWNhXAAIY9PsNfjBXeXgSYNcCaB5_Q4Mm0VMAEtoqOKkhamM9ifbTpNasBHdGY0p2Y6CmeGM2hNregmmWwhhFrTpMmOhJP5cQSg9YbqBGff4KU-qqykm1kq1OMqw2OchobqPQVbLHIwXws1YFfS6SBGvgjLo2YptRu_BgwgGM3GrDbaKywMyOu_o48cB1GDSr4SsaIPn7P-IeXAZoDEKVhRQNqZEptiSogdK0oitxx9_k0rGsOeHBXXB6pxybUy-S9PWKLwAXEKi626h2v-hPzw_foVl8WT3J76jQ7ivJzQ5gY5zFdzt5uMi6x1xiVxyjnK0FzjW5dewHXsgi-wJH5fnUffPIM73DE1dUe-AtcS9OFFQyxnrFwX49Y57qV3iBYQNdphcX_fDyt0M_z-n6gZ9_q0vjJKZWzLbbycI9npE_D_M6fk4H3T4nvqFYFxv5S6mMtF9EnsevAoVtpMVcl2f_LR8Sua1nQ0Q1CWSdKLgRxELeqDTNpc-a0RSpZp2g0GYjchDGiGItKbJtapHA9o1wnBYH-VURU5iaqeO2AbqT_mh0ELa1KMvN0sg8F1AZxtG0RTk9Srhc_tLoCngDtG-fL7z5aofQZbHIdVmsJceIrMCj_h5d_3DFNl0_epKwTYlFqganA9ritCaktkf_SF6rir0tDvh2ne9Fo-dfJRue_y6yJMd7aKkzWq82aeSW46M5s7xfJJkwa0oIq-L_IGo6yofhAdlGqHypH-rzQy6b_iOQtbNXIzZbXXE5pWO_qBOEYXDLB3RSNtWlT7uLWs2nwehrhORlu_1J4_hQnoMjAtWFWtURBEok6mIFqroUKND--IAwk1V61vDNg7ZvPiS0mSmXNeG0Xg-eu0zHyC4Gf4psOvqjZIOo31LPP0I2_XNkw1qWv29vo5rqD5D1fVR8uNqeV9T32NzYSetoIIOTPNhpc-f0FsSyZM-tHCyl20k_ysmVBF_tz_QSXvgJqlD6FZZm9ChUIVO-VTLBlVQKG30v7cu2IVfp67uFZ6FK6Z8uM1QFghEblHZq_1s9BzCAk7fKWPcXjQEc6Tf_0Vb_X9Pp_2sa_X9Jn_9Ptfm9rpx8zwNS0D_BAUuKF4QqwtxU1YeppupoZlzkiS4eKWTDSr_YyJRK_cqFaKUoN0tp9kIJ7CYZ6jlpHxxpmrykwXSw0g-d-285FVqpqqHogUNPitQpjAxioExT6hSGrzCJxtqBSmyXx4uoO4hKkZ6ttNmAtE5tKIoOlyZ28sGdeaqeszwNCCc_NaRxQqmFSuvgaNSbwIabLFQa6UdRrz014G9Va-6hNfZQZX708EnoizcHiTMewDoYdRgcjDq0BhI89id8-OQrMw5LmQ4ADmYcjiMG3Rn4MQEvpjYkV1Pa0w2t4YYAKVzGovaQws9L7bHY38ObRPt44yMs9lsshsKcro0Phed8iawfJOQeleTuMnarpcF-lex5-409g6XM9Q4Lj0bJZmBN9TVVzRuDzcTKVbkp54yhzU0KEgaiG1NTvWPd6MET3ejJ0W70oAVBB3y8GX0AgM-2yfEwn-ns7pGHs9tbvf9EW_TY6v3mHMb3lx9-mF__R2NGWZPLEA7uqB-psFG-FjkOt9fjvd5YxWCEyq0vWGKc5aHJqoWZCDRztRFdykxxio96QHkaGa4MA8MV_oeGyXYhlZiMprgjrM96ZFzkG7ZWG5Xyj1SobMHz5X4_i-s5jYHEsFJU7US74pmumPMVhwbLCh87GIz2w6WowL6ZSS3kalSbYchwi9xqHFu0VCluJJmtudQYi2vxYW0lsFja8BOd3oGu8BPH-qqD4fhP9FX3Jjcu6vboE11VtjxNosn4az1VNoB7rFLb6PmFyCTtETUaznU_db8W5sUT_pI9G7ZKYSNq602aBpKePvkTDdpU74q98FMos5NY9CI7RAfuSzDUPKBR45x-yUHak-Rqs-QJfv_bHbJ9fOz3WqXIyP2CeXqOm3Cr6RdkaJJhjb9LiZsBZ8wT4bHv5uKPOqiLG7-qnov9veN6CP7-ytWKXJoC3t7Mf6rqJpUhRju-1FhLlfgjoHIL_icy-BTZDl5T0hw625bQucD-L_riiG4BVekoZeOfDGxLyvidbtyW-Mvi7dW_336-mS2-v_zhx8XtnGbM43YEvgylgmdajnW3cBwCcCqvDKoGKdnMdsvWpPhTivqBRq_9oMd-mMwWqABUU2pkNtPxXm98tLf-n9jZcK9RWLdXyL0F5MFTcwTVA0_tbHS8IlQPIvwe1s4v9oRe9QIbbvb5yYQme2dk6Q6YHB0yiUbMlUu_Sa6DtlBasxIXx2clfKP8AKc5KNHEOT9aaWh3xhmrxyBBVKO9BPFiP-2V4l7aaqgTj8oHWxSpc8KBYRGmj-h_6Dji5o9Ew0AgBfSd1iy68a7m9v3VJ_odQEiFqZAeh19LYd4iZSrTXqjo-klFq3CaMQRxzBkqf4jwCs078L8kWIWMpIr7VzzbKIo1sPgo2XLK5eEXAv7HUK2fbbD3xF8xLpaPcHJpkuyDKNb-c0xWTgbR4PwsmpwNJieE-1vn_wA">
<img src="../examples/garden-house.svg" alt="Garden House — a two-storey family house on a 22 x 22 m suburban lot, ground floor shown" width="620" />
</a>

<b><a href="../examples/garden-house.arch">garden-house</a></b>

</div>

<table>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=jVfLbuNGFt3rKw7khSW07KZlWep0wwP0w4MZjDMG2p300i6Rl2JFZBVRVXo4QQNZzRfkX7LPp-RLgnuLlCi5B2ltRJXqnrqvc-ryBG-R2qpWaYAPq0xbqFq5UJEJ-PPX3xAKQqqMNTpVJd66tLhVZgHaqqou6bx30jvBB8rVqgwotQlwVFsXPIzFRjmjzeINHlfLM0deZ2SCVuWZytbaW_f0uNttDeHzw8e7u-8fPt3dPdx___b2FoNQUO8Ec8qctdXwHJ8KQu6sCcisdbA1GQ9tghU3S73WZgHeO4JCqjxlsodXf7Ka9wbEzb0TFKos37TgUCbDXIUCpNIChVoTVHNKngs87z_Hf21c9Ruimv0OFvnKGR1WjtOBeyrzs9SaoLShDANjoSsJcnjeq0tl0L-Pib5497GPX3rAyujgUVU9YOF0hqukB_hUlYSL1_LDWBcKrOpeDzjBzTaQ0-xEQWWJF-CK6aCt8TFH2-tJkiTI9Fpn5OBWxksI__zh9hYF6UUR4GPSOGYB1R4bVZacsjznLFfdpPpapfRGVpyYp7ZcVQa-Ltl3qUGbypeSKrwU7PMeBBfUOo1Q6HRpyHuMkwS_YJCMkiEGsyTpPEyThJ_bh7S0nvClBdsF3AG7iGCTFmayh_lmu8t46mz__M2mk8neND5_4WpJRnR27R6aTKrQBBw_Xv9MYIAtu4pSzalE_zbufYn_6JAWZPpYefJtMZZx8QB9ThnDMXqbgRadA9ledtDfxUL1sf8IfFPAA1wpZQc3ZmWPezHZ4_5LlWUXtIFliENfmWcdzJiuDua046sKxVcwpW0jGUxwyqT0TAc6LStBlNosOwpwwPyWCecC2WT_z__9Fi21fyYng1S7dFUqaQhDlIngiTKUpPLhm-4RAnooMAsKUHCkyq-ITA9xEeB8ZQ-V0qbJ1-W-qTc6CwW3YHJMsEKbBaGkPAB-w-5qbpbWd51d2243xrrO9pjfJclx0x-71Gm36WTXFtH81XPzxqUoHdEluwrPQDt9Md31xd-BduNkUCasNpndNFQbi2tAm7Cr44QdGgiBedMuw-NvMLga7w1mO1d3BtIBDZdZjqFKaxZS8SjtvP01vDZL_PE7UrsygRw_-mDXdLSWO50tCIPMqY2B8oLun6q5Lf2Qr76Ndctga6j5KgTOi_Qc37-wsc8ibLAouS8VamVgDQaPywde0WbxOBLYjdMhkIHK-fCWJ0Icb7nnbSjIodaU0qmHzlDZNfFdh_292CrWgwTY9PFofMV1Edq_ivp3YNMGjLbRxhetkdhMv2ITw8Lehgv5NzZNNjvnzJ7bXCW9rjS82KnHDmeEJdUBaUnKtVluJgVtFv4wH97mKubhKhlNLnfyx726Ffo18ndvc9U_MBXmCUUuI-8aU450Oz5U-X50-l1bsVxvGcP_P19PPcgE94SamTg4CoHZJSoroK1aDV_DF3ZDDtrIYq4cUusMuRHmymsDtVDa-CD_7tg7wuf3sNHE21UzhQhtDLvVHj46dDMieovZVYKqYm3OHbH6N5Nhs69WJoo5z0Of38MHZTKPx8aXxzjKWFud-ng8KFvQiJF5oHE2RG0fXLxKZBBOtQ_kTDs_CuXEjl0esh8fbj7--8ebD6L0jDFX6RJey3SLUKggW5kkxpBDrlKCU0KfUCizg5VSOUqDMouSSZUSE6HUhvZOsvvjJKmqOASeyjWbn-1nE-1haE0ORlWUHbVfLJiot6jX_lL_rm1AvrI6dbvBC9xLAB6DWN7hYV9KYQSTxXA0mRwwaHIVMSUpzQ1cHF8xe7RNGunYeBBnhvO5DcFWfFl6CqKz7fi0nR2xWmfXOynbSYkowqGKTKIioG1pUZBTjw35gMY-suiDrsh47gkfHPPhdayUiL6Hmts1jWDX5FrpN8FDObsyWRzLHeXkyKSxzIONDlypIWqreavXoSXEfKVLPvnU4-6HTzcfpVk8Btvrs4skeTnjGPAUf0x5Cs3lVjo5both2yrijjjPbeSZDi5wPvhPIZ20I7euI5Ux1TfKZfEOiH1U2yXnUgq4m7VaR4Uim0KXFLNYK8OH6LJERcqLnu-7uJGQzooMIXy3XTbfs-ZbZh2ZiHTVjCoc9fDsH4Pmifuk6YjxVYJA24A-b-y3VrOu1R7iudVl1yoZTRuT-EJydBaPEdFqdnDWRTugseHFbhJ_ZjUVqx4QdChJ3gOB2tmfKA27V8S37bt4X_6WC_9h_oQ-v4i_V2atfPOPCoT-OBlPz5Lp2XjGq196X3p_AQ"><img src="../examples/studio.svg" width="270" alt="Studio one-bedroom flat" /></a><br/>
<b><a href="../examples/studio.arch">studio</a></b><br/>
<sub>The flagship: fitted kitchen and bath,<br/>an enclosed bath off the hall.<br/><b>Lint-clean, and import-free.</b></sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=lVfdbtvKEb7XU3yQL2IDskrRlqI4JwGS4hQFeopeNPfWiByRe0ztCrtL0TkHAfoQBc4D9U36JMXMkrJkO258JZHc-eb3m5k9wyfEzl2uufTObUE78nHLNqIzsQahYBs9NSic96Z0foLOmxjZQs4HbIwP8WZ0BmA2Raw5vZ_o30EItHW2kldbnNPDaxNAev7ivSLkU6w6apqAjXfbhLSaoKtNUaNkb_YcFDjU3DRwVh6Mh2tjYyyDbAmCuGCicRbOKiwA3rP_ilCT5xJcVjxBcLAOog4FWVQOWxOCsVWy5Sp543Zsja3CBExFjdqFyCXWXx9chYn41RkbcL4qnfNYc-yY7WqClbP4SQ59nP4kSj-uekevE_im9dbE1vN0dIaf1UTNgigNcJuNnqqpaQZz9bMJ8GINl4i1d20liRoy6LwKrSnW09GuIYvxl85dfu4__6WhOMbvI6C1JgZstyOg8qbELMtGQCioYcxu0pN1PtbwpqrjaIRee_nB3zZmb2wFijjPJtlFCjKC-Y1xnWXZ_TLLMjS05gbjv5lY1GzxJ_yiUmO0gQPu-tcJ6gR9zeUMUHRB6xUo-kLQrxYP6H-nENmj9298giORO8YRuYsjnNn1A85fqWlOpSWEx9Lz7CCdX4sVRz5-JsnEY_1rLnMgxe_SbdBjUmMqi-h2CUysOgXrc5WPJehn-NIXAXxrA4yNTlPc5yDsqOBEV-ugFdgwbW5AdqheUOFdSNTpatewwp6yIZIUtqdYs1QQWTS8iSChaEW76Qh4TE3wfWRvnMdVlh3RbpZl-F11D1xAnwsh6KF4vj14t_HOxmQ7xUPRvwlgChFsy_c9g52alwr9iB5TfErSgb4GRe1q9izUDJFsKdykKIZlyf4QycfVDYQC2uJ4kj4orVv7JqDjpPpCXFdwU34ob5OpbnBpqskVqwWGPTpTxhrvsgy1sRXDMvmkDqETtzV_SXgAfjZKSoKnRh8pOMGT4y_jael9D2_5BI9i_f_sy19nXy4J74wtXZcCmAphKkxIUnmmbeeZM6kYI-bz57TN5k_kJB6KTBH5YhBiWw6qrp8TyadrF6PbDrhySOvpM5chkSyNnJqpDCJGSov3WG2aNtQrbJlC6zk8lFOXStlYyx4bKlgK6tD6pXGn7mnsIeu2qKWPu92l-q3QMDZwVKpp25gts-w-n520jfEJcke-9G7NzyOnwk3QCTDPsvuFRuUF6_KXMaQx5tlrjDoApsgfezx06nsxDd5Jj0L-tk_JMFd8a0FNv2Ak2upUP1cuG1u9CQhc6VZzNWwT2ko1RefZZKmdvd0hOkXWmXYxQdEIeV3qM6lS3h-33pqazfBZe1KkO5aGGdyG-m0k0rp5lPGNN2XF_cykiowdTD401IO90uYk7W_nQ94lHm-zLMXvMDwf0EN0-wH8R9FltH0XsB_Ut8HYux8FXMxeACxcq63yNRYuli-5LOHWQZ0v59lkfn0Y1O8eleM_3YbG-C6QKT_E29LozNTEKehShv_ygDm7SgvOgPlFDo5PME-tq13Hvq93bcIv1ruY_O4RC7viJFYJZ2hVfYRmi6FCrlOFnPKYgrF4asQTBs-faQJFTcanAAsTJ_P8EAw5ri2ZCg3aEL3v5v4R1OLtK6HO8Amd83fa2tdtjHJEd_NgSh7YqCSYIDo0w6VArgM4byjEYZk2JbZuz-Fi-rgI7m5FTJAPxfqjTJofZ2HxQtEeq8lfq-b6RTWHvYppz-FGI5KuT2V_dTJpGZT7wRsZY4yicUG2wUGlNM5p2mY3cHv2NdlKcpTQ_7FnP5hoY5jIHUwTIANO4n78fIOV_IQVdm2oOaR8sS13zsgy1UbFdMNmq86b-LDvasbUYG-s7KlB8tk7EX3LmGUyGP_zB5byG-u04q5b02gaD1P5v__6twrJ1pLOZzpa3DbdgnZNG1Jfl1M6bDVgFA9GTxX653sqYpPugeRNrLccTQFCTba8HC7Jq8j3cYWKY0DnXQppabYalnCYPZcfz9WgfhINPV9peHJajz5zbAREExvWmx2w8-5XLuIzVz_9XHrq7O36K8affFH_meyeQv9FJuw4z_LFZba4zOfy9tvo2-h_"><img src="../examples/two-bed.svg" width="270" alt="Two-bedroom flat" /></a><br/>
<b><a href="../examples/two-bed.arch">two-bed</a></b><br/>
<sub>A larger dwelling: every room off a central<br/>corridor, its walls derived from the rooms.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=hVXbaiNHEH2frzjIhJWIJUZeLSHBNnhDAoE8JXm3StMlTZOZrqG7xuNcDH7aDwj5gjzsh_lLQnePbibBTx7aVadOnao6usAdxPF8w8aLtNg2pKBea_FsMFitoTXjYblYvkfXUMUtO0Xod-Tx8vw3nKAmZ-aVtF2vbIoLVCLeWEfKAVvxkI6ddbsA8dj23lntPS_wg4If2Vc2cLiEyo61Zv9NcQHg5fkfrIN6261TFYKXAbJFJBnQkDWQXsHOQCX-OaQdqpEqVTWnAMJATYPNb-gkWLXiMF0bEf_nYJ2RAS_PnyEO1zHsFqS47iTcrmcHWEIMh9akqUSAykDegOCoZZOYYboOg3U7WKeynqG2bscmwo0ETokepMi6GnhuSO0DZ8IjnnW4jp-3IFfVEkX_nGh9K21nGw6oGiYHcgYdhcABa_JVjcY6XS-KriGHyd1ei-XHnyb4owB6ZzWgbQtg563BsiwLwInXGn1XFMAFfrQPsZkvsd-OpHvDW52rzL3d1RolJaRJXSLU5GMCYYUWhjutFwXyf5HDSTEtL8sZdtShRM3pdVWWZWKF3LY1N_6-ydWD_Z1zQEMbbjDJrCZAH5vNUa9SN2ziQ0p9f5L6MfcxyaljVwXwlPv97lHZW_EINTcNKK5v7yN_SjTjCAOmTFUNGnUPSl5fPv01bmJeOohTmSXMrulDOqGOvObN27AOzC696iB5p6NQaUWsuRnu8xx4zwda2-pXxyHgKio1ajj9qizTx9NZcpD-reSo5z4_f59DDBwUb9f_72SmN5L3tP-_fhQLJ5IdIZYZYrWHWJ1C5Ck69eQqjtVKtC2oEbdLamdlYpnLk9tMNx0f34U8zmQr5EyCG_0knXQCGfcyTm2BX2o-XEcyCHGvpp3NwrpoFnHIKcqaG3PfknUxfj8x0kx5sEbr2GiZScIx-ZHZ0V6wv5AzzLT5CTNLeI75dVniHGLDJqt2h9EJK3YavV8c0qLH1t6F4zijUGlZc3iqldaFFB_KL_bsV8lPToPSWpwHXZVlrv79ay-MtpL9zrpgDR-5YOr4gT1ku41HePitmUVSR08NsiVYd1BpD6fSzaODRVzW6A7ZJqJKj0mf0St-li1NziCTtgly9JcTyOxurzCXH8ry8ercfybFU_Ev"><img src="../examples/attached.svg" width="270" alt="Attached one-bedroom flat" /></a><br/>
<b><a href="../examples/attached.arch">attached</a></b><br/>
<sub>No hand-computed coordinates at all:<br/>strips, on-wall openings, anchors.</sub>
</td>
</tr>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=pVrdciK3Er7nKbrsi7XrgA_g2PE6tRes7d117QZybHx8CWJGMApCIpLGmKRSlYc4z3AeLE9yqrulmYHN_p34wgXD6FOr1T9ft3QIA_DKLLTs-GCd3IIvZ6WbCQOz0iyEthv484__QCgkjO5ub4bjwfh2NOwMhted0U83w9vh23uQz2K11hKOnnon_bPjk9Zh6xDGhYS1tgHmzprgCcEHJ2UAa-jb_ehh_A6EyenbQrhcmvTbcHQ3ftcGxd-8LUMhnWkdQiFXyq8L6eQJjAuBYBLmIguQy0zlkifaFFZL0GJry9AGb-nhWgsDPoggPahwSVICeBUk_JZEo5kak8QHv9PLU3x3CrkTGw_GhkKZxQncBjBiJT3M1ZOEXDmZBWWNx6VMhcsKyKXPnJpJ6HR-9tZAp-OlllmguaeXhEzTT-Ho_rgN05nIllM4GlaqZ-XgT_KXUgTrJl7lEl9pw0xmovRJUjunAfG11mHzG2glUXAXio1wOcL50jjlZYK7Oab9wMdehvT08fgE3qEyomDC5CjzrijCSd7VwY83gI_asClUVoDyaCBZ0FvYFFt6p7AocCid8SA2Yos2ssJfWofgrMgv6S2tnpRZgLN2RVLNbChgJnN84CGIJU9I60ETEDhnMicv3ZPKJMzwwZ9__Kd1CNIEt21DIbRuw0yEog1alCbHh0sVskIaUrjyaCXZUuYgtDWLhumewMhIEPmT8tZtQSsTUORSS3BS5GhXbZg-Tu5Gox8nw9F4cvOvh8F4dDd5M7i6Hb6d_gBaiicJIq0DNioUyZZgVgZQwYMUHnE3yuR2Q0tSATZKa_BiC95WHuYl6f36bvBmfDt8C-9uHu5u78e3V_fwZnQHgyEM7n-6uRq3cQoQkIutVosiwEoKXzq5kiacwMBlxQdhFlAI3zoEY8GXBlY2lxoHghZBhTKXJImxkIsgyav2TMCLrY-bjpsq0gK0tUsE5uG81E0hgnySDsTMlgEKu4FVmRXA4mV2RZ7sbLkoQIU6pFgMBLiH82Tq5NaK_T631sH72-H1_QkMUNdz_IXWrjcoHc4t88pMyD-cRCMynVzORakDLJXJPZD3o3KlwPXwV5iVSufSwcaWOgeRhVJovYV1SYGoiila5bjIZmAj0ZI_z0utO4WkteLL0oE1gcNULrMloaxttpQBGIXt1c7nIKB31u3CagWZdU7l1l3SJtFiOV6yiRsMjfEJDifQmZpbnUfQyvzxGQqsUAi0QLsxYNfSkAMK0nkohAH7RJ8krERWKCM9rXhA-mPdsiB-I-W6CpJsLKiB-40yi6PjKTjJ7m9KrWFuHQit417E8PI4uX-8Hb6djF7fj-8ersY311PIhKHNXK_1FlhfK1KqNZpDS9jYyrdwQp_CUIoXrUNIGz1liacw28LGqYCLNZb2HwSajG5DJpxDU_YoOAiXnbTI4A5ex_R4AL-1AEqDWlutWgCHMF04lcNZd1rFZrT0LayFCwpzAxuX8tDrdiEUKltWcStZs8c8ieHAECQafGclg5OeMk7pZY4KmKFRPo7u3g_uRg_DaxAeNlLrSxAwV8-hdISYyRymc136YgpiIZTxAQThogC1WFqg5VsDgick0Yz0Ho7-_OO_Z91jyKx1uTIUAJLITnqr0S6iUASMKuh4I9ZoNwGub-5u_31z3RgPWi1xr0GUobBO5uhAbCikvl63OwVnS5NLCn-Yegj5djgecZJHk0EhnFA48_Rx8ubhbng7fri7mTwOPnyYXI0-fLi9vx0Np7wodBjMu6hkDBC5dOpJ5gTbkIxCBmDolw5wDWsMGZFFkHDKw5xMFZWZvNpLMOVqJp3HuEGgpckKUUccbykbkjHMtgHtEZGUlkwqTloA0XZaAGuxlg4Gp7wtmVgjps-EltC77HXxFc595boFkKuVR11atFt6sZA5JSZMl63WVzMdErzT6XTAF1Jr-AeOKDOypc7_8ccusZn4tTJyCq40voqBsFF5KEg3uXqq6FsMmZS7iRqQymKOlIWihPhDBcypfgq5jeO9WEkKKg3SiWAn8Bo5BEZ1pGx55Z8pd3iYSW03hCwavmPNlGPNbAt3D0O4vr0fD4ZXNxVxIWN8gXvpfIC1VSbwlscZWNbHyU-jq_c348ndw3CacjCLvBZGIkAmnlTYRuKBAZwF9XJBuboFbPYqf8W7g3_yOUinrAOoHbbf7cJvcNRtd4_hqNfvdpufLs66-CV9yLT1En5vYG8mM5n3ELsODjV2j7HPEyh9-O4CoT4C6X8B5GUCefkpELKbz4OkgXF5f4WSCN5nUE7rsfyZtbMnTeSVX8I5P20IxF_2dCNC8QXdnF3UQPT5rwSKOfxzOBcNgS6aC6tdnTl152_-Ed7bhvMeUYA6Zj7Pc6ylxVrRq8AhUUu5BmXaMSyiyTOxW8VakEAj0ezMRYZBgNn-CdzXvg1HFMB25qLUk1sigEZSHkEPInKg8lduEksMzPbsKvzn1a8S0Kqf0RxAi5nUcPCBX_4nXCvkRQeY73yqUnJ6tgOeXAjBk68k8NN98NeRs_QOogwEHpnMPmw_wb78Wtj-F2GTg7Aq2A12YE-_r2Hf88sJNMJGiB1YpKJJ2oaDESxK_0xkNsK-E1rXmAmWIDLlshILEbuLn9yowmc7J_z-Rbf73O83tCFC8TE-ceMdq4guhZgNH2TM_h7mB355TxVlUFqF7Q4s1Z9R1Is9Ub_r7sHe4MsH-6ISRMNtKWddktMQa0XC4FUoSU_wTW6LxRW1arhSUT61YmL-bBbYKqSCi3h3lX8aFQD6GQPlr_IJA-PCe906AHHyxycczzijEQhoOQ-RdCvTqiRsFFNI4GLtpDzVk1jgymxZFS5VeaZ8U-7YhSDMZo8hE1zzRFYmXKwwIsvCSh0ZueAKRwqqF4jJaBSHUzxJRNI3qA4ld2KwECy2XpqUwQfhQixi4oTeapXDWklHoDMZNjLJVS0usm-usWOBnznrI4XSwvvdTYi6S8Up7gY6Y7vaif7eTtRr4Q14nXovS4zZXKtSJXVZl1JpK7a2hAWG5k-XVljnISxTZyzcUg-JrIr5WKxfqSyiXkmjFMP9sTNmp7tLpdBrDST2IAJ8j3EmLhQDZMPMajvbw-jvYfS6CLKP4biM_8hWMa6gkTbrYmLahcACg1sKC2upkFvYS6z3yDiw2tE2W_q61o8lCtf72BdNL85tqX0s8b2iqib2DWglwvgNFiTYO2vH3p6mZg33RSKuX8mgMpYOLbHJqnFHhcZu2Eb6gLJie4orNbYQUgD2RdVTk80Stko2TcFttcLkzuZNhrZj2j-L1ayy6xSE2dWbfkW4sQGjVqgEEWhIZp3BaGB8kCJvx6YN0YGSiurYN0klMP5yccaPuMy-4BfYX5ExxMCxx9x5cifX1mHDDk4ZxBfW7Rsipqe4IWxLkT-KgOmvYUsNVdYmVDVoMMJTkJqXjroxjc4kFjuoTNz72N7Bf36nm0OQMXbQ3qlosh6MVARZbVWyMwx8H3d8dheYtilOvL_G051F8sKuBFbrURZ_2UztrPPUzsKZUrhT-Su7w1HQMRJNieHruxS-osvuD2-yve8-Gt770vC14AReUY2zs7N6-EsKLzy8JkI7AE0CwHmQGUCcv9-YnzXYyPQc5v8uRSe8ITfMsVK9jKy7EDMVxCx2CzBw--bBQaLdwq9lFhqNfQr1mA18KnA_1fmGX0qF_fNxITmiS4POFdLX1JVQuaQilzvHKn9l0rZFvlux9P1do5y1NzRScByK8T-NjUPPvzC0X-1VPfbLQ-XOUKr_0DI_3uZUwB9CPIWh1acWHoh4VLMHHgl1Dc5WuG-ENTh31Pdc-wVyyXwHejPxyiwhFUPn591dbf213D5uWrsOFAizg-wTSyfPOa_4X0Q-3xW6YfSxhfk3rT4afdUQpazAR3bYfpx5q8sgmw3AqkdKYrXjwYWRRGVwGFu7s3iYOCWjrk6QMNW4qpNFK3rhOXXGJg6nTjufezzxU5jlc-WDMBlz0sGH0fAt165xBBzFXlFsh2FM3-k0pVbOcX1QRmnYehUrpsMqsf5SChek62D_nRhX7ILu9rJ-iFv5q4yHMdWvmQhC20UpT6o05YVRQbhtvWGIK0zGjV22PeViLbSbnlNfOnXDCLSaDDkzHRcxV1YGE_ybwdUNKdHY_T41xiSnQqAaYWOQfhbY-GsBZk6jyADiVrG9p71u8t6o9VPgTYIeJmhloK6SqbebR4NnS9-Zwgf7JFPp9jVT9F_uTbEDN3cqX8hvgCOy-0m4zJYmSPf1cL3evnQ7eEQ943zk6rz1kV0D7XCsc8-6z-fUuq5HbzKS46PRMxsCMp7G6G73-fu90b6wGyIve6OZlTdHv-x2n18yCflYFTS-Kvw_JQBmG5J_VwQ7F1Wbp93nwFl3Cygox7L-3s7Fwc5glb8KE-4eAafgKkr26lYJTfyybg-M8c1doJnMG7vJ7acTLqMJ4Qw7DN2d1tAXAfrfBJAVQjlmV92zbrvXP0vi41A0ycgjqgWz1im_fw6p__03Ih3uh-QXngpMPElB0tnG0G7dMtg1iFkZqD6lg15KwfFkmZ34KAUUjWUPgXPo4aPotZKZxNCUw8o-SX98sr-9y0mcFipr-6qIgMymMvvzz4WH5iT9b5rk9POT1KmYKJt4-pu5mPNbfbVIeVhZj1dDnLVzTrR8_GgD3x6qW010cYKzYiFSfk0M6RAbHr_un1YLs42NELq3obGM59s7KnCf2JaBnipfHVHO8DjfF8mQpqS56QsPDuGxA0RJRc8pDdepZ61Lj1ymDSsVMO2JwCbFZWkqushIuDSeV9nWY5c6JmiXDiC9zCx2yLF0nDfoiceEuuS2Ofgg1ydJSFA-dVS4h0InOzlMU4duysaAkyR5qorLiBUuEMt_ojmJ49g5UTs8x4Rd2jvFJYgkp2U18qWOPMczz3gCR80brCkY8gaLhDeTwY-vb98-jB7up7t7BotScuvqkM97Q9yz5vWRlXWSrj1M0-UqvFSwlFu-sKJMoFs59K1xEro5gcdCcNdDBT4w5BPaZGU_Dd7eVNc0cF6KDM8BvcagxZpMl8n6yCGqk2FfSBni4TeWasFCgTUxnmXEY4ddVaJ7BRW0pCsEAGtnf8bj6YP7dAevumRAv6M4ZjLbwgHe2LkS5kn4-Auy1oN-t3_e6V50eqf49PfW763_AQ"><img src="../examples/bungalow.svg" width="270" alt="Bungalow with sliding, pocket and bifold doors" /></a><br/>
<b><a href="../examples/bungalow.arch">bungalow</a></b><br/>
<sub>The door vocabulary: sliding, pocket<br/>and bifold leaves — panels, not arcs.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=pVrvcttGkv_Op-iSKmX7jmRIUbRk7TlVTETb2tNJLkk5J19OGgJNYlbDGezMQCCzlao8xD3DPlie5Kp7ZgBQku29hB9sEWj09P8_P3AfZlDgRqyMFgpWwuaooRQPUkmjT8DJDXgrSvzFyJwJlEIr0YGVeiX1CgRk0maVEhas8ZXOxbC339uH-QPaLRhfoAXciHWpEKROf7pvQTpYVFJ5WFqzBouZF3ql0PVhgZmoHIIvhCeymv4XvX1YKmMslEpoqFwllNqCdEO4KaQDo5FotfGJF8s0u_j504f51bwPQucgPeBGOu_AG3CFqXv74RRfIPjagDZ6QI9LJTWySmYNS2PXDjKzLo1DqKUvSOvKPmAOtVDqhBWGQPz7b_-E0qjtymh4uelvX_GVzkeQEUolM-nZiPD7b_9LZsk8SYRKZAjCouiDEgtUIDwz__qHdMhQe2tk3gdtYGEqndMJC7MBobd1gZadQJRCuxrtrtzkSYUgPLzMNv1s-wqsyGXlSGqwxC24oM8CwhqFqyzmIFxQQG2hlFf_c8Bchc2iASKTq8cCN0b8NDs_h_np-3kfcitqTQwFeFshXP_3-29Pf3pH3NjKNx_m8GH-0-z95QWcXcPF5Q1czd__eD676sPs4hRuPsxu6AbRfbw8u7gZwgwshmCIgQ5mGYJ2nSTr7UMmLMf10lSWCKR38IDWywwdWWQLb-Hfvx3A1b-5v1v_cvLq2wP2nNAgrRVecgLpar1AS8ZfWZlDJnRvn9xt0Tkmd4Y5O2VKzGEpMpGjA40PaJM9G1sLvfWF1KsTcOg5wE3lSZYreAtH09Gotw9Gg4DpCNbrcCJFOYqsAG3WkiQiOsB8hRTA6GAhsnu6eEiGIWtTgHAOZEIpx3_29sNj0oHaSr0KyUMCdAilZzagjLl3oOQ9Cb6Wzot7HMK1AU9p6QpUqsn1JPBkcDiYgreSUx6kdh5FPoxFY8c44DyWDg5JHpFZ4xwL83o0GkFuat2HupBZ0dunQ1IUkvRBaGSO5EjcgBI6p0rBCUDmSpkL8HJMHPtHo9HoFbwcj4nBOHyZdv4ed4jC9cnOE_yNmb6jOEr-NcsoEtUYs2Tp-0CPjGAD4wP63zygFUrFoEqSx4CKMrsC0QdVBdSFUQhrqZRco-e4ISPnaCnuQsxUPtUrL0oMlXkGDjOj8yYdhG8MVwi1BJcJheAoTqV2MkeQnqoscjtoW4CwFBBINTS1CAffz28-zecXqaKehIQqjdTecWRGI1QebSfBdN7UYKk1a4yutw8LLGS4t2bLcFwaG_wfrRKs3A_Cc4TGG0H6Pkw4WBDLIVzLDdcjoXr74EpzT62s0iCU4TxA-JuR2oXgEbAWzmi7hdxWa1jKkCBk9DxX0ZxkF74tw71SWA-1sb4Ai4Lrr69lhkM4C93MSu-Ra9zlxZwbCIUEae5wLVM37e3DnbDZHeeug5c-FG_qcJAp43Ag9IBqLHWnE6qldDEPJTXJQkwLoR6Q01W6V30wVJFEaBRIXY4Oj3WQ7USKU0RS_mb3w3AxdlYBS4sIWWFkhieBZ7S05mYSQ-qFg7OLq9np2Y_XfSp5PtroheseHJ-NXUdql1m5wDx0KOETsz4FmKmygscNpTgKyWKUxCkYX8SwYWtRsHZGB4U-nBQHFFhQzN5x24uHU_frGOGOY40zTqyxI3OsNkl0Y3Ophd3CzGbFudAraiRGP6CmfhC0ENxfX7jQjolYOu4B5Pkdg_SbNLBIcRcKeVBxy5wrSiLhYHb619kP84sbGmO6ilnB85YvhCY9qCu4wlgfGlrI4ZB5SxozuB5SOHiYvKaKVArnW392vJkZq9FyI5xMpoc7TgVHmpjaPfII1anGJ6nGkyQKxUMcHS060p-uVprYYBwxUuJLz1Yhf-VyDbkUayT5o8Z3sRlxY4xtsywkl4e2ZGWCMsOUqKVehbpVGifJR8isjQ6aCA__UWb-u7vk51qo-6AX5-liC7OrH-B8fvH-5kPq58fDyWTyDXl1QlVmZZGGWPf3SljkhhedFIoGqSqSU1MFoaTiVk91PZVlT-6n2rgg7WYXF5c3s5uzy4thbFrjIdvEgai8Se3jrglNrbbhztrkGAtSEQxPpYSzdyWpNBA5dw7JAcwfavbN_JgVQuo-X7si71GLKdFCLp2XOvM866URgcxPNztrgVkPE98bjlazZnK2KTN3JBpSbRMbydO5khiLchhxJoNg2qbahwhMfMPwTjqmnktezuUatWM3w_c_w4fZxekQ5jrndgSXV6fzq6ZKlFVsUEC52Nih8qGHtEsJuXBJ3dVW2nUax_n83Q3JsBZc0GmtGXznDYcJFX0ElJSeiXUppOVxrBY2b1tgKo1hEvaFNdWq2PERvLz7dHt69l-3ZxfXZ6dzClbu8YnxWlCtxIEoac0QC2rmtShfDWEWz7h89-56fgOFYFMvEBZytUqFQ_ow052E0lKpxhhxQHUx9Uk-kvaFo9gONhUr8qbfkfeFY5cPcOORCtj3lz-x-7gVxU3AlUps26EvUyisjIblMIkdCDWbg2w6Pg6NyXlJ98Ok0gmJZqXsNz2MEinuP2thV1JD2IlEGymwQPKoCxF7MISL4DUoyEFUg9KmIODO48bfcepZDhIi0ZFeI_KwiSedIaWVLW6vcS7kYO60rGRgMoET2yjNhGb2tFxyFvGKyO0E1ZLKFzUW6gxXl2enQR5WsLsbpgpRG-ua3bIMe-eDkIoDhqdQttuABqd2wqOx0zXFjOVNB3AJXVSK5hXqJIm39CEHCqkCIZUIqtsD9kcK9cswNKYS32-G0vaEWPVfuCY9aw2aWnRtKpXDyvDmEUZnNlBJtYWMwlSLbXAj58td2K_3fv_tn3u889KyetfvZH6aI-NkwB5aSIeZDzzp9Jq6W5_sUYstLNDXiLo1B_fZmNqJcwiFdkgJ5RqjDzg-paNpEzuqi8oXxsK9pkbrzBq5X3TZNv7NDXKytPNpKRR6H8oKWkk7N6MuApzkDSwzisb0YBcatjEQ7O0fLF8vD3EvTEQkZYEbeBCqQp7Ow1LJ4cTrCG8dS07ZPpQmK7AfGzoP1Fobz7sySH3vhj3GcvY-xI73MeJOe_CPHkClycbrdQ_Cajsd9SDuJuMT_hIKflX2AJ40wl6PEZEnitD1fRgMBoOwm4bsDENR6ryD_8-H-X0S6j4ZlfghDVJx68yUye5r6TCFUylWTf_i-SS1LFtp5jYa8JrD6g2IVZ_LxGA8aS73gb8MDmgjjZQ1EiVfGRwcE6kzVbrOjPnqYHLY3OsDfxkc8goayOnAOCqmiYlqYv1obgqBahwy53YNdTtTaImW4lKsusCe6CIx1Ll5QlSoV75w3JW0Ya4xOlsmIQfXKLSDvcdDVTDj3rAHsWXkbwP8QI3HSmPDSqMJi6HpmIJsd_OPF9rtP1yYPvo-fvRABwnY4dBe4eWsB_BrJ_xSjTjhtFpWNAvxNtLv7oiUA5017rnwS8pywaH1U8btIynL69w_uqK1wjNMN22udbeg9n7noUcEjxWicI5r9eCPfZjfnOYwnq9CndK7G0lKLarRcbpuAQXcwAK3Ji4PcUwkpp1lkWeFsFnH4uzCnNGgGmHzI3VoxHE7QUX63SI8a2s2NbwcHxxMWzipgy39-oSRxi8yGtGzh09xqWcY1V9idNTy2cG0nvKpv6jZ4VGj2A4e9pSP-7o8rN0jLO0ZRv-ChRKnburtRCeNA384KLvRyXOFzN-mpbuDmh8_myYRyN-7Cg_staTHEyKtHFLVCz0rcV9xXKQXCZ9HJ3fjo406Tt50cMChwsGBhgp-PFlJWgp3j4bO0Z_DQo-6B7dSdA--9lUuTUfhg1Zhs1zKDHePrdtjP4e6dsKvI0H30BsUcGXMOhzL9B1tc6kfa-s6x34W4N0J11aIXW2Nxc6pb46bU503Vqx2tXXwWNtnsOTH4d0Ro3v0XHsrdBZPPyIwZzw-ao6nyXC7ezg-8fDkabF6VMZGzx_-PoAZ3fDqqB7Dq03E0lgvlDt5DpqJE1IAMb-WiPEpUqikbOmgOBGTgVrmvoDxIfeqXXro0h9Mv-EZ-gv0dZf-cDx8_fromy_Qux36aRToC_Q78hx9VR63o--bp_K0BscYHNzqVkr8Qkz-WF-mqbBh55TMCWydESa0JHFoJUEXlzFX0-IoYDw8hDUQHObRDnLpsvQiJzXmdohLqxAHagCBA0bhvNgGVOAvtHjT0VKv7sLJfBKvPAEj9gQTh4nXESwEjhdpgjKAQRFkntI3oEuj0z1zSssdby7U-nPaYGjEul0LqSEeTyqHCZNwUcqijgOCeUDh0pMvaqlzUxOPWuoYre2zR9NRcvZBcPYjetihH4_as56nr3fpjw6mX6R3u_QHVL--SP9I_uNH_Nvga4CVP9V7w4b3BP6Nl7s1a_DdTseKUF2cVpm47SxE2xY72CFuNVCGAI9lZbX09Hr2T4y1HzvYjQOLy4QoCp3Rdh9-afByfvvxfPbD_Pbj5fnPEYnRBOhFiC3QBnxJMN8G6nrFA2_AP-hVzcB5ETDcUmKGkF4iCQ1i4YyqPMKd8Hdh36M9I4AcIrtnxgxet2gDiXuXID6a0RqgnPLTgcIVgZ8E2O7AVGnxkz7ke8IRm32ZfwHA6Jnx7dWAHAPs81MzzeDwQCi5ov0zaCTpMAZhEqjegTXTO9AksoDr88uP89OIT9CLBeJM6b4UNr7laEA4GwF4NglPpEtpXQCzSE56jA4ewvfGF7BAzeRhWXYi6DrmvZ1fxUSIUgReziiZQ6W9VHD36fbdj1cXZzc_Xs1vyRa3P1yen59dn11ecImzpC9B-ekXAsya2STYkF_Pdczzl6YcFiK8TIaswOwe8yH8JyN69EqVoAHGaxLOtA2c-QXB8pZVCmU3gDzx1XwLFDRw_PLWIf02INCmuZ2812aOzN8ub3N09xDeZaGFbjDFeuJwtaZ3QuNuPoKTvyD_tZm2E_UnY--D3fcoEFa3-ul5xHT5mfPiuhPPCVWbzqGFefO6Pee6QNq-4yGufnoKveoF8Iyd8hhE7aA_nU6psDDPN6PR5s1o1I6pRJvExqccPQrocpwctww_wxHFHsGtzPEZGYM3w79hVHszHfWPD1sZyQKbw2mj9_cd07pnZGSXdzi-OZyO-vxzhn-J4w5Deg9ko-0mpCpzYSbT6PWlyCigo7Wfs1yHyQENwdOj6Z9hcjj6iiDspOcM3vKYTL4ixw4PQi2lVxjhmtKav2Hmn4FI-TYD57eLLeylF9DxuvAIewejg9eD0fFg_HqPkZpfe_8H"><img src="../examples/hexagon-pavilion.svg" width="270" alt="Hexagonal pavilion of six wedge-shaped galleries" /></a><br/>
<b><a href="../examples/hexagon-pavilion.arch">hexagon-pavilion</a></b><br/>
<sub>Six polygon rooms round a circular rotunda:<br/><code>room … polygon</code> meets <code>room circle</code>.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=pVnpbhs5Ev6vpyjYPxIjkqYlH0k88QDaRI6NSeTA1sIeDAYR1V2t5pgiNSTbbW0QIA-xz5AHy5PsVpHdOpLJsasflkw1666vDu3CAKypwOSQm9KCR2tFipBVqJTUMwcz1GiFxwxya-ZwMRpCauYLo1H7NiyUSDEDoTOYS2uNxazb2m3twqAhJR34AsGJOdLjOjKSc3RtcAakB1eYUmUwRais9B41GJ1iFyYNpwk8au3ChNlNiGRhKhjYtHgl9AycWBIT4dssiS-kg1yqFe-5UAqdZ8kVegS8F_QJTN7a5UcWwnu0-piFh5WKUGrpH1ZtyNowE1OFe_AOPn34CO8hvoxemasNovQFWSFY62HSTvZAapDeMd3vfl1cjyA1xmZSC0-WWggr5ujRSocZTJdQycwXTJStEgS97rXhxfDN-KwNvT0QDsoeCA8PP334uEdkhQaRZRadI13gfHQ1HoyeD-HTh38D3qFdgsxAaicz_DF5p5iaOTqYlL3uM5n9MmFTmI7MHFh0XlgPC7Q_RlRq54VOkeOEvMShIyyCsRnajtQZLlBnqD0TJr-Qzv2VziEq4f5z4gIsCgUWc4Wpl0YfQ2aMBVdR3LehkHqGjgLqx4QmOavCKIRc-o4pOeoQ6EMQpiPnYoYcaOPCIlK8UqaJKT1D1ykjScvKWF-QmJnUM0iVcaiWIb9en19eXlyej17Cm8H55RWMz4bwz9H5-KoLk1rnSa3cOu3a5Q8cmEqDsXImNRtYtHabJOZoovSpE9xTCMPp4BLuAbMZcsSUfXrk8CBJKBqRk291oZc8SZI2VIVMKU4XpXeU7EbzjU8fPvIDXRgoyjzhSUeSMIovHVSF8DAXt-SGBk-aT8cc3Oyesg9zRA_KpEJ17k8q8Gb1Tx0-0sJU-MIaM2e_wq30aYEabKkdTEV6C0Z7wxntCmGRSC-E9UuohFIBXCi46G1_k2OyzjHpwrhASI12-FeJOkX6VhsvazwUPuKONdUDB74ycHo5HAaIcez8qfEFP8JUgViQFGx4tmmw0BImfIlRsQe5sVD2WrtByAN-S_iUSBEfqaOVs0xh0Imo0NlE5pOY_fz_CgXZeQIiLlRSZ1Q0NGsSxCI62lQFWgRUDkOYUlhenJ5eDcdXMLgcwuDyfHz2ejg-f96G0cUYxr-9OR-97MKE0cyxEoRR1oolk7zp_3Sz_9PNAZtEkKe01LPWLrhyTlVL-m5TFlKhtfEwM7UOAia5sRN4yMoJB8-0mOMvgQtFKiEzoYfMJdo2eYgtB1J7tAujBOHC3ib8KKmjh0ptjVL_RWNyyZQSvRB6RmxZG5Y_gCplE1HOPVrKgbm5Q0f2o6QylV4Z62o8ePlyeAnnV1xqn19cXL44Hw3Gw1WeBKh34KSHoySBvLS-QBsqDpc7bxF9zDwwmkNNOnAFRewchXZNGAfDrpJ2CSeQhK96daDH46vh-B-D57-G2Oa0oFAQSjlwXioFqZE6JbubO7RBc4Y2tg1HyhEBgjOAIi3gz1Iz7kJmRRULdWEsGQrvqdAZCxZ9aTVFnqi84YyoYSD1pVBqCYVwwXzXZ7-xCd-8GozIfuOz8yv-p7vV5EjHLKnLYCOzXRonM_KxtK60d_IOqXLHRoKQoSqMo7xlELEYdVc4k1RRhQcBf5XCkqdNHqoBR8NG3gqWIEQywYS3QlI_RfHL8Z8W0mPqSysUcQ15GiA5VIUpkmULo6mvYXGlh8yaO07d1i4osTSl78IpqcziBvK5vMNjUPKO7q-jINdVjRRH2vMNqGTEoBk1UEtKv9ZuyHvcQEZWk1IWDrsHMA80xIzRrvHUtJTKd2EkqFEwebCmsVkXRoYDpbULWlhrKiS4Ehp63ScwDwHnSU_pWIWdzCDXEgIoqXCHIyychoRj6YNnnFjG9ovqHQFADQ8x-UIM77CDnIEJGR8ydKmVU4RO509nNJXShbFco_LGoNTRNLnNjSfCm9FLCmPyLTh57xE1lNpMnbdlSm20ElNUIXSavjgtML1tk3kZoiuxdN3QHJDY-Qp8NNsu3rWYG4vw5nw0Gr4Ivpowddj59OHjDjdB9-3l3qTd9NUB_Fu78Pzi9ZuL0XA0jn3AWq95TNgota5ljWhppPag5C2V-SUY4s85s0Jfa2VIFgpIa8pZiJ2cGtd2YyBScKPNoBnDr1V-zGBhnGRooMKVW8QuvMS6ZLILrZwVntShIOKUXSVI8x2ZLGDDxBc4R5iqEhdW0jzBSo0Gr4cvIH4nXOhqRGzf0qXQxi8XFOkKvceAsHXUttniFLKmJh8ngwlMlUlvqebPKa2F1N0Wjz4744hel6bagXctiAaYz1sAu3CYhBTtJclxk2JsiODzXpIQkqe3jTHrFpPLZhomj0muSldMwBsmGhof8qeFXKQ0SwQYUkJnXIQKofIO09Xo3HoodFsAMyszOExaAJqBp1y0ADJJ6FdSs3SHVijVagFs2ZiOFPowjwDACTxNkmS9Vd5dK48bc2KGC1_8DEar5RqC3gkOsEA1ViM44Rq4STXQCQXjGMR23fS4CN3eVsWMlEMrQvL-To1qG8Lfo6T-_Eet2XUPTuLjvyd_1If91WGvOdxfHfabw4PV4T4T3YXL0ODU7U2jvOPQ5HYQcx9acJOHQhrMp8N0veU94nNDYib1PyTeTQ8ewXWvPiLhbvp01K-PSLSbfTraD4J1Op3OxqzLJ__Tq_WN-bpFXiQp2MFwAgefxQ07TSEuuL0QOmsT2tFpaOOD5RbK-IbY2eDVqxdwAr0nXyKWWuMcZYKCKfqKULsGKyLv1mQan13DCfT7SbI6HL64JkEr6IQHmm9OLy9GYziBjL95_it0giAtfoI7Z5mduAKVooOm8YFVPvYPE3gXVwkPq_g326OTbC9MhfB-g1z1luYc2gzU-LFGjkDkHTwkkZkWfyDR9j6jQuZ4q79GJYk3H1ZfI-G-TQIeBbs0pFYH74OtuKTL7GSKGY_vPppk7eXkvzD44j7GTiyH_8Bsp77Uo2x-kqxulg4dTDEjBpucghHpUm2tTU4cCpFVzUn4YmftEjyCXi9J2v0ecQysiGzppZJ-ucGPo6_WLJhzg18F9zGKodHsTCi1UyvBBFJp0zJMLhvU647Pf27yhnqI1hX1V3wndBIV_AT99tHT2nLMMRKNLWRw1C6ccgfJ2xST52sIS4NVHKWaJvPn2GDaDHW4w6XZKZnFDkObSFehyMFViItQK6LTIFfG2C4_FAhkJ4E--_txwokSasjTwzhGh5TjZU-QKqiyQcSisCxIbbheP-GYC7R6vPhYI0YiMz63VmRojZWdZG85bI2GJquEh_5-2Jz4AgiU1oSZYhZ1nhgNz4jJL3Tj2cK4Xybg405ESU_Vt-mXmiGGgNoskEtJGFgyGXZpkWxYnLm6l-cScn3-YnzGE0bsFsWq8YvPcXUmaR44SFF7izQOd7-gLgV5CJsOGyoG9EpbNlxjjXXdhS-YYK2AzE4MP7dmP0fEnzbm6yVJEiE17CYIfKR-q-RdSKijQw6C-FpJsea_L1_vN1o8TWoSK55fv84-b5Cgw-Nvsvfd3Dds-Dip0S5cP9y6Hv16UbdMVLlCv8ODgeA2OpRY7rfDMqfmWDcX3Nbz3ULcIYhIdTXqhbkjdPOikZcm9LVn4phWfx_CQ-aR-8kJ9GKR39Y4PBAgKiBmNHX_c1O_b9Am9sDTZeyBj2NbuZAY9m1zFK5slvJkE4KNB2HnxylCpE8Hz4eR5MPYQ-9F_AlrDN5tUW5w7q0aLTAWxFYXHXTOS6ulLy0yJIV4iPWLttv8OchM6z5v5h3u7pg5TanIs0DAZ0qi-x6F_FpR-xKXStgM6I81U9ziEkaj-ApsmPgR0e7XObRFkMZZtBDfiCAHZqDozSIIvUXxaZLcP40t0rYZhJMaIL59gV4j5ZaEB4dfpFelIZTCm5gJ-t2AiXaDVakKsS2P-oeBGtny8d-pa3IBEP5KvdqU_I2bmN4Tsh9ltDWeIqL_uHHTlcnFTh2r441dCliZodtaphzDJKowgQwtLaDW8J0no3r8i0TjuqnDq7JmplmtrHlISIUXysxKygJ5z9pOLf_uUK9BcmM8D27dSHdAc-6tNwsQ09Lz7oNJMXCYuq7TximMkoQBmnLnLf3_VkzaUH-eTva-mBFO6luAun8I_9YOXK-sOJvTsNCrPXlElbNxzpcoBxEgNSXtcmEjNL5K-WmdcBQjR99iE_SPZoDvZ_P44LsUmP64Ao9_TIHcSpol49v3s3nyTQVqyev3z3KJImsrw48YMd6vjZz172Gd_-vVCvHcLJjqXxa_9hMXY3_Zh5RWHA5u-p8-fLzpP7puNufhCyZ9c0BfHjy6Pug2i_MDXoktY3tLhS1XYvbz2uqd2riNZcUD1zTGXDW_45fdm1673oXsbd3oNzeSvbXfReOkz6f1T4VbN_e3b-6Hm_t_y-tgW7qDcOOAeB1s8qJVkfQKYxOwsOZPTD3s0Ka6E9bvYU0Wyhvv6t9Ol7BT_-Afzwlod_pJ_6iTPOn0jnY4ct63_gM"><img src="../examples/terrace-row.svg" width="270" alt="A terrace of four mirrored houses" /></a><br/>
<b><a href="../examples/terrace-row.arch">terrace-row</a></b><br/>
<sub>One <code>component</code>, <code>place</code>d four times —<br/>mirrored in pairs, widths from a <code>let</code> array.</sub>
</td>
</tr>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=rVv9biM3kv_fT1HwYDH2RtK2JEu2J8kAii1kjJsv2E7mFoeDRXWX1Fx3NxWSbUmTzeIe4p7wnuRQRfaXJMt2ZuePWLLJXxXru4rMKxjBvwYBrKDfgxQW-TSRISRyqoVeg9AqzyIQEEod5onQoFFEMpuDViqF__uf_wUbI9y8G49v26OPl-3b0U_vxzeAK5EuEuwcvDp4Bd0OXPxy_ev4En4ef_owvr3-ewduY2xCSQMCIp2nb0DAhH9FNBOcwExppjJLlNIgiJ-DVwAAk6VIkgmoGUyEDieA0RxNuRyzMFEm19jirwshNUw8Y-Zv4rdcaJmnHaHDeAIys1pFeYim47CJQWKHGLv6eHNxffXT-BJkxljdIazoPymEmFktEpiKdQuMAmlpgxXZHDMLVoFIEpipXNMKh0xMGz4GPqBel4sXSmbWycHGGk2skuh7d3DaHyqdoQazEFmkMTFEKkHxgMbBHv2rewJpD1CE8TFMMVHZnBjIlBMwEQyF1mv6jQljjPIEQaulU4YTNpFfamktZiA88Pjq53e3IHRoQAsbI0lXODnYpQKDqXSbDf_OxGKBkCFGpgURJnKKWlhM1m_4zyITydpIjz3XMoIpxjKLYBKhCbWcIrTb_zAqm7w2MPF2Z6XKJqCFsailQZIRiRGmaJeIGUhr4Nfx9e3Vxfim5aCN2mIvEWsQsIhFZsm8YqUjMFYLOY8tiFAr445QykvjQmnLv1uK5B6sctjSgrAwWDFdq3OEBLO5jTswZqx7xIXx6nVkZGZkhE6bIkRCMFZkEZtri4g5ZFpweT36cvXxZ9KFjDCzMhQJoGTRL8Wavc5hOyi2GGJC6LBFjIlsDV-VSp379Tpw-27sfLQDk4VYoIZRDxIiH4oFTuA7mJhQJAjdN70gmMBMrrDgX2SZsqwAhgYjvyJ8-ui9pACmA1oUETmjgJkWIe_gb4MAUpjmMiFv57MSudIAVWqYgwTnmEUTBzyTScLCSIWey6wDPykbgxVT0qPQCLM8SdYQoZYPGLUgUzaWzuBDlc3kPNfoDM7BQiKN9UanMrZ7WLA8kwRiYcMYPoxux9dXo_eQG4zgaBKqLNRoawHIxJgkLppEOBN5Qk4bsoPqSn0Loa2k05tjPiuRI1KLRIQYkWxtrhEuRrfjnz9d_528yUIsSIuLRGRg1ulUJazlZdiCqTAy8zZ9L20YY3ZnZHbfglDlmUXdgpmW0RxbYKx6wA78Ysj_nL0QA-ypJDkIVYoGVG4B04VdO_voO_sY_-fn91cXV7cuVsPF6P379qdfbm9I6y4IKUv65M8ywQ5MIpmCFpHMDfxAgryK3oLBeUrR7IfsrVcl65uWRlKkaFHDD6T0q-jtBKy4R_jp0-07mKNK0bK9RWBxZWGmVeoCeYIMaWNcQyZSOql3xOuzIAjKQ3IwRjaPjIwXNNr1AiPHqgGRWzUBkVDiWYNZZzZGMmfDOromLTnYy6ub26uPFxz14CjCKF8kMhQWI5iuPZnv3Mk56ttYGkBy_Tbt8LHUWDLiOVrGP66kwRYRS7aKKrEqlbYowTi3S1WEMM2tS3JmwvbApND4wGuFZcGwQ_jcEnttmRjRwlLlSeT5cLF_KW3ckIZZsk2R485ahSTXECpjC6cqoGWCPr-pwiFJ1F9Rq7aazQxalo6ijBjaFu0IY1qOKxHaZA3LeF0aZkgpRMuFz-Rf7i6vPtxdfby5uhxPQOniN59-HV-_H32eUFVQJ0T2ZCj6fvroDi0tpCgo3Rtn1pdIjljKByZfVYYTw3KMMEyE5rjBdiKzGWpNzkk2t1CG_bdV5UwKLUT-4FVhqDKk1CIoOhsXaG5-5ZA9XVtsV3GbBE4OZ2NMOzByUW0NIopoMTNl_uu_J6Cyg1fbKbA0bZNPrbIigblW-YLY8aUI56oimnYOOIIcXvvK6pr--N7Vcofw-wFAnpHQ0vQA4BVMOP0OggnHT-gGwZuNCMaS6wUBWXh4X3FDgRD6QcDWL4qYxqA-zE1mSW7iCYi5oNRQ28Z5ByidQKfTGQQQKqUjmQmLcNTvkUO3oTsIjjswcgWCmjFyN6C1ZNHELa4WGjlhC-sSIXHnLT4TCx-oXLCdivCeajxV5PKkc-Crj0FwALCdFA8AainxACBT2saQLw4ASveh6o4X1pPZAficc8Bct9vtNlUZeWg5JzkhyAwmqaBqRiRQZppWXfRewc1M0-Z_B66KBBn96OBwRVCcpmR4n5Fc-kEAWxTgdzgKWsExHA2CIKh_YsEf01_9JyqeEf5wh7gtir2FzJz8zBtYorGwJDv7Z70Ohn8CCv-XTo3T5R1vKE9Y45Us7Hc46p4WPLlPnpM_GiCMvQek3y9A3KcSpDzIVKxfG3DlHh-ljHu-4s-cE0ZleVkU8c3jaJzdGXj6QGdOso6dsx1HikWS3GVPA_VO6kj-mz_YmLPGA2qLK67-l1wYZi74sqm3B4FvMoT1mZPj3VGPTKDVHTIexceTsyD42_AkCEAaRhfQb5-0BxyxKbORZ0S1lOSSn2sSnOH4ktSlwg58Ecl9EV9p_Xh0c-vCBTNUN_RJGC4noPPMODtqv_W-137rTK79FozKbVxkmEVuXd1etk2eaQu9wV_giHcft2AQ_AWOCMHVZaf0NwY6LuoaUslrA9e_fPyeRMe5nNKZnOYWqePywDr0BT9c_9XGaAVwZBGW2C6TijWu-G9aDZvYo6o-4FbOKdgphH_DdUjv_CwIWudD0lJRd5EWaysGlYk9siLoPYHhTM0bwx6MHtnf8T4-vIHuXsFn2YdRl8HGCm_yXIFQlDG-uBHQhxSENAmCykqHJmd3lWEiMy4euUmGFKk0c72cKNrwjYjFYPt9M2h1TwZBFbX8tz92AZkngE4bQKeD0sErpFDM8A5hb9w5OSlioPu0kyV8xtm8Evz5XKbYB2aeAXbaADvdAWasmD0VWhsx0IOVEbEOlqjpdP08sNMG2OkOsGW4ZNnvBTuvg7lvOzPZMkyfBDsZ1MHct2ZG4_pCrLCoQm-vRzywKUoOrhmpiMqS9fc0ycv1A742hUtJDmtU0mBmiAVfXxCiD0crcpCgBc4qwQkLnGUBC4uXrYtlxCWt5h89t6zn9_YaHsy8c9HUcoWta7CisnT39c4z_h0AfOW-yg0wDz_zz0N_BDdijH7UnGuBg4zdSKs82OB4s-LcCImYYgKHY6psshDhnUiSQ95LIwIDFFPWELsasE6jGGwWjSCRauTYWjgrqNRL9sP6jtMe7WCCO0iFsUwijTybqQIIz7_4OHTAFWukIHThd7w2VWfA6Il8oGavie_ilhdX6fsb-P26uL5Qih7RLi-rQly1Ud7mIcQMS52U9VtFpLt9CDGrwdeIRDLbPgTWD9EIaY8dYixefAiOM81DNAxrh6Qu4D1tOtw8xONEluHdckNSPjYwETbeAdOoEfmiUsy2iCzDbey0wj5_HvaHJvIebFFiN2IaYw-2sUdhiMZImlp9uTjcxOb4wf5urAjvDRze8M9tf_d_d-b7hGt8WmAGBRDtOKMQ1nVFChM3Vmkxxy1_nzUjyp5oco0z1EjhpE7I-fppdwehxlFnMz7pbLbzoLNZ08ZPN218OKhxwjjwRel7zTGH6arZTIab5_NjR6e8k033HFZyrLsn_IfbdVgozqNsRP-qZn9-rN8Z_V81rmxqNzBc61FfyplXWDd-o7bDTy9KFiiBauRZrFUwRQhzy8g21iqfx25SSbMGU159Ua1ajkWKuwSX44l6HsZ-sZ8huzbe9RuMbTBUfiboBnX-XqBo_5XSS7HuwJiOwZdYZXfn5ohrw4MmtcDMd9z-IylPcb9B5Y_KwDcfbCPU_QAsZWRjGhUEm9t8T-q2-S905xHs38bUsi1qvSeo-VbabfNfnkttuUWtvo2cd3Mb9YB33aHbxi0lb2NvrW8rrUrTGt8j-gJDq9wiCZsURLDRXSpkBpHKp42U76u1CtZZh5vbmKUb5VkFrjTZqYYyyVcMk0zPKnYf1WCZlXgr99OsjkF10uEj6nCBs9haUD3hYPa4bN22O59x3dai0fCqeZzl4qB3ZQ9X65ye3k2dUZHqiwPXSA_2iss1HcX2-m4mfTbYYRsuhJL7G9QPMnTuavyNKgXBInS6G0FB7n9P42syGjVzFuVoGr6qTVC4YadxjS2bhutrQ6W1jPxtIRftapk1CIMqJpys6LVws4fKQgtuPBdbIuqeVCZFRReYhG4tNQW1BhCLukBjGN-WNpTkIOomXuWACqs4AbmMbwr7NZfp9na5jMqbDOFK2rsGxvDFGM4CnMfwmYo-lD1mQzD1U_GWBpSr0xik6D9JvIPKd7ZRaM8mSLoNcvoUSLoJInZw0g_2nIf21FL0PBFf6a_tb_pHra_MIrVkJQ1rVYTnw9leqaTmetJgueEZ63vdrfX9vevPX7a-z6Xh8_kJWs4en4tfGnC1vrd_vW82nsmPd5JgUHOS4ZPre_X1e_kf1lLf8_XbyJX79Rtsrd-vr5euH26t3wgizfUnvSfXVw5FU3qu2WqNXgv4gch07X766o-nFftq3hEYmc0TbFPDgGv_goDryEiLpYEpDUndkwLzPd2q3tyOrq7vfvn4YXR78W58OXHvR9I8sdKDMPBvORr36COL_EB7JjUNIVBz3WMs1aJ0A2Vd5cNqYbfg8qJoPE6CYMXNQSS1uz7DBB-EdQEqkbPa9n7A28-qzrDXC4IV_acmvpm0bbpS_eZ49AqKqYt_WKKLNzrF2Jjf7tDU2LT4sRWvrV4aTPmCOEGhyzcii1gyciiShLksmgMuoMpWgyQ4y3Um-XrSvc5wcYskQMPxY99e-TZ1e1LEmw4fwwlc69orJXn-LThnJ9-Kw-fqBWclzlPnIiCyEXKFoNMZ-Ia3AievmpXBoOWy63cg4a9QOzZnutWwIuPbbm5DmyRO9pDonlXo5OUtdu9qNOKmF5s9_i4q_S0qNSlVRPwQ9bzyJDrlqlcjc1sI_Jlgvf5LwZoiboKdVWB9P74psD7L0N26K7Vb0tvKjNDcuxBwUhO002uNEuUomqcUlC7R3B8-H6rXC56Eeom-dlDY4LU7fLa-tsGGzwHjYUpNZWomimFUz83ZBlUwoSJhdV53BqXXMMUsjA8fhemecW4LalF5EwaFldn8cQhXjr0Ywr9wKx-RcDYtxxH-KRDXCYxJn1anFeY4-y2XWqI5JF2WDXaFT9nSlqfkCHUe1CMUo-3e-whvvg_yvPUf5e0GNd3Ye85ol8twF8KKRM3z6qWg4ce01BxOCGnypnyOt9A8xHKX5wsblx0l81K-iSkmTfTi2aJu21y7Jw30HLC6knfjseIpXcHGY4nKD3FrQWDYVOhnjYvDvZtPhi_YXH_62JS5b-n8u8NuIXqOWCzcqunc1p4bSj8Djjh8HM69wITnww16--D4ISe8AG54tgnXwFuGTwD1CqAuZ1FG8v3on0LpB_8OlJPHeeFXsZu-x1OPQv1nwTdsPm9S_pMHGNRR0j8Jchr8G0DOHudkpzDcPXehh-AbNvealP8k_8NBBSKew0Fai8F1DkQ11OX5HHvaa8Pv_mjg1qL_s0Dpe6sWIKa5pZzkbhC4LTtKhHHXBpkCGUGqHtAcN2OkjH68v_N4sDtNPObF_Vq2WO0NOHUivRcROd1PpH4zg_TIMpGhtO7VQNnUGDgy6Dql2D_6L56FH8NWm1V7Ju6n9AVTgf9r-TK8vDsnPqy0Cfrqa6HVPzC0jzxt5SXU72Z30zUcjnQYvxeumACI6GHpYS_oDdvBWbs7dEXTHwf_Dw"><img src="../examples/library.svg" width="270" alt="Public library on an A2 sheet at 1:200" /></a><br/>
<b><a href="../examples/library.arch">library</a></b><br/>
<sub>A public building on a real sheet:<br/>A2 at 1:200, axes, schedule and legend.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=rVprchu5Ef7PU3RRP1ZKSO7wTSlrV8mysquK4rhsOa5UKkWCM6AGKwwwC2BEcjeuyiFyhhwsJ0m6geEMH6KsTfiHHBL9daMb_QRP4BLOI1jBIIIMMu6MhlirWBfGcrC5FA7maxDOwj1zHKRQHP79j3-CSzm8ufm-_f7Tm9ubq_abTze3b2_efQ98xbJc8k7jpHECf1IcFix2oM09U8JyS3TLVEsOuWTqAhg4w5QVDlImJQgLbqlhXgiZCHWP65kDmzLDgYHRetGBu5Q3TuDTu_eXN2_BioQjlXWGc9cCphJgaq0Vh4ytwTr8Qij47z5QbJvq3Lbg85VtgRPxA3eQsTgVilsCBgRtnGxgc8ncQpvMA6PwWsk1LNkaWGy0tSRxyivtdOCjpm8Sw5ZC3eMCBlaoe4li96MIsgxyZpxwQqsWzJZTJJ61wBRKIQVSLwop0TIZLEXi0hYshUtBofpnOue4bmYhL1Scctxg4wS8qRjMFtrMQGqdXwAX96mDiWeKbCxtBNXT7flvl7hVJqzkHXinXYoScGk5_KiFos01TsgoKZOP3G6sb7hjQqLiRb7RjuXmUcQcaOdz7VKwTueQcJYAc96aSyalPx93qeEciCUyErY8PqVWbaqXMbMcFtpcEAnA7Get-AzohWtyJhL4FgoVPpQi-MMrLLy9vrq9_HD9tgWKP3IDQi24MTyBhdEZQdZfubZkmA7cOLKhBRW0corsPv75ewSdrx1vi4QrJ2ImyTq6cCDcWQvmhQtq234ZrTOwaLBCcrg3usit9y5vXQa2mDvtmIScG8B9-nM3S7iNjZhzaLd_tFrN9qF5ro2zXjn2r3-b-dOuoZnqJWRFnJYKWkitTdCv4U1_PA1nSQv3STJkHa9oMu1so-iFLkxp9UJhSECvxKM0lzp-8PS0KGUqaeeSxTyhTdsOXDMSQbhv7J7werGw3JU2L73AFhnoRfC5_567OV9ow0G4Fu4rTpm6x2WMfPobCwnPXbqHnWk8s2j3NbGHOZd6iSpHxaraefeb5jZmkjltLMBs8wD__se_IBEGivzviV6qmTcLl_wRf55tNGFTtnDAWZy26PAob9lDpyFO-aPRym5859P7b9--A2aMXnbgT2oTNdrWacPXFDBxIUY1ISXhI_Eesv9Zz60zRewgFiYuJMND_TuYfZ5-vLu8-TD99O6Pl3dXP1y_nfkjkBXSiZLVTwW3uH4PmpRGXrQQhlvAM9SBN-joiiQHrhKLdmOq0iWphytnBLel53OItSwyVZ4iUkG3Bxl4sQvDJNwb4XUzYytuZzAv5nPJLSiW8RZIPM_zdQh4eOC1Qj1bxxzPuHLkRkYv_dGkWMi5glhrkwiF0bDTIK0270IS-oFJ2YRfGhBOeJY1AE5gRoIMo9lFFbm94BhEXSrihyoEplxKGEQRnVMGC7FyhaF8h_7A7plQ1gEj4AWLOUhGOkOLdzqdYVQTEBh0o8jrIdaFTPxOVrnh1nYaAEGwBkDOcLeXPQ8Xs5w3ANACHLoXvQiXKG1cCkXeAEhEZoEVTgOTkhaGsET-2mgASO7gzeVf4BVliojMf1I3zpytq7TIVsKSMIHy-8u7ayQdBNITWJfevEmVDVJBu91uB6WVYFWp0X7RqwGUXEAkrzwgXzluhDbeRIpbi4aBjOHXTFKpY7jj8AucRq3oDE7Poyiqf0L58WnzKZbacvhSY-Xzd3Uwasww2xM0qmOD6R--1LYfYjNWHRfbifV0ya07O5xfTznD3w5tfzn1KNPDcvW8XGTYUjb_EHa5vT_TPYYStXrRkJTkIcLTDkTvGYhxVIcYH5Kifxyi369LEZ5IyxUG6m26PIYzHtV04h8O6oSQjmp3UjN2eDiMFC-nFp5H6nW9is7rT7tQ2ddBTbagJgeh2FdB9Xt1qPC0DWUdWyym9iuwRltYo2hjQQz_FJYBVlhIRi0flVrQG9AbLW7BYEJvIwKAsV9CcES7Lmk9ER2zFgzC73WPpDD4wvBzMCCdwO_36iZKXBxdWtMblhS-M-LWAU_u-YXvM3hVNcHb6_d3P4CwhLk0wjmutkshX4Do_CVFz6bKwyKAoN_fXr5r317_-frW13WUWIWDmCnMPQpFFIoaJFYW46fX0493H27eT99df7w7K2tP3NGD0PbBp0osgpABiknFr49oZeKRwjrKgqghvVQtYAvHDS1y1CggrwTrPGYcpndKgD5MkgaZq0LtPcsh8r1TyF_-9FANLpJXZoqa6oIVP3MYDaMIJJtzCc0_oMDQbUKB7apeLETMD1D2nqLsPUfZf4qy_xzl4CnKwS4lnWRUl--Omu-ZSJp7GqDfvNKiM49NrrLyWTuwQFq4KmcCgRM167XCcotnyGbNT_S-zzf8jpzrGchvDlmveqOaAB7meRF2uEg9n5O_b4V0YrLP4xYXNzdlLjHY3l4dehlPl0DQ9RhP0F1S4LgG_fkKPuuMq2YNehnvI2Z1xBDdn4b84wbwaUS2hTjZRawb-TKOubViLjl8vmrWICurlqVH8w2LH7CWS3WBxtjzK4z2UGcdksITrD_S-g9aZ81yMwc9INbKGS3ruKNjuFdhvUc-4B8h0v8vBedOpJ9pBd9h3nuNUn6Xa_t6Bo494NQFbm_urj9c3m4GDKE9uOeKG-awUy4UqtVPaYowLCNcNrdaFo7GIBkGX8dZcuGnH1ooap1DB0U7QRG-sRBjy8VpW_M11rq-ePfn-QRO1_CK6vSzMGWgjB2mUdRi-YY81dZ14JomSTRPYybxUrbw95C5qilSA1BOEDh2izqdSTghYWpF9uujteC3IOA3lMBbXo4Qr3FcVZOF7FXRi-SVpu-nxFOrsAyBB-dYT1RRf8fMBnNX6EKMRoX-CjMnND9JXiXTjAkFVoqk3NZgWCvyvBR0Imkz1JE0djfisxBtYlOxMwf93jCCAIEKOkTW2yc7Hz9P1t8n646Q3XGywT5ZrzfeJtuloxA8VZ4ylN5oJeoJPV0_2mfnyewuWY_S-Da7yhgUkysKr8VhxQgDBFg_kVVOg4_iuxDZLkQXm5ljENkuBNuDGFVyd7sHIJg_pltxNYSNXNOMGhlYHJYPIAOf2Gho81PBizAjVFzgRA8kZws_-l5ynhMwcRIOaz0pEj7DSGOBSR1mzSFcOMMeubFMwqkfFDgNVhcupSnPGcUrKkhzprgk5MQIrDSJARVzWgofyObcLXmIDTg8ph2AYSSjSxlVawxibRQ3nS0dlgkk7H1Hm72o0uY5KhO3BAaj0xZKmS6eQBkcQpF84fZFmWIY9ZVEaEwmw8rBaYxeOXgwri5cLfbcS_Yzfvt_aCauCuOYUG3iOGfrTeD3JbK_BsGxEkswPoc-AZgNC8j0NTMQqOWPXNFobDM6w5Et9Q8-idQyDG3zaHbZzQCDkAGWQiV66eu-YS0B-GZto9HRdsiEMHnCIrBNbYc_nX6Pu8DY3I0r7FHNUv1DuKEfwdEZtSot34NtwL_s7KV_YC-Tit951VA-vZ2T4FaeSeAY0hIqlal4b1_Dwf_IBGdFB5hQp15X3zh6UmPbS70vvHB5d_y06xxa3xu8bH1_UJOnO9zLvcEhH7nx9za1Gj904T6Qlfd-R0cAjdp1AcYLbuPpphEddEmeWoU6iKIVSkkXCbjuEH2Rh9J5MDhKT0Pc8v4BkFqKhZui3P68YN6qk2PEW5Vps5y6hmEujRv4ztzcj-dxfA7PxqW6h4yChwR6FAbHyP7ovrn8SwvGlVSTKFpNwvBlG2a4D9PzAHWo3hNYtT0yJRwz63IO_-uGOr68L2f3dKa-E8nr8urquyx7PYO8cL5izgWP-TcWrq7f3X243lx8JgLL55hXqdfPcpiUv_NXxniFhZj-vo3FnCps-KlgxnHTdoVRlOxPUVMMYuaY1PcF3mX63Z1tUBdau9xgc0B353hfxDFbJ5THld66ZKCpEHbUi3Y1mhN2kz7omueJqL4ojBJ0w7GMYUtD5WgzKInc0duOPgpVFWHPwWTPw2TlIdoAzZkVaheLWoUSa0Kpoi7Ii6gnw5dRb6lji3X2QuLJ8EniZUwXdbvErCI-79eI2ddwrhFPulvElaNVfxtZCNfGy_Bf7Wh32__MgDlVxmWRuWlxy4qkdntCo8eZF3VW3iiXfud76a2ydxPvtzw29MMYVWZ0L6c2vj_zS-nG3NYAV955W-XccwQZzJl6AJszZaE7bvf6kBEu9dCWys66q3e2DBHrQuH089D5C5bwlbCfmkU-N5Szjx0FNr3BvJ5eymb0q9n4a15mbRn3Em4fwOJ898cCB921koR6eWTbglhyZvB7P8D2vX2eG83idFtJhBfy5ZAmiV1f8FVTPqoZyiHXRpKmb7g4_nvG-r-o2FSbqkAq0_K3mFXDHPx0Ba9fAeX18uRtzt3Z89Fxjtz2ph_-2iKULVWiHldSk5TNJ8Hq1acHGxLWM2Bf9hVJg7VerYoihP6Ozd9y-xAMTd3RUZzJV-GEVq0WSyQNm5wu4vSi-u9JeZcQ7kI_X4VWeMnxHwTY0iyFxRhmwmBnSzasARdeZf6kDKLa1HvVr00kUy4fhbovt4kjmi0o_M-AC1A9whpvsEZRtBqVIXKfdEeKXu_8BVL0jkrRwznrU1L0jkpx_hJd9I9LcX5EF_1jUvSHL9HF4KgU_dERXQwajcO-NB5Pqp7Dx5BhCCFETMftCb7jyaS6-ybaYRStaABVo20AOOEkD9EhN_pHHjto3mAUpos8XiVS7_T0N6LpfA3NSxOnt0zdh-8xLjZ7UW_Ujibt7sh79ZfGfwA"><img src="../examples/transit-hall.svg" width="270" alt="Station concourse on an A2 sheet at 1:200" /></a><br/>
<b><a href="../examples/transit-hall.arch">transit-hall</a></b><br/>
<sub>A concourse: paid and unpaid sides,<br/>a generated run of gates and kiosks.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=rVrrctvIlf7Ppzgl1dRQWxANggQpanZcpbFkWxVb2qLpOKlUVmwCTaEtsBvpbohkdmdrHiLPsL9TeYQ8yjxJ6pxu3HTxjJPoh00Q3R_63L9zwEM4g_-bhLCDcQgbKMpVLhJgfyqZFuUGfv7pL2AzDq8-zn97cX785uL6_cVi_ntY5-zWZKKA_v1wEI2PBr3D3iFc3HO9t5mQt8Bzw0FI4Du2KXJuXoAwoHliRS4kZzqAFU9YaTiU0oocCIYelTN5W7JbDltmBnAme4fNcYShJatS5Ck-xe4LDjZjFu9cXS9OQVgDCZdW80LwhOP3DJJ9LmSqRcJysEzewV6VvUPYsvwOmFalTANgMqXNXgNrraTFU6zU1gxgkQkDRc5QIK4TYbiBlbIZJKW-57BWemMQoncIUrU0UJ1N8u0pqQiA6QT6u2B_BJqlojQwhz8k2_9Nku0f4Q8b9lnpP-Iqr3L4dPbuHVycv7kI8Ewbkr_Q_F6o0sA915bvwCpC_nV_FkVRkgPLlbxF7Qid5BzUuj7QAM75mpU5Hv2rkDlshFSaZLSllqiHZZJsl8AMpJpt5YDwtFKb6rnMQj_ZBUlbIe6PwavL-auP787m8Prd9fV8AJfWANOcoUo3nJlS8xRdLLH5_isO2i_E_L-jowAkv-e60avlxvA8Z1YoSV_capF-BS76EEs_s4TLZA8523NtoDTcRcdiq4Bcw4BVoDlLQa3X9BxUjZC3A-gPj2CRcedWKaxZwkliWMw_XqBaDYXkh9--geXZsncIidpsmExNAOe_ew3Ls_mrJXBphRXcLTWKnqCVLWXKvMS5UneG0C1P0QJM7uHPSm3QPP3oCJapQIcurVpCwqRUFpKMCYnugkcLEFdYSMWGSyOUNP4ppUxrITOM4T28-eHFoncIcTgMx5Aqbk6BSVjOl5BzlnINBdeQCmOFTCy5DukRlkUm8Ol5fqxKCyzRyjhU9JwyZ7p3SJ4UwDYTOXfZg7KLO6wBY9kevC2N1UzcZhbFZik3sM24pk17WHGMBWemS2NKnuKuswhVMzyNwjBwz1XyHpWrJMtJLIxEw6V1HrNGz68SSJOjMgoiI_7MA9gKm7kQVkbgJlzBdtw8OqWxukxsqVlOXghK5vtBj1LQwVumV6rUcObz4gH8Tw-glJi_NpseuB3DMOwBFAzVexZhXk1NwgreAzAJy7mTrAcglbYZlEUPoDY7sDynhRlPy5yTnk2vB3AIx8fHx2AynuenYDPNn1AtGhBTjHdj_Hj81B_iESb6vFGlzY45MxYSpSXXlO5LLdFFMY2jtJbrVsKaD6MwDEEzm3GNyVbCRlhMCj__9BcCtk0wPczsa5Y4-3DInEIHsMRcVZTW-xkVkso088s3bxeg1g5Xs3ueQ985eZ7jWbGe8BT6kzAMwyA6CcPwCI5fQn-MH4Mxfn0UQMYZOYaTd8uNPSIPTjJC9jVOSCNSErJd8YIqnp2mqTrB9cfFp7P5-QA-bFmBUWlVlXUpGjnhGrbhYLcKuEwLJaQ1cCvueeXYCbvntd6lsZylgx542dLvyd7Ad5ZroVDVIrmT3BgYhSF5H0A_DMIj98lpoHvl9EHfUAlsK6XK_M6cybbCc3fpKsmVQUF-bDkhHf1BbT8lb1uXeV75iUvvWwWGb0SVOlwufeSEmhiDRP3h85bHTB7jabHAox8UpS6U4aeYB3FB6gkAWl8La7lEV6VaslUEmrH8nhu0ijDezHDHeWEAM_EeeHrLvzWVAu6FEaucmJN1IaETPoAfkGowl60INfX1mcxcO8UDR6RQOn7pHA0_oK_h_y7gj1_SiqDjJUvM3Xz5YmmwIC3R_xikSmmUXlgqWwbYLaZXC4u3ZwtIBfE6JclZW3Fhmbzl0hIus67QKaW3bH8UVFUb1SUsbFWZU85lTTLRpRx0EoS3JwaIQ0ZHr9xXldoQmcAk6CQmL4f-yLlfRI5GsqpaXMyn1tERv9XpprN14uLWqEoVzAIXlHIoqbpza85ywiS0FVZCpvf0wERJyRNMKuiFBRb1dmxVtblg2grPParwiprwGlHADMfdMCK5_LeVF-HCZkV734MV7WB6VHmeydlf_muJVVvlRj4vGka5N00_GrYM9ePTSNGXoEazFkCVdr4EZ758sFHYRvJXNdIXtjpJnpfpF2XArR1pfv1TJ-7MbvfkkfBrtef6ZvtFnLa4_mocPoPEv4Q07iCNu0iN6xG5-Ge87RGZ6BDXuo4XmWh45PWVy0SCbbjlGpmdVuVt1q74SJxdqhaeJxI4Ub4tw9IpLEV2zSFd1EussT6XYX7YCsNhxQfwXt1XXOPq7P2FL_IuM5Y2U_pbA5_VyuXNRG0KkXPtybrmuUqYRVrV8G1MYht255_rmGfOVjynROWpj2_0sHUVEmnUDxfvrj-1BUW67EjpknbDzz_9PzC7PAW2UljXrGO-yzlmjIqxE3yf-rmmefKIZVFlZaaTbw1shGMbpK6cW8uRnmUsX2MdgEILiT2IQkmFxbRIEjVp8Ua3O0WXkR8nMyc8HFwnnEmYu60H7S1T2lJi5545cls_iPO1b-CsYzF1R4esHSiudhSI1WPmuOUNy3Ou9we4kHBzgVZuId_xvGiQ69D-EvJvcMtrpbmxBPwMsitcFXKdb2rkISplh-EPFfJrkVtNnYoDdsglTmTsvi6yWKJcPFZFnvin2vL0CYa-Vnmutg3LbsY6zNVCnmCtds2ZrmIjyZnYwDrHWnr9cfHh8vyiw3JPHSBbIzPyW1TpmQSmls3f_-Z8foURPZzMBnAGS9JNofL9rZJ122oxSLDfZDpZEtvyvaup-gLk2RXzZsg6kMfgZEVg8-3TBdNJ4BnbdBD__a8BGMmKgqcg5JbpilRg0wWbDTVgRF7gUppEixUtbOvJgXKG56TmDrjGIF5r5shUKbE37g8nJwMSuBpXECqGy8CRopr7EEiSi8K0wm8ttLEQwYakxmzgZ0bYiPuAO4RLCyxHEsnuuNvtjFP189xTazISw37ZbjmXfnZRbioKSbXBoEvunG-7DCdTIN9HDauCy0e8rRonCNN856Y9aLDWMehhreRJTY03GdmlNlxjIN8euXxoxaZ-mkuvXFoc0zTjC01zkCoeKKXjHKFOot6OKxQLBwfb-mSBrwcCSZRSeHutfH1AtX1WQvK0neMa63m_fZYPdat7dDJrXUzpIqp4YT-a0BcTdxdXBVO_NB7ihb8zHoVhcDJyF6NJGAazob-glNl0X_0IYYJhOHP38VDBcFhd0eqoczUO21fxsL1vMnyIO-089yRsHWl4MmuddjibtgSJwnFLRtJQRwXRcNzSUITAtfIqvXbag_5oOGxfRcN6nyfho2ELdzRunotXs9aZRvG0dd7RZNySZTRt5PS403FLD6PpSa2nmsDHnSuvX38Vzdr7yC4d3LDzXM_H3Jm8yd1xvTM4SbybOCGn4QMdePdyKiLnq7T3BAP9AjV_PCOAfjw7afHG6hOt9MXsVRU47RofxbO6xvtGH1NpK96IszZls01PXUHGzztSUPWkC2k1kwmH17j3wJdNJDv7FrDJVNHmEB60qfSPgT9kqjhoj48JWK3XIuHtFMHWrezQZdRdPcUztOdo6AwTn9C9kb93gpYZjce1xuMpfRM7_4wndDVxERKPae_UX41ivDrxuGTw0cxZPA7pHnm5wx2TpUcz53GdKU-nA-hYk635gZM_FTgTbTUHWDBonvwvNweESaOUquPGbt6AEXVXQMV5AEsl6zXMwn8WiX25pLGKaQYtqz3MP14RaM7lrc2obWCSuu5ESavFqrRUZQ1951fN_8Nm3LIA3xQ5HpIpnVbD-ij-hogI4VYTTz8FxGm6q1E168aTfEuDbm2rIcvF2YeFm2A4itAZFjlaVkpTj4fqaVA1HiKaF7QOg6CduYibVLP12s1DhLSu5Wgoppu0TONvqjmWzYh90FY_iXVjJf8KpA7oI6yPDjb9Pr3Ryt4gQWrbA4-1FanNaGD4aLmBVJU4Revumta7MBh7dYXf4HsNXkW5qEfx_gWcm7QG9Cog_qYyBc1DcW5XyuZNFFrFMUlbmaTpJOtRUXfMT5pBK37nWlUmyNx-In1MQ-CtkKnaGoJ2jANd1kOhZwlreL4mUik0FExis0iv91pzuIqkCQ2f2WblZo4s76qblOHV1yRWH79ee-MwdBHghsI0KQSBadYdFJG2N0wnQzyjW8QsjKcd_T9aHXVWx-GD1Ydwpaqxt3sXhczZiuQOY85nCTeKa15RLXMh7RI0L5RGNskSckPXwH66uf6vi6vLqzc3V9eLm_PL9xdXHy6vry7Oj_xLacdI656bpxjzGZMpxZUhAu9ea_r84bi5T1gBqRm5Lv3vzeUD1nXL1H731XptuAWcMaKJjGXWcUYnPxmyfplB78fqaTP2PbUvNcMB75Eucl-9vZ6fQ384m00HkxPsTpCk-oGm8ymU4wD1fFC3WxgPqUhchlJb6UYF_U-op5vFxe8WN-8vP7w_W7x6e_QdHESDcHPgh8PDWRweR2EcBgTuvD9TeepfmVOepZRXdQ3U_zb-Sr0W3lvjs9u9BlqbRqep2GC9G45ng3EUjKLxaDoYnRwdv-zHs-loOAinwSiMo8kgio-g0i9YvrP-rDVGPB3PBnEcjKbDSTQYRoThP2N1pLvPYngXxkgZ-nce3moYOK0o6a6Nv2JtzfWeW9sEL98Je1PtiiatXZgnH8esKm33WZP2dOXp5_WgjjWRfq9uiPi0yFT8ZKbwU8eHm4nb4ObxL2_mDzc7LtckqVE7SY3rY7emvQ8RaPDjbBc37PSh3K3p80MAmu_Q-We_DiBqEZu1sDSQ_LfMPX_gMsm4AV2NGVuFj_p5fF_8p5KlmsaXSY5vyX0tS5hOBb7SJjrkcmMUf_MCCyaV_RdV_a473SNMPBiN3ELKzR0WJFN1xmSY7mslMvQtRyIEa74Fy1Y59uh3vLCOd1Rn8TOZZtLkU37VWRs3miBUybTGn-f0ANb4axN6abFCTTi3GI_jMJjFMRJxNxWLwnAX4yCiZgY3-pndURz_y7uHJ-O4ai2-Zrc7-S_v7mwnO_jGhrpuz_3reeDupGk-Fo3tDhCTbNaBwxqrPdw4Iriohov9afAsWK1m4dMgfkxJMlHvOYqaM03DcDdFkHprZy_5iIuu0cOtmKJ2-E8tDy4mSdDVnsOZ_ptw3Hni-J_CcTohHBrpjE4anIkb2gLUO5t88fAnI24c92ExP6MfJjz1gxF4Jluc-dfWGaOX3Smz5YYKfDUaS5jW-AsiqST_jqLOz9qFa2dqqoGxR79fcS8pdyhX2HyshoD-kqYAzSWVG7rcN_voYxR17oy6C8dh9fryx94_AA"><img src="../examples/aquarium.svg" width="270" alt="Aquarium with a curved drum on an A2 sheet" /></a><br/>
<b><a href="../examples/aquarium.arch">aquarium</a></b><br/>
<sub>True arcs, a circular room, and exact<br/>πR² areas — never faceted at any zoom.</sub>
</td>
</tr>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=rVrbbhs5En3XVxRsYBFPLEW3lmRjsoDjySYBclnEHgTzNKa6KTXXbLJBsi17Ai_2I_YL90sWVWRLbOtmTUYPhtSqOnVhVbGq5GO4gH_3ul24h1EXCrBCzSVvS37HJRSV5VUB__vPf8HlHD5efH33tv3m1w8ff_nw-R3MJJvbXJSd1nHrGL7lzIHLhQV-z4pSchAWZtqcA7_j5sHlQs2BS8tBqJrEvkIiBtmCSynU_BQWOTechGmZtY7hiJjBij-4J50ZljqhFegZkWWGLYSaH4GpJIeclSVXFpwGqfUtGDHPXQcuHKCJBQgHmea2dQxKO7LLaF2AZFMuLaS64KArBwV3hltwTMoOXGlvVimZgoynkuF3DK7ev317fU62A5Ss5AYueiCZymzKSg4Q64fKC2srnoFWwMBwJmEy7ME9JGdDKAqwOeeOsGzKJIfeeb_bheVrkYs0h4LdcusdCkwp7Rj5gsFM3PPMu-nLZ7h-f3Ht9SPAja8Xg06CciMHnELXP1swKUEKxe0p9OhJwcxcKHtC5l70gLmgoLBkZqrVHVeoDJPw7s2raygNt1wFBWfaAIOymkqRwrQSMkOf0BEKS2qft44JKArFmdauNEI571SUmdC3AzzLAtmFuoWFcLm3AqUghssN561jyETBlUX5ac6EssBU5gmEkxymUqe3HfjF6JKe3pDjb8jwJSkdC7DK6fZMOBu0nKFvHGrQO0-68Ap656j4q-CUV_S4Cw5zAtko1DC0Tz0oK8IBd1oUVkeXwj3AJ0q3I_jeAqgUshVFC2BuRIZ-aW0Ks1YjXloAShuXQ1W2AO23pDowKVstgGNot9tttElKeAnWmSp1leH0-NBXC3yciOy1B-T3jhtBZyDSW8WtpZP6Di-6p90TeNHr4it-O8K_J_h9eJdKbTk8el2v0VOlUPwctOIwggJSbYzIwjHPKilhITKX18WgjqxTHxSrwkN4uuTKh90MhOvAB2fBLTTMWIoJXdcdJR_IMB_YcyYlN4JbUJxnndhoVO13BSUzTlCUr-zu13b3R97CYHD4-LgGY3fDDPoNmPAx-OkznbjRC8jEnci4sfBiqTYFnPJRx82dSDlQPaJizYEz64Cr7GRp2Q49SHs6P__uqTU7WJN-zerfHcA6ntSs_t3BrL1hw3nhY3Dela52OY8rZ5hK8WaR0ifvt0uwjqW3yxKRshl_lv8G8eGFTyHwn2PNcBKz-08HsI8b0scbpYvs9SL9fYG1bRfSqIE0OlCRSYN9MtqqyGJ3WnjBwwbOsL8Bp3gOTtLASTbhsN3Z7l2ajGO3hE-PUfVVy3Rt_8CrBf7OE9nrOV3HvshSB0AZck9__c0OR-8opB-gdxQz9olxmdb7mPsN5gExLxN7H_MgZrZOG078y-z2_Ih2Txla818h6RFUlltANjbnEZCezbCkrZBCdsdo_QjtC9HbgOe5o7Nx9ZXzV52NB_PHEwoXqeZr0X3sqEutUl0ZWxubCpNW0vdP-ZMLfFm0_qoQGgYdQ1aSjlSg7vuTDYc5jA8TlSP2Rn3zZk7WIN7WFfU9kzKYilX2wRsZ6ZQQaKPqRce6Ua8k1ktid0iRsaaXD9MkQviop9OHdc9HcIuURWghsVdogwjsIk25tWIq8bYIoIu0gbXwWKM1j5HT6W-N9u0SvumCq81ARQQ03Av0aTMMNqEuAkrWgGJv_xOpA0zlhBTuIcLC65CgJuvGDddO7pLN6oDPBLZnUZiHhs2eU16G6cHoyh2UnoT3ieHUWYfeC59AM5ayjJ-AUE6TiOUljyPVQmR-lLC5lhkEEkpovOwzrQ1kusJDpuA_i-4x35VS4bHUbunK1TyhGJxFhFiiGoR1q7oCDm709OhG76d3y_bUcJZRa7uqYS43uprnkDKLc2fw5inNvqiK7TwR1RtEDZYXhU82KrSPapQ8h6qXrBm3gSo5ew7VePAcqrPBDndeRS3yebgebNOrYYKjC6x2MM0NnviU2kKc3fRCEeZyLKr7b4oC7Xty3wz4QOzEETJZd3LPD3hPSMKFt4tkW5wtp6xlS_sSfCWgXEavLW2XWB8bGobaNd4hPlSl_STJLjv9uSYNlFVmUfIuUhbVjblkf-BX7fYPXo8LoTK9iFKjGTINgsHZHgKfEDsIuqck5EnsNgiGo50E9ZTZfQ7VMHmaAk2qZK2erRMlZ5uJolal3jGch1H6AVItq0LBlD1YOKSG_0NXJjBbwD2IT54Ae1qn1JQ9YG9usnaphXI4zxmRta3C3aAfdCV38ObiN3gNkzGZhJsjgYvJbqczoP2LJ7rvwmsQ8JNvbOlx0B6tv-_CS8Q5JZhVM4Bt3UbaPvx0ED3R9sbDw8A3Mzwusx13HhnnZWgjVxuOlBmDvuPCYPWiE-o88U4_eCeS7nuMl-Qnen8Kw153n84buJL9XMkw4uo_V9YGrs2y4jnNMiUcMw-4W8UAtn92S3YMN2yO-0fnZ8mfRfb3Gyy0eLdwluZQCp5yePMbXH75fHX99dfL6w9fPp_X14rlDkyF60up1ZyWioS6WK4kMl66nNbXNmy3LG21_LemXhMLCxk34o5nMDO6CDtli32OCEtWvyhT8OJGKPgZrwFUVaS3fhuGtCf-imOQMseknuNOO7iIdmQWlIYbdOwNLc8ZDioedwbfLq1fGRte2-aXo0pDqrXJhGKOU4-C3disvZqymREuL7gTqVdAaQKtRacMG7wMqhJmUjNHl5xBN9At4S9k8hmFdGWUIL5FCo3T8WuH4HYsghj4i3TxfCYaKw5lmmyRNGVWqCZfvTEMnOMzugzrQP7TOJPBNpw9VhSb_FU8n2nlrwOYJlskbbCz4ectRh4GMt4Gskd_XCDVRieBie2XHLHhQL1Bctz90Pw1E66Nv2T9SPez0irVlXLc7Ayfs27sFBoYlyscbnATf4S6onYNbMfqCco3q6Et8fMiGol_aqRrJN6H4zv8Q3BWzjM85SUVyx9sHVeKZdzegm8R_egxae5HYk99XYpHLlIwbEWiw8iZ8I3xYDhAvLP-Ei8JQUEln-D3QXhfdZM1iE18qzXBcEg9eeTjcbd7P474onY89H2W-6r8N49zaIdOgF8UhylXaU5XAP4s5HXCdrCWg9eJLZmxvM0lnzPl_MjLi9L5b2956SCVnBnQM8KtG8e6vWRTfcebF0UQi63LWdRlr84xeG3e2-Kz_qBmO4GmzzawraQNk53S-ttO6GyntP4WaePeTmmDLdLGyU5pgy3S-j6MtkkbbvOkHz03RN8GtpW0Ufdp0DakJTs9uVVagqHuf1H-DqXR_-Kpe_KDLv4TgPp9-gBHFybNPzL8f4UME_So3-2P2t1xuz86gsfWY-v_"><img src="../examples/museum.svg" width="270" alt="City Museum" /></a><br/>
<b><a href="../examples/museum.arch">museum</a></b><br/>
<sub>The largest sheet in the corpus:<br/>A1 at 1:200, galleries, reception and cafe.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=pVbbbhs3EH3XVxzIKCyhksCVL5FdpIDRGIEB1TbaAEWfLGp3pGVMkRuS65USBMhHFOgf9LnoS9_TP8mXFEOuZLVpihT1i3dtzpkzwzNn9gC3Vm-W1kgNZ-3Ko_eQjcZH_XNILLS1Dk1pPcFXMicP6QjGBjjKgzRLTX7UOegcYMbBqBIWeuvBpo8P736ZYakeOCyCQxrQutIqV2EAtUpPejPMtfVUwCmzhDI-kCxgFwwrwwxfYubVa5qN8KKx8KWsEuKWAnJpmBOtK0c-cSycbAxKcnQe-QHvf8dSak1ugw_vfmIq0wEaJ6uKs4aSQCY4aXJCKbWGNQicThXkR7gKEVeilx2NsXr_Wx_Kc1TEBmgt8wBfWtIyp3TULiIsVzWITVPBIxvjj5-RHWOFua1Nwcnndj3actR2Pt8AiSOCkxW9tqoYwNuINq-VjkGl9FxE7EABb-tQDhvyAQuZy4JGeFESXlplQkux4W4glHJ7BCuiEItI4Wi4buVxLN7_OkBTqrzk14ZD-FT8v62DVoYOfQu7UsHxFVRtQxxhYV1SxeUDuU0omS5pT3zCukIZ6TbnO0Q_iI-FtY4rKjAr1MpD1sHOYEgxJu6NbWCs6xwgl9syWlUpvxWe1KNOpaVB93l71dMu3nSA2nDvV6sOsHSqQCZEB6hkRQ4XR9DSFD6XFXXASUKJuuqAaa0ILCoyQQZlTQfYkYPUmg-poAlvUDn7kvKAbjtQaZy6SYl38w26Fy4vp9Isu3jb6SB1k9aBnLIOoVT5vWH5HgkROQM9MRB99LKxEPtPZ0Lwyyk_Z8fpZfcUR6kDvN1mUMVTXylDqKQLiovYyzXmXC3U5GPYfZDYl7sFq_szkRLbSYvUQXtbxdPtHO7s4p_r3Cc0-ZeaY6-0nJPe3Xt3L1uaqF2uTzH8ZHP34aeM1YUM6E3GfEKM-XjtyUf72HCZB3H0dm7iWXqxV4SL6-fTy2cfT2scbxVgKzIeyoQ07Lvxj6ipkGQMPC0MKtP9xHFQPrqMXCs_lFotDRUDlNYHKiLadvTQyM2IlcwYqngaiaOw9VwTY-40KQNOsi_QqCKUfMECvkkWvauydZK8lMp4rEj62hGktmaJdZzmTazNWBN9GkHl93v8mVdrYSytryLwTCsTZnBUWRc896X3w93N7eX11fXzu-ubF3fPrr69vP7-6ub68lkftQlK8yHleTjJeGUNFZhvUEpTsBEqH3GZAx-Ku-HmOjWlIhMN-qVczRFs-t2zi4WnANE_Z68QWK3QOhEvhK21cxWHCTvnLhJ6Z1E42QnLIrWBD56en-zfNP-JTZS3qkkOHNubitAUAjmKzCmCV1I5_k881DCBOeWy9gSJipy3BpX0LMJQOlsvy1iqJrl4pK9JPvC2jg7G8j3KRk8mg2ycHYtRNukPv-6dPTmdjMbjQSYmJ2ejybiPbRsQaB3Q5fzdPeUoYyheY3IY1ovY6oXHCWz9TGQR9qXTKFPY5tFUtFqW4e_KG--QjoQQaa6Gw-EQCxWGtg7x5f_8RMQLgymCvKd2mebldq7iPfcu726nF99c3t3eTH-E4r8bG_IyTqGhB3JpKdt1fxDx5nVIWk8K4Q-nwMslbcZ4-STTWuV8c291HSh-5wxwT1VArkm6NjxCTg89Vsp7bt-rWhZOmoDeGmxRw2Ra2GAS346jipKiol0c-vTpsQVrrffQ9-NwtjrmD524fw_ba3pVSxfIDQvl86iZRe2MCjzbczJ5GR0wph5HvwT4Cw3ZRIj1CVMw20yfiJ3851je6yHGZuJEiMFpHLEU-0SI9RMh8DmxPJ7jyefHFuTv8VhvlonH2Mh5IsR2PXxHOVVxMXJU91OQ7JZR473j8aNbJMiTtgtwNshAOPtLQ952_gQ"><img src="../examples/gallery-l.svg" width="270" alt="Gallery L" /></a><br/>
<b><a href="../examples/gallery-l.arch">gallery-l</a></b><br/>
<sub>The polygon-room flagship, furnished<br/>and tried against `theme presentation`.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=rVltbxu5Ef6uXzGwPiRBJZ3erHPcywG6nK45NImDOKhRBIFF7c5qeeKSW5LrtS4J0B_RX9hfUsxw3yTbSXupPljSinw4fGbmmSHdhyVMFnALZ5BBJnZohy4XEUKZGodQCqUcCIvgU36mwrNhJjxaKRTkQqH3OACjEXK04GSMo16_14c3JkoRpANtPMQYGSu8NHoEFxoEWBQKYitKqbeMngofpSA1AYDgZeDXS_7J5RjJREY8_7zXB-nBib2DyOjIokdI0eIANlZGu9LYHc2iB0ITYKGExxgUigSkBp8KD4mIRIwD8FKRAdYUOu71wzbRgzUmo-kxCEisyFChc7BV4neMwUUWUUNJa4SVwi6DzcKDUGoESxulL4Xe9vpkP_HICwvHVJmc9iIUREoUDsFoWNP09TlzB9AyTDR-qnf6iff4qdqVNPqTlwo_acJ87yKhEH7QP36A90Jv6XOM2x8_MORSKXDyFkSeo7CwQWXKAaCIUlqcNo4KM9QeBGwKqWK0UJpCxSAiXwil9hCjF1KFfZRizwT1-g1G5TRl9BZQm2Kbgjfk6Bj-_c9_gahcvDcFREJTVDhk6sShh3lEKm6w1-fYKa30HnXNTON0gNl4DMC2-9KEhYNjHa_IseNtEfnCCgUuRaWCV3lKKqMdOk8f2E33vGRghvmgONlgxO5iCqSDkt4jYa1ExyOtMQlDsZ8CyHRWW4nCediKjcIBrIO3JqNTCL56Ol6fc2zw1KHQ8VAMN9ITtbkSenC_iaX0KYNHprCOzCisxpipLzQsX168_kuIa3KO1M6TQ0wCIrLGOZCecduIgmnDakn0BEYfuaNUGnD2agpo6R2YUocVnAns-BTvN5jzkNxDvqVVhHOYbdSe0prCUm8dWU9D7qOYo4ihKfQr0MlBJFw9h1xYL2k7bsCPjVb7Ss-OncrmbtEzXszInE_HyCZJZIRV-p9XajCgDZMeeZM7cKQjHGEc3nKb-hBw0rv72chrlYxRyQ1a4VHtYfXqzbu_gxWkLmSfhhgTUShf2ffYZJQT8ROAyWl35w7tDRnZ3X6ZyigFL3ZBxiukauWKzV4f3r1YweWL1eodye7Vi-U7eLX86-oS3r349RLerpY_L396uap3QxZzemFkOJ8CkdJBQk6hd2NHvT6sc0FlYTkFJXTsIpHjGv7URP_56XjNEqDB5LR7eUPGS3sOeIN2DywUIS43GJkMHYheHxJ5izHoItugpWDOpFIyQ2_RwcVr3sub5ZvVW3g8G51CloESG1RuAOPqq9TonoCXWRVVbE-vDzFqk0ktvLFhr7WQ5EZqz4WmUjMKjCxrmWYnckpM6XnJdYwryIxHktWcSrCALBvBC6FuKiXxBibnhFcvJgpvhon0j4gZV9IeSV9dJpSiIpsi-mBGELN9r1_RAxNanB7PIMvOm8x34LxkdTY7sG1g3im9PsWMtrI1mgo5LNtS5ESW0_Is2W3tFh5SwSm7Ic-7AmOugoHTtk6GiKN6WNgbeYNuEMSiIp-TPUg9xCQn3fBXmDBNXXJCm7FWuEUdrxutoDam8mllr8Kt3CiExJos_MD8CWU0Bsl1JVNAkVrvttdvC1_hMGR13eUk8tYXFiESHreGwrQemisRkSqQFMZo5Q02IcR9QqhpIV0M1bJEbgmp0oz6hx1iTkLlPOaw2UMqdDyCZRzXVVZyPOANak9i2PioqW5UZWBrTUnOsqakCKqEekTpl2JcKC5YmVvDBtn5IbFru4OEO5FRCO3Pefrri9F3r5evVt8t366WEOCDvoE3ngyonM3AdZtRh2n9aw0bEtjBWtgohRhdZOUGYTj8zRm9Bou5sd5BoakbaYx-_2EdfP-u8aV0sJwOWHWXs3MKP5KWQ51_PFlQJt7CWUjIhpHCk0tFRIqQq8Jxh-kglhlqx8pD0kXNolcIG2WiXctzaSATdktFhSh3YG7QWqFhOXvkmiwRFkm2Hq-vri-fL1-uri_-tnr7y8uLq_WTESybSCW3h3oaUoJXaeJZCbuts__PFY2xFFttnJfRIweGE8ZihjF1ZxAZYR3NILBB1c6hFQ7bvGfsWrddako36lG7ASdXxu5cavIT-NgDKDSZlWU9gD5MxoHr0_E5CG5wQr_DoUliIGAyOYVUqGTIfZZG51rBuXpeZ1A4XYSkYeR1ogqXrkFsBfUqAfGX5fPVJadRJRhbK-OO6HCsewN4m1tq1MXRymASBg8lJbTpTQ5vRLSjptybARgb9EGLHPLCpRXxucQIQepKgEICUtAxqivy3LjQcjnpa9NHPQh2TsY9gLtlsAfQFsEe9RzWp1DkPaDIcyxzJCM8rputPeqhSPN69JPfV4cy-EjNrtnhOZz0J8lUTOcn8LkZQlPhI7lZ0YBkkcwxoQG8h-FwOAwN8jkkprChZgzC54Pu3PHYh189qPiJn5XXYU94S-LE3NYO4QysNavp6D_C4_Fg_IQydTzmT58P4Jwp_me4s_G4RQxfDkG5Kb8PlMK6AQ3xfbdnp0Uaa7-wCrfS967SNb3ThTdctHitp0LrFVo9563Mv-KUB13Vh19Cx9Xtli0enbkdZfnh6bdKhdATU-LEUgu7Z0hWyHAOr-q7N7Y9bFcPr56POgzl1xVw20-1HE26HHFvTqxPK9apHw5fZneIz69dLqmXvxeWW-fu6-MhUv3t9OwubhldlwBfN5cPKR8PkaovZ_eYa5Lk2v1xcxcP0VBG1_qPm7vostCGYajxw2989SCIk4yf2WsqOABUwB_XzqWXk78jsE23xFpo57slqqCjb0ER5vcHgNWpjQC7EcOAc8IjtqAGvODRJwABMEw-NJBiGTp4ge0Wb3rWwbuk0QQX8Giy2B4ClhHvsAUMPHcApx3Aq-cnFSUMWEYdd5gctaTT87e6o-6sTA6xMRackjGyCExHc8jCEd5ooG6VjOC-wpXUswr4RyGsD6cy7talU1jdpYVyqSS3YwzCk1zT-YbLMz4XaAOOWydLhU_kueILADpsk26wXTJ-FoeIqUGNhrpMCA_s2lLGPoXpfDwO--CzxAFCjjERejh3sWjmTggmGMM9QIjSA4gqyuiqphYy6kFPG4ynxxBNaHV2EkIrgATZIpD5wyA84wCjiibGqCSKMCYNxtkxRgihUurYlFyrpL7Wk8BGqN_CU5XqMnl3wvRowuJrE2ZHE4jkL84oKw-FSio8J0ftobN7JphqQijwh-4gRbu7QnQ0YfG0mUDj20xLpB-awsPw2zNtxT1pJLxQZktH57t9aX3m2-yptwk3mnQTXldgRzfWhXbtZR8ja5FhzDMH1cVP7lMIdygmSfiYQaeeti-vUndIV4jdg2B9cA75Szm0lhp-IA37cQ25jHZuBK-rHOaDLh3kqbmHyITWwCM113QSDbc5lMNJYbXkvcr4WXLtpN6xMvPb4QmgDpRqt6fkeqnbTDyC2qCO0gldiWqSoiOoEEEVFEc2iy2pxe33bXH5iUBOvrrM9L9aZjGtl5me_qFlZg8tc0DM09Nv3M38oWWCMP4flrEi2k0A6K2SfO4vBqeLpuxNF-Px7aIFfRvGnrS38g-Bh2uP6vaDoGdzKtGzQ-jJrMVe1rfPPOeLljtBctoB_57tnrfgRMZkfMQGOFGefNXyGB2FfXhjUmZn4_Hg-wacSLrt9hY_o9udHP6zolNWjuBNlAppq4bmOnzhVea0h0m7DEUneTcREbmnMuyL2LbY0vrhLZheNUY1L0-pjZnXOfsgDiveYWRMZ4f-I38-HBqBXy6Kd-FDaQx_6-Cm8jfaGO9NVsf2bF7H9jyE9j2ZIpykWyH6y0uWEQgdpXSwM_mQr1dpFb7LCFjkvPkp15BwjUR3KgC5Nb9h5OHkVfefr3VXy0P4Tvl6s4eT-l-K1XPS1JPpeLoYjs-GkwU9_dz73PsP"><img src="../examples/materials.svg" width="270" alt="Workshop (materials)" /></a><br/>
<b><a href="../examples/materials.arch">materials</a></b><br/>
<sub>Per-element `style` overrides — wall<br/>materials and hatch fills, furnished.</sub>
</td>
</tr>
</table>

**And one that is here for its furniture** — the drawn symbol catalogue in a single plan,
from the WC's seat ring to the wardrobe's hanging rail. Twenty-six kinds; not one of them
carries a `label`, and most carry no `size` either:

<div align="center">

<a href="https://playground.archlang.uk/#z=rVnrbiJHFv7PUxzZP8YjAdOAwRclkZyE2YzWOxN5ZlbK_oGi-0DXuqhiq6qN2ShSHmKfYR8sT7J7TlVfuDo3_hhw11fn8p0r5_ApR3j7-eH9u0-fH8YwV2LhcrmCX37-Dwjwa9OZYWaNWdK_fBvmhdXS5ZjBWvocfI6wzo1CcJvlzChIhRfKLArsts5b5zB-QrsB43O0gM9iuVIImRVrBwLm8tkXFsFYugekhpVwTupFFz7l0oHRCNJBjhZhTg_l4axuncfbHH23dKie0N2Cz6X1mw7KRe7BzPl5_rDp-Nwi1rJl8Ch15togUmucA6EUzOUTts5B6swYC5lZCqkdXMyEz9vwKH2ao35TeKmk37QhGqUNSj5JvXiTSS31og1mPpcpvllKl77uwjtPCojW-Z4hwQq2ic-FBgEuN-uA5wzLnaJUUi_AaHrEgy6WM7SERv99e__hw0PrHO4exndt0MaHM6V6t4Bs9pXEFIP9pANnlrjmDwIsCsX2XZtCZbAwbRA6I5TWOSipfbhrTVc7saHD0OmANhFzrozwjrQF6R2shVJtmIn0kbzmgwpBn5ky9C3ZgAzbBqSDAlKFwgqdsvtTo5TM0AVOCb3xOVuTZJoKm-bwJJTMhEfodJy3MvVTko9AdCDaW1OQNaVeOPCGFMxYPJLEmcKmuGVy-nolU-LfLZ8H6HXh_Qe4v_t6fP-xC3eBaiWt5UIbiw6mSsxQTTk8mPvGZnRZmtM_M3SplTO8eD0l2RkWgBxEggEqh3wyOtlotQGPz56474nydCc9mZolOphbs6xM6boM1-_C3z58_ATfvxt_M_4I39w9PPxAcn98949xF6ZiQbT17BH4QmZfwS8__5fgvyCMr6bgxSO6bbpUcs6N8SsrtYcLAXMrswUTZ5QkIJTRi6AxIc82MBomkCGuXrOXMrTyKQJb44WXRlewpRqBJs5w7HvPYchx1QYBK0UUz4ACjsOEYAUFWmCF9K4EzFFkMyNsFsIDwXLIs2TCIqwtoWs-ZwpP8SX1QiHkQmed1CxXBV0eYqpbok7NfO4wECvESSAJpvjKwTfj958exqCEztyuNWyho1pRH_qmhCW0KI8g4jv8V4HM-zmkqL1FF0JYOEiN1WhdJdIHJkiOMLeIHeeFzogdLJOrOHjfcWYu2iDsMs2FtG1IzXyOCF7MFLYh5Kb4qRaLVGlDhu6xTFsQj6-U0L4Ntli0YSWFNuwLZQq9QMvXZpgqwZlk6uS_cVrBzjAVhcPgMm2CfXyZgspAoAyBSsGUDTkNDJlmuPL5NCg_6MKn78bw8Pkv8O4j3L2Hz--_HT_c3_1QJtW1UI_IBGiGtTUFKRXjK9qptFspo9EgKQFLhySieUKrxArWwrKdYiKEVNq0UMxkyncm68ylUsAVAx1I34WHYuEq1UkXBLEsqRFLVJspGZJJoQni_yQnG1bGyHGzRVsxp_SbCl0bFXKZZagp7qjiBRtdko0exuMyF9w9jOHD38cP343vvq3yeZVSyjQeUixkgou4KbySGm9j6ueXFXqBkBuTgaPsTgYKGnnzhCBCtXFiSRymkGnzF0tprbH10zPhpAbhS9i9Q6WEzJFUzKRGH47TrQr1wudVHRcxqVFmZrtVZp-RUOywwjN1MaaOYN4ZKrMmh6dCU5jFWhNJYhzCSkjrKj5ULNmhBblsVngotJKP4UJbNLznPLHDzJwXqUIuQoJZ2q6CQlQONdmGa7lQqm4C2A6Flv6Vg0JnaJ3MkHoh4cvCH1qtTM7naDmJzNCvEXXTxtRLcRsXLCxDuOSbUGHIQGQK5kUjY_l4i0h9IZTaxAzdbfGBs7dV2_dWCX8GP7aARXWwXLYAFlZmMExaACuxQgt3A1gZ662QvgXgUqEQerf8gDbW51CsWgCZXDoQhQ8xKJTiZ3PMChVrXqsFwSwy-3I9CUcBnz1aaSypK9NHjc5BP0ngR7hI2slruLi-TPjNT1unmUInT5fnwptecp3sgThTvChCPHgCZY0viRLkaBzfOv8o6TishPWS81N9vhfOD5OoCr8ZjvZloFb2V2AMGroMDqiSC6Um-hRMeX3AOCQKY7jTGKOGHKMDclCfcFqdwag6Gt4fdA21H6dxRrUI4X3TR9y5yOxLO1HyCTk_-ejN8KJyCWTZZ7IEcDsJZ_c8RcAb-JZr9RkUVGLCbLGFWoYroZY-LlEHl0nyTD4qUf8aHj6D8sWoEWILNpKhhg2urmF7DdjPYQg620IgH9bqBi-Xgl0zQr9G-E4oVUtVCpaHDFBjzjDr1ZjB5JWyoyR5vkxqzK_jdNU7a2LGmWsXtl_CNkjBsP3rI7D9l2EDcxi2wZEAm-zCCp_vW4AgiEU8gsrsy2wyt0Z76liq_CU8jMiUa5n5HG6SBKjMIWgUllod68FxwZc0iAXHtADOedAPjAr4XNtjMaeHXlXUAGw0UVTC6hY-yMPnw5jH0OW5C2rdi0VYC8S7yECvHJgVErNfQ2aQG0HITDFTyFMjZGatK0G6WxYIccQWiLlGeLjs_QYLEMIWZGD7DuTwqoK8fhGSELYgA1VrSLYsIf5qSELYhezvQQ4vf4OUhLANyRTdl_I3QBJDofRmxV6GjFVJeOiNKkgKey5etFhZhwdDHRceBoP6ucskOfbYiGbNBtz2Y6GY0q3Xp9Cqxy4HyQm0UOCFh_7oFFr12OXlcOsxjodOpwM7KZ2--12vKnap26QGTVez0G1oexvDXtVTh5kwjD5h4IkBLXzZ2TJw7CuF5aZ_iXp3M8XtspNG1_16Yxii5EADlhVh6Raa9y5Dx-WXai474jaF58EwEpWDIsG1YZ3LNC_71bpnz2WGVbJhxWJX25yY6FbeTvJSkaxVvSgl9ykjhwoSUvJVkjz3KZykrpNEDeCfJtTgRoDmWqVkZphjqC04hkGiTlRDiAG1CwOWIgjBlXGYJGFpgsThI1jBzZPoZg8XN0nSvmoo1OOm4qgs5XagloWF6VU16iZJnq-HlSQ3R5Uq9KTcBTBQ72aYtHvDSimKg-er5GUk3jM0fUSh2W6Yh2r8aEejc7iLS4lUWCvR0farsdmtl1hGw6qwK-PCsFfTaVbN2oy3tTQrV3vC0855GRekYb1Fi9O429peanFozEVak_QRN2FDxXmTdgXfK5HSemvDWyhaHD9ipLHR5Uo2DuvbVA7aNqk8TNqDfrJt8N7lAUM5-dxxWObG58DVuBaib5bLsIgtx2wi7G0M193Szx2eN4xMn8uiX9YCWt5za8QTadxTNPUIe6gGg_tE4cGoYiAJ-XwinKzIpPDGHgpJTu8xIjnD1xBVSo798G29f7SFbuzhGnu9EOGMfTgnNwOz4H35y5liSHUsaNpvMrvuyGvU-N3ESf14GpWr41GcsLOBXyHd1c0pHK4PE14KvYQzOIWTSZevafdk_xhOXE8f1iu0ynv5-RBOsVqhnZTbp5M416dwljK1Zi2irU_h9E_6Pexlm9E-vE6SNg0QZZRQVrzZxahIHqez391vHOR47bEjypWRVyWh2CE3HG83FcIpiGFyFEKJQmd2E2JiB4J7-tJTg6MQa-HRTnKkP6cgqI42ICrrVlMm_InWDZMQrzAOZbWKOTe9Sqo4LdQYmhqw0O6dxLi66Q__KEYv6V8Nj2Cshc2smeG-k-PE0YyCIxhPQhODDxAlbnkqQa6Og2QWnTuYZXZABv3hFsier_t_pq_Lyw9qJ-rs179pStXfVg3d41EMwm9mvrreXJVRsQcYfv6ZhP6QG7HLYdK-rnNO2YjtdHR7QDNjHl2Oav6CZIPeliy1yckCnT_-2i6BuVlzr3rA2nXKKItNnHAbOvHvGKdz-lVVG_aOx59Ffu_xdfpyhbvpJ8eF97kvZrvHw_ha3n55XHeZoX_h9uvh1u0tAC-9QvgRVtb8E1O__-sBj36T2QbO7mya3wvaePKv-2f9pD_qJNed_ugMfmr91Pof">
<img src="../examples/furnished-flat.svg" alt="A furnished two-bedroom flat — twenty-nine drawn furniture symbols across five room domains" width="440" />
</a>

<b><a href="../examples/furnished-flat.arch">furnished-flat</a></b>

</div>

**Two more, drawn on a smaller sheet** — the same language, laid out to a fixed scale inside a
titled A3 border rather than sized to its own drawing:

<table>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=tVvbchs5kn3nV2RQD7ZiSG6REm1Z3t4Nta3uVozH6pDk8e68iGAVyEILBKoBlChOR0fMR-w37IfNl-xmJlAXSr7N7OpFvACn8oZE3ngAZzB9MTmCB5hOJyewAa_MWsuxD9bJHZS29hK2pfUSnLUbD06ZNQgDtpIGclu7sBOumAwOBgdwU8r2I1AeQkmbtYTKKhPAruijSgszAmEKerdSzgcIJQIHC7UppPMBvxVLW4fBAajAYCLAxQ1cXMP7yxs4g6vLyz9N4L3lrcpDIXMtnCxABHg-z7JsdDTPssPx8-kU37zMsuzwlNEGB_Rsog1fLGuliwizdaKqEMXZ2hQjZjVYWufvdkx5LrSm9QEELFA2C9iqUA4O8H3tpV_A1ta6gKoOMJvCZobsb6UIpXSgTARcaWsd-LyURa3lBD4il9Lk2nrpI-dicBD1AqF0Uo69XG-kCVAJF1RQ1oxgsb0l0S-YPHkv3S7KFBGdFIVvhA9__9t_4RvEjU8ewaKQPndqKZ8fToINQvvFiHbkyuW1FvgcIrcYr5TWhOHVptI78FJ6MDYygwzKaBE_ncMPZ28u3v8IVx_enU_g7LGB-FJUkqlcOinu-FMj1L2Erdih1ITxW4mWNziA4bZUeUnfFFbiYlSZMoXdgrb27t-HE7gRd7KRyO028hEXWcNcJTqeoTF8PL--ga3QegI3SAm-JFuQvjHbZscIvAUBrtaR7txuKjK8zmOiMeAnG1UUWiaYxtTYPHJ6UqAnjVciV2Y9gQvSu7HhlLashdbS7Z75KGGy38gHUehVEfET7el0kfEKhXvSDil8IBY61KLkEPT87PpmAmcuL98JOugoeLLD5Q4qZ5dIuDWSHxJKld8Z6T3Y1QqkyEtYibzhlLFJvnZroLRIaTRdok_csYFKZsBYcjJg87yulPQjYF0rD_JB5AEZEK0a8KiZgj_02uKRXYlcFBKEVndyAldSFES6yO9IH6dklADC5SUkc0fsTaWl_5cGeUx-b0LLxuNfvDUwHnupZR4iU56Q8PEdMwMnK-uCh8WQFTk8hSFKe7hoD-itfHod6nG4wFM1OGBRok5QPmdvri6vr_dNsBHNFnXu7UaiWshxkotGlyo3dDT5LP7l8v359QQWf8V1Wt3jqt_g73_7b_gdyaOPK6fuRZDN58whfeWlu1d556u1s3UVvQipzQcRJCrXs3vbKrP2eORpfyk8_OX86hLW0m5kcLtTdlLtNlCGzMBJb_W9RLMhtesdCA8q2hQ5Zwdb6SQUUssg8TyKDQrHukIZEdBy6BNV-BEsd0GOVSFNULnQgwMonNjSKfuT3Cyl86WqUI5vz9-8O7s6fzsCg4SBMivp8FCvnN3AFp0aHnrktEQajMdLwf-vfbHOOgrZsU1H1wpLqe0WcmEgF87t0FzrJblYIFYaL20siI2t6aYcHDQGwLpMdKMR6AJKcY8CcOpeFhNY9E1632hRA34Bzmqdrj7hpPBQV69hMR53lb-IlwWdcj7uoILHI9xe89EjsVeR8PPlu__88fI9SWeEfosvKnAyDwIvLn8KAj6w9tKZb28Ca1B-kt1SHUq-woQPE_joVAjownyCpDAEHSaJwUhyu_gNujo0OVjKsJUSMSslc-mTP4pW4pwqrGsDkEZPjKiVD-RmeF0ED2ojPTpmlF8uTXBWob_RGq19jx-8GpHd3g3HUZS4l06sU0CE4qsDWX1jR9Exa7GUdAVVWuSyQP9bIsXxYVFObsM6OdPeAproKSy0XIWxXcXDK5b2XsYbMGwtOMlXudBQKNSPsoYub0uBSXSGgBHM68EBLLxW6FAWUFjrfP8cWDoFNsUyrQCeC9BSxPvIkyOAV1kGmw25BgqSpnP-oGNKcVdkcSt2h6-ji5ewqGx-JwPTASuOM1ilaMnWTAYU2gzfNFT8hF58CL8NAGqDJrzZDAAOYLF2qoB5tjhtIyiPBwKmWcaXWrziFytd-3IBK_UQaodKMXQyQMBkMplndN1NBgARcQBQCTzTZ0e8NheVHAD4XGgJ09NphkuMdaGEuhoAFGrjQdTBgtCaFkZbJDMfAGi5lqYYEN03FL7ZgB4JvSwJIDgpQ7raMYyZwMIrPMboLyiIwDDwNRqYERvpYaXuJeF19G9NG_898h4MR_EeP-35x8MR36rPzw9HIH-tRbDuFu2YgJ9fjyKT8eTFFYcj8LVxyktay7t9bbwM8YOPhxiAyR1pQ8Dbq7Mfbi7e_0ioP51_uLq4vrl4Q9oX6BMqmYfTNlzBO8ZYRISNLaRGKgDNPdQYFZgC3xcikMqQK_gtsURhVCk3yldk4Uz-7yz48Xg8Bl9KrZFtNIHkO1qTp4Bo_MW_AcTYsviOAEE-BOkUmXMKpo6yDH6D59koO4Tn0xeYu7SvpnhuDvHb-IpShUTpzdbCqtZ6vFVFKLvmXVjY2DaY3Vp3d0oHaylLFblhppd05FZsgiOCxXXKsN013pQ8UFq8lAWtn8C54GtQpJyF-F3KXGAuSa5NGbYT5SG3JihT29pjOIBWbOt1yUGNwnCxEg5vdMhLYdbSg9CW0q5JR5LbWyTj1rT8dqQ5S9I8YsGxGPnN749B_OdBTrogJxGkOZ2d5CZ4qVenTaw8ivdIjH_9CDYqxFx1aUOJ942RzvfZIrzPEdRmufE1JbnQzXjTm6MusdN5xvf0NMvwambnyr4Vr1RU395jQRpSDQY9SKHdUlhQCSN1n-q10LdbeJLs6ZzIRloS2fT65Al1IIz8BAxzP511cPjNU0B4W-8-C0Q0NMQ8ZRuFwtjicxiv0jl99Sn7ulMhL7-CoZabp600lPAVKC-yjqXymz0gWUw_DzRvJcqvo8t5hDP7AkHT9rTENw1S62DZ33BeIYtODoGxDyUhi69zsN0MZ_iO_yMQhwLAsYsqvnO3cRHWi5IJePVXCcjsA34Sw7CIMgSKiyI2YR104i2K1PhaZpMTa6GMD9Hp0aPw2c9iXYFyZQ7StFpjjalaRFB0kYSkXPTKskDvV1d0D-MlJ3OLdagm6eHSFUXLHNtu7H0MtRvQhgT8skcqpsfRq3YFFI9OZBFaiSWCWV5H-_I6x31DlhZjlBzgdMHjmULpp8PzNNpbWhjheNcg8tRJRjjF4Kpd_3KmuL2N2lUTsqfqSCqHJEHRY5sQfa3wZpIPlVa5wnT0OcXKW-UlLD7eYh3y9t3Z9-fvbi8_3FxfvD1fHO7LMQW5ldW7tTX0LfT94Le68oTxSSfY8axxbRTnj0zMkCR_Qugv59khi7db7Ys6o0Paqw8Mf44vnj5W5FkQPJGCf52DlbWq_Z7jBphG7cY44jHgjKu6LXtfAJx9CfCIALuuiQGzTwAePQF4kPKrlOpxEmXktg2uT2OcXhc7jDl9_EbvKGi3VSd6gukowsaEGwpZUarARQgu5bIHab3CiL0JOwg6mLLYtz9-PNEKST90hPFkd07dvMP4Ne6JTNvVSuWyZwupIDS8ji-etgW69PCUhc71lszh0Un_I68eQvS0cfe-9vgK7GAetQokzFkH83sRStybvDfu3gOsg9J9QL4wnwb8EJRWYdcQWfP7JJ14nXG-PP4n_zhhpRQalFnEJCa0HwUL0U0v0AG26b3ejWPpgPnE_ohWS4nhtN4RLvZRRBdqAUG4tQyjJl5HQ2yqOFwmu7r48_nb1EKg2rfSVMbSGkkj5FjDoyytDqXFSDfXhJguRQw6PQcMikvodcBqm3Wws_UELg3uTukRocais2x8MaYxTSOh0kIZCriF2W3F7hQWKLGmCCO1foaef4vxeUrcKeJVxXfFLSc37LWm5A85h0IHwU_mhA2zaRnPTRQca_3yUR0Ei59YP5GuKdQKTs9KqdZlgLVwhTSpcgUiDzUqDpSnK5xgBT-x4NoIJadcqPJbKSuQilxOp00AsTbSJiOYevjS6qLPMdejNcQSD_qjJpMSAV5g9BZlcJJlzAkx_gTKuo_CiQuhzBuUWdagOGS_zZvIPY2oiyBaNozewfRoTlWiLe6KhT1SHlWWY9pyJ2XlOY3CMoIn3FxL4V5zASs-EGsiKsU9lLjELJaO0WzKBSn0x1qYO1b6c6ybYEZEoCfzjCw_-WeUS6VrTJd-EZvl4SgWyBatsFIfUKgNdQtDVA6me319sJOOPJEYOZMSAWatFE8eC7GFYM_Y7JWkgpfzDKC7u-s6ojdsIdgX7kEco-o-BYE7ehCc6BBEzHlEgCmRwRCv9iFaP9_hhfKT1ig9ETLPPo2CO_YhZo8gTrLPQ8z2IY4eQUyJmU9DHLFpvxFeFk1dmgOBql5qladuOnWocBu7LQ4fKBbHyhUeePQZmhLs5CVU8Z1NgXmTubDHSsd1nlxWTH73d-9H3v3dL9rdMdje2x4TfNx-PJun2zdtn7bb2Zk8tV3GyxafHPd_cnt7p8bm2ylWzaWL7T4fRwi-5U6NbU9VfGdSSkP0pGIb_XW8Vuv_9zZHSTIzGTITd-_L8qnNvdiIJNnffPzpzbK_-cUjLb4iI__U5l4ERZuPu5tffHZzL1qizS9nX7nZp6oDbZ6hvGIl4CsE5lOpgROX2bdvPmrIPuqUM768eRt9M8T4gKPDr1RVPIO3Om6encz7m0_2BNba-2QyCaU0T5SavyWyTNesj_MjVFyn4RPqPkMhN9b44ChwnPQ62spT214WT41NIGwzOEGRKV3MNETwutfw5uEDvDSxq7e_HjFec4szuZuDlOakQnu_fNKRBXsEYimSSCXp3iPg-vLDzU9cym7atE37KDYneAaBAGItGwcUZMq8ZM_nTPY0nEKpJqPuu8TZEy7x8fZtO7g07x6o7nZa-eRu2clnefu37C6iB2tpf3wZPHLHq9oZRY2xfzLFaYG8XQnA8kxbajJ5iRGtrYC6cZyUzY6z7OFVJ1m1KzHsIaniu5Awglhq2UPFYpDErITQkMsu2g2uHw4e40V338GLn3we721n27ANe5MLd7UBh4FrL1PhDD82DF7Dwq5WHhug0XYLhcMePG2D8yKESg3vZx7enL-_uTpvmiVsxNRR6gzeWRsqp7CTmNtNx9BzEYS265qsvBVApPbWK3PXZHGdxCiN9mTAlML0GL0iSamN7zqqDliNiH9fhXc0_RxejpMT0n0L3svP4a2cKtbyW-jDYlQfrweIl26ol7yCbuDWtscUzOOTOkY-fZllDy-pZ9yibPM-RQw1WdoQsCXPpLyYZwxx_ATCUnhlAB7TwRiRlA4daM3H82zwpLgJhUKCp08q5o4PL4iEA4pKHihCsCtMnDZLbIFVlVZkykuxG8W9MZdu7os0FIddbUM429RuTrUK0Q5N8KqL91iNbZK1xuCbI-AkTptKlzrHOJikcr7ZsM9VOrR1noQJ5SmF_qc8JCC59jD8KHwp3RAfejKbY_5IZy7eRTiSMOEajrM46ASvsgWOhPIZ3oi8VAYP7Pdnb_5ImSXnj0iyryscruTbzAdJbgKXdOb42rIINksD96bZMPAiJ9rIYzRnusBRGkF7xk7-Wiua6E0DDgJLfQR6P53MTqgurqW4T6OuWH4kNrI4JYRgpqPBpFNOarC8TiOLPBbw8faHi_-4-XB1fovs3t5cUu2cW_4d7SgP_tdaODlWvmx0Ra6NG8tU6Yl1pliaIkpNmgU2vYEp6nX0fRlLJsaCx6_m2ejlUVPwe8UGm5x30nCjwL26RWdIp1t9I4qoQ8pDSBRMiKW3ug5x_seDE7F6I5gfPkK-qa7FeAett1eFi4Nf7MyxM05KbNjjQkpcRMBYHY6FiBLjHA6DYisf54JoJoxKdW0ZaiOFCX3BFdLfxbQTI4WXjdDoynvZufKkv-tfyEtr73LhY5xChfy2yEpe4rhTtI2LG7FPT_acmDR5m8JgEpm1XQGMeXpouHjvPkcrpT92g1QS77lBKvH1PBkVgjsV8re2pgu9b1mucHbJXB5zq7PD5jEXvFvb4tWfYXOPytmXnPVXUfkI9ugfhm0OAzWI6JCmAsZCGfhXNOF_W8Q6Bhl2ZxbESR505hp1sDSiNIEzDma0oBumGWp9NGinfDdA2-_pNYPw7ag2-0uux_m7eAq4Ph5oThPbzTTWSYPtNGGO5XZBrjjY2CJtH5poRG1jFhzz6FZk007j4GdePGxndfJSKEclJRr5pRYlDjRioDhKORPXKDE9GcE8lihXnE3hqUY2j7l0ycVgQk8j4bhMPGBBOfqoJsxLuRQ98zUsOBtcQKid8UxPYA9G5JCXHuz1kdswlWYYYwBrV-KZ72Z0aW36TYjQdy0dTTe9SfpStSjGAClMxqIca1Wlmm-HD7YcNESKwjx2L1exqXvALPhnaQqR-2pUucVJGBr2K6TE0T2O7XkIBhsTNHdUdBvknRgI1Ue6T4nFJH-AMYZfI2g_2sEfoNdhxD5byr6bJKWTnnzFQ_7AMzz_Hw9hnfU4SR994SFR253E6Cse0nDyjz_k8QDWM0-DJKaYwEcql_CYnKLCehw8pwPlLanW1oHmsh3VC5rx4qVsIiw8OvH3LaLnK5oJy4WtA9roArzYpR_vtO6I_AhZK1VzeS1UGDDs_WKpibq5OdrJuDnuwxbG_0lbEfOYRad_Zp7xPDcJq2hnE7fJdcfYqw1GJn2xN2N9Nf1iRGAMfnN-dXF59YkfK1GMFCfuKYWOv-iJeQzfGq_5CNODTI6D76lHxD94caJqfivF3jzOWSSh8wQejdo4i6M62FviuAgf3P46ihh19OuAedMNYoG3Dod_0paiyxiNnx1hWkgk84Qd5QnPKdW5l84JE39F8wphRzg48vbq7OPF-x9vL_98fvXDu8uPPDaCBNIWdDwQ1R9U0DL21itnf8Gx3EeTzvQtZT63yx0M01hs_JzmNmbZ7MU4OxlPXwypXf374H8A"><img src="../examples/courtyard-house.svg" width="270" alt="Courtyard house wrapped round an open court" /></a><br/>
<b><a href="../examples/courtyard-house.arch">courtyard-house</a></b><br/>
<sub>A ring of rooms round an open court —<br/>the case where a window's outward face is<br/><i>not</i> the side its bounding box suggests.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=7VpRbxtJjn7XryDkh9g4WdeSIyfxwA-O45t4N7EHsfaMxeFglbopdY1bVb1V1ZJ1gwX2R-wvvF9yIFndasmO48wEh3s4Pxi2VM1ikR_Jj6zegzMY9UfwAIMBLCDkDvHQB-twDQGdUylCbiuP8N__-CdYg5A5tdJmDiU6kIU9mDm7gEmBSywmMC1seu_7nb3OHpztCNEeQo4wrXSRkZCwLhFCrgJYU6xhoe7Rg0dDSw14TIO2pgfKZI147Tt7kNsVKCgLZcCrtQdv-3Ch0lw2p22UAesybZRby7qpzdYsaIqpXaAHHTzYlYFSzfGkswcT5dIcUrsodYETWDkd0EOwK8O69z8N-n4577U_GT765Eg-USYjiRn61OkpwuHhr96aCcydXXlQ8TD-P_5z0oeLJbp1yMkctgpeZyg2YjOy2SeV0cFPejCZO51NeiS6VCU6-sinqkD6I9MLD6oKdsIPaQ8-qIAZWJMin1yVZaH5TIC0aeO_KaaK3GMNdvY23tEetPcVi2Df-xwxAHsLgTcWN48_XsDN-OzyC1zewPXVBVy__9PF-Rhuv1yOxxdXMP745eICxpefL276cJl5UA6hMvpvFcLt5fjj5RUoYJP0wFs-vlcL0mWis1MfJqSAKgrBZ1SblANjAyhIC-VzOXWoMZZhWiinCECCsJCjR95ZjulzNQt9GNN3Xpt5gTBTKT-_os8EjCSqKgnss8Ja56HAuSpO6PM15GqJYCzh3wTIrHWdPbAz-lI7AlcNXW3CBHzQRQEOVSZiZ9r5cMhioVCGTa48LUhzzCSoIiLI5bWTGlTtH_SX6IJOVTGB1BqDaSBYk3_ZhBLGUyzsqg_nuTJzFM_xF688aEIpabi2FcwxwOT2jv1495erz2fj848XHybgVMjRkQ0NKPC6QBOKNWTaxz1JVzqEYGGSaUdRGh2AWStT8F7RaxmmVtxzItYo9DwP4CrjQRWW4Bc8zKwNpdMmvKKw_3R99TOoB-2jXTPtoCp5NzQBaTN2tAq86pWHQrk5usPUSjIICGiyPnxEJ1FGG5ENHhjrsG7wN3e2Mln0TtSttQ07h8NUpffR5ZATREmxtNCLKSkc7Eq5LHrDIYafGnBvjgaMUIRgSzEkpMo5ClQ-YGZXZtJrHZDk5gi2LK3X9YkYxpT3Cm8Fv7TGqCVQzoioowhRlBYInVMfXEWISbVLq4Jd0dmTzLDKyUD4kGIZ2A9oglsDZnPswSrXaS5hsm67zgdbehj0ByNYgM-tC7VhyEidPVipoqgDLjhd1qHKud_ZKuDGrpuQquF8r0OaYwwpgrFs29mDAs085DCrHCPV2yrkFAcLVL4imx2NElgsSBvKbYS9Mki-OEqS2vy1rXqg5kobH0B19uBNksBCG72oFoyNGMsOZ5VH8SyXl5UOOYXPL2fjj3fj6-u7q7MvX65vJ334bJdc6jaG4hImGeChx8Gw0hkajn8-8gl9KBVBdBPjkHvBqAVmgAUu0HCo87MSe7cf_8q5-JezL-PL8eX11Q18uL56NYbP1_9-QZZH8KU2yJ6gUHk4PRomSY_3WGE4dNYumi_Xp6-PkyTWMlqROut96-s3SZIQmtgfT-Vns0F7WagUm-i6Pec9KaupkPOuJIVX53aFDvgzr6XUqKldSrxa9rCVTMQ52weV3m_wbywhIrXl-rBUPuAJaaEaGhIaE9QxJn7h1F6rkDmlDTknfr3CwPp4SsN1eKk6p2kPMzp1sJBKjtVeIM3rKHr4YS49qSoKCmKTxW9rKy1iJV1ZAf29NpkHVM7EasIG3ErGuigqHxwlNRLgsViiFy9vZa_bc6pKJRoPdjYDJXlq0H9DcUroEfDWiUEb0IE9RaoXqGYCvElp03sMkxMuMVwcjWVbO6cz6_hQhtwVo_5N_w0shpAWVt2TBWLS9gVtWeAsTCBzehmNXCqDBRjrKHZNIMnD_jGpSGFbKHPfxu6-DmAQMw9vR0ms_ELn3iYJlEVFGv-qFtODaBDlMjRiWg4_JYpoM5_wGbfSGru3pIwoT6g0VKooyNd9OAOKTJQc5IkLM1cysLJVQaEiYcJA0hzUQU0L_An8qhKORwbkxeBXiGU8PmcJztA1DPUCjSf-kuYESFVzMwqPhkVwAcICl0J1KIH24cqSJw6jouxD3oowLlzzBCZ0tBvSf_9g0tkDh6FyxoOpigJm1kWOSECEaRVgItImkgZv725uL69-vrt-fzP-8pfzMTGFVBlKZrhEw1xzDexGHchoG3NHJ3AnYYjxKHj_11_Obm6gJPyRCcLKktaEDcqAKwvBKaLD2tQEmTVeoioiVCMcjI1gYZgEC6Vy95wwAmeo2sACw4kEKvcQ4n_BLiW8la3rE2UCdvcJTBxlcGYcTXURtsIEwPrAG7_ypPASnSf9NqkN6StOIlSiXGUYb6q4p5SuvORz9KFJlPQPOtOEoahSC6RH6FtCIu9X-H6Hy1F3XPckXfitA8AdBCwWHYA9aSNglExOWvmwVC5ohpD2MJS8v5P1PQyoWPi6fZjMisrnE5Y50w-hcshE1kuC7vf7owSsoz-ShMi1dJEbMkbm1V4YSqoM4EPp0HvAB5WGYt3vAERVOwDc8cDZEZTWBad06ID0IDA44QWSO6qyA9D0QuTzDit4XQUi8SpFD6NRknDLmyTJT_D6XZJAWqByMMWwQjQxIl1Yy7n7rUZWe5gWmksey51aoh4EOd8yzUqbzK7qCtg0v7GcC7khalMHMNmlSUAEQBLd7kqY1PpclXW6LFQkzhmlkIXOsoIzL3UPkUaGpoORzB49yrLrmrZBJwEeyXn0WGQdVLZKtCXVWWqtDLmkwAC3cAojQkn82RNwQ8o0tdAGfVz5AU5hkLxJkvj_GE6ZdW2exIeATrM1dHpv0NeP3vxyeXVBy-NGe5Gyq2yKylG6ZOj2oj2DJTMckmVqLS_GAHAKzGMaAdtEh9NNzVJI8Se5TBT4_uz8zySQmU8jsMWLtKmdu2G-bMcOS1hiAQPo_szlWbwk8Qnx8exU7Agbq2zMAnSa32A_6SUHsH8bf384oE8-HFCh9Qh_35bGsQ2t6N5II6v-BvtsZZYlf9EZD3bErO4IL0-LGYiYpHd7MW6E8N-7MtgYz8uQzfdvGy1YBHtLZ6fujqkLAGXzjeLg9X8hHSd5YMcUaooFdD-qoujC5qfy6IX7SDfT7nu2dyk0F2PehY3NP7wLYfGB8RR3-cRru9u7iIAdqatUVohUttCW1OHrjdTzmjR1W1JX6Y7E2BJFiWKyKJGC8-HozUbin2Xtv35gTtIVibUAISpibCnP2Wl2J0hm6a-pTUgOiC6GnNyViF8FrcwMmNIJIWICB-KtHZnRtNbEsqMCDCkdiGDKxFsSWobcYyInJLS_TSN5aLAhkYyzdutNO73yMnCB0moTelHk_lE8GKUBLiA92drbQmebDEG8Rop2S25qnUHHjHOxALVSXLHap12lUeGtA4_eNgemvzYnaZ-T2Sd_5U44N0_XpfK-pkVaqv6gP4RFQ4TqrtGvsAzNv1EqESEZ5XES5F48WnFDaohvADX_X2UgW4Ro97xs-Uj0Nrj50OBmuI2b1u6CPepS2PvZqd1CN8sRgO-Kkrwiz9dlNzs1W0E8ON6C7_GWGjtP-q2NB6_lAF95lJ-dVc5oZj8LzLQi3zQ5RJk05xlGecjxwZRJQnTAqWQToZ_p4e6ORG9nCp6SOLUh2AUv3ojkHEgdkbM0-4XB20b6jZ2p7q6-kpLqeQelqH6Ua2czjwGOR4lIfi3Jdef5qfLULhp-dFuzQ3ZrW7ljOu4o6bRQXluamLDTWc1WhCfD7cXNGDzOedKxr02GD3DUq_kyj4r2kx6Ti4MolEOYAvRA2hQ5xkQ62EzTsIKG4ZGxE6WK4vlmgKgcpxEarFGFotnHps7_rVIuoDukPokuClrjKoKEzPaasZ7fWZKqoAo7r2LQbIwYjXDntblvfNGOkqjiUe0Uxj4bPT66i5lA45L48xKBnIGfEThzOpvjdwg8-obA1FbEE18ucPS8PJ2dhrt2t721OLJSzGLcEZbfbeJuTA90o58vyW-50s73oJ4azmQSQpih7tOfSAEkyJBeNNfJVSGr3kkxkAkjzyFGo6TXApJ8lvQ2wKB6_sqzkjHvKib1NOfhs0hnK_cXVAlMtZii83HclMn4RoddXPExOIk1luinD3AIQ9q-9dkaDvlEB5E6JMnDSBo2tmdt2Of8-fKt_oXk15ztxVvRVeLKunuakatpFQKt4laH5wGRbTPw6T6O21Ce4VCZhP1CxZ7aWNAZLOwS_UH_MYju7-qLmAaiLwpILuN1mjz-JlabbYbftc3w-W14nzjDo1szKZyDUdIbHjfOfUe0kPKH3J10QDi2tCZD6P4bc6TnOpMf2pj8mL7kB7Qlf6graW7vXtCVfJK13ZrUt7oQaPjyRvQUs8GmaXi-FXmPGT84iOx-Kv_vSlQhf2kb8j5O57tRWXr2sYLDjbjne5BaweGOgjHEr-wGXMwpxRs-Xi_K_QXjm-80t0b43L7T5U2krSpNZZBAgudOlXm8WI0zp9pldL5qnkfeQTfCu5SWHNCwdzrmYIe-t_sVWv2IE4d8WwAPTr4moLbwlgZDEhCRqgK8Hj6rwfAxGW7D6HvIsNnC9k4XOHyeRreRQRmoTaPfPkujp5gJzjm_se7b3JKp9BaXpow4bIXZB1s1Vb3Fd5XLnJ3iVwU_Iq1M0nl8FAXfRhHdNo-VWVGpkaaLcwsy3wnNNzI95WldHH5TQ0mvtkS4cncV72jo8kNET4laMPhPOPSgMhm2poYktge35zBFLoO6uUuOgzHh51O5phXf9B9R-JCHahotQpt8y9RvnmwFmulG00yQsJ12YjhKXtBPwGNlmv5pp-HZ6imeAdDwqVO1DzX6ffgZPqXgLi6fhs8ug6LOO0bLa-KM74ZbjGzQUu6cFnc3Svze0l_Dl59cYcHvtdT5Nt7n22VEXLy85q5JXnAgoqWDEFl5y4RlLq3OSI3lXRw7P6PLNv84gu4NpvYbo9H_JyA_ioC8kIP4UGXrF3KQG1rb3RqG2tlMp_gHWMjN5pWAZ4jIgi_DXkZEPtN9amQfT3GRTfGNZ38xAeD1TzEA-EMcIB7uayzg0dxU1j_mAW1X_m_xgLZjvo8HZOjvN2lcdP9Gvj0WtDdpHP39bqqdWnufKo9PSP1adXi7Pal7HyVscQBmoO1yr-oL-viGC6dIuW9T9Wsu8qJVvYyIQbyPioL5VRR5P2dZj6kaGsF2C2rdkhLfSWl4wgLKKsT3S3aGRKLAi8v-OxmaPF31ny_6Ry8q-j-25kfQfcOvJGo4-L6qvy35azh8-7vr_tvR47oPT1X-dox_V-2nNwr_b1T_lhZ8rdFrvwsZscxvaPBr0M7aGY9yS3SHwhgKfY9y5S43H1j4OnTkFkMChho-Wv_Kw4QzzaS-yqDb4lee71KYJWQbeuHiRdX44-VNc4cyx3qONKEon9C7x_Fyn8Z0mPXrsjRj49GIjnBfE52gQ4GR15TO_oppgO64_dr9WF40EKDwOzJ30zV0z1yaf1JmHj-n6X53mAyPD5O3h4PjLsv_e-d_AA"><img src="../examples/townhouse.svg" width="270" alt="Three-storey townhouse, ground floor" /></a><br/>
<b><a href="../examples/townhouse.arch">townhouse</a></b><br/>
<sub>Three storeys in one file (ground floor<br/>shown) — <code>level</code> blocks, one stair<br/>shaft, one drawing per page.</sub>
</td>
</tr>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=zVjbbhu9Eb7XUwysC9uopKxkO7Fd5MKJ3diokxSx0hQoiiy1nNXyN0VuSa5kJQjQh-gz9MH6JMUMuTrZORS9qS-M1S7n45xPXbiAws5qUQQIC9v3wTpcQmUbj_Dvf_wTrEGQTiyUmUKNDuKBHpTOziDXOEedw0Tb4t4POt1OF-4wBGWmHoSRECqEWgvTn2o7EZoIQu5BqznC-4_ju5vLKz7DOJFE1LVeQrCAc3RLvt-WnS4dm53zz0mjtCR-lAflfYMSrOEvvkIMIEL8UQiNA7gSRRXx9z1MrFwSmTBgnVRGuGWnyxzypx5zoKQH4RAao_7eIHy6GV_fvAMRQVgp3jLXuQ9CuRwmqO0C8EH54ImViQ0VlNpa5ztdYocOezFDKGy8NqDvJQWJAL4SDuleYm1BbyQWWjj0SSpRhnPIJfrCqQlCv_-btybvdMFhbV3woAI0RqKDfI4uqELoQWGNwSIoa3ye5AoRf8n8lMr5ELkEgyg9GEtWNaHTBUlvbQmKBFoYModWJkChUZho5_H1FVxf3by5Ht_B5YeLT_DuPenpTQ8u3l3C-PpiDDd3fOpP72_ejQdwEfVM2ofKOvXFmiA0FE3oJYV2upBXqKZVaHU6s3NkxibLQH4AqEKFbuWRZIwcH8Ss1uifrR144OfTnK5qNd_pQqk0kg4WwsMES-uQvnqEQovGo48GRDmAT1WymRShmUHJ2lH-kQU6Xej3PWosAkS-fc6azoUrKo4rurPfnytcgHiwJh_ATbSCUyGgAWUgVA4RgkLne2CEc5ZEO48uzzrb961eYPQiy1iwGB1R2n0f7dgPts8PPSZtagrYvHXbfyUe4SjLMnIeO0fnlER2n9K65IwxAwhtDUa_EZB7pXX-LK9QyJw8XMBCGWkXMLGNkT5Skq_WCgtSti1hqsUXZaaDlnc_QI1zQR6Zw8Xr1x_ffry9GF_dRRvxrT6Z3Qm2cqiEgVmjg6r1Upkp-UlSy6b3evJSEXXDHkEHpo44iyf2fSs6fTWWU8QIHlgTA3hrfUjyULxW6JDtg3S0IjfjSBX37DBwlmXPRsMsA4mlaHTwv-fXYWGjGqRN1CJ6GH8RFFTJaQthiIeAWsPSNiAmtgmDDkfH3ngnCe_B1w5QKgoeZrMOwNQpCSdZB2DDJaD96-54Att101daHjmswsoHQIUOQC3IYy6OQAsjfSFq7AAY60IFTd0BkGrmQTTBgtC60wHQGOATvITTbM1DF2wT0MFCyVDBwUJoDQWagE4rg_4wkV3CS3jxBJnEOlTpzBhewmhLOnwI6JR1wLChUsW9Qe_T-euL21siaWm6ybeEclARwTOWjIzgGhOzQ9loHS8lx47FqAxROAqcIey92fClaA-I9yv50ldkxhVbK45gDF_hIOtlh3DwKf2_PKQ3l4dQaOsRvm0BEX-fF1ALFxTFyAYUOdtXOCDpGIkfLg93AO5VKCo0v4Bx9DyLDMWHbx3GcdbOWkYoQCLzXn1BVugDG0uLCWrYuxZa7wFnTTq-Ra_VnGMmwAHRrUBOTrPsgW5sQW75YIKJVFtASaA1UmR3A-x4DfbHeDihJdIoGBczJV9ycSMjR5tRDhieZVly1CGJ5zlAlQl2LVdLLj8nyayBZCwRYHi6QjjbBtiQaA3RyrSFcXL0PYwtObpwAYGMk3KvpROc64STaM4pnYEty-jWHP2UuJqayvfoOMt6oIynYA-V8glyVUEojQxgXGF76SrFo48JIqY1DyYV4TYr-lVKHESHjHRKvlxsqGyl9JNsrXNSHtUWZp2qC_P5CGVDayuY4dFaa8NRlkUdlY0zKjQOwdtSUHlt3dEUFcWnraHUja9IFci1MLl4lmUPpycrf7qzpdjbgWwjzCtzD2IqlKHCQRZZx54tS8Iljuj21oA7vAU7x58gjI5-hFDYhjLqzzDOfoRROiWnP2ODA3YHostuwkLse1igD21a7VFnYN09qXmCYYHU4oTVKMCKO9DCx5bPWOp5ucc7HOwwR_H_uU3WvyZt8qYvCMdZ9vAk30ejkwxmMy7FHoYjCA6F9HDAvQs6GJ3S98NzGB6BUx6dp1aGKzSMslOipXiqMJbd1G0yeiwzVBL4gbLWMMt6lFdS0jqjnEUcSOViQeXU28Y1uq22hrufdStzvu6NlVkPTXB9dXF59WGjmVt3jYzNfMbuTvm2CbBGL-FAPILk-WhhGy1hgnD1-fbqz1e3n9_e_IXtEy8cwd4f1mzubXaV_7e1cSJC9WOArHd8lq0A4vMOBsr_uba2Dv1EeaUrV5UxHkvFrFCuaDQ3zltgJFRCivyuwbg_TWCvRKgSElFsQ6Ac_kKlfoWSKYYtTvy9CzX6tVLdoo120FKMvrNrl-HC2dTck58_MXMXwjmF6zGP8onwG1HT2WiK9307aIIoCjLc1Im6gpgCOKJa83h6WVQo457DNoFr4FwJnlM3S2fkZAAHr-JM2Q7gm2bjmXNmJWqNMgbievBGCSIhzoTEflPDROjCmmUUf3v2PtxpKNiCv9iR0NnH5KNt8mNKUN8jH-2Si9g2p_ii24er2093yMn5HpX2lv8n24OTJ3qBluPvNwJtr0QXsqMlcqoRlZpWnA1rp-aiWJ6n2badd5N_cCvig-LRIE55EGxC5uCiSVIYGoYqS8sbHoTTuJxIeC-F7VTB7mlrNDQTP5YqKXLdmh6PVlI9b7skVshOoZzQ5shAjORVk9N3nJSfbHUI5WG00c1f2maice-7wKMWeGJDsLPvoGY7qHfKTB-jLopVFSeZB5HPtoIPNyv4i2TLDZaEV7wzialvk6ktgRniOSXVk10IX9kFuu9g0OS3CUEF-yxx8V-Wd2kXq7Z9vJFatLX3nr_GqGBvowoTExqVcRCUABofnJAx61E_FPdzlDUSKr1eOSwvD7xYevCWVm353CrJiyJqdQwcSOEpnTksgiC7wO_imlIqMbVGaH-YYNOm8P2ru_GHj6_Hd1t5jLyeVhZphbEQ-h5E4ayPSz0dd8YLFSrmir6LiW4TZiW0Bd_UtUPv49Y2riZQTrEHEyxoEddeQBqncIqrOCeU5m3STdpevHs_TrCFpchKc0_S8z6vcMV5XHeYZjYho8csTzmhXZnxqa3tqAidjdUB1YBGY9zq7S5gowbjDpYt4ZtJcKKg_XeUn4I57pOop0rAGsU8bobajVDbHwdSFkjlxdQhxuXZo0s1r5nbjW_CZHv7v_4tXys_FuYApdDagzI9WFSqqKKUxJMAgwFKNY0DxQw9V7uYnAiPvH3KjenyR_6-6eYkmu-1OY_GgM2OMy7nlF_t43POd6tNbVp2WtN6DDeDct0PuDRMjq9v7qAWU2zniJy6tDytcjlYuLIO2hal5MiqhJlCHDC5MQsqaExNa-3sb7TIfbyBizWPwujzZAl7F66oboWZpvciIOyNstHzfvaiP3q-x9jfOv8B"><img src="../examples/two-storey.svg" width="270" alt="Two-storey house" /></a><br/>
<b><a href="../examples/two-storey.arch">two-storey</a></b><br/>
<sub>A void over the ground-floor gallery,<br/>and eaves on the storey above.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=rVrvctu4Ef-up9ixpxO7lXS0_CeJr7mOL3F7mWbsjuNOpp9MkFyJqEhABUDLaudm-hB9hj5Yn6TdXYCknPR67dWfZBFcYP_99rcLHcIVvJwv4AlO5xm00OrS2VltWwRrwBqEBh-xgX_89W8QaoR3t7d3s9--v3n3cXZ182729sP11d3VzdtrwCfVbhqcTw4nh3AFQZsd1LbzCNrzm0Wnm0qbFWxrdAj4iG4HrW4a3WJwvEy5VYcV2Ed0U_AWdEgvO72qw-QQNo0yECz42m75QagdIjTKrDq1Qlha19IbKoByCKqwXYCfL3X4OTgVanT0zICv1QYv-agAlbUOCuUMAPzjr38Hu0ED2fwCABQ0qJYir1Zm5ckotO2vr95eg13y561qGtDGB1QVfacN6DCSrJe2qVjyVlehhpOLLIOwtST7EeNpeY02wZJI7cBuDR9Em5WI0i2UDSoHAEfqePbNUXEMwEesdIvGa2tg0zUNkhgQObzL-5ub6zs55FKV6FnrT_UOlCjNh1SmAmMDKKi1WZEPDP4K7kk7DOCsbckTJ_Pzc2hJDZzDVVpKJpocgt9qsyL_agNL2zXiuE9vvx6ekDN0AL9F3Mhja5odnW29VTs-d40SNSSfjjc5FBfEd4wNtCuQfxuJypwU-EhbHB3n4DB0zngwHelrXYwzY80sHnetTUXRNTmE_NPDx0_vb37zcPvtx_u737-9v36XQ6kMWQIf0YDabJodGVMH3ovMtFFu3ceB-D5AqVqEpbPtnMT6RlcxZnPwaCpPa4LdKlf1r73wsFQO0FRwRN95EtHgMnzFL0JpzSOaoC3ZIOfD59B59FNwFGmqsWY1lkYhE5x6ROdVA5V2WNLbx1PY1rqsgdMuJWOjzJqcZrtQz1B52s8ZdCmoG_1IdmbPjzOnUOWaE1RW2WWARlUVOkn8PCVPTju9u7si885ubz78YQ430XctKt85rFgNsswlW5DyCz1QYpNdevUmh2Jl2m-jDDYkuXJqa1LUslRsKGjeM2JsnQ4BjWhcYKkIhsbhzq-T-nXHL2hTaR-0WXXa16poxJd72UAe36gNIRNty6ex2oRkMBLJ0e8nhz1CCdSxpSiIVxY9fWcispGxxG6cacpVzhaChAyXYaYNOCzR-2lMT3YIh2KAk_lreCJjU1KKRLJcZypxz-QQzqBdwLIhnfNGm5ADPm2wDJ6OLdJEn1I1DR8_sLJb2_0Lswqy2lJzGEXbktF0y1mxtZQLQdNTz0IU5IJ2OZv5coRyU0BFMagaMReDYAS46eSQ8S9BRI-ruzGs9ijyKsugbQUsFaxU0-BOQJQh6lUPUdGybCn-lkKD_s17NCXA2FgX_ByuDFhXaaPcjhfkKVA9FBi2iCZBKtUhcr2Hne1g62zAryGP8giDvSiLppIQ0VRJIyRrQ1n2Wf0Qd8UdWzQBXGe8KEnu7gMp6ktQPgiIgbN01oQ-PGUnWjg5TEuNdaEGX2METy-HMl1boBtX6hCrDZesKVTo9CNWUzDIub_bYEVQd6_WCBfiELuErXXrYDfJi1oOc7I47xckqPcMdQma2DG7aISl09UKh7q0p2KsmSVBkQ01hShDjqK4LXHIpgJNWQ-5IEgHW20qu6X9zrIMKsSNJNZFll3GgsQOWQsA0DdiVDqNJHYYF0V2UgoPPdh-aW0fxwXZjR7QluOaz_tINE8O4eiCHy_5MFOqTb-7uv_u4f729uHm6u7u9lN-PJ8w_zm4J3L1HZXJA_jLBKAzOniSAnAI-crpCs6zXDQ7Ic2kCPbZ2peCE2IitS7XTLco159C55BoVokV5Mum83XOYtVKUTIKJVRU0qwhgFTNcsYiDHoPR_P5_Dw7htJKLgWcRmSgrfhkAi3eqA3L_Vdl5Zry_ub-tk-H-QQgqjGBGLTdZsIvzGazWYzgX_QkZ6MJJcnif7TakLLCAcsAyoMPritZsdn-Hwt8ucgy4r8ZIVKqbLYLMXn813DxilcsyEPaeKY_FGNyCgJyg1A21mPFEm0XGm1QKKyPldVDq4OL9ojIx0bUwlVT0cpVgKOn6e5YgIH3EBcIAyGmXQYo0QSHvA2DTEolygxjobVc-sAul7MIMMpAbg0TURXglxvrv2G2Q8YWHlO9EY3wKaDT1sHgWLLRX-Aom2bHcPQyy0YfFq8y-pw-sB3ge3HWmEESRSG614fhHG5US8mRSjRnS1-ktYe6o5LAJip2lGwslGq1MmUs0mThpXY-JDscnZ_y8cZ6bR_oFEMCDIqdiGLxnfhBNBnrEPHnkpKkR1kV6eYcrinBhIiEGneARsygKfh000Q-NSM7sFCpyUoqthLc5eTWFC-mRGewEo8_YwB-owjn9nQjXgk_pF42XWTspQV7LBP1nst4wB-SMXo1fh5bidOS1PPPk-y__mN5twYFYisiTWK-KfgGccMNAHEWa9f87aiIUHUnkpwI7FqHskYjCeTVzl9GpqTSI-4SGLMj-LmuwcRnxjS47yZGhHMCsTmq3riHVmkuRJIlAOD1nxEooJ7IVNCoAhs4-CAyv4KPpMwBv3FynmVTqpPH8IXT7-1CgczvpJDlXU5ePtvlU8y6A5A_FluoUI_cRWn2f3LX_V6lTEyC833UJu61eAOR5mVceXWoKcSJ6knVcSXV3DXiRgjJJbzu2cafOuUCulmlfbnH0Xq2IOnZ78OcgHwmZ6zeVA8xmQMcLV72IS19Om00QLCoIQXaC9M3n2PcHHJ-mEt1HHUcFMWUwC0qwyqSSnGqIsXYkAXoGx1YrlEt-mHa0HcRaRAh9su1yZO5YyP4C2NdqxqgQnU56uZYqlD-vjGJPGCgcNwZxnFBTAzpugLT_TVYLhh7rR71Pn609CL72ZjEp1ZOBelPm30XkO3YUNaA4DQx9nOyPvuBgjpZHEatdT-o-RymeXrAncgLPx618JRl1IcnZzGbJtPzhCJSdZYqdHuvRCVvCQwUWGsJr5ZM1M9xnulIO8ZJkKhJXyimZ9l4LiSK2i6M0lRI609NVEL7yH6rN-Yh9hEU-S-zBFijyB-HPnOaxIy8NutnsgqseBQV4Oh0EBa1Wuyn0Z6sggnTIGr7sOLuO6LoyVk2FvXsWHtv-gch_Pzm2emzVH52iL03URAVkimyKcVeevPi2Z6DV8SAl1CqoBrLg8tYQbhUjyjwD3kuptJy6TH0edwTnJhEzG5feHh7fXN_dx3zSczpccXdYtZPaJktS6p3ZspNBh2NqJIUpjTIYmcG-0iSqV_ZOOpVS0uo03c_vXbcIRgrBAw3oQbrhqnieOpS8SBqq8vEkmkPII0qDxsaNTEwsANeeOqSp0RTWTLX4YaA7wWUnQtKm-kA7VubOkyq31T-YyuiCHgosY7OzjNW7pRbzmk6FAtvlA_H09TzUhwLEYjg57VZNQiF3TZDHye9qILzuKbRLXNuRjOmdiyaZ3zDtIcSosCVNjRX6Lti1dDWPJ5k08aBm-mbSh_EokfJq6dTlv7MhxzZx0RFz-RUra26BnvNJIdihK95bkok2Zc10joIaiXFlDBq2TmjmfdEsvHAhknt3ihzh1CTcOXdhX1cZNmTNEcgNGhPsARA_Psxgk_Ii1-WFR3y42UtKBKEiNEh_63g0naGWr7_JPi0PyTBEQs--0z7EXanScFPp1i_k6a8T02p5N7KsIkxYhhZ9auoueZbF-EGw1AojnVj2inTjzz3O3pvW5SJoKMYpAJZ7IiDVJLdn96m1I4pMgxumXLz2AWrFU6lFx7a1rM0FVruhz8PxktutSirDWLlAZvCboVi7cdWbbc0uSLTM3UwZU20xW5mTNUAgIcY4qnXWfb0Osv2JGzLPZezmHlhQ7BtcvX52NMvs2wgHIXy2gxsF59PUIrdZ6MQZhBLG5HCJiypqQkUePVBBWRrEZImliuNZu4sP814PGk8HPD0JEIIY_8BB0Va-DqjmWTw0c_ay5lf-DjKN7zR9dXHe_aSVIdoi5BmHNNE3D-_L-gdLY7oeW5Qa-SZv-hZYdkoGvrnZEiudKrZqt3Q-c7Ukx4Vosu-HvhdW9gmAqeMX0CHqeQAlkExbKeN98ND_EOV_eLsPJsuTrLUMJ2dS9L2ZupjaJS9TWrV-r7zf87eD2hWod5qj6OhpGC0ZAbrFa-VZOLF6EMhQ49rGoOPr5AwDNOEoWs_Gvl9Ki4mbx1f0gQnA85NnsmeCe_EOfzekGlpDtNfQ_VekHLvcEvNDFawiLN1kTE_g5ZFMt_GinWYWb5-VHG2QAU29iN0Jzzj1i-W453tgiQF3U3090E0D7EGn3lSOKbQNJrETdmX4kzS7YlVit3vt1jFxveZfz_D_UgbI3s9I-J42gcJMcEnLnO9XFPWLPnL0vrOk5t6Fnben_LkVZY9UTnqe_S4-iCd8uTV_jEFZEa3bC881CqU9TSi2jCP5mAYz9YuooNHF2C8rUxd0xXa-5uP799d92AzpB8cfOAdD4aUXpJrIrOCwj71eCZsEyms0TGS0QQSg9Oll7swx2QrSIMvPW4aBMttkuuM3Bqk1iCNgQfbigWip84uzvci4EKQGXrbptPDFwyaWC93hspUPIk98rh3w6IK-4hfM2mM3Bcs34MmNq4raO0j-uP9Y-rqzfohSoWeVvwYqvJ6cQ774PTlIBvvsPivdjihLXiH0_N_z1n6HxT8pJaT5X3Hc7qaTrZ3jUwXbB5UF2x-KaMS-WUH1Sffputeet6qoEv4zbdf3YNHwSMJHNuFGcXw3o9L5nCdLt1u795d38FGl2sf-X6FfZPEBIQG92wXGTX19-kfrn99nzDLLpkXzb6J93CJbkln5vcan1gj-5v3RK2okDpq4OlydTRggFa5lTbCo-S6jS8mlXOaUw7ygE8hlxnOtrZNnPWnFGbZJ6-I0_rhWj0RKm6X-p99yPiYL-7ooMUuWbi23AcMPzCh4e40o5-YLPqBb4yfC-ZOtJRl9s3I7JvxVcDAmvYXD0vS-v3FQwTS0WRi838YTeZyhZJYGgXai_GVzXDd4WTGzLmek-lyKBsVf8NEPBSrxNEq7VVb6FUnVI0K4OinU1tUTpouZ-1S9rmM3Vp0RC33pgp8V3SuUBItRWdWqrFb-oVShSJi1ag_M4PXoY4D5yXjJA0CSSgZLujQIF8GAmyc_SOWYe-ekB8w5D8UOzi4cmX9QZlV_J6UOFhki4tZ9mp2ckHffj_5fvJP"><img src="../examples/tiny-house.svg" width="270" alt="Tiny House" /></a><br/>
<b><a href="../examples/tiny-house.arch">tiny-house</a></b><br/>
<sub>Barn and bifold doors on a 7.2 x 3 m<br/>shell, now with eaves — <code>roof overhang</code>.</sub>
</td>
</tr>
</table>

**Also in [`examples/`](../examples)** — the whole corpus, by what it is there to show:

- **Showpiece** — [`hillside-villa`](../examples/hillside-villa.arch) (the whole language on one sheet).
- **Start here** — [`one-room`](../examples/one-room.arch) (the smallest plan that draws anything),
  [`studio`](../examples/studio.arch) (the lint-clean flagship),
  [`attached`](../examples/attached.arch) (nothing positioned by hand).
- **Homes** — [`laneway-house`](../examples/laneway-house.arch),
  [`tiny-house`](../examples/tiny-house.arch), [`garden-loft`](../examples/garden-loft.arch),
  [`two-bed`](../examples/two-bed.arch), [`bungalow`](../examples/bungalow.arch),
  [`furnished-flat`](../examples/furnished-flat.arch) (the furniture flagship),
  [`courtyard-house`](../examples/courtyard-house.arch),
  [`townhouse`](../examples/townhouse.arch) (three storeys),
  [`terrace-row`](../examples/terrace-row.arch) (one component, placed four times),
  [`two-storey`](../examples/two-storey.arch), [`accessible`](../examples/accessible.arch)
  (`accTitle`/`accDescr`).
- **Public buildings** — [`library`](../examples/library.arch),
  [`transit-hall`](../examples/transit-hall.arch), [`clinic`](../examples/clinic.arch),
  [`museum`](../examples/museum.arch) (A1 at 1:200),
  [`hexagon-pavilion`](../examples/hexagon-pavilion.arch).
- **Geometry & experiments** — [`gallery-l`](../examples/gallery-l.arch) (polygon rooms),
  [`aquarium`](../examples/aquarium.arch) (arcs and circles).
- **Scripting & composition** — [`parametric`](../examples/parametric.arch) (a `for` loop that
  generates units), [`relational`](../examples/relational.arch) (`right-of` / `below`),
  [`imports`](../examples/imports.arch), [`museum-wing`](../examples/museum-wing.arch) +
  [`museum-wings`](../examples/museum-wings.arch) (one wing, imported and placed twice).
- **Style** — [`themed`](../examples/themed.arch) (a custom theme + brick hatch),
  [`materials`](../examples/materials.arch) (per-element `style` overrides and wall materials).

The [docs gallery](https://archlang.uk/examples) renders all of them **live and
editable** in the browser.

## 🎬 Showcase

The examples above teach the language. The **[Showcase](https://archlang.uk/showcase)** is what
happens when you point it at real buildings and original plans — the West Wing (whose Oval
Office is a true `arc`, not a faceted polygon), Palladio's Villa La Rotonda (one quarter, `place`d
four times), a railroad apartment, a house in one tweet — and, under a "fan studies" heading, a few
famous fictional ones. Every one is a few hundred lines of source or fewer, and you can open it in
the playground and recompile.

They are worth a look for what the compiler *says* about them as much as for the drawings:
`archlang lint` reports a real `W_NO_ENTRANCE` on de_dust2 — a quarter century of continuous occupancy,
achieved entirely by spawning — and, under core 1.55.0, it reviews a $2,950-a-month railroad
apartment in 24 warnings across 17 codes.

<table>
<tr>
<td width="33%" align="center" valign="top">
<img src="https://raw.githubusercontent.com/ChanMeng666/archlang-showcase/main/plans/west-wing/plan.png" width="270" alt="The West Wing, first floor" />
</td>
<td width="33%" align="center" valign="top">
<img src="https://raw.githubusercontent.com/ChanMeng666/archlang-showcase/main/plans/villa-rotonda/plan.png" width="270" alt="Villa La Rotonda, piano nobile" />
</td>
<td width="33%" align="center" valign="top">
<img src="https://raw.githubusercontent.com/ChanMeng666/archlang-showcase/main/plans/railroad-apartment/plan.png" width="270" alt="Railroad apartment, Unit 3R" />
</td>
</tr>
</table>

**[archlang.uk/showcase](https://archlang.uk/showcase)** for the curated set ·
**[ChanMeng666/archlang-showcase](https://github.com/ChanMeng666/archlang-showcase)** for every
plan's source and the story behind it.

## 🏗️ How it works

ArchLang is a compiler pipeline. Source text becomes a backend-neutral **Scene IR**, and every
backend is a pure serializer of that scene — which is why adding a format never touches the language.

```mermaid
flowchart TD
    SRC["<b>.arch</b> source"] --> LEX["<b>lexer</b><br/><i>hand-written → tokens with byte spans</i>"]
    LEX --> PAR["<b>parser</b><br/><i>recursive descent → AST · recovers, never throws</i>"]
    PAR --> IR["<b>resolve()</b><br/><i>expand scripting · grid-snap<br/>relational placement · host openings</i>"]

    IR -->|"render"| SCN["<b>toScene()</b><br/><i>wall union · hatches · page</i>"]
    IR -->|"read back"| DESC["<b>describe() · lint() · validateIntent()</b><br/><i>the SAME resolved plan, as FACTS —<br/>no rendering required</i>"]

    SCN --> SVG["<b>SVG</b><br/><sub>zero-dep</sub>"]
    SCN --> DXF["<b>DXF</b><br/><sub>zero-dep</sub>"]
    SCN --> TXT["<b>TXT</b><br/><sub>zero-dep</sub>"]
    SCN --> PDF["<b>PDF</b><br/><sub>optional</sub>"]
    SCN --> PNG["<b>PNG</b><br/><sub>optional</sub>"]

    DESC --> FACTS(["rooms · areas · adjacency<br/>access graph · intent score"])

    style SRC fill:#ede7f6,stroke:#6b3ae0,color:#1a1a1a
    style IR fill:#eceef2,stroke:#464d59,color:#1a1a1a
    style SCN fill:#eceef2,stroke:#464d59,color:#1a1a1a
    style DESC fill:#e8f5e9,stroke:#2e7d32,color:#1a1a1a
    style FACTS fill:#e8f5e9,stroke:#2e7d32,color:#1a1a1a
    style SVG fill:#fbfbfc,stroke:#464d59,color:#1a1a1a
    style DXF fill:#fbfbfc,stroke:#464d59,color:#1a1a1a
    style TXT fill:#fbfbfc,stroke:#464d59,color:#1a1a1a
    style PDF fill:#fbfbfc,stroke:#8a8f98,color:#1a1a1a
    style PNG fill:#fbfbfc,stroke:#8a8f98,color:#1a1a1a
```

The dotted branch is the point: **`describe`, `lint` and the intent check read the same resolved
plan the renderer does** — so what an agent verifies is exactly what gets drawn, and it costs no
pixels to check.

`compile()` is **pure, synchronous and deterministic** — no I/O, no `Date.now()`, no `Math.random()`.
The only place Node APIs are allowed is the CLI; everything else gets its environment through a
`World` seam. See [AGENTS.md](../AGENTS.md) and the [ADRs](../docs/adr).

## 📦 Ecosystem

| Package / surface | What it is |
|---|---|
| **[`@chanmeng666/archlang`](https://www.npmjs.com/package/@chanmeng666/archlang)** | The core: compiler, CLI, analysis. Zero runtime deps, isomorphic. |
| **[`@chanmeng666/archlang-mcp`](../packages/mcp)** | Optional stdio MCP server (the SDK is quarantined here). |
| **[VS Code extension](https://marketplace.visualstudio.com/items?itemName=ChanMeng.archlang)** | Syntax + live diagnostics, hover, completion, rename. |
| **[Playground](https://playground.archlang.uk)** | Client-side editor: preview, describe, lint, **intent scoring**, apply-fix, embed. |
| **[Docs site](https://archlang.uk)** | Guide, reference, [CLI reference](https://archlang.uk/cli), ADRs, live examples. |
| **[🤗 Dataset](https://huggingface.co/datasets/ChanMeng666/archlang-repair-trajectories)** | Synthetic, self-verifying **repair trajectories** + authoring pairs. CC0. |
| **[GitHub Action](../.github/actions/arch-render)** | Render ` ```arch ` fences in any repo's Markdown. |

### Embed a plan anywhere

A **live, editable** plan in any blog, wiki or docs page — one `<iframe>`, no build step, nothing
sent to a server (the source rides in the compressed `#z=` hash, so the page is self-contained):

```html
<iframe src="https://playground.archlang.uk/embed.html#z=…" width="720" height="480"></iframe>
```

The playground's **Embed** button generates the snippet. Optional params: `editable=1` (show a
compact editor that re-renders as you type) and `theme=blueprint|dark|mono|presentation|rendered`.

> **Not on GitHub, though.** GitHub's markdown sanitizer strips `<iframe>` — it renders as escaped
> text, the same way `<script>` does — so a README (here or anywhere on github.com) *cannot* host a
> live embed, no matter how it's written. The honest substitutes GitHub does allow are what this
> README uses: a **static SVG the compiler really produced**, linked to a **playground permalink
> that opens the same plan live**. On the [docs site](https://archlang.uk/examples),
> where the sanitizer doesn't apply, every plan *is* live and editable in place.

## 📚 Documentation

- **[📖 Docs site](https://archlang.uk)** — guide, reference, error catalog, ADRs, and a **live, editable** examples gallery. Every ` ```arch ` fence on a docs page is itself an editable plan.
- **[⌨ CLI reference](https://archlang.uk/cli)** — every command, flag and exit code (generated from the manifest, so it can't fall behind).
- **[spec.llm.md](../spec.llm.md)** — the **whole language in one page** for AI agents; also `archlang spec`.
- **[SKILL.md](../skills/archlang/SKILL.md)** — the agent Skill: the `spec → compile → fix → describe → validate` loop.
- **[Language Reference](../docs/language-reference.md)** · **[Error catalog](../docs/error-codes.md)** · **[The intent contract](../docs/intent.md)** · **[ADRs](../docs/adr)**
- **[AGENTS.md](../AGENTS.md)** — orientation for AI agents working *in* this repo.
- **[Release notes](https://github.com/ChanMeng666/archlang/blob/main/CHANGELOG.md)** — every version, including what changes for code that embeds or parses the output. Installed, they are at `node_modules/@chanmeng666/archlang/CHANGELOG.md`; each tag's section is also its [GitHub Release](https://github.com/ChanMeng666/archlang/releases).
- **Research** — engineering write-up: *Reproducible Is Not Correct: Reflexive Gates and the Self-Descriptions We Ship to Language Models* — preprint on Zenodo (not peer-reviewed), DOI [10.5281/zenodo.22958002](https://doi.org/10.5281/zenodo.22958002).

## 🤝 Contributing

Contributions are welcome! Please read the [Contributing Guide](../CONTRIBUTING.md) and our
[Code of Conduct](../CODE_OF_CONDUCT.md). Use the issue and pull-request templates when you open one.

## ❤️ Support & Sponsor

- Questions? Open a [Discussion](https://github.com/chanmeng666/archlang/discussions) or see [SUPPORT.md](../SUPPORT.md).
- Found a security issue? Follow [SECURITY.md](../SECURITY.md).
- If this project helps you, consider [sponsoring](https://github.com/sponsors/ChanMeng666) ☕.

## 📄 License

Released under the [MIT](../LICENSE) license.

---

<!-- CHAN MENG PERSONAL BRAND -->
<div align="center">
  <a href="https://github.com/ChanMeng666" target="_blank">
    <img src="../.github/brand/chan-meng-logo.svg" alt="Chan Meng" width="160" />
  </a>

  <p><strong>Chan Meng</strong><br/>Need a custom app like this one? I build them — let's talk.</p>

</div>
<!-- /CHAN MENG PERSONAL BRAND -->
