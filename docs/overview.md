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
  furniture id=c_land counter against wall w_west offset 1500 size 400x600 in r_live

  title { project "Laneway House" drawn_by "ArchLang" date "2026-08-16" }
}
```

<div align="center">

<a href="https://playground.archlang.uk/#z=rVddbhtHEn6fU3wgHywhFNOiRFnatQ14dw0sEMO7SBwE-6TpmS5yOmp2D7p7RHINA3naAwQ5wx4gR8hRfJKgumf4IyvyPiyfhj1VX3312zVjvIazdFaR8s6tYKSltdyidjHKJeHTT7_g8gar335FbGSEJ6kCZGAltN4tvVxNi3ExxjsXG22XaMgTdEDrgo7aWVKotmikVVO8uSe_hWvJsiQLacsC0UHCdxZKhyhtTZDG2SVkMYaVK1JYS2NwUjqLF_z4CjLiRevCq_J0AkqwC72JnSd4Cs7cU4BcSm1DZGh2zXnIhFOMcVJqixd8_ArS1o3z-PTTf8sJykEpGeSz0wmkVYgNoZKx-XqIVCu1ZxeM1Aqui6i2xRhliF635RRl0JHwASF6ogjrfGzwsUzuhIQW1w4LWUvV_2-NtIidtxzcP6Uj5ZwvxizVy3B6JulpaWQIB2-W0iuy0yKhjN72afy76wKN8KEAOqtjwGpVAEuvFeYCB78xWuljSliA9IRzIRAbXd9NEDg75cJ0oSl3UTbSKiYKyVGaiwK9j11bAEqvAmTHeTWmAB4NRlEgh1mrl-tbdg0AbSJ57TyydUshYCYEPuBETMQpTp7PRXr4eKRNMsSntQe9_HA1F59h5BA-zSDr_THGmr7EI5N4XLvhJ-xTcaB9nrUvZ70X6eExDC7S_wFjduDIrIcpkDtFq5f-1uh74i7LhIP-N4EVN2wTRlZkMHqr77mRv8Y3OtYN2RG6QAEmH9_lQ04_NwWUW9uEODixlC0E1lrFBhcXTK7gWtxzSL4k07MDq3-RsRmxYDLGMg_VSKFnLA7UcuP2HPs2LpD95k5jZXW78M5GcGX3NSkjZhy5zPNGCPCcI1iSHiFKHxHWaZ7Z6JADd4TY11UwWrFYQu7PGPv5Dvv8WogkRjC0iEcgyaeeVioTGTG_2qle72ix5jGhilTBHV5mzZKn1lqaO1Jpnnz6z8-ZTer0Mtv3etnEEoG4y9N0kpZMTiH_Dc7oPJUTdEXGrdOLH-Wq-vOAwlxKrF1nFKReQcdEWwisVnmqcl2UP9z-8x9__ebN-9tvv39XTo_d7qvZ1XcUj72_OXL-gHaaK9oqt84KfU9yrC_3sZ4J8UBunxNOySAnnpCbX893eFefyfUzSUacz3d2WawAFp23Og3ShddqSf0YPrp9euZusQgUccHJ1nZfYHuIEN39gPAUBPvyBxB9r94Gbe-egkid8DhE7TobyX-RBefgCGKM9w3Bd2kjkBbfv_vbm2_fvv7XBMrLtUVFC-cpV6GmfOHJyK1nFUdaRy7cXJULyXWVQKOsDPHNg3sddGW2LBtdCy9jQ55BLJrckzqmTSevAnkhYTyeEBMYfZdppj0jbzlkAqVVZwLLx5ConfNKWxlpehQXduzA4WHfqFyMbnWW2lXbITB52F0Lsbm4TAW1x9HqZbxVOq1O2bc9Zk0celJZ__xCiM3NfvK9Z-nRcclwpL7AKt34PbfZvOd2I8RmxnU0gH_nFvIYux9VQwmkATRNndnTmw8Y-8l8jOBdRQO7hNazi67N1Ph3RG8IHY_QzdUBvR-kVwz3wP3Grcn3BnjEHBjITHcGdl7fPMjHusYDN2VspjmAQ60_H8J2KcTm-QOASgZt8TmJPgeZxwGJKyE2l2nTyh1TN1L7vK09VriIzk1SzTe5QNJ7LoVnAXKjw4R3wFXiCt4NeeVO4EErCmkD5RWXA5ytDMjPQo8Hw2sFt2FruoBGmkVebXsrN3nSK2pjk_fIhK-IWm7AVMSWKF8xIa_EtltV5AN7Z5e8-evYQMcpTl6jNLS7T2rp_Zb1VhNUXeQ1JyR0vVunt0vvOqueBShayM7EtGPnfZ4drjpt4pm2aPlTh4dNgHW4s64K09Pj4caxfqRfeJ7kEszn03qLs-GZX57hci5whvlQCVz8fB0sZJ06uW_p_4-1r5K1r_BlY7mE0s3xLCBQ7WxaB3gcTvhDyfk7RqworonSkB0-g9IdcWJkiCmn1kErrNw9hdPpw4lV8w6ldnfDU5fTXBz0yvFlVwBRR8OfEK13P1IdP_vESVfFbbXF6LWvm7fSLkdQMhJGMzG7OhPXZ-dXI3wsPha_Aw">
<img src="../examples/laneway-house.svg" alt="The floor plan the program above compiles to — click to open it in the live playground" width="620" />
</a>

**↑ `archlang compile laneway-house.arch` — that program, rendered.** The walls join and hatch
themselves, the hinged doors draw their own swing arcs, the sliding and pocket leaves draw panels
instead (a pocket door has no arc, because it has no swing), and `dims auto all` measures the
building it was given.

**▶ [Click the drawing](https://playground.archlang.uk/#z=rVddbhtHEn6fU3wgHywhFNOiRFnatQ14dw0sEMO7SBwE-6TpmS5yOmp2D7p7RHINA3naAwQ5wx4gR8hRfJKgumf4IyvyPiyfhj1VX3312zVjvIazdFaR8s6tYKSltdyidjHKJeHTT7_g8gar335FbGSEJ6kCZGAltN4tvVxNi3ExxjsXG22XaMgTdEDrgo7aWVKotmikVVO8uSe_hWvJsiQLacsC0UHCdxZKhyhtTZDG2SVkMYaVK1JYS2NwUjqLF_z4CjLiRevCq_J0AkqwC72JnSd4Cs7cU4BcSm1DZGh2zXnIhFOMcVJqixd8_ArS1o3z-PTTf8sJykEpGeSz0wmkVYgNoZKx-XqIVCu1ZxeM1Aqui6i2xRhliF635RRl0JHwASF6ogjrfGzwsUzuhIQW1w4LWUvV_2-NtIidtxzcP6Uj5ZwvxizVy3B6JulpaWQIB2-W0iuy0yKhjN72afy76wKN8KEAOqtjwGpVAEuvFeYCB78xWuljSliA9IRzIRAbXd9NEDg75cJ0oSl3UTbSKiYKyVGaiwK9j11bAEqvAmTHeTWmAB4NRlEgh1mrl-tbdg0AbSJ57TyydUshYCYEPuBETMQpTp7PRXr4eKRNMsSntQe9_HA1F59h5BA-zSDr_THGmr7EI5N4XLvhJ-xTcaB9nrUvZ70X6eExDC7S_wFjduDIrIcpkDtFq5f-1uh74i7LhIP-N4EVN2wTRlZkMHqr77mRv8Y3OtYN2RG6QAEmH9_lQ04_NwWUW9uEODixlC0E1lrFBhcXTK7gWtxzSL4k07MDq3-RsRmxYDLGMg_VSKFnLA7UcuP2HPs2LpD95k5jZXW78M5GcGX3NSkjZhy5zPNGCPCcI1iSHiFKHxHWaZ7Z6JADd4TY11UwWrFYQu7PGPv5Dvv8WogkRjC0iEcgyaeeVioTGTG_2qle72ix5jGhilTBHV5mzZKn1lqaO1Jpnnz6z8-ZTer0Mtv3etnEEoG4y9N0kpZMTiH_Dc7oPJUTdEXGrdOLH-Wq-vOAwlxKrF1nFKReQcdEWwisVnmqcl2UP9z-8x9__ebN-9tvv39XTo_d7qvZ1XcUj72_OXL-gHaaK9oqt84KfU9yrC_3sZ4J8UBunxNOySAnnpCbX893eFefyfUzSUacz3d2WawAFp23Og3ShddqSf0YPrp9euZusQgUccHJ1nZfYHuIEN39gPAUBPvyBxB9r94Gbe-egkid8DhE7TobyX-RBefgCGKM9w3Bd2kjkBbfv_vbm2_fvv7XBMrLtUVFC-cpV6GmfOHJyK1nFUdaRy7cXJULyXWVQKOsDPHNg3sddGW2LBtdCy9jQ55BLJrckzqmTSevAnkhYTyeEBMYfZdppj0jbzlkAqVVZwLLx5ConfNKWxlpehQXduzA4WHfqFyMbnWW2lXbITB52F0Lsbm4TAW1x9HqZbxVOq1O2bc9Zk0celJZ__xCiM3NfvK9Z-nRcclwpL7AKt34PbfZvOd2I8RmxnU0gH_nFvIYux9VQwmkATRNndnTmw8Y-8l8jOBdRQO7hNazi67N1Ph3RG8IHY_QzdUBvR-kVwz3wP3Grcn3BnjEHBjITHcGdl7fPMjHusYDN2VspjmAQ60_H8J2KcTm-QOASgZt8TmJPgeZxwGJKyE2l2nTyh1TN1L7vK09VriIzk1SzTe5QNJ7LoVnAXKjw4R3wFXiCt4NeeVO4EErCmkD5RWXA5ytDMjPQo8Hw2sFt2FruoBGmkVebXsrN3nSK2pjk_fIhK-IWm7AVMSWKF8xIa_EtltV5AN7Z5e8-evYQMcpTl6jNLS7T2rp_Zb1VhNUXeQ1JyR0vVunt0vvOqueBShayM7EtGPnfZ4drjpt4pm2aPlTh4dNgHW4s64K09Pj4caxfqRfeJ7kEszn03qLs-GZX57hci5whvlQCVz8fB0sZJ06uW_p_4-1r5K1r_BlY7mE0s3xLCBQ7WxaB3gcTvhDyfk7RqworonSkB0-g9IdcWJkiCmn1kErrNw9hdPpw4lV8w6ldnfDU5fTXBz0yvFlVwBRR8OfEK13P1IdP_vESVfFbbXF6LWvm7fSLkdQMhJGMzG7OhPXZ-dXI3wsPha_Aw)** — it opens the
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

<a href="https://playground.archlang.uk/#z=vVxdchtHkn7nKTLIB4MrgGyABAnSliM0FkdSjEZ2mPJ4IyYm0IXuAlDDRhemqpog7fDGHGLPsFfY9z3KnGQjM6v6Dw2QGsvmg4Sf7q-zsvI_s3AEH5cSbt9---N3726-uYF5JhZ2qdbwr3_-NwhwGz2wThv5CEuVZValEu5VlgnYKLcEkYNwTiRLmcJCGLGQfXBLCesMvzk4grky1g2cWuFtVjltwGm6JBP5ohALCXapiywFK-UJ3NxL8-iWKl-AzKwElYN8EKt1Ju0pKAs6lwdHwBekOpewkVn2JX5A3-EliL1Z6qz2BJ3Tl3YppTuB28LMRSItKAfyQZpEWWmvD44gtsrJGHpzdS8hlUbdyxQSvVoLayEXK2mP4f_-F-K1WEsTv4htIjIZv4jFg7T0dinTgj7J5ELmaQw9AUaK7OCIn-15Bk65TMIs08kdI_6kc3xwpu5Vvji10tyrRJ7aTMo1rnSj8oXtg9FZJlMo1sgWt0ROhGeCLWZOO5F5Eo3WK1jr7HGhcyIjWYrVXBqZQq71Hej5nBhlXZE-8i3CJDFsRJaBTBeI3RMw0xuZwkw8ljcwiYD4dBtef_vuPyHV2sCdylOLgkN7JIEY6ZbCwVLgKw0zSYxMoWczleJi1zq5k-50puY6S09nwuSnLEjHfVhnBe9njBsu0_jgCFI5F0XmcE_xGyOt64MUyRI2S2kkCJgVKkulgQ2JlUhcIbLsEdaFA-VOSNxjJDeGTOXSovxtSFLvZR9mMhGFrZ6IEpXLe4QzyjmZf0mcWkIqbWLUTMJg8HeLTDZyrY1jepERoPODI8BbH5k7yOSNylO9QeK_QlZ_DcLBV2ttv455sQLiOVGm9Ro3wDojpRvMRUJcV7MZyvIcdx53DhjPb3om72UGw_jUvxrF9LF1QpkYelasJKgUZtotga6wfa8XYu4Y4l4r4nJPQKqLWSYHS6kWSwcLsQaNbOgSAhS3OX29FPkihh5eJMW9tH1IjdjkYbeK9VoaIh4tCt-LCqZzmbsYXkC8zkQi4V___B9YKWO0gQcSX34jU1gLZUDPQea2UE7CTLgl0sEs-K-zCHeyMLlyhZEwFyuVKWlBJEZbC3fKJUuZn3pFm8kU7z0lXnqxO3XSGKQBaUvVyoIonEY5R76wRG40rEReiAzwgpODo4MjEqt1ph3Mjc69GPDuhcV_-Pb7j2_7Xnch18YtpclhKVfKrkl20eRaDfFMJHcxiDxFoyT_UQinzRRNbwzCSLr99tWfb4Cscc_qwi2P-7BZqmSJ8rpZPra3ia2yMAkpMyOTHHgWWHDijpEJDuYiEans46X0qWeON00wYwjrRHJnQWQ6X9RWfBJMKW6-hVyTwf4SDa7Os0e2pZAqIxOndG5PDshfHL4NHuYv6GEO4ecDgCJXzsJqdQCwMCqFYRQdAJAJhldDtPGpTcRaHgCQPYbh9RivIP5CsT4AaOwiXeeNJq38AIDN9QF-hTL1c9g4xqhtEH_wC155BK8qqfzu1bvvO6Wyj89d0jU6T-RJEHB_Ye8YhIWvkB9oCgi299B_PIa_BvH_Wwwqt07kTgnHTktY8rtpaqS1YoauRD9AD_mkNznb8Be0OHgBbmmkJOCNdDBXD6gY9vhLdtPCyNxBUjjLNpSo-oJxyGjNHgFNgXMyBSPRg-QJumV24oTL5CV4Gz26F8t8dIIv4z7EMp-u-M0xyTdJCVoi0nurUAAg0bkzIsGlEWRcOv1VYWWxGpAHPEHDG5_AB820Keuty7sPt-9e3xB0aU1Q69aFWWsrr1k1CNnLO4niWuaWl-LDBmbHFxZSmSirdN7H6CNx2SNkyqsHUvKFhSWuFKk4OYDaQ6t9RdkFZohKX9L_a2Ecr9ctVXKXS2tRnOFn6EX96Bh6w0lUezG6iPB1eJFk2kr4hWB5CelL-l84f79VP0nAWx_wDsjETGZweMMkHUJhpSXJJIgjiFVupYPhOIr7qKMQz7PCLuN-MFho58holWJz7f0ZCfEKFzwjA0A-nsIGhtbIVAEf37775k8338NSWxdkwy5llsVwFkWwWsFcG5D5qA_xZpqNpmhWYhhV35G0IPn22EObIs_RqtVsDkoTunJUDIoEy_3wkjxkQKIAZdAvFGOz1Ho5RuxcCiMN2j5Jhi_RWaZSaTluo4hGGHSZHEVg4CANLLS04PR68P27N28_XjcUyQMHqSOxJZMVePz-5o8fiXPQi4WDy3EUxTCTmd4cs_EV4THoLQKhHNpk6GJRknMNdhNMPdP24zdoyyxDseGl5928uv1IjOgHrmBk10MtLamlLWKdUMmdNMcn9EXlVj1FKmdBFHmypLh-PTAULACUosVCeRVFD1dkuOswM2FVDl0wmZwjShvmIooexlswmwTfkxrQ-pmGAT60zxxxeg0vYHgeBSW5jKKH8ygCo51wSF4g4gCCdX_5W_wR8vubv9y8hyFJosydeeRg7LpMoCgc6Xv3fZoqlPdTH7r0wccnvymRPpKEwzdGF3kK80xrc-ht2hEMBoOBl5LBZ_rzyN_mkg1dCgYFOtiAlVA53OusWMl-yKKq5CSTrnRJPn7pLYRJZR6sBqn-TC6VD2dqoZFPdJPCYLqHIdLN6zc3bBEFWLkWBmWEU6pEmSSTcb-CvZMphnwr6J2fR1F_GI1QypyG3vCiek8kx8kmxvhOOZgV2UJa-PaHjz---v71ScNXMGPlg5NG0fKDr0CbyVsApcc4Y5cRPuX3_NDwWY0u_xEuskGeEakqLBreCJJN9YjGXbQv9JpUBNf_sYoMC6cy5SgjWVxz1EHxqeWQj6KTuS4wfqIQz7tc2lhaMdvqwFhpHdnhPjLMB5CVw3cblcjjJts2U3z0NK8412Yd9Abjsfew9O8vXQCb5wHwK8-_TiD7NJC_vbcTCLkK0Bk5jOpAFwHnwsN4Pv4Rk5EButUKw0LPx7e4EVtc1PO5SuRU7nisD1jOI88HenHeSfxab1Jpppv9SJOARC9G-5CeoGkYBSh-1Y3F-dl9MrVPUsUAXqm60ciAT-19As9Fm9QZVt-mU4ylKLMCu1Z5M_lKZd7exvbGZUOKn6abfeISHt0koxtI7gOq3e8ZtANM3U9TdPP7wM6r-_n1DnVIVT69U-4ZAlVf5WQnFvpSeHKVkxrWDsLulPNgXTrfAcYsmzTFgPyqzxsXRhdrmbJfo_QHczFfKfxUx_oTlXl87n54618g6mHpUcqcYsoWnSOq0uABcOiE7x_QyoT84g1dfQicX_C9W5DBO1SQbKgqSLQjAfIHvtqnLP7eLUw2CkxmMCIlmejKHkY1Mr-jqwOZm2QbTlAsRnClJQlwZ5M2HF0d4LCeFZbtd5NY7sOMw_f8f5Ph7D4p2LsGLBQnTuSLTHKwgP7y9gYSbXJpauVbxakVpi4IidVcNBQl5qsPb97fvOZ13SvRLgVTsJNzWotxvKRyhDBS9P3ShONEGi2bVunJFqPYQQRI_3UZkTQdwxnF3L2zUaWS_kV5n2foLfLB7zg_YevBHCzzDp23NgjfP5yP6mkv70_4I2BGWHIZqAnut8pn00xrCY67f1ETUN7PwyY4I2wBc_zuqa7sHIvVqAX8mi5uATPCFrDPCCr5rwGPJy2V-hNffNgA9ghbyKEEWiJPWsijGvJHvviwlMA_cJjNCnfKitJHgaUuEcXKtDksnrpyoTHGjVIZSpOx7I7xeEjLQmGBhFNjMuzLn4Kzaio54LWDDE0uZSy-ci9zJw2HmyJJ8NuFEevl8bZoBxNZLny0Z-HBjL4VWeYFl6pCmCMUmUCH0oyWybzT2q6p7k5dgjUtxBV0Pfx7eRNXw9KXKQc3pfTgMi68omxU6pYwRA0ht8VZBnU5gNJtriCQefGq1sL2el_DJiVElgT4q4BeCyN3PaKm5EfwcaMhEcZSuF_2HhjUcpVYcL3NKxEVp2biEY0FjMjKcLUkxbYd1xEpkUAZEbZWwwZduNCD9OXq1kKD_-M__4481-iyzkwkJCyXc49OoKniLWHLcnnRwS7ejAZ76l5vC9GnBdw0Q6XwmYJwMLocR2Gzx1FUgraAPPxUPjhPGi-uzFdb2-kzGt5MrrAwsi5cCzr4Zf7j_h7TWAu9hcNwLVCKjMSGoIduA3rPzH_YIuyCO7sq4a52rxsDtUQbTx7BVOEusq9CIV3ZXrDfn7rtrOCrALWEDx8heLViWvwzAYM5roU6V927VMa0u5SuKh61mVI9xHdmmfoysEUOV-Sjxvkdw4e08NgTTjltCUQ3RYs3f48hQrkiWCzT0wrSl7rMJnjj_JsmZ5HK7RurPI1urd42BRGLIrtu9o68ITMbvJ-i4YovDXPvG7TX3KwO_dtm9xbrGo3G7xPmHotiCiuW0cnJWRlOVq1l5iiy_TKK4AUo-A8YDiveX_o1-iRm-77hcNLQpdbfEbBG7rz9Kmoq0db9IXTpSeE7A8e7wEbReVNpfhVYTYSxHLwNFtTgGWDDy2gfl-AIg3ejUvRZ3Wilf26qxqSpGiUcC2DfVzg3IYrtIO3s_KrhBRoiWVXOP2PptgJNpb1rRyB99C3HPppGHXtAycSaez0MqDB88JAssduPGLhxfbTNx1UnAHtcrQp-N9pM6ztkzTxQhNnIWZuisxZFLRBTLGBrWeNhBXJGGWeJUssGao0TPRfTrI6CPnd8UaGgAXkgx70bJdHzuZRTR61fzleRPZdVrIqKgp0S2IMizIr5W9JCWdr4chxQfNemZPLoch9V2MJvhp5I1Pl5tbZy0_aAKJFraKNE_clltTaEIbPyLLLc_RRHCEAsBDaqg6csHcl8ji0msgsMP_asq0O2RZwU0W8A0og72L-YlDRS9YGsFaH4BG5rGwtMTMq11gn0AaFcUJN1GMikiLPa4YvwgHrsUD3Afzq1Kr975gPGl_shrdP3srY_z4C8PN8PmSq73Ai79Jx4DuTFE5Bzo9IqgN_a-jLeC1y9jGoNxic4QCNM00TMVC7dM7DHdewn6FYWe8MN6b8inaw6l9Tev9oPMxPGOq2zGswEm6EX4xLm3BPziTBX488CM4yG3TgNmHabl2WkxXDfsgmCMQkg9fSpJmvmkSqG-zAqeQ0Ynf3mgBHqkCcUu3qMYWlOzlmiOjvf9BCfLXX00GlIodn45tC0cCHUXkw53aV_N6JeXx2cRc0C61m9zITXH24ZJMHOdkAZ9mVT5s5LY1Mr8XbcS576qXvbVqXIp5ku8oVkkKvK5HuUq7pi1pOY3SBD9BENx7ETJFRi9T0OMaEO8sCtgI02dzg9IGaFczSVTMMdVHjKBI6eUnsSxypX-l7arVEJlb5MphkPk7C5f5aBu6rLzxNmvnzE6JOecbn_GZzSqVXZ90BtHXxddphJeQO5UQQOKwmhGAjjkwk8wOgkgtVhhYT3TRjmjEEnNZSzIOA0sEqdcBfivyHVN88qB4t7icqeKsNDfr_T2MaIhzTDZLaf3OBOtkXW8wCgn9yRicZuHn3kS5c-KUYR6oMgZE4G_S2uSJUOF9f6tGEaaCGyDEewymHc5pxubbDhd5gQGcHhD-gPf4cBkXJE5IMOJTmebaKJr7nWbm2w0IZcyjWPuc40zUdhd2Wd4aBBGC0JrZY-j2OEYmF7jtkPT2F2bhXOI8JKOZrlZImlRk0YTvADJFhmkfPCyk8Z6miPczQHOWrzAWEIsM7nWmP_c3K6am6SfO5vl5fTilwSvujuBOcYjO6DGdfmHidPIclPmCrohGFdm9pntO4v6oMA3TTx9OKzeu_7-uVev_c335_bL-fRyafXx6nL3g43DRvv373hsEqD_Br5Tb0lWprOw9v68ZauPjTbxWq-tdHrq4-4-t5haGvtaB-S1DDc2KsZ-5JRC-49XljB1Zu7bfKUbrSfa42iFnlKH3aS1zEOLvNRvcV5UDXWugf2vUfx5wDKyX0-ExNayTgG659SzZW4jS7B_Ze4XPyaZlHwwA7-789P4QA5CsQ1TXXPRjFNovv5dj_qHZfmlAxqdYjDbVTOo6kNR6lsWBEeFZHWlmN5SIUn6rqc0aUyWOOy8mASR204FIszvbrWJ3Qbvd3qm8l09Lye7B_88O4ojFDz-30bOJ2NWm3Z7bYwrsKnQ6Q3NRK2JPK1X_Lhfon0nC2fzNpXk0psxwfMP_PFt_Xh8GesbLVFctjjerOzpnV-X1iL2XZyOE4zFcO63vGlu3qpjZlDMpLXOEqJZwcw2qUNx_NLneeU2Jd7fw93Uq5t0AuPOy-yzLeNcRwCJ93RxuligcOmZycRPMD5yQhWQIcL9cw6UyT-pM9KpSl-OMcjZgftcRqO2OqTBd1jBW_4yicYULWRP2NwtdVJ9saXuh0hAMDK8qizy0bNJbqsA0ZpqAGxx222XTqhlN5qK5EB970fDiaoW9HsI-5oS5LCh7u9sxa-lrSDCryl3Y9jtW2jDLHAvQuG7mnheFXlDqF3rc21bMHwLSFUlfkoDkO0dMztsTx1dM2SncvymIxPJ4Iu0jBu1UXoV0crBpnMF24JY0y1QnLLooxRMJYY8BmoE3iW8jtq7vKsNB-Y7DO14cDD6NpjC_yIMmphUqNn0jshHOnV2iAwntqQTlbnPvBcB9LX7s_LfMQ9XI0-jY8aIfOQ6GcIgsxno1Zrmix2iYOHMJ7VmJb5qmz0luecuhC6paHRYyzzurZkReNGc7Kjufj5zUBXt4saeTtbZ0fh1AIfkdvXnCLf8RSS0rugqPdSG7Xf0zWrDt6MdnXNqNw0eSZaPXLZB4i8ajf1Ln4VIAXT43GdwlEXYCM2whjQF4HagFSi8_OS9a3YAvRi2eeJfIL6LXuJHf1Elb6cTy11FemfPbWtqKy_jso-yXm96Fd5qD29RiyVb3ca_RHsQMpOuKrZuIfQs0DopGw9NHuQjNzRPXyy71LxgESuakdd1bG9b-3q2raK46XL9rCj8W7WbqHuYMY2atUm2eaD0kHkbjClmckUz19KkdY8G-cuX-BRdj4lHpJU70tIEYhRfT8UWORUdi_HxFA12sXbmUx39JB8rhRYfdnoHo7Kxl8ZQFSYOfoRzrH2YiKkj9zrzZEOxNKjblFZ1RLC5lVtzkm96EuobYmguiJ-9ezFTxqLr8Urn7788bhz-b8KczQJBwmfxtzF1B3F9KthN2M7sWudd86lIrY47b57HWE7-QEjVEYZLyoZpJjhl4fgdhaFfU2Tz7z5n3vwrgOPsWIgZ2RaJJJjM7zFH6KlpKgX7_zdC-W8ThGq_evfYt8MoZxMpS_vG5nQVTk-UU1PYG5UXyn9hMR1-VMsNDr88e27W__7EZ4wX9T12h0qtIXDLaSFKsc_RBBCUaoQVz8y04cZ_TQIc2BhqKaM5beFLFO5qipMilmJwr_XsUhD2lnx5uk7Q5MDf27GV8se8IaoTxWxPlDOD3x2gdNruujRX4S5dx-Qx3jRqALkn6NhxLXRf5eJ2_otBo588fDddPYIh69Msnwv8oX_HMcwDkfR6GIQTQajy0NC_uXg_wE">
<img src="../examples/hillside-villa.svg" alt="Hillside Villa — a two-storey villa with an attached garage, ground floor shown" width="620" />
</a>

<b><a href="../examples/hillside-villa.arch">hillside-villa</a></b>

</div>

**The site plan** — the same language pointed at everything OUTSIDE the wall line: a surveyed lot
boundary, nine `outdoor` ground materials from lawn to swimming pool, a posted `fence` round the
water, a `garage` with the sixth door kind, and fourteen outdoor fixture families from the bins to
the trampoline. The ground is drawn and measured but is emphatically not floor area.

<div align="center">

<a href="https://playground.archlang.uk/#z=rVvdchu3kr7nU3RJF7GrKGb4J5FO-UKJaVsVR_TK8vFunTrFAWdADqLhgAEworSpVJ2H2GfYB9hH2Ec5T7Lb3cDMcEjJSSq-sPgz_aHRaPQ_T-E2kzD_fPtmPr-BVS7WNlNb-Nc__wsEuJ0-s04b-QgrsVH5I2S6tBJ0AQIGA3jA_zZgy2VplqKAXLsupEbsChAWROcUPl3dzmCbi-IVuEzCslR5qoo1KAuZyFegV6BcF0SR0vfaZdLwN8rC2uiySHud084pzO6leXQZ0srcSlAFyAex2ebSfktLWthlwiGZKqxKJeHtRJ5DrgrZg9tMWdCFxCfwK2SKWOQtKQsicaXI80dQ1pYyBWG7sMtUkgWSXaZzCVutCoeM40f3_d6wD7Y0K5FI-wpiq5yEf_3zvzunsETuhXmMYVs6Rsi1I3ZQgvjeZlK6LhT4UaxLl2ptYr9v2AgnjRK5BSseeXcSpdA5BftLKYyEjXRGgi7d3oYtXH3qQrySRSJj2GrrF99qnYMsklzb0shK5tYZKV3nFFZGF06sJR9HfxT2OOiDZw1W6sEhLWmDkhZWpSmUzei5tTCpLDwbj_i3cwp3yiWZLAJlTSHCV3y-N7PLN3D7fvZpBrfvb2YzeHv5w-0n-H72dn4zo2-vrt_hA_Dm5vLL1fW7HlwGQXnx4zFdz29BgNF68woUakPnFMTSysLh9jYQp9ImRi0lnJ39bHURf2Mhxsft3_8Rd_0zTjuR294q19oshJFisRnEJBT6HjdISt45hdgmmUzLXNKaNgYnlrmXoHIWkBpyUaSolhWyF2eNrQrrpEh7cIUHoZfWmTJxtJ33uG-8jtURqiLJy1Sm9KnVkCiTlLlwShd4_ncWj1SodeZAJEZbr7yoTd91TsH5ayLAOuFkCvd9sGqzzdVKJYRS38egRCznmgNbCQEvpBWPqlh3TllH8ZuNTmUOqZYWCu16cEnigHc38y-f6BA_Xr6bvdq_EsqyNalkzIrZBasRWrlMlw7irdhKE_NNYMKdpL0qVj2-zjtd5iksJdhE5DIFpxsq2oP3uC2voXQHWQmRs3eXN5fvZnDFfM5v389u4P3lh7cwf0uf3Mw-zC4_zXqsNnjVobTSIrRYy5gliyzcqSJF5sMylaJIkVo4eUfPn5Co4y8LXnZxO58vri9vbuZfYthIYenKKPcKxr0xbPx5dkGsBaqMhx70LmBDtm0rzJ1MIU6EiaGQMrWoUhbo8ioLMb3wrHZZyurBZcSsN_pWJqgEIu-cQi7FihXGiTuJ-ghJLnB3woHI8y4sZULvlaPFLcz_Nrt5j5fZCDLmLhMFWNQTVBVtUBS5QidQq1kqbCZTMDJxoljnsmnCmVlWOeFA30uTSZHC1uifmdMefEErjcBIhJzwdxaPXVl4M7u5-tvsTRd1EXZGOSe9PzLS6vxeGqRYSvYP5DNcppK7QloLerXqnIIUSQZkZIhnEgY5LCRQLgMyFj1ypqlR9xItYDDMKPhgQcOXMe2-c8pWCuRmmwmnEvI_yCbhBfUBUdidNOHesUhYZec3V7Pr28vbq_k1r77FC0Wm3DZuUXA41_Ob2_fdcFcKbfCMCsjkRtltJo301y2Wv5TCabPADZBSW126rDJE4SLdemOyyx75Nqt7PGa8Gqxe3sh_m6qCbQTKb6n_H2opU7KZJE1mlZZYiUSkDfckzb1KJCzxA-tEcmdB5Jqw6v35-1u9PyPB0w0tt9YJZWyweWX6yJog8JRNGhh55QMeWoiig0xY_KRz6rdbg1rYSgMcGnWf2dKGz8TgvSf1teIRRdlFEX9Z3MznPy2u57eL2b99vryd3yzeXv5wdf0u7jKvqRErh-LMZGmUdSoJV0ZZ5nAjpUP70Lxs6EDupTFlToGWYxa8qyS1-sYeSsmrll6tVCLxWlcXkHSJLEivQ4ui6UJH_x4t7Qn82gEoC3R2m00HYG1UCv0o6gCQqYbLiB1gIrayA2yQof-KHyENhHLbAUjVxoIonSb2RZ7Tw03v2gHI5VoWaacDwKcdvEcPYt5S_G1cK3NMLgoPmwJHlJ0u8IKJjYRUGbYf9juIq1iNkFV9ubfCULBHgV3Mh0jhnCruwqXaooF6IciMnaWa7M9WGvcYYj0C_eHs483840viQqSpZcherl0dB-D1Gk1GsPnf_wG-jctHjHMTBzbTMheJ7KFYMMhEuUO43iRH-qDefePDsD14EXWjl_BiMIii5iv6_yV-y686AL-xkD9lMs8hkYUzEndjWZ2agbwo4ANenn6_N4YHmMImOGE0jIJc1wOcw8YbLsLVBcVHTT1c5aK469EhO7iF1zCMIgj_TkE-YDisTW2bO_TsvcyhDyfvGgp-4oVDplylry1t4hAAbv2DAC8G4yjqjsYkhv704E0_8u9G0eG7Ib8jCP8Go2xJ2L_tsbJbZH0grVIUsNW89KMIfoUX55N6aXrtAQ9gBs_CTAc1DL1-Amb3PDe0pWlUc8Ov2yiy_3VmJlFDZJOjMGthjsIMGIZJR0cOgpQVvCVLX5tFhpgAGKY0JQpW_aeEwSiKHnAjALlYyhxO3os8P4H6H0V0hIGK_9gMsVsLkT_xCzVUiBcaDaPoAT-oFpqTfT3ZX4iNbgvYe9IamCX_FPAHerwFzBgt4NKpSjQNLfHAkyh6GDaBPzuVK_d4sgdc8oewS1rgId2rwCdRC3zcBP_RRwdvKDo4YfCA4UOG_QV8OEgLNPWBFkDsh_PmwYYoe497b4Y6bFdu93xct0rN2bByNIIRk08h7BbdDdFyVJ2-ThdMrwtgSyMcsQI7lboML0EE6IAk5HLlOBhmQFbUipM6_cBqTA-uNcREGGPEAjEGztVrRPGv9VYW7Dw4LULHxck7OnaPPlsg6OLHq-s3ix8-XH7-NONogkJbI1elFZTZoVnWWMEx63IjC-fTNMoEjLiXuYXPHylMZFxHvkZhpgc_i80Sg27eLWaShfYBtaawX3LsRgsXGoUgzUamSjhMLa2_-AEavbePqQ8yhMoNH80U0CkXMg8JUcgauh4Yl_eQ9LiyGKOsS7GW33AWkOjiXhbEzkobEIUvPomlvuflktJREHagDJ4P_6epFP3RYBy0YhhFUadF6Y0J5vHoJoRDyxcIplG0rzr0dAvBW40Gwvn4aYSGfTiFS9jq5E46Omo-9HDNOd8pNCTaGJXiLQnhOYuZjtb6aI7A-70hbDyyXsESfTvfHdaHF8pxggqTcUSqG_RuEkWwzUsMgEmdRJ7rnSgS-bItaLJknmne8YCkPKl2jK9Y7fDmeXa80UGV9GcUsppNmZ6RqaE1-C4J5wRGoeHZTNgjB87r4wvhYHQxflLk3rh5VthqkzAry2k48LRbyjbrAk7D8OB9J8z0ta5MbkMC57UE-udBzdjSuZ0OhTrcgO3y_a-uuODQThpfQtmWjm841tvipVrpPI2JAeLKIzfSPtDBUm7RX34Hgu0WWivYCmVqYqhZ9ySpTO56cC0VLumx7U7Kra1vIB4W1TE-oVxfvKTstCjznC4qHxqVM5ZYLiJLlMahVhZSAV3U1gucNAaFTfmexqrRndw6SHKJB4syQdG0T522BywR2Lvmo3595_ACtwhxkxCKIHuEw9GgPrhadw3Wt_gQd6pI9Y6iJVVUwcfe4tOL_cM_JAsRQJNsiqFarbRHqEJAssfwdLTn5o6QNdSzJhs0yAZBQSlNp3DdkXu_OI-i7vi88u4UmqCAUmUwZfQneHZ2dgZX7AbwNX1MVWYqVafS3rHvV0UwmiCKJMNEQG_PyCUjRV7ajBdCsT1c-N3USEut73ALqyNIS-2c3jBYEwl5Hh0gJRnuNARhw2EUdc-jOorBKCmKwGiszyJGY8FOC8rqlSAgXxEk48qCtnKN_hvGGGBa6WCAZ8wR8IAjYAZuuIEa2JTrmkNKIKJRxSLRo5ieAXD3CywLEMCYAthBHQriqaNgYA-ghbBDD22e3VsU9nYxDMygdrd1wDwizu8CmvSfAVoKq4rfCTSdBmmf-wN9CnWXsIL-HtR-NN1DakH527awWJ7Yw6MkzYOcV4JvuqOGUjkMcuAIV02U_kXg5DjKyqh0Lb-GQje6EtNXIBNdYsT4FcjB8HkUTiwW1KrhRCJiBZ9UCk4mYNqGaXPD7v5FfzxCSzWtqaeo3RUXVdljT5VU8piE9SdkAgYVAK5ei3c_XyF71yjpVTbv1D9wjUFWaEl2scBftxIxp-Bei_BF2oKSharjFNxsIzfQhWzE41RExRremdhhrJIJh89gEV2AUyFf2ArnsLLso3GLFTfa2vya8pxP72ezWxAhJqN6IDaNlat7NxjLvRpHdZOBnXuqNrKwGJkrLCKBdRgf6NWq2ZT6JqQ9Rq6koXZPTddsTSDdRuW5omaqpWDVF7d8sOUr9yp9vV5Q-R7qEj-noWMuppET8xa8lZ6_8QQnh5Bb4TLA8gm7V3Z9wxrRq9TIQx4CUPKZQ45t96rmwS6lwdM5lgyGowZPbylpRbKTJ0CXlOBQCRpBJ9MGKm905EGfAJD7AH2MTQICb-siABwVjNIA_o-vhJxTKeuiVQoZDhv7-ogER7aUo01sCfp82sYbBLwjh0-BG_g_jQrKPkPo8wfT5uHL5O7YwWMrFbgxG-D6Y8arbQnWOB6GzZrGR63zY9vj899TgzEVEC9GDcc7RNuC_1WVo-MK8ChMCljOx5R_T_pNuGHk0Q4BljJdWNhXAAIY9PsNfjBXeXgSYNcCaB5_Q4Mm0VMAEtoqOKkhamM9ifbTpNasBHdGY0p2Y6CmeGM2hNregmmWwhhFrTpMmOhJP5cQSg9YbqBGff4KU-qqykm1kq1OMqw2OchobqPQVbLHIwXws1YFfS6SBGvgjLo2YptRu_BgwgGM3GrDbaKywMyOu_o48cB1GDSr4SsaIPn7P-IeXAZoDEKVhRQNqZEptiSogdK0oitxx9_k0rGsOeHBXXB6pxybUy-S9PWKLwAXEKi626h2v-hPzw_foVl8WT3J76jQ7ivJzQ5gY5zFdzt5uMi6x1xiVxyjnK0FzjW5dewHXsgi-wJH5fnUffPIM73DE1dUe-AtcS9OFFQyxnrFwX49Y57qV3iBYQNdphcX_fDyt0M_z-n6gZ9_q0vjJKZWzLbbycI9npE_D_M6fk4H3T4nvqFYFxv5S6mMtF9EnsevAoVtpMVcl2f_LR8Sua1nQ0Q1CWSdKLgRxELeqDTNpc-a0RSpZp2g0GYjchDGiGItKbJtapHA9o1wnBYH-VURU5iaqeO2AbqT_mh0ELa1KMvN0sg8F1AZxtG0RTk9Srhc_tLoCngDtG-fL7z5aofQZbHIdVmsJceIrMCj_h5d_3DFNl0_epKwTYlFqganA9ritCaktkf_SF6rir0tDvh2ne9Fo-dfJRue_y6yJMd7aKkzWq82aeSW46M5s7xfJJkwa0oIq-L_IGo6yofhAdlGqHypH-rzQy6b_iOQtbNXIzZbXXE5pWO_qBOEYXDLB3RSNtWlT7uLWs2nwehrhORlu_1J4_hQnoMjAtWFWtURBEok6mIFqroUKND--IAwk1V61vDNg7ZvPiS0mSmXNeG0Xg-eu0zHyC4Gf4psOvqjZIOo31LPP0I2_XNkw1qWv29vo5rqD5D1fVR8uNqeV9T32NzYSetoIIOTPNhpc-f0FsSyZM-tHCyl20k_ysmVBF_tz_QSXvgJqlD6FZZm9ChUIVO-VTLBlVQKG30v7cu2IVfp62SBLFT5_NM1hqo6MGJr0s7rf6uHAAZw8lYZ6_6iGYAjzeY_2uf_a9r8f02X_y9p8v-pHr9XlJPveToK-ic4XUnBglBFGJqqmjDVSB0NjIs80cUjxWtY5hcbmVKdX7kQqhTlZinNXhyBrSRDDSftIyNNY5c0lQ5W-olz_y3nQStVdRM9cGhIkTqFeUGMkmlEnWLwFWbQWDhQie3ybBG1BlEp0rOVNhuQ1qkNhdDhxsROPrgzT9VzlkcB4eSnhjROKK9QaR0ZjXoT2HCHheoi_SjqtUcGfCjWGnpozTxUaR89fBKa4s0p4oynrw7mHAYHcw6taQSP_QkfPvnKgMNSpgOAgwGH44hBdwZ-RsCLqQ3JpZT2aENrsiFACpexqD2k8MNSeyz29_Am0T7e-AiL_RaLoSqna-NDsTlfIuunCLlBJbm1jK1qabBZJXveeGPDYClzvcOqo1GyGVVTcU1Vw8ZgM7FyVWLKCWPocZOChGnoxshU71grevBEK3pytBU9aEHQAR_vRB8A4LNtcjzMZ9q6e-Th7PZW7z_REz22er85hPH95Ycf5tf_0RhQ1uQyhIM7akYq7JKvRY6T7fVsrzdWMRihcuurlRhkeWiyamEgAs1cbUSXMlOc36MeUJJGhivDqHCF_6Fhsl1IJWaiKe4Ii7MeGRf5hq3VRqX8CxWqWfBwud_P4npOMyAxrBSVOtGueKYr5ny5ocGywscOpqL9ZCkqsO9kUv-4mtNmGDLcIrcaZxYtlYkbGWZrKDXGylp8WFgJLJY2_D6nd6Ar_MSxpupgOP4TTdW9sY2Lujf6REuVLU-TaDL-WkOVDeAeq9Qzen4hMkl7RI1uc91M3S-EefGEv2TPhq062Ih6epOmgaSnT_5EdzbVu2Iv9hTK7CRWvMgO0YH7-gt1DmjOOKefcZD2JLnaLHl83_9wh2wfH_u9Vikycr9gnp7jJtxq-vkYmmRY449S4mbAGfM4eOxbufiLDmrhxq-q52J_77gYgj--crUil6aAtzfzn6qiSWWI0Y4vNRZSJf4CqNyC_30MPkW2g9eUNITOtiW0LbD5i744oltAJTrK1_j3AtuS0n2nG7cl_rJ4e_Xvt59vZovvL3_4cXE7pwHzuB1-L0Od4Jl-Y90qHIcAnGorg6o7Sjaz3a81Kf6Oon6g0Wg_aLAfZrIFKgAVlBppzXS81xgf7a3_J3Y23OsS1r0Vcm8BefDUEEH1wFM7Gx0vB9VTCL-HtfOLPaFXjcCGm31-LKHJ3hlZugMmR4dMohFz5dJvkougLZTWoMTF8UEJ3yU_wGlOSTRxzo-WGdptccbqMUgQ1WgvQbzYz3mluJe2mujEo_LBFkXqnHBgWITpI_ofOo64-QvRMA1IAX2nNYhuvKu5fX_1iX4EEPJgqqLH4adSmLdImcq0F8q5fkzRKhxlDEEcc0ZZsY_wCs078D8jWIWMpIr7VzzYKIo1sPgo2XLK5eHnAf6XUK3fbLD3xJ8wLpaPcHJpkuyDKNb-c0xWTgbR4PwsmpwNJieE-1vn_wA">
<img src="../examples/garden-house.svg" alt="Garden House — a two-storey family house on a 22 x 22 m suburban lot, ground floor shown" width="620" />
</a>

<b><a href="../examples/garden-house.arch">garden-house</a></b>

</div>

<table>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=jVfLbuNGFt3rKw7khSW07KZlPTrd8AD98GAG44yBdie9tEvkpVgxWUVUlR5O0EBW8wX5l-zzKfmS4N4iJUruQVobUaW6p-7rnLo8wVuktqpVGuDDKtMWqlYuVGQC_vz1N4SCkCpjjU5VibcuLW6UWYK2qqpLOu-d9E7wgXK1KgNKbQIc1dYFD2OxUc5os3yDh9XjmSOvMzJBq_JMZWvtrXt62O22hvD5_uPt7ff3n25v7---f3tzg0EoqHeCBWXO2mp4jk8FIXfWBGTWOtiajIc2wYqbpV5rswTvHUEhVZ4y2cOrP1nNewPi5t4JClWWb1pwKJNhoUIBUmmBQq0JqjklzwWe95_jvzau-g1RzX4Hi3zljA4rx-nAHZX5WWpNUNpQhoGx0JUEOTzv1aUy6N_FRF-8-9jHLz1gZXTwqKoesHQ6wzTpAT5VJeHitfww1oUCq7rXA05wvQ3kNDtRUFniBbhiOmhrfMzR9mqSJAkyvdYZObiV8RLCP3-4uUFBelkE-Jg0jllAtcdGlSWnLM85y1U3qb5WKb2RFSfmqS1XlYGvS_ZdatCm8qWkCi8F-7wHwQW1TiMUOn005D3GSYJfMEhGyRCDeZJ0HmZJws_tQ1paT_jSgu0C7oBdRLBJCzPZw3yz3WU8db5__mbTyWRvGp-_cLUkIzq7cvdNJlVoAo4fr38mMMCWXUWpFlSifxP3vsR_dEgLMn2sPPm2GI9x8QB9QRnDMXqbgRadA9ledtDfxUL1sf8IfFPAA1wpZQc3ZmWPezHZ4_5LlWUXtIFliENfmWcdzJiuDuas46sKxVcwpW0jGUxwyqT0TAc6LStBlNo8dhTggPktE84Fssn-n__7LVpq_0xOBql26apU0hCGKBPBE2UoSeXDN90jBPRQYJYUoOBIlV8RmR7iIsD5yu4rpU2Tr8t9U290FgpuweSYYIU2S0JJeQD8ht3V3Cyt7zq7st1ujHWd7zG_S5Ljpj92qdNus8muLaL5q-fmjUtROqJLdhWegXb6Yrbri78D7cbJoExYbTK7aag2FteANmHT44QdGgiBedMuw-NvMJiO9wbznas7A-mAhsssx1ClNUupeJR23v4aXptH_PE7UrsygRw_-mDXdLSWO50tCYPMqY2B8oLun6qFLf2Qr76NdY_B1lCLVQicF-k5vn9hY59F2GBRcl8q1MrAGgwe0nteeRgJ5sbpEMhA5XxySxJhjbfc8DYU5FBrSunUQ2eo7Jr4osP-Umzl6l6ia5p4NJ5yUYTzr6L4Hdi00aLtsvFFayQ2s6_YxJiwt-Eq_o1Nk8rOOfPnNtOk19WFFzvp2OGM8Eh1QFqScm2KmzFBm6U_zIe3uYp5mCajyeVO-7hRt8K9RvvubK76B6ZCO-HHZSRdY8qRbseHEt-PTr9rK5brLWP4_-frqQeZ4J5QMw0HRyEwtURiBbSVquFr-MJuyEEbWcyVQ2qdITfCQnltoJZKGx_k3x11R_j8HjaaeLtqRhDhjGG32sNHh25GRG8xnyaoKhbm3BFLfzMWNvtqZaKS8zD0-T18UCbzeGh8eYhzjLXVqY_Hg7IljRiZpxlnQxT2wcWrRKbgVPtAzrTDo_BN7NjlIfvx4frjv3-8_iAyzxgLlT7CaxltEQoVZCuTxBhyyFVKcEroEwpldrBSKkdpUGZZMqlSYiKU2tDeSXZ_nCRVFSfAU7lj87P9YKI9DK3JwaiKsqP2iwUT6Rbp2t_o37UNyPdVp27XeIE7CcBjEMs7POxLKYxgshKOJpMDBk2mEVOS0ly_xfH9skfbpJGOjQdxYDhf2BBsxTelpyAi285O2_kRq3V2FXVspyMiB4cSMolygLafRT5OPTbkg8iiNstIoQ-6IuO5IXxwTIbXsUwi9x5qYdc0gl2Ta0XfBA_l7MpkcSB3lJMjk8YaDzY6cJmGqK3mrV6Hlg2LlS755FOP2x8-XX-UTvEYbK_OLpLk5ZxjwFP8MeP5M5f76OS4J4Ztn4g74jz3kGcuuMD54D-FcdKLnCxHKmOeb5TL4gUQm6i2j6x7Ur3dlNU6KvzYFLqkmMVaGT5ElyUqUl7EfN_CjX50VmT84FvtsvmeN98y5cgspKtmSOGoh2f_GDRP3CRNO4ynCQJtA_q8sd9azbtWe4jnVpddq2Q0a0ziq8jRWTxARKv5wVkX7WjGhhe7GfyZ1UysekDQoSR5AwRqZ3-iNOxeDt-2b-F9-Vuu-vvFE_r8Cv5embXyzT8qEPrjZDw7S2Zn4zmvful96f0F"><img src="../examples/studio.svg" width="270" alt="Studio one-bedroom flat" /></a><br/>
<b><a href="../examples/studio.arch">studio</a></b><br/>
<sub>The flagship: fitted kitchen and bath,<br/>an enclosed bath off the hall.<br/><b>Lint-clean, and import-free.</b></sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=lVfNbttIEr7rKT7Ih9iArKFoS1GcSYBkMYsBZhZ72NytElkie0J1C91N0ZlBgH2IBeaB9k32SRZVTcqS7Xjik0Sy66vfr6r6DB8QO3e55tI7twXtyMct24jOxBqEgm301KBw3pvS-Qk6b2JkCzkfsDE-xJvRGYDZFLHm9H6ifwch0NbZSl5tcU73r00A6fmLt4qQT7HqqGkCNt5tE9Jqgq42RY2SvdlzUOBQc9PAWXkwHq6NjbEMsiUI4oKJxlk4q7AAeM_-C0JNnktwWfEEwcE6iDoUZFE5bE0IxlbJlqvkjduxNbYKEzAVNWoXIpdYf7l3FSbiN2dswPmqdM5jzbFjtqsJVs7iRzn0fvqjKH2_6h29TuCb1lsTW8_T0Rl-UhM1C6I0wG02eqqmphnM1c8mwIs1XCLW3rWVJGrIoPMqtKZYT0e7hizGnzp3-bH__PeG4hh_jIDWmhiw3Y6AypsSsywbAaGghjG7SU_W-VjDm6qOoxF67eU7f9uYvbEVKOI8m2QXKcgI5nfGdZZld8ssy9DQmhuMfzGxqNniB_yqUmO0gQM-968T1An6mssZoOiC1itQ9IWgXy3u0f9BIbJH79_4BEcid4wjchdHOLPre5yfqWlOpSWEx9Lz7CCdX4sVRz5-JMnEQ_1rLnMgxe_SbdBjUmMqi-h2CUysOgXrc5WPJehn-NQXAXxrA4yNTlPc5yDsqOBEV-ugFdgwbW5AdqheUOFdSNTpatewwp6yIZIUtqdYs1QQWTS8iSChaEW76Qh4SE3wXWRvnMdVlh3RbpZl-EN1D1xAnwsh6KF4vt57t_HOxmQ7xUPRvwpgChFsy7c9g52alwr9iB5TfEjSgb4ERe1q9izUDJFsKdykKIZlyf4QycfVDYQC2uJ4kj4orVv7KqDjpPpCXFdwU74rb5OpbnBpqskVqwWGPTpTxhpvsgy1sRXDMvmkDqETtzV_SXgAfjJKSoLHRh8pOMGT48_jael9C2_5CI9i_Vf25S-zL5eEd8aWrksBTIUwFSYkqTzTtvPEmVSMEfP5U9pm80dyEg9Fpoh8MQixLQdV10-J5NO1i9FtB1w5pPX0kcuQSJZGTs1UBhEjpcVbrDZNG-oVtkyh9Rzuy6lLpWysZY8NFSwFdWj90rhT9zT2kHVb1NLH3e5S_VZoGBs4KtW0bcyWWXaXz07axvgEuSNferfmp5FT4SboBJhn2d1Co_KMdfnzGNIY8-wlRh0AU-SPPR469Z2YBu-kRyF_3adkmCu-taCmXzASbXWqnyuXja1eBQSudKu5GrYJbaWaovNsstTO3u4QnSLrTLuYoGiEvC71mVQpb49bb03NZvisPSnSZ5aGGdyG-m0k0rp5kPGNN2XF_cykiowdTD401IO90uYk7a_nQ94lHq-zLMXvMDzv0UN0-wH8e9FltH0TsB_Ut8HYz98LuJg9A1i4VlvlSyxcLJ9zWcKtgzpfzrPJ_PowqN88KMd_uQ2N8U0gU76Lt6XRmamJU9ClDP_lAXN2lRacAfOTHByfYJ5aV7uOfV_v2oSfrXcx-c0DFnbFSawSztCq-gjNFkOFXKcKOeUxBWPx2IhHDJ4_0QSKmoxPARYmTub5IRhyXFsyFRq0IXrfzP0DqMXrF0Kd4QM65z9ra1-3McoR3c2DKXlgo5JggujQDJcCuQ7gvKEQh2XalNi6PYeL6cMiKG5V7FCp30uj-XEKFs9U7EFH_lId18_qOGxUTHsONxqLdHEq-0uTSWug3AxeyQBjFI0LsgcOKqVlTtMeu4Hbs6_JVpKdhP7PPfvBRBvDRG5fGnoZbRLx4-cbrOQnrLBrQ80hZYptuXNG1qg2KqYbdlp13sT7TVdzpQZ7Y2VDDZLJ3onoW8Ysk5H43z-xlN9Yp-V23ZqmlNI4zOP__fs_KiT7Sjqf6VBx23T_2TVtSB1dTumY1YBRPBg9Veif7qiITboBkjex3nI0BQg12fJyuB6vIt_FFSqOAZ13KaSl2WpYwmHqXL4_V4P6GTR0eyXgyWk9-sSxERBNbFjvdMDOu9-4iE9c-vRz6amzt-svGH_wRf03snsK_ReZreM8yxeX2eIyn8vbr6Ovo_8D"><img src="../examples/two-bed.svg" width="270" alt="Two-bedroom flat" /></a><br/>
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
<a href="https://playground.archlang.uk/#z=pVrdciK3Er7nKbrsi7XrgA_g2PE6tRes7d2ldgM5Nj6-BDEjGMVCIpLGmKRSlYc4z3AeLE9yqrulmYHN_p34wgXD6FOr1T9ft3QIA_DKLLXs-GCd3IIv56WbCwPz0iyFthv484__QCgkjG-HN6PJYDIcjzqD0XVn_NPNaDh6ewfyWazWWsLRU--kf3Z80jpsHcKkkLDWNsDCWRM8IfjgpAxgDX27G99P3oEwOX1bCpdLk34bjW8n79qg-Ju3ZSikM61DKORK-XUhnTyBSSEQTMJCZAFymalc8kSbwmoJWmxtGdrgLT1ca2HABxGkBxUuSUoAr4KE35JoNFNjkvjgd3p5hu_OIHdi48HYUCizPIFhACNW0sNCPUnIlZNZUNZ4XMpMuKyAXPrMqbmETudnbw10Ol5qmQWae3ZJyDT9DI7ujtswm4vscQZHo0r1rBz8Sf5SimDd1Ktc4ittmMtMlD5Jahc0IL7WOmx-A60kCu5CsREuRzhfGqe8THA3x7Qf-NjLkJ4-HJ_AO1RGFEyYHGXeFUU4ybs6-PEG8FEbNoXKClAeDSQLegubYkvvFBYFDqUzHsRGbNFGVvhL6xCcFfklvaXVkzJLcNauSKq5DQXMZY4PPATxyBPSetAEBM6ZzMlL96QyCXN88Ocf_2kdgjTBbdtQCK3bMBehaIMWpcnx4aMKWSENKVx5tJLsUeYgtDXLhumewNhIEPmT8tZtQSsTUORSS3BS5GhXbZg9TG_H4x-no_FkevOv-8FkfDt9M7gajt7OfgAtxZMEkdYBGxWKZEswLwOo4EEKj7gbZXK7oSWpABulNXixBW8rD_OS9H59O3gzGY7ewrub-9vh3WR4dQdvxrcwGMHg7qebq0kbpwABudhqtSwCrKTwpZMracIJDFxWfBBmCYXwrUMwFnxpYGVzqXEgaBFUKHNJkhgLuQiSvGrPBLzY-rjpuKkiLUBb-4jAPJyXuilEkE_SgZjbMkBhN7AqswJYvMyuyJOdLZcFqFCHFIuBAPdwkUyd3Fqx3-fWOng_HF3fncAAdb3AX2jteoPS4dwyr8yE_MNJNCLTyeVClDrAozK5B_J-VK4UuB7-CvNS6Vw62NhS5yCyUAqtt7AuKRBVMUWrHBfZDGwkWvLnRal1p5C0VnxZOrAmcJjKZfZIKGubPcoAjML2ahcLENA763ZhtYLMOqdy6y5pk2ixHC_ZxA2GxvgEhxPoXC2sziNoZf74DAVWKARaoN0YsGtpyAEF6TwUwoB9ok8SViIrlJGeVjwg_bFuWRC_kXJdBUk2FtTA3UaZ5dHxDJxk9zel1rCwDoTWcS9ieHmY3j0MR2-n49d3k9v7q8nN9QwyYWgz12u9BdbXipRqjebQEja28i2c0KcwlOJF6xDSRs9Y4hnMt7BxKuBijaX9B4Emo9uQCefQlD0KDsJlJy0yuIPXMT0ewG8tgNKg1larFsAhzJZO5XDWnVWxGS19C2vhgsLcwMalPPS6XQiFyh6ruJWs2WOexHBgCBINvrOSwUlPGaf0MkcFzNEoH8a37we34_vRNQgPG6n1JQhYqOdQOkLMZA6zhS59MQOxFMr4AIJwUYBaLC3Q8q0BwROSaEZ6D0d__vHfs-4xZNa6XBkKAElkJ73VaBdRKAJGFXS8EWu0mwDXN7fDf99cN8aDVo-41yDKUFgnc3QgNhRSX6_bnYGzpcklhT9MPYQ8HE3GnOTRZFAIJxTOPHuYvrm_HQ0n97c304fBhw_Tq_GHD8O74Xg040Whw2DeRSVjgMilU08yJ9iGZBQyAEO_dIBrWGPIiCyChFMeFmSqqMzk1V6CKVdz6TzGDQItTVaIOuJ4S9mQjGG-DWiPiKS0ZFJx0gKIttMCWIu1dDA45W3JxBoxfSa0hN5lr4uvcO4r1y2AXK086tKi3dKLhcwpMWG6bLW-mumQ4J1OpwO-kFrDP3BEmZEtdf6PP3aJzdSvlZEzcKXxVQyEjcpDQbrJ1VNF32LIpNxN1IBUFnOkLBQlxB8qYE71M8htHO_FSlJQaZBOBDuB18ghMKojZcsr_0y5w8NcarshZNHwHWtmHGvmW7i9H8H18G4yGF3dVMSFjPEF7qXzAdZWmcBbHmdgWR-mP42v3t9Mprf3o1nKwSzyWhiJAJl4UmEbiQcGcBbUyyXl6haw2av8Fe8O_snnIJ2yDqB22H63C7_BUbfdPYajXr_bbX66OOvil_Qh09ZL-L2BvZnOZd5D7Do41Ng9xj5PoPThuwuE-gik_wWQlwnk5adAyG4-D5IGxuX9FUoieJ9BOa3H8mfWzp40kVd-Cef8tCEQf9nTjQjFF3RzdlED0ee_Eijm8M_hXDQEumgurHZ15tSdv_lHeG8bzntEAeqY-TzPsZYWa0WvAodELeUalGnHsIgmz8RuFWtBAo1Es7MQGQYBZvsncFf7NhxRANuZi1JPbokAGkl5BD2IyIHKX7lpLDEw27Or8J9Xv0pAq35GcwAt5lLDwQd--Z9wrZAXHWC-86lKyenZDnhyIQRPvpLAT_fBX0fO0juIMhB4ZDL7sP0E-_JrYftfhE0OwqpgN9iBPf2-hn3PLyfQCBshdmCRiiZpGw5GsCj9M5HZCPtOaF1jJliCyJTLSixE7C5-cqMKn-2c8PsX3e5zv9_QhgjFx_jEjXesIroUYjZ8kDH7e5gf-OU9VZRBaRW2O7BUf0ZRL_ZE_a67B3uDLx_si0oQDbelnHVJTkOsFQmDV6EkPcE3uS0WV9Sq4UpF-dSKifmzWWCrkAou4t1V_mlUAOhnDJS_yqcMjAvvdesAxMkfn3A844xGIKDlIkTSrUyrkrBRTCGBi7WT8lRPYoErs8eqcKnKM-WbcscuBGE2ewyZ4JonsjLhYoURWRZW6sjIBVc4UlC9QExGozic4kkikr5BdSi5E4OFYLH10qQMPggXYhETJ_RWqxzWSjoCncuwkUmuanGRfXONHQv8zFkfKZQW3u9uQtRdKk5xN9AZ29VO9Pd2ol4Lb8Dr1Ht5xJjNtSpVUpd1KZW2YmtLWGJo_nRphXUewjJ1xsIt9ZDIqpiPxfqVyiLqlTRKMdwfO2d2urtUCr3WQGIPIsD3GGfiQjFANsystrM9jP4eRq-LIPsYjsv4j2wV4woaabMuJqZdCCwwuKWwtJYKuaW9xHqPjAOrHW2zR1_X-rFE4Xof-6LpxYUttY8lvldU1cS-Aa1EGL_BggR7Z-3Y29PUrOG-SMT1KxlUxtKhJTZZNe6o0NgN20gfUFZsT3GlxhZCCsC-qHpqslnCVsmmKbitVpjc2bzJ0HZM-2exmld2nYIwu3rTrwg3NmDUCpUgAg3JrDMYDYwPUuTt2LQhOlBSUR37JqkExl8uzvgRl9kX_AL7KzKGGDj2mDtP7uTaOmzYwSmD-MK6fUPE9BQ3hG0p8kcRMP01bKmhytqEqgYNRngKUovSUTem0ZnEYgeViXsf2zv4z-90cwgyxg7aOxVN1oORiiCrrUp2hoHv447P7gLTNsWJ99d4urNIXtiVwGo9yuIvm6mddZ7aWThTCncqf2V3OAo6RqIpMXx9l8JXdNn94U22991Hw3tfGr4WnMArqnF2dlYPf0nhhYfXRGgHoEkAOA8yA4jz9xvzswYbmZ7D_N-l6IQ34oY5VqqXkXUXYq6CmMduAQZu3zw4SLRb-LXMQqOxT6Ees4FPBe6nOt_wS6mwfz4pJEd0adC5QvqauhIql1TkcudY5a9M2rbIdyuWvr9rlLP2hkYKjkMx_qexcej5F4b2q72qx355qNwZSvUfWubH25wK-EOIpzC0-tTCAxGPavbAI6GuwdkK942wBueO-p5rv0Aume9Ab6ZemUdIxdD5eXdXW38tt4-b1q4DBcLsIPvE0slzziv-F5HPd4VuGH1sYf5Nq49GXzVEKSvwkR22H-fe6jLIZgOw6pGSWO14cGEkURkcxtbuLB4mzsioqxMkTDWu6mTRil54Tp2xicOp0y4WHk_8FGb5XPkgTMacdPBhPHrLtWscAUexVxTbYRjTdzpNqZVzXB-UURq2XsWK6bBKrL-UwgXpOth_J8YVu6C7vawf4lb-KuNhTPVrJoLQdlnKkypNeWFUEG5bbxjiCpNxY5dtT7lYC-2m59SXTt0wAq0mQ85Mx0XMlZXBBP9mcHVDSjR2v0-NMcmpEKhG2BiknwU2_lqAmdMoMoC4VWzvaa-bvDdq_RR4k6CHCVoZqKtk6u3m0eDZ0nem8ME-yVS6fc0U_Zd7U-zALZzKl_Ib4IjsfhIus6UJ0n09XK-3L90OHlHPOB-5Om99ZNdAOxzr3LPu8zm1ruvRm4zk-Gj03IaAjKcxutt9_n5vtC_shsjL3mhm5c3RL7vd55dMQj5WBY2vCv9PCYDZhuTfFcEuRNXmafc5cNbdAgrKsay_swtxsDNY5a_ClLtHwCm4ipK9ulVCE7-s2wMTfHMXaC7zxm5y--mEy2hCOMMOQ3enNfRFgP43AWSFUI7ZVfes2-71z5L4OBRNMvKIasGsdcrvn0Pqf_-NSIf7IfmFpwITT1KQdLYxtFv3GOwaxLwMVJ_SQS-l4HiyzE58lAKKxrKHwDn08FH0WslMYmjKYWWfpD8-2d_ebIrTQmVqXxUOkNZUNn_-udhQzdD_phlOPz9DnYSJrImnv5mFObPVl4qUh5X1eCnEWbvgFMsHjzbwvaG6yURXJjgfFiJl1sSNDrHV8ev-ObUw29gCoRsbGgt4vrejAneIbRnoqfLV4eQcD_J9kUxoRpqbvfDgEB57P5RO9IIScJ101rr0yGLasFIBE54IbExckKZyi8yDi-JFlWc99qdjanbp6NHLzGJvHIvGRYOYeEylj9wwBx_k-iQJCcqnXgp3T-hMJ4dZ6s3N2BhwkiRPVWsZscIFYuFPBCexG7sgUocnmLBLeGe4BJHktKxGvs6R53jaGc_eqG2D1QRD3mB58GY6-PH18O39-P5utrtnsCwlN60O-aQ3xD1rXhxZWSfpwsMsXavC6wSPcstXVZQJdB-HvjXOQDcn8FAI7neowEeFfDabrOynwdub6oIGzksx4Tmg1xi0WJPpMlkfOUR1JuwLKUM89sYiLVgosBrGU4x44LCrSnSvoIKWdHkAYO3sz3gwfXCXbt9V1wvodxTHTOdbOMC7OlfCPAkff0G-etDv9s873YtO7xSf_t76vfU_"><img src="../examples/bungalow.svg" width="270" alt="Bungalow with sliding, pocket and bifold doors" /></a><br/>
<b><a href="../examples/bungalow.arch">bungalow</a></b><br/>
<sub>The door vocabulary: sliding, pocket<br/>and bifold leaves — panels, not arcs.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=pVrvcttGkv_Op-iSKmX7jmRIUbRk7TlVTETb2tNJLkk5J19OGgJNYlbDGezMQCCzlao8xD3DPlie5Kp7ZgBQku29hB9sEWj09P8_P3AfZlDgRqyMFgpWwuaooRQPUkmjT8DJDXgrSvzFyJwJlEIr0YGVeiX1CgRk0maVEhas8ZXOxbC339uH-QPaLRhfoAXciHWpEKROf7pvQTpYVFJ5WFqzBouZF3ql0PVhgZmoHIIvhCeymv4XvX1YKmMslEpoqFwllNqCdEO4KaQDo5FotfGJF8s0u_j504f51bwPQucgPeBGOu_AG3CFqXv74RRfIPjagDZ6QI9LJTWySmYNS2PXDjKzLo1DqKUvSOvKPmAOtVDqhBWGQPz7b_-E0qjtymh4uelvX_GVzkeQEUolM-nZiPD7b_9LZsk8SYRKZAjCouiDEgtUIDwz__qHdMhQe2tk3gdtYGEqndMJC7MBobd1gZadQJRCuxrtrtzkSYUgPLzMNv1s-wqsyGXlSGqwxC24oM8CwhqFqyzmIFxQQG2hlFf_c8Bchc2iASKTq8cCN0b8NDs_h_np-3kfcitqTQwFeFshXP_3-29Pf3pH3NjKNx_m8GH-0-z95QWcXcPF5Q1czd__eD676sPs4hRuPsxu6AbRfbw8u7gZwgwshmCIgQ5mGYJ2nSTr7UMmLMf10lSWCKR38IDWywwdWWQLb-Hfvx3A1b-5v1v_cvLq2wP2nNAgrRVecgLpar1AS8ZfWZlDJnRvn9xt0Tkmd4Y5O2VKzGEpMpGjA40PaJM9G1sLvfWF1KsTcOg5wE3lSZYreAtH09Gotw9Gg4DpCNbrcCJFOYqsAG3WkiQiOsB8hRTA6GAhsnu6eEiGIWtTgHAOZEIpx3_29sNj0oHaSr0KyUMCdAilZzagjLl3oOQ9Cb6Wzot7HMK1AU9p6QpUqsn1JPBkcDiYgreSUx6kdh5FPoxFY8c44DyWDg5JHpFZ4xwL83o0GkFuat2HupBZ0dunQ1IUkvRBaGSO5EjcgBI6p0rBCUDmSpkL8HJMHPtHo9HoFbwcj4nBOHyZdv4ed4jC9cnOE_yNmb6jOEr-NcsoEtUYs2Tp-0CPjGAD4wP63zygFUrFoEqSx4CKMrsC0QdVBdSFUQhrqZRco-e4ISPnaCnuQsxUPtUrL0oMlXkGDjOj8yYdhG8MVwi1BJcJheAoTqV2MkeQnqoscjtoW4CwFBBINTS1CAffz28-zecXqaKehIQqjdTecWRGI1QebSfBdN7UYKk1a4yutw8LLGS4t2bLcFwaG_wfrRKs3A_Cc4TGG0H6Pkw4WBDLIVzLDdcjoXr74EpzT62s0iCU4TxA-JuR2oXgEbAWzmi7hdxWa1jKkCBk9DxX0ZxkF74tw71SWA-1sb4Ai4Lrr69lhkM4C93MSu-Ra9zlxZwbCIUEae5wLVM37e3DnbDZHeeug5c-FG_qcJAp43Ag9IBqLHWnE6qldDEPJTXJQkwLoR6Q01W6V30wVJFEaBRIXY4Oj3WQ7USKU0RS_mb3w3AxdlYBS4sIWWFkhieBZ7S05mYSQ-qFg7OLq9np2Y_XfSp5PtroheseHJ-NXUdql1m5wDx0KOETsz4FmKmygscNpTgKyWKUxCkYX8SwYWtRsHZGB4U-nBQHFFhQzN5x24uHU_frGOGOY40zTqyxI3OsNkl0Y3Ophd3CzGbFudAraiRGP6CmfhC0ENxfX7jQjolYOu4B5Pkdg_SbNLBIcRcKeVBxy5wrSiLhYHb619kP84sbGmO6ilnB85YvhCY9qCu4wlgfGlrI4ZB5SxozuB5SOHiYvKaKVArnW392vJkZq9FyI5xMpoc7TgVHmpjaPfII1anGJ6nGkyQKxUMcHS060p-uVprYYBwxUuJLz1Yhf-VyDbkUayT5o8Z3sRlxY4xtsywkl4e2ZGWCMsOUqKVehbpVGifJR8isjQ6aCA__UWb-u7vk51qo-6AX5-liC7OrH-B8fvH-5kPq58fDyWTyDXl1QlVmZZGGWPf3SljkhhedFIoGqSqSU1MFoaTiVk91PZVlT-6n2rgg7WYXF5c3s5uzy4thbFrjIdvEgai8Se3jrglNrbbhztrkGAtSEQxPpYSzdyWpNBA5dw7JAcwfavbN_JgVQuo-X7si71GLKdFCLp2XOvM866URgcxPNztrgVkPE98bjlazZnK2KTN3JBpSbRMbydO5khiLchhxJoNg2qbahwhMfMPwTjqmnktezuUatWM3w_c_w4fZxekQ5jrndgSXV6fzq6ZKlFVsUEC52Nih8qGHtEsJuXBJ3dVW2nUax_n83Q3JsBZc0GmtGXznDYcJFX0ElJSeiXUppOVxrBY2b1tgKo1hEvaFNdWq2PERvLz7dHt69l-3ZxfXZ6dzClbu8YnxWlCtxIEoac0QC2rmtShfDWEWz7h89-56fgOFYFMvEBZytUqFQ_ow052E0lKpxhhxQHUx9Uk-kvaFo9gONhUr8qbfkfeFY5cPcOORCtj3lz-x-7gVxU3AlUps26EvUyisjIblMIkdCDWbg2w6Pg6NyXlJ98Ok0gmJZqXsNz2MEinuP2thV1JD2IlEGymwQPKoCxF7MISL4DUoyEFUg9KmIODO48bfcepZDhIi0ZFeI_KwiSedIaWVLW6vcS7kYO60rGRgMoET2yjNhGb2tFxyFvGKyO0E1ZLKFzUW6gxXl2enQR5WsLsbpgpRG-ua3bIMe-eDkIoDhqdQttuABqd2wqOx0zXFjOVNB3AJXVSK5hXqJIm39CEHCqkCIZUIqtsD9kcK9cswNKYS32-G0vaEWPVfuCY9aw2aWnRtKpXDyvDmEUZnNlBJtYWMwlSLbXAj58td2K_3fv_tn3u889KyetfvZH6aI-NkwB5aSIeZDzzp9Jq6W5_sUYstLNDXiLo1B_fZmNqJcwiFdkgJ5RqjDzg-paNpEzuqi8oXxsK9pkbrzBq5X3TZNv7NDXKytPNpKRR6H8oKWkk7N6MuApzkDSwzisb0YBcatjEQ7O0fLF8vD3EvTEQkZYEbeBCqQp7Ow1LJ4cTrCG8dS07ZPpQmK7AfGzoP1Fobz7sySH3vhj3GcvY-xI73MeJOe_CPHkClycbrdQ_Cajsd9SDuJuMT_hIKflX2AJ40wl6PEZEnitD1fRgMBoOwm4bsDENR6ryD_8-H-X0S6j4ZlfghDVJx68yUye5r6TCFUylWTf_i-SS1LFtp5jYa8JrD6g2IVZ_LxGA8aS73gb8MDmgjjZQ1EiVfGRwcE6kzVbrOjPnqYHLY3OsDfxkc8goayOnAOCqmiYlqYv1obgqBahwy53YNdTtTaImW4lKsusCe6CIx1Ll5QlSoV75w3JW0Ya4xOlsmIQfXKLSDvcdDVTDj3rAHsWXkbwP8QI3HSmPDSqMJi6HpmIJsd_OPF9rtP1yYPvo-fvRABwnY4dBe4eWsB_BrJ_xSjTjhtFpWNAvxNtLv7oiUA5017rnwS8pywaH1U8btIynL69w_uqK1wjNMN22udbeg9n7noUcEjxWicI5r9eCPfZjfnOYwnq9CndK7G0lKLarRcbpuAQXcwAK3Ji4PcUwkpp1lkWeFsFnH4uzCnNGgGmHzI3VoxHE7QUX63SI8a2s2NbwcHxxMWzipgy39-oSRxi8yGtGzh09xqWcY1V9idNTy2cG0nvKpv6jZ4VGj2A4e9pSP-7o8rN0jLO0ZRv-ChRKnburtRCeNA384KLvRyXOFzN-mpbuDmh8_myYRyN-7Cg_staTHEyKtHFLVCz0rcV9xXKQXCZ9HJ3fjo406Tt50cMChwsGBhgp-PFlJWgp3j4bO0Z_DQo-6B7dSdA--9lUuTUfhg1Zhs1zKDHePrdtjP4e6dsKvI0H30BsUcGXMOhzL9B1tc6kfa-s6x34W4N0J11aIXW2Nxc6pb46bU503Vqx2tXXwWNtnsOTH4d0Ro3v0XHsrdBZPPyIwZzw-ao6nyXC7ezg-8fDkabF6VMZGzx_-PoAZ3fDqqB7Dq03E0lgvlDt5DpqJE1IAMb-WiPEpUqikbOmgOBGTgVrmvoDxIfeqXXro0h9Mv-EZ-gv0dZf-cDx8_fromy_Qux36aRToC_Q78hx9VR63o--bp_K0BscYHNzqVkr8Qkz-WF-mqbBh55TMCWydESa0JHFoJUEXlzFX0-IoYDw8hDUQHObRDnLpsvQiJzXmdohLqxAHagCBA0bhvNgGVOAvtHjT0VKv7sLJfBKvPAEj9gQTh4nXESwEjhdpgjKAQRFkntI3oEuj0z1zSssdby7U-nPaYGjEul0LqSEeTyqHCZNwUcqijgOCeUDh0pMvaqlzUxOPWuoYre2zR9NRcvZBcPYjetihH4_as56nr3fpjw6mX6R3u_QHVL--SP9I_uNH_Nvga4CVP9V7w4b3BP6Nl7s1a_DdTseKUF2cVpm47SxE2xY72CFuNVCGAI9lZbX09Hr2T4y1HzvYjQOLy4QoCp3Rdh9-afByfvvxfPbD_Pbj5fnPEYnRBOhFiC3QBnxJMN8G6nrFA2_AP-hVzcB5ETDcUmKGkF4iCQ1i4YyqPMKd8Hdh36M9I4AcIrtnxgxet2gDiXuXID6a0RqgnPLTgcIVgZ8E2O7AVGnxkz7ke8IRm32ZfwHA6Jnx7dWAHAPs81MzzeDwQCi5ov0zaCTpMAZhEqjegTXTO9AksoDr88uP89OIT9CLBeJM6b4UNr7laEA4GwF4NglPpEtpXQCzSE56jA4ewvfGF7BAzeRhWXYi6DrmvZ1fxUSIUgReziiZQ6W9VHD36fbdj1cXZzc_Xs1vyRa3P1yen59dn11ecImzpC9B-ekXAsya2STYkF_Pdczzl6YcFiK8TIaswOwe8yH8JyN69EqVoAHGaxLOtA2c-QXB8pZVCmU3gDzx1XwLFDRw_PLWIf02INCmuZ2812aOzN8ub3N09xDeZaGFbjDFeuJwtaZ3QuNuPoKTvyD_tZm2E_UnY--D3fcoEFa3-ul5xHT5mfPiuhPPCVWbzqGFefO6Pee6QNq-4yGufnoKveoF8Iyd8hhE7aA_nU6psDDPN6PR5s1o1I6pRJvExqccPQrocpwctww_wxHFHsGtzPEZGYM3w79hVHszHfWPD1sZyQKbw2mj9_cd07pnZGSXdzi-OZyO-vxzhn-J4w5Deg9ko-0mpCpzYSbT6PWlyCigo7Wfs1yHyQENwdOj6Z9hcjj6iiDspOcM3vKYTL4ixw4PQi2lVxjhmtKav2Hmn4FI-TYD57eLLeylF9DxuvAIewejg9eD0fFg_HqPkZpfe_8H"><img src="../examples/hexagon-pavilion.svg" width="270" alt="Hexagonal pavilion of six wedge-shaped galleries" /></a><br/>
<b><a href="../examples/hexagon-pavilion.arch">hexagon-pavilion</a></b><br/>
<sub>Six polygon rooms round a circular rotunda:<br/><code>room … polygon</code> meets <code>room circle</code>.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=pVrrbhNJFv7vpzhKfpAI29N2LkAgI3nBkGjAQYlXyWg0wuXu0-6alKs8VdXpeBESD7HPwIPxJLvnVHX7AsPArn8Qu9z1nfvV7MIArKnA5JCb0oJHa0WKkFWolNQzBzPUaIXHDHJr5nAxGkJq5gujUfs2LJRIMQOhM5hLa43FrNvabe3CoIGSDnyB4MQc6XEdCck5ujY4A9KDK0ypMpgiVFZ6jxqMTrELk4bSBB62dmHC5CYEWZgKBjYtXgs9AyeWRET4NnPiC-kgl2pFey6UQueZc4UeAe8FvQOTt3b5kYXwHq0-YeZhJSKUWvq9qg1ZG2ZiqnAf3sPnj5_gA8SX0St1tUGUviAtBG3tJe1kH6QG6R3jfvfr4noEqTE2k1p40tRCWDFHj1Y6zGC6hEpmvmBQ1kpg9LrXhhfDt-OzNvT2QTgoeyA87H3--GmfYIUGkWUWnSNZ4Hx0NR6Mng_h88d_A96hXYLMQGonM_wxfqeYmjk6mJS97jOZ_TxhVZiOzBxYdF5YDwu0PwYqtfNCp8h-QlZi1xEWwdgMbUfqDBeoM9SegckuJHN_JXPwSrj_ElyARaHAYq4w9dLoE8iMseAq8vs2FFLP0JFD_RjTxGdVGIWQS98xJXsdAr0JzHTkXMyQHW1cWETyV4o0MaVn6DpFJElZGesLYjOTegapMg7VMsTXm_PLy4vL89EreDs4v7yC8dkQ_jk6H191YVLLPKmFW8euTf7Agak0GCtnUrOCRWu3CWL2JgqfOsA9uTC8HFzCPWA2Q_aYsk-PHB0mCXkjcvCtLvSSx0nShqqQKfnpovSOgt1ovvH54yd-oAsDRZEnPMlIHEb2pYOqEB7m4pbM0OST5t0JOzebp-zDHNGDMqlQnfvTCrxZfajdR1qYCl9YY-ZsV7iVPi1Qgy21g6lIb8FobziiXSEsEvRCWL-ESigVkgs5F_052KSYrFNMujAuEFKjHf5Zok6RvtXGyzofCh_zjjXVAwe-MvDycjgMKcax8afGF_wIowKRIC5Y8azToKElTPgSZ8Ue5MZC2WvtBiYP-U_CpwRFdKSOWs4yhUEmQqGzicwnMfr58yoLsvEExLxQSZ1R0dAsSWCLcLSpCrQIqBwGNyW3vHj58mo4voLB5RAGl-fjszfD8fnzNowuxjD-9e356FUXJpzNHAtBOcpasWTIm_5PNwc_3RyySgRZSks9a-2CK-dUtaTvNmUhFVobDzNTyyBgkhs7gT0WTjh4psUcfw5UyFMpM1P2kLlE2yYLseZAao92YZSgvLC_mX6U1NFCpbZGqf9mYzLJlAK9EHpGZFka5j8kVYomQs49WoqBublDR_qjoDKVXinrajx49Wp4CedXXGqfX1xcvjgfDcbDVZyEVO_ASQ_HSQJ5aX2BNlQcLnfeIvoYeWA0u5p04Ary2DkK7Ro3DopdBe0STiEJX_VqR4_HV8PxPwbPfwm-zWFBriCUcuC8VApSI3VKejd3aIPknNpYN-wpx5QQnAEUaQF_lJrzLmRWVLFQF8aSovCeCp2xYNGXVpPnicobjog6DaS-FEotoRAuqO_67FdW4dvXgxHpb3x2fsUfultNjnRMkroMVjLrpTEyZz7m1pX2Tt4hVe7YSFBmqArjKG45iViMsiucSaqowoOAP0thydImD9WAvWEjbgVzEDyZ0oS3QlI_Rf7L_p8W0mPqSysUUQ1xGlJyqApTJM0WRlNfw-xKD5k1dxy6rV1QYmlK34WXJDKzG-BzeYcnoOQd3V_PglxXNZIfac83oJIxB82ogVpS-LV2Q9zjRmZkMSlk4ah7CPOAIWac7RpLTUupfBdGghoFkwdtGpt1YWTYUVq7oIW1pkJKV0JDr_sY5sHhPMkpHYuwkxnkWkIJSircYQ8LpyHgmPtgGSeWsf2iekcJoE4PMfiCD--wgZyBCSkfMnSplVOETucPZzSV0oWxXKPyRqHU0TSxzY0nwtvRK3Jjsi04ee8RNZTaTJ23ZUpttBJTVMF1mr44LTC9bZN6OUVXYum6oTkgtvNV8tGsu3jXYm4swtvz0Wj4Ithqwuiw8_njpx1ugu7by_1Ju-mrQ_Jv7cLzizdvL0bD0Tj2AWu95gnlRql1zWvMlkZqD0reUplfgiH6HDOr7GutDMFCDmlNOQu-k1Pj2m4URAJutBk0Y_i1yo8ZLIyTnBqocOUWsQuvsC6ZbEIrZ4UncciJOGRXAdJ8RyoLuWHiC5wjTFWJCytpnmChRoM3wxcQvxMudDUitm_pUmjjlwvydIXeY8iwtde2WePksqaGj5PBBKbKpLdU8-cU1kLqbotHn51xzF6XptqB9y2ICpjPWwC7cJSEEO0lyUkTYqyIYPNeklAmT28bZdYtJpfNNEwek1yVrpiANwwaGh-yp4VcpDRLhDSkhM64CBVC5R3G1ejcuit0WwAzKzM4SloAmhNPuWgBZJKyX0nN0h1aoVSrBbClYzpS6MM8AgCn8CRJkvVWeXetPG7MiRkufPEUjFbLtQx6J9jBAmqsRnDKNXATNeCEgnECYrtuelyEbm-rYkbk0IoQv79Ro9qG8O9xUr__vZbsugen8fHfkt_rw_7qsNccHqwO-83h4erwgEF34TI0OHV70wjv2DW5HcTchxbc5KGQBvXpMF1vWY_o3BCbSf2B2LvpwUO47tVHxNxNn4769RGxdnNARweBsU6n09mYdfnkf3q1_ma-bpEViQs2MJzC4Rd-w0ZTiAtuL4TO2pTt6DS08UFzC2V8A3Y2eP36BZxC7_HXwFJrnKNIUDBFX1HWrpMVwbs1nsZn13AK_X6SrA6HL66J0Qo64YHmm5eXF6MxnELG3zz_BTqBkRY_wZ2zzE5dgUrRQdP4wCoe-0cJvI-rhL0q_pvt00m2H6ZC-LABV72jOYc2A3X-WIOjJPIe9ohlxuI3xNr-Fyikjnf6WyhJvLlXfQvC_T0EPAx6aaBWBx-Crriky-x0ihmP7z6qZO3l5L8w2OI--k4sh__AbKe-1KNofpysbpYOHUwxIwKblIIS6VKtrU1K7AqRVE1J-GJn7RI8hF4vSdr9HlEMpAi29FJJv9ygx95XSxbUuUGvgvvoxdBIdiaU2qmFYIBU2rQMk8sGet3x-S9V3qAHb12hv-Y7oZOo4Cfot4-f1JpjihE0tpDBULvwkjtI3qaYPF_LsDRYxVGqaTKfxgbTZqjDHS7NTsksdhjaRFyFIgdXIS5CrYhGg1wZY7v8UADITgM-2_tRwoESasiTozhGh5DjZU_gKoiyAWJRWGakVlyvn7DPBaweLz7WwIhlzs-tFQytsbLT7B27rdHQRJXw0D8ImxNfACWlNWammEWZJ0bDMyLyM914tjDu5wn4uBNR0lP1bfqlZoihRG0WyKUkDCyZDLu0CBsWZ67u5bmEXJ-_GJ_xhBG7RbFq_OJzXJ2JmwcOUtTeIo3D3a-IS04e3KbDiooOvZKWFddoY1124QsGrAWQ2anh59b05wj8SaO-XpIkMaWG3QQlH6nfKXkXAur4iJ0gvlZcrNnv69f7jRRPkhpiRfPb19nmTSbo8Pib7H839Q0dPkrqbBeuH21dj3a9qFsmqlyh3-HBQHAbHUos99thmVNTrJsLbuv5biHuEEREXY16Ye4I3bxo-KUJfe2ZOKbV3wf3kHmkfnoKvVjktyUOD4QUFTJmVHX_S1V_aLJN7IGny9gDn8S2ciEx7NvmKFzZLOVJJ5Q2HoSdH4cIQb8cPB9GyL3YQ-_H_BPWGLzbotjg2Fs1WmAsiK0uOsicl1ZLX1rklBT8IdYv2m7z-8Azrfu8mXe4u2PiNKUizwIhP1MQ3ffI5deK2teoVMJmQP9YM8UtKmE0iq9AhsGPCbtfx9AWII2zaCH-IUB2zIDozSIwvYX4JEnun8QWaVsNwkkNEP98Ba_hcovDw6Ov4lVpcKXwR8wE_W7AoN2gVapCrMvj_lFAI10--itxTS4Awr9SrzYlf2EmxntM-qOItsaTR_QfNWa6MrnYqX11vLFLASszdFvLlBOYRBEmkKGlBdRafufJqB7_ImhcN3V4VdbMNKuVNQ8JqfBCmVlJUSDvWdqp5d8d6jVIboznwa0bcQc05956swAxLT3vPhiKE4ep6zptnMIoSTlAw94kfUef34lJG-r308n-01j3ZTarGaeKlLm6c7elfhB7GKSGPlVUfuvtB9fz9XyybTWpbwHqTiR8rF1hvUbjbE5jR6_2iePHR8nKzF8i18JAakraCsOGk30L-dHhUbLyNppSv0Emfxc0GRUKP0DmyXcJMP1xAR7_mADBtNHCPyDAce_ob5Brzuu_X0Ql-ehWrjjm3PNhbXitf1nr_F-vVoiMZlVV_0b5rR_LuIqUfUhpWeLgpv_546eb_sPrZgcfvmDom0P68vDh9WG3WcEf8nJtGRtlKpG5ErOna0t8agg31h4PXNNic7x8x2_EN712vVXZ37rRb24k-2u_sMadAZ_WPzpu3TzYvnkQbh78Ja3Dbe4Ow41DonW4SYuWTtIrjO3Ewpo_MPWwQzvvTljkh4VbKJS89X83XcJO_V8H4jml7J1-0j_uJI87veMd9pwPrf8A"><img src="../examples/terrace-row.svg" width="270" alt="A terrace of four mirrored houses" /></a><br/>
<b><a href="../examples/terrace-row.arch">terrace-row</a></b><br/>
<sub>One <code>component</code>, <code>place</code>d four times —<br/>mirrored in pairs, widths from a <code>let</code> array.</sub>
</td>
</tr>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=rVv9biM3kv_fT1HwYDH2RtK2JEu2J8kAii1kjJsv2E7mFoeDRXWX1Fx3NxWSbUmTzeIe4p7wnuRQRfaXJMt2ZuePWLLJXxXru4rMKxjBvwYBrKDfgxQW-TSRISRyqoVeg9AqzyIQEEod5onQoFFEMpuDViqF__uf_wUbI9y8G49v26OPl-3b0U_vxzeAK5EuEuwcvDp4Bd0OXPxy_ev4En4ef_owvr3-ewduY2xCSQMCIp2nb0DAhH9FNBOcwExppjJLlNIgiJ-DVwAAk6VIkgmoGUyEDieA0RxNuRyzMFEm19jirwshNUw8Y-Zv4rdcaJmnHaHDeAIys1pFeYim47CJQWKHGLv6eHNxffXT-BJkxljdIazoPymEmFktEpiKdQuMAmlpgxXZHDMLVoFIEpipXNMKh0xMGz4GPqBel4sXSmbWycHGGk2skuh7d3DaHyqdoQazEFmkMTFEKkHxgMbBHv2rewJpD1CE8TFMMVHZnBjIlBMwEQyF1mv6jQljjPIEQaulU4YTNpFfamktZiA88Pjq53e3IHRoQAsbI0lXODnYpQKDqXSbDf_OxGKBkCFGpgURJnKKWlhM1m_4zyITydpIjz3XMoIpxjKLYBKhCbWcIrTb_zAqm7w2MPF2Z6XKJqCFsailQZIRiRGmaJeIGUhr4Nfx9e3Vxfim5aCN2mIvEWsQsIhFZsm8YqUjMFYLOY8tiFAr445QykvjQmnLv1uK5B6sctjSgrAwWDFdq3OEBLO5jTswZqx7xIXx6nVkZGZkhE6bIkRCMFZkEZtri4g5ZFpweT36cvXxZ9KFjDCzMhQJoGTRL8Wavc5hOyi2GGJC6LBFjIlsDV-VSp379Tpw-27sfLQDk4VYoIZRDxIiH4oFTuA7mJhQJAjdN70gmMBMrrDgX2SZsqwAhgYjvyJ8-ui9pACmA1oUETmjgJkWIe_gb4MAUpjmMiFv57MSudIAVWqYgwTnmEUTBzyTScLCSIWey6wDPykbgxVT0qPQCLM8SdYQoZYPGLUgUzaWzuBDlc3kPNfoDM7BQiKN9UanMrZ7WLA8kwRiYcMYPoxux9dXo_eQG4zgaBKqLNRoawHIxJgkLppEOBN5Qk4bsoPqSn0Loa2k05tjPiuRI1KLRIQYkWxtrhEuRrfjnz9d_528yUIsSIuLRGRg1ulUJazlZdiCqTAy8zZ9L20YY3ZnZHbfglDlmUXdgpmW0RxbYKx6wA78Ysj_nL0QA-ypJDkIVYoGVG4B04VdO_voO_sY_-fn91cXV7cuVsPF6P379qdfbm9I6y4IKUv65M8ywQ5MIpmCFpHMDfxAgryK3oLBeUrR7IfsrVcl65uWRlKkaFHDD6T0q-jtBKy4R_jp0-07mKNK0bK9RWBxZWGmVeoCeYIMaWNcQyZSOql3xOuzIAjKQ3IwRjaPjIwXNNr1AiPHqgGRWzUBkVDiWYNZZzZGMmfDOromLTnYy6ub26uPFxz14CjCKF8kMhQWI5iuPZnv3Mk56ttYGkBy_Tbt8LHUWDLiOVrGP66kwRYRS7aKKrEqlbYowTi3S1WEMM2tS3JmwvbApND4wGuFZcGwQ_jcEnttmRjRwlLlSeT5cLF_KW3ckIZZsk2R485ahSTXECpjC6cqoGWCPr-pwiFJ1F9Rq7aazQxalo6ijBjaFu0IY1qOKxHaZA3LeF0aZkgpRMuFz-Rf7i6vPtxdfby5uhxPQOniN59-HV-_H32eUFVQJ0T2ZCj6fvroDi0tpCgo3Rtn1pdIjljKByZfVYYTw3KMMEyE5rjBdiKzGWpNzkk2t1CG_bdV5UwKLUT-4FVhqDKk1CIoOhsXaG5-5ZA9XVtsV3GbBE4OZ2NMOzByUW0NIopoMTNl_uu_J6Cyg1fbKbA0bZNPrbIigblW-YLY8aUI56oimnYOOIIcXvvK6pr--N7Vcofw-wFAnpHQ0vQA4BVMOP0OggnHT-gGwZuNCMaS6wUBWXh4X3FDgRD6QcDWL4qYxqA-zE1mSW7iCYi5oNRQ28Z5ByidQKfTGQQQKqUjmQmLcNTvkUO3oTsIjjswcgWCmjFyN6C1ZNHELa4WGjlhC-sSIXHnLT4TCx-oXLCdivCeajxV5PKkc-Crj0FwALCdFA8AainxACBT2saQLw4ASveh6o4X1pPZAficc8Bct9vtNlUZeWg5JzkhyAwmqaBqRiRQZppWXfRewc1M0-Z_B66KBBn96OBwRVCcpmR4n5Fc-kEAWxTgdzgKWsExHA2CIKh_YsEf01_9JyqeEf5wh7gtir2FzJz8zBtYorGwJDv7Z70Ohn8CCv-XTo3T5R1vKE9Y45Us7Hc46p4WPLlPnpM_GiCMvQek3y9A3KcSpDzIVKxfG3DlHh-ljHu-4s-cE0ZleVkU8c3jaJzdGXj6QGdOso6dsx1HikWS3GVPA_VO6kj-mz_YmLPGA2qLK67-l1wYZi74sqm3B4FvMoT1mZPj3VGPTKDVHTIexceTsyD42_AkCEAaRhfQb5-0BxyxKbORZ0S1lOSSn2sSnOH4ktSlwg58Ecl9EV9p_Xh0c-vCBTNUN_RJGC4noPPMODtqv_W-137rTK79FozKbVxkmEVuXd1etk2eaQu9wV_giHcft2AQ_AWOCMHVZaf0NwY6LuoaUslrA9e_fPyeRMe5nNKZnOYWqePywDr0BT9c_9XGaAVwZBGW2C6TijWu-G9aDZvYo6o-4FbOKdgphH_DdUjv_CwIWudD0lJRd5EWaysGlYk9siLoPYHhTM0bwx6MHtnf8T4-vIHuXsFn2YdRl8HGCm_yXIFQlDG-uBHQhxSENAmCykqHJmd3lWEiMy4euUmGFKk0c72cKNrwjYjFYPt9M2h1TwZBFbX8tz92AZkngE4bQKeD0sErpFDM8A5hb9w5OSlioPu0kyV8xtm8Evz5XKbYB2aeAXbaADvdAWasmD0VWhsx0IOVEbEOlqjpdP08sNMG2OkOsGW4ZNnvBTuvg7lvOzPZMkyfBDsZ1MHct2ZG4_pCrLCoQm-vRzywKUoOrhmpiMqS9fc0ycv1A742hUtJDmtU0mBmiAVfXxCiD0crcpCgBc4qwQkLnGUBC4uXrYtlxCWt5h89t6zn9_YaHsy8c9HUcoWta7CisnT39c4z_h0AfOW-yg0wDz_zz0N_BDdijH7UnGuBg4zdSKs82OB4s-LcCImYYgKHY6psshDhnUiSQ95LIwIDFFPWELsasE6jGGwWjSCRauTYWjgrqNRL9sP6jtMe7WCCO0iFsUwijTybqQIIz7_4OHTAFWukIHThd7w2VWfA6Il8oGavie_ilhdX6fsb-P26uL5Qih7RLi-rQly1Ud7mIcQMS52U9VtFpLt9CDGrwdeIRDLbPgTWD9EIaY8dYixefAiOM81DNAxrh6Qu4D1tOtw8xONEluHdckNSPjYwETbeAdOoEfmiUsy2iCzDbey0wj5_HvaHJvIebFFiN2IaYw-2sUdhiMZImlp9uTjcxOb4wf5urAjvDRze8M9tf_d_d-b7hGt8WmAGBRDtOKMQ1nVFChM3Vmkxxy1_nzUjyp5oco0z1EjhpE7I-fppdwehxlFnMz7pbLbzoLNZ08ZPN218OKhxwjjwRel7zTGH6arZTIab5_NjR6e8k033HFZyrLsn_IfbdVgozqNsRP-qZn9-rN8Z_V81rmxqNzBc61FfyplXWDd-o7bDTy9KFiiBauRZrFUwRQhzy8g21iqfx25SSbMGU159Ua1ajkWKuwSX44l6HsZ-sZ8huzbe9RuMbTBUfiboBnX-XqBo_5XSS7HuwJiOwZdYZXfn5ohrw4MmtcDMd9z-IylPcb9B5Y_KwDcfbCPU_QAsZWRjGhUEm9t8T-q2-S905xHs38bUsi1qvSeo-VbabfNfnkttuUWtvo2cd3Mb9YB33aHbxi0lb2NvrW8rrUrTGt8j-gJDq9wiCZsURLDRXSpkBpHKp42U76u1CtZZh5vbmKUb5VkFrjTZqYYyyVcMk0zPKnYf1WCZlXgr99OsjkF10uEj6nCBs9haUD3hYPa4bN22O59x3dai0fCqeZzl4qB3ZQ9X65ye3k2dUZHqiwPXSA_2iss1HcX2-m4mfTbYYRsuhJL7G9QPMnTuavyNKgXBInS6G0FB7n9P42syGjVzFuVoGr6qTVC4YadxjS2bhutrQ6W1jPxtIRftapk1CIMqJpys6LVws4fKQgtuPBdbIuqeVCZFRReYhG4tNQW1BhCLukBjGN-WNpTkIOomXuWACqs4AbmMbwr7NZfp9na5jMqbDOFK2rsGxvDFGM4CnMfwmYo-lD1mQzD1U_GWBpSr0xik6D9JvIPKd7ZRaM8mSLoNcvoUSLoJInZw0g_2nIf21FL0PBFf6a_tb_pHra_MIrVkJQ1rVYTnw9leqaTmetJgueEZ63vdrfX9vevPX7a-z6Xh8_kJWs4en4tfGnC1vrd_vW82nsmPd5JgUHOS4ZPre_X1e_kf1lLf8_XbyJX79Rtsrd-vr5euH26t3wgizfUnvSfXVw5FU3qu2WqNXgv4gch07X766o-nFftq3hEYmc0TbFPDgGv_goDryEiLpYEpDUndkwLzPd2q3tyOrq7vfvn4YXR78W58OXHvR9I8sdKDMPBvORr36COL_EB7JjUNIVBz3WMs1aJ0A2Vd5cNqYbfg8qJoPE6CYMXNQSS1uz7DBB-EdQEqkbPa9n7A28-qzrDXC4IV_acmvpm0bbpS_eZ49AqKqYt_WKKLNzrF2Jjf7tDU2LT4sRWvrV4aTPmCOEGhyzcii1gyciiShLksmgMuoMpWgyQ4y3Um-XrSvc5wcYskQMPxY99e-TZ1e1LEmw4fwwlc69orJXn-LThnJ9-Kw-fqBWclzlPnIiCyEXKFoNMZ-Ia3AievmpXBoOWy63cg4a9QOzZnutWwIuPbbm5DmyRO9pDonlXo5OUtdu9qNOKmF5s9_i4q_S0qNSlVRPwQ9bzyJDrlqlcjc1sI_Jlgvf5LwZoiboKdVWB9P74psD7L0N26K7Vb0tvKjNDcuxBwUhO002uNEuUomqcUlC7R3B8-H6rXC56Eeom-dlDY4LU7fLa-tsGGzwHjYUpNZWomimFUz83ZBlUwoSJhdV53BqXXMMUsjA8fhemecW4LalF5EwaFldn8cQhXjr0Ywr9wKx-RcDYtxxH-KRDXCYxJn1anFeY4-y2XWqI5JF2WDXaFT9nSlqfkCHUe1CMUo-3e-whvvg_yvPUf5e0GNd3Ye85ol8twF8KKRM3z6qWg4ce01BxOCGnypnyOt9A8xHKX5wsblx0l81K-iSkmTfTi2aJu21y7Jw30HLC6knfjseIpXcHGY4nKD3FrQWDYVOhnjYvDvZtPhi_YXH_62JS5b-n8u8NuIXqOWCzcqunc1p4bSj8Djjh8HM69wITnww16--D4ISe8AG54tgnXwFuGTwD1CqAuZ1FG8v3on0LpB_8OlJPHeeFXsZu-x1OPQv1nwTdsPm9S_pMHGNRR0j8Jchr8G0DOHudkpzDcPXehh-AbNvealP8k_8NBBSKew0Fai8F1DkQ11OX5HHvaa8Pv_mjg1qL_s0Dpe6sWIKa5pZzkbhC4LTtKhHHXBpkCGUGqHtAcN2OkjH4M7wgPdueIx1y4X0sVq73RpqTQexGF0_0U6ncySM8rExlK694LlO2MgSODrkeK_XP_4kH4MWw1WLUH4n4-XzAV-L-Wb8LLW3Piw0qboK-7Flr9A0P7yKNWXkKdbnY3XcPhSIfxe-HKCICInpQe9oLesB2ctbtDVy79cfD_"><img src="../examples/library.svg" width="270" alt="Public library on an A2 sheet at 1:200" /></a><br/>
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

<a href="https://playground.archlang.uk/#z=rVrrchpHFv7PU5ySfliuGuQBBLpUnColwRvXeu2UbG9V9g80MwemV003290jxKZSlYfYZ9gHy5PsntM9FxAg58IfA5r--ly-c8Wn8KlAePP57v3bT5_vxjBXYuEKuYJff_kPCPBr051hbo1Z0p98AvPSaukKzGEtfQG-QFgXRiG4zXJmFGTCC2UWJZ53TjunMH5AuwHjC7SAj2K5Ugi5FWsHAuby0ZcWwVi6B6SGlXBO6sU5fCqkA6MRpIMCLcKcHirCWd05jbc5-m7pUD2guwFfSOs3XZSLwoOZ8_P8YdP1hUVsZMvhXurcJSAya5wDoRTM5QN2TkHq3BgLuVkKqR2czYQvEriXPitQvyq9VNJvEohGSUDJB6kXr3KppV4kYOZzmeGrpXTZy3N460kB0Tl9Ykiwgm3iC6FBgCvMOuA5w3JnKJXUCzCaHvGgy-UMLaHRX9-8-_DhrnMKt3fj2wS08eFMpd4NIJt9JTHDYD_pwJklrvmDAItCsX3XplQ5LEwCQueE0jkFJbUPd63paic2dBi6XdAmYs6VEd6RtiC9g7VQKoGZyO7Jaz6oEPSZKUPfkg3IsAkgHRSQKRRW6IzdnxmlZI4ucErojS_YmiTTVNisgAehZC48QrfrvJWZn5J8BKID0d6Ykqwp9cKBN6RgzuKRJM6UNsMtk9PXK5kR_274PEDvHN5_gHe334zffTyH20C1itZyoY1FB1MlZqimHB7MfWNzuiwr6I85uszKGZ69nJLsDAtADiLBAJVDPhmdbLTagMdHT9z3RHm6k57MzBIdzK1Z1qZ05wzXP4e_ffj4CX54O_52_BG-vb27-5Hk_vj2H-NzmIoF0dazR-ArmX8Nv_7yX4L_ijC-noIX9-i26VLLOTfGr6zUHs4EzK3MF0ycUZqCUEYvgsaEPNvAaJhCjrh6yV7K0cqHCGyNF14aXcNWagSaOMOx7z2HIcdVAgJWiiieAwUchwnBCgq0wArpXQVYoMhnRtg8hAeC5ZBnyYRFWFtC13zOlJ7iS-qFQiiEzruZWa5KujzE1HmFOjXzucNArBAngSSY4QsH347ff7obgxI6d7vWsKWOakV96JsKltCiPIKI7_BfJTLv55Ch9hZdCGHhIDNWo3W1SB-YIAXC3CJ2nRc6J3awTK7m4LuuM3ORgLDLrBDSJpCZ-RwRvJgpTCDkpvipEYtUSSBHd1-lLYjHV0pon4AtFwmspNCGfaFMqRdo-docMyU4k0yd_DdOa9gZZqJ0GFymTbCPr1JQFQiUIVApmLIhp4Eh0xxXvpgG5Qfn8On7Mdx9_gu8_Qi37-Hz--_Gd-9uf6yS6lqoe2QCtMPampKUivEV7VTZrZLRaJCUgKVDEtE8oFViBWth2U4xEUImbVYqZjLlO5N351Ip4IqBDqQ_h7ty4WrVSRcEsayoEUtUwpQMyaTUBPF_kpMNa2MUuNmirZhT-s2EbowKhcxz1BR3VPGCjS7IRnfjcZULbu_G8OHv47vvx7ff1fm8TilVGg8pFnLBRdyUXkmNNzH188sKvUAojMnBUXYnAwWNvHlAEKHaOLEkDlPIJPzFUlprbPP0TDipQfgK9smhSkLmSCZmUqMPx-lWhXrhi7qOi5jUKDOz3Wqzz0godljpmboYU0cw7wyVWZPDM6EpzGKtiSQxDmElpHU1H2qW7NCCXDYrPZRayftwoS1b3nOe2GFmzotMIRchwSxN6qAQtUNNvuFaLpRqmgC2Q6mlf-Gg1DlaJ3OkXkj4qvCHViuX8zlaTiIz9GtE3bYx9VLcxgULyxAuxSZUGDIQmYJ50cpYPt4iMl8KpTYxQ593-MDJm7rte6OEP4GfOsCiOlguOwALK3MYph2AlVihhdsBrIz1VkjfAXCZUAi9G35AG-sLKFcdgFwuHYjShxgUSvGzBealijWv04FgFpm_Xk_CUcBHj1YaS-rK7F6jc9BPU_gJztIkfQlnVxcpv_l56zRT6Ojp6lx400uv0icgzpTPihAPHkFZ43OiBDlax7fO30s6DithveT81JzvhfPDNKrCb4ajpzJQK_sFGIOWLoM9qhRCqYk-BlNdHzD2icIY7jjGqCXHaI8c1CccV2cwqo-G93tdQ-3HcZxRI0J43_YRdy4yf20nSj4g5ycfvRleVC6BLPtIlgBuJ-HkHU8R8Aq-41p9AiWVmDBbbKFW4UqolY8r1MFFmj6SjyrUv4aHT6B6MWqE2IKNZGhgg6sb2F4L9nMYgk62EMiHjbrBy5VgV4zQbxC-F0o1UlWCFSEDNJgzzHsNZjB5rewoTR8v0gbzmzhd9U7amHHm2oXtV7AtUjBs_-oAbP952MAchm1xJMCmu7DCF08tQBDEIh5BZf46n8yt0Z46ljp_CQ8jMuVa5r6A6zQFKnMIGoWlVsd6cFzwJQ1iwTEdgFMe9AOjAj7X9ljM6aEXNTUAW00UlbCmhQ_y8Pkw5jF0de6MWvdyEdYC8S4y0AsHZoXE7JeQG-RGEHJTzhTy1Ai5WetakPMtC4Q4YgvEXCM8XPR-gwUIYQsysH0HcnhZQ149C0kIW5CBqg0kW5YQvxiSEHYh-08ghxe_QUpC2IZkij6V8jdAEkOh8mbNXoaMVUl46I1qSAp7Ll60WFmHB0MdFx4Gg-a5izQ99NiIZs0W3PZjoZjSrVfH0OrHLgbpEbRQ4IWH_ugYWv3YxcVw6zGOh263Czspnb77Xa86dqnbpAZN17PQTWh7W8Ne3VOHmTCMPmHgiQEtfNXZMnDsK4Xlpn-Jenczxe2yk0Y3_XprGKLkQAOWFWHpFpr3c4aOyy_VXnbEbQrPg2EkqgZFgktgXcisqPrVpmcvZI51smHFYlfbnpjoVt5O8lKRrFW_KCX3KSOHChJS8mWaPvYpnKRukkQD4B8m1OBGgPZapWJmmGOoLTiEQaJOVEuIAbULA5YiCMGVcZimYWmCxOEDWMHNk-hmD2fXaZpcthTqcVNxUJZqO9DIwsL06hp1naaPV8NakuuDSpV6Uu0CGKh3PUyT3rBWiuLg8TJ9Hon3DG0fUWgmLfNQjR_taHQKt3EpkQlrJTrafrU2u80Sy2hYlXZlXBj2GjrN6lmb8baWZtVqT3jaOS_jgjSst2hxGndb20stDo25yBqS3uMmbKg4b9Ku4AclMlpvbXgLRYvje4w0NrpaycZhfZvKQds2lYdpMuin2wbvXewxlJOPXYdVbnwMXI1rIfpmuQyL2GrMJsLexHDdLf3c4XnDyPS5KvpVLaDlPbdGPJHGPUVbj7CHajG4TxQejGoGkpCPR8LJilwKb-y-kOT0HiOSM3wDUafk2A_fNPtHW-rWHq611wsRztjHcnLYiHCWbWm-NrQXvvdm5aglQnCYGfL5NJvQ1m2atJOXEs6_TKplNUPHSkOs2nJPvQVJ6p1o2NO0Em87Y5S8yH8-hQ37wzS44KIdcc2k0IDG7yZO6vvjoNT-HsYJloMvEe5yeASH69aEjfCHcHLpijXtxOxzOJfDY3rFtfl-vUIL_6Ru7MMpVyu0k2ordhTnqJ2XMrNmLaKtj-H0j_o97IvbWWh4laYJDTZV9FK2vt7FqIMvTo2_uw9qxV4jVeOxA8pVGaFOjrFzbznebmqEYxDD9CCEEqXO7SbExA4EzxqVpwYHIdbCo50USP8cgyDutSBq69bTL_yJ1g0TGq9W9mXbmjnXvVqqOMU0GJoaw9CGHsW4vO4P_yhGL-1fDg9grIXNrZnhUyfHSagdBQcwHoQmBu8hStw-1YJcHgbJLTq3N8vsgAwoKbdAnvi6_2f6urp8r3aiyX7967ZU_W3V0N0fxCD8duYLOaMfW8X9gOFnqUnoW7lBvBimyVWTc6oGcafTfAI0M-beFajmz0g26G3J0picLND946_tEliYNffQe6zdpIyqaMXJu6UT_75yPKdf1rXhyfH4c83vPb7Onq9w1_30sPC-8OVs93gYq6vbLw7rLnP0z9x-Ndy5PbRsrZ9oaS3Fs27Vrd00P3O9cKHbUuG3w2b6DedQ59Tw-rpla_UPZ9TR8chBvy7yBdWvyDKHpXlA93K7U5P569AZQt20He2s-v1h3IIOn2nXauT-FyFfpVUjONzXCHYAvPQK4SdYWfNPzPzTX4Z4rJ_MNnBya7PinaBtNv_PjZN-2h9106tuf3QCP3d-7vwP">
<img src="../examples/furnished-flat.svg" alt="A furnished two-bedroom flat — twenty-nine drawn furniture symbols across five room domains" width="440" />
</a>

<b><a href="../examples/furnished-flat.arch">furnished-flat</a></b>

</div>

**Two more, drawn on a smaller sheet** — the same language, laid out to a fixed scale inside a
titled A3 border rather than sized to its own drawing:

<table>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=tVvbchs5kn3nV2RQD7ZiSG6REm1Z3t4Nta3uVozH6pDk8e68iGAVyEILBKoBlChOR0fMR8w37IfNl-xmJlAXSr7t7OpFvACnEpmJvPMAzmD6YnIEDzCdTk5gA16ZtZZjH6yTOyht7SVsS-slOGs3HpwyaxAGbCUN5LZ2YSdcMRkcDA7gppTtR6A8hJI2awmVVSaAXdFHlRZmBMIU9G6lnA8QSgQOFmpTSOcDfiuWtg6DA1CBwUSAixu4uIb3lzdwBleXl3-awHvLW5WHQuZaOFmACPB8nmXZ6GieZYfj59MpvnmZZdnhKaMNDujZRBu-WNZKFxFm60RVIYqztSlGfNRgaZ2_2zHludCa1gcQsEDeLGCrQjk4wPe1l34BW1vrAqo6wGwKmxkefytFKKUDZSLgSlvrwOelLGotJ_ARTylNrq2XPp5cDA6iXCCUTsqxl-uNNAEq4YIKypoRLLa3xPoFkyfvpdtFniKik6LwDfPhH3_7O75B3PjkESwK6XOnlvL54STYILRfjGhHrlxea4HPIXKL8UppTRhebSq9Ay-lB2PjYfCAMmrET-fww9mbi_c_wtWHd-cTOHusIL4UlWQql06KO_7UCHUvYSt2yDVh_Fai5g0OYLgtVV7SN4WVuBhFpkxht6Ctvfv34QRuxJ1sOHK7jeeIi6zhUyU6nqEyfDy_voGt0HoCN0gJviRdkL5R22bHCLwFAa7Wke7cbipSvM5jojLgJxtVFFommEbVWD1yelKgJ41XIldmPYELkrux4ZS2rIXW0u2e-chh0t94DqLQqyLiJ9rT7SLlFQr3pB1S-EBH6FCLnEPQ87Prmwmcubx8J-iiI-NJD5c7qJxdIuHWSH5IKFV-Z6T3YFcrkCIvYSXy5qSMTfy1WwOlRUqj6hJ94o4VVPIBjCUjAzbP60pJPwKWtfIgH0Qe8ACiFQNeNVPwh15bvLIrkYtCgtDqTk7gSoqCSBf5HcnjlJQSQLi8hKTuiL2ptPT_0iCPye5NaNl4_Iu3BsZjL7XMQzyUJyR8fEfNwMnKuuBhMWRBDk9hiNweLtoLeiufXodyHC7wVg0OmJUoE-TP2Zury-vrfRVsWLNFmXu7kSgWMpxkotGkyg1dTb6Lf7l8f349gcVfcZ1W97jqN_jH3_4Lfkfy6OPKqXsRZPM5n5C-8tLdq7zz1drZuopWhMTmgwgShevZvG2VWXu88rS_FB7-cn51CWtpNzK43SkbqXYbKENq4KS3-l6i2pDY9Q6EBxV1ioyzg610EgqpZZB4H8UGmWNdoYwIqDn0iSr8CJa7IMeqkCaoXOjBARRObOmW_UlultL5UlXIx7fnb96dXZ2_HYFBwkCZlXR4qVfObmCLRg0vPZ60RBqMR6fg_0e_WGYdgexYp6NphaXUdgu5MJAL53aorvWSTCzQURorbSyIja3JUw4OGgVgWSa6UQl0AaW4RwY4dS-LCSz6Kr2vtCgBvwBntU6uTzgpPNTVa1iMx13hL6KzoFvO1x1U8HiFWzcfLRJbFQk_X777zx8v3xN3Rmi32FGBk3kQ6Lj8KQj4wNJLd771BNYg_ySbpTqU7MKEDxP46FQIaMJ8gqQwBA0mscFIMrv4DZo6VDlYyrCVEjErJXPpkz2KWuKcKqxrA5BGToyolQ9kZnhdBA9qIz0aZuRfLk1wVqG90Rq1fe886BrxuD0Px1GUuJdOrFNAhOyrA2l9o0fRMGuxlOSCKi1yWaD9LZHi-LDIJ7dhmZxpbwFV9BQWWq7C2K7i5RVLey-jBwxbC06yKxcaCoXyUdaQ87YUmERjCBjBvB4cwMJrhQZlAYW1zvfvgaVbYFMs0zLguQAtRfRHngwBvMoy2GzINFCQNJ3zBx1VirviEbdid_g6mngJi8rmdzIwHbDiOINFippszWRAoc3wTUPFT2jFh_DbAKA2qMKbzQDgABZrpwqYZ4vTNoLyeCFgmmXs1KKLX6x07csFrNRDqB0KxdDNAAGTyWSekbubDAAi4gCgEninz454bS4qOQDwudASpqfTDJcY60IJdTUAKNTGg6iDBaE1LYy6SGo-ANByLU0xILpvKHyzAS0SWlliQHBShuTaMYyZwMIrvMZoLyiIwDDwNSqYERvpYaXuJeF15G9NG_89sh4MR_EeP-35x8MRe9Xn54cjkL_WIlh3i3pMwM-vR_GQ8ebFFYcj8LVxyktay7t9bbwM8YOPhxiAyR1JQ8Dbq7Mfbi7e_0ioP51_uLq4vrl4Q9IXaBMqmYfTNlxBH2MsIsLGFlIjFYDqHmqMCkyB7wsRSGR4KvgtHYnCqFJulK9Iw5n835nx4_F4DL6UWuOxUQWS7WhVngKi8Rf_BhBjy-I7AgT5EKRTpM4pmDrKMvgNnmej7BCeT19g7tK-muK9OcRv4ytKFRKlN1sLq1rr8VYVoeyqd2FhY9tgdmvd3SldrKUsVTwNH3pJV27FKjgiWFynDOtdY03JAqXFS1nQ-gmcC3aDIuUsdN6lzAXmkmTalGE9UR5ya4Iyta09hgOoxbZelxzUKAwXK-HQo0NeCrOWHoS2lHZNOpzc3iIZt6Y9b4ebs8TNI2Ycs5Hf_P4YxH8e5KQLchJBmtvZSW6Cl3p12sTKo-hHYvzrR7BRIeaqSxtK9DdGOt8_FuF9jqA2y42vKcmFbsab3hx1iZ3OM_bT0yxD18zGlW0rulQU395jQRoSDQY9SKHdUlhQCSN1n-q10LdbeJLs6ZzIRloS2fT65AlxIIz8BAyffjrr4PCbp4DQW-8-C0Q0NMQ8pRuFwtjicxiv0j199Sn9ulMhL7_iQO1pntbSUMJXoLzIOprKb_aAZDH9PNC85Si_jibnEc7sCwRN29sS3zRIrYFle8N5hSw6OQTGPpSELL7OwHYznOE7_o9AHAoAxy6q-M7dxkVYL0oq4NVfJeBhH_CTGIZFlCFQXBSxCeugE29RpMZumVVOrIUyPkSjR4_CZz-LdQXKlTlI02qNNaZqEUHRRBKSctEqywKtX12RH0YnJ3OLdagm6eHSFUXLHNtu7H0MtRvQhgT8skcqpsfRqnYZFK9OPCK0HEsEM7-O9vl1jvuGzC3GKDnA6YLHO4XcT5fnabS3tDDC8a5BPFMnGeEUg6t2fedMcXsbtasmZE_VkVQOSYyixzYh-lqhZ5IPlVa5wnT0OcXKW-UlLD7eYh3y9t3Z9-fvbi8_3FxfvD1fHO7zMQW5ldW7tTX0LfTt4Lea8oTxSSPYsaxxbWTnj0zMkDh_Qugv59khs7db7Ysyo0vaqw8Mf44vnr5WZFkQPJGCf52LlbWi_Z7jBphG6cY44jHgjKu67fG-ADj7EuARAXZNEwNmnwA8egLwIOVXKdXjJMrIbRtcn8Y4vS52GHP6-I3eUdBuq070BNNRhI0JNxSyolSBixBcymUL0lqFEVsTNhB0MWWxr3_8eKIVknzoCuPN7ty6eefg17gnHtquViqXPV1IBaHhdXzxtC6Q08NbFjruLanDo5v-R149hGhp4-596bEL7GAetQIkzFkH83sRStybrDfu3gOsg9J9QHaYTwN-CEqrsGuIrPl94k50Z5wvj__JP05YKYUGZRYxiQntR8FCNNMLNIBteq9341g64HNif0SrpcRwWu8IF_soogu1gCDcWoZRE6-jIjZVHC6TXV38-fxtaiFQ7VtpKmNpjaQRcqzhUZZWh9JipJtrQkxOEYNOzwGD4hJ6HbDaZh3sbD2BS4O7U3pEqLHoLBtbjGlM00iotFCGAm5hdluxO4UFcqwpwkitn6Hl32J8nhJ3inhV8V1xy8kNW60p2UPOodBA8JM5YcNsWsZ7ExnHUr98VAfB4ifWT6RrCrWC07NSqnUZYC1cIU2qXIHIQ42CA-XJhROs4CcWXBuh5JQLVX4rZQVSkcnptAkg1kbaZARTD19aXfRPzPVoDbHEg_aoyaREgBcYvUUenGQZn4QO_gTKuo_CiQuhzBuUWdagODx-mzeReRpRF0G0xzB6B9OjOVWJtrgrFvZIeFRZjmnLnZSV5zQKywiecHMthXvNBaz4QKyJqBT3UOISs1i6RrMpF6TQHmth7ljoz7FughkRgZ7MM9L8ZJ-RL5WuMV36RWyWh6NYIFu0zEp9QKE21C0MUTiY7vXlwUY6nonYyJmUCDBruXjymIktBFvGZq8kEbycZwDd3V3TEa1hC8G2cA_iGEX3KQjc0YPgRIcgYs4jAkyJDIZ4tQ_R2vnOWSg_aZXSEyHz7NMouGMfYvYI4iT7PMRsH-LoEcSUDvNpiCNW7TfCy6KpS3MgUNVLrfLUTacOFW5js8XhA8XiWLnCC482Q1OCnayEKr6zKTBvMhe2WOm6zpPJisnv_u79yLu_-0W7Owbbe9tjgo_bj2fz5H3T9mm7nY3JU9tldLb45Lj_k9tbnxqbb6dYNZcutvt8HCH4Fp8a256q-M6klIboScU2-utYrdb-722OnOTDZHiYuHufl09t7sVGxMn-5uNPb5b9zS8eSfEVKfmnNvciKNp83N384rObe9ESbX45-8rNPlUdaPMM-RUrAV_BMJ9KDZy4zL5981FD9lGnnPHlzdtomyHGBxwdfqWo4h281XHz7GTe33yyx7BW3yeTSSileaLU_C2RZXKzPs6PUHGdhk-o-wyF3Fjjg6PAcdLraCtPbXtZPDU2gbDN4ARFpuSYaYjgda_hzcMH6DSxq7e_HjFec4szmZuDlOakQnu_fNLhBVsEOlIkkUrSvUfA9eWHm5-4lN20aZv2UWxO8AwCAcRaNg4oyJR5yZ7NmexJOIVSTUbdN4mzJ0zi4-3bdnBp3r1Q3e208sndspPP8vZv2V1EC9bS_tgZPDLHq9oZRY2xfzLFaYG8XQnA8kxbajJ5iRGtrYC6cZyUzY6z7OFVJ1m1KzHsIaniu5Awglhq2UPFYpDErITQ8JRdtBtcPxw8xovmvoMXP_k83tvOtmEb9iYT7moDDgPXXqbCGX5sGLyGhV2tPDZAo-4WCoc9eNoG50UIlRrezzy8OX9_c3XeNEtYiamj1Bm8szZUTmEnMbebjqLnIght1zVpecuASO2tV-auyeI6iVEa7cmAKYUpBWvEpTa-64g6YDUi_n0V3tHsc3g5Tk5I9y14J5_DWzlVrOW30Dd_dN4eIDrdUC95BXngVrfHFMzjkzpKPn2ZZQ8vqWfcomzzPkUMNVnaELAlz6S8mGcMcfwEwlJ4ZQAe08EYkZQOHajNx_Ns8CS7CYVCgqdvKuaODy-IhAOKSh4oQrArTJw2S2yBVZVWpMpLsRvFvTGXbvxFGorDrrYhnG1qN6dahWiHJnjVxXusxjbJWqPwzRVwEqdNpUudYxxMUjl7NuxzlQ51nSdhQnlKof8pDwlIrj0MPwpfSjfEh57M5pg_0p2LvghHEiZcw3EWB53gVbbAkVC-wxuRl8rghf3-7M0fKbPk_BFJ9nWFw5XszXyQZCZwSWeOry2LYLM0cG-aFQMdOdFGFqO50wWO0gjaM3by11rRRG8acBBY6iPQ--lkdkJ1cS3FfRp1xfIjHSOLU0IIZjoSTDLlpAbL6zSyyGMBH29_uPiPmw9X57d43NubS6qdc8u_Ix3lwf9aCyfHypeNrMi0cWOZKj2xzhRLU0SpSbPApjcwRb2Ovi1jzsRY8PjVPBu9PGoKfq9YYZPxThJuBLhXt-gM6XSrb0QRdUh5CImCCbH0Vtchzv94cCJWbwSfh6-Qb6prMd5B7e1V4eLgFxtz7IyTEJvjcSElLiJgrA7HQkSJcQ6HQbGVj3NBNBNGpbq2DLWRwoQ-4wrp72LaiZHCy4Zp5PJedlye9Hd9h7y09i4XPsYpVMhvi6xkJY47Rdu4uGH79GTPiEmTtykMJpFZ2xXAmKeHhov3_DlqKf2xGaSSeM8MUomvZ8moENypkL-1NTn0vma5wtkln_KYW52dYx5zwbvVLV79mWPuUTn7krH-KiofwR79r2Gby0ANIrqkqYCxUAb-FVX43xaxjkGK3ZkFcZIHnblGHSyNKE3gjIMZLcjDNEOtjwbtlO8GaPs9vWYQvh3VZnvJ9Th_F28B18cDzWliu5nGOmmwnSbMsdwuyBQHG1uk7UMTjShtzIJjHt2ybNppHPzMi4ftrE5eCuWopEQjv9SixIFGDBRHKWfiGiWmJyOYxxLlirMpvNV4zGMuXXIxmNDTSDguEw9YUI42qgnzUi5Fz3wNC84GFxBqZzzTE9iCETlkpQd7feQ2TKUZxhjA2pV45rsZXVqbfhMi9F1LR9NNb5K-VC2KMUAKk7Eox1JVqebbOQdrDioiRWEeu5er2NQ94CP4Z2kKkftqVLnFSRga9iukxNE9ju15CAYbEzR3VHQb5J0YCMVHsk-JxSR_gDGGXyNoP9rBH6DXYcQ-W8q-mySlk558xUP-wDM8_x8PYZn1TpI--sJDorQ7idFXPKQ5yT_zkOSP7b1M4xWarcYIox3r7jAsTQ0E1YaAUbnSJq756_QTCWNBFRxAHE7208H8VtNPgWIg_FUpwuzlbN60FSnK2M8X9ibJnnmaiDHFBD5S3Yfn_RR1COIEPVkGb0lHbR1owNxR4aOZk17KJlREGxB_qCN6Rq8ZFV3YOuBlW4AXu_QrpNaukkGka0dlaV4LFUY-ez-9atIH7vJ2SgccwGIv5v-kP4rcXnQagShP9EfErKIdstwmHxSDyDaqmvTZ3swn1vTTF4HJxM351cXl1Sd-dUXBXvzpANUC4k-TouDZ_b1mW0QPMjlO8KdmF_9yx4mq-dEXu6U4MJKYzqOENDPkLM4cYZOMAzx8cPszLzqoo585zJu2FjO8tZz827wUJse04uwIlZdI5lFBSnieU852L50TJv4c6BXCjnAC5u3V2ceL9z_eXv75_OqHd5cfef4FCaQtaEEhij-ooGUcEqic_QXnix-NbNO3lMLdLncwTPO98XMaQJllsxfj7GQ8fTGkvvvvg_8G"><img src="../examples/courtyard-house.svg" width="270" alt="Courtyard house wrapped round an open court" /></a><br/>
<b><a href="../examples/courtyard-house.arch">courtyard-house</a></b><br/>
<sub>A ring of rooms round an open court —<br/>the case where a window's outward face is<br/><i>not</i> the side its bounding box suggests.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=7VpRbxtJjn7XryDkh9g4WdeSIyfxwA-O45t4N7EHsfaMxeFglbopdY1bVb1V1ZJ1gwX2R-wvvF9yIFndasmO48wEh3s4Pxi2VM1ikR_Jj6zegzMY9UfwAIMBLCDkDvHQB-twDQGdUylCbiuP8N__-CdYg5A5tdJmDiU6kIU9mDm7gEmBSywmMC1seu_7nb3OHpztCNEeQo4wrXSRkZCwLhFCrgJYU6xhoe7Rg0dDSw14TIO2pgfKZI147Tt7kNsVKCgLZcCrtQdv-3Ch0lw2p22UAesybZRby7qpzdYsaIqpXaAHHTzYlYFSzfGkswcT5dIcUrsodYETWDkd0EOwK8O69z8N-n4577U_GT765Eg-USYjiRn61OkpwuHhr96aCcydXXlQ8TD-P_5z0oeLJbp1yMkctgpeZyg2YjOy2SeV0cFPejCZO51NeiS6VCU6-sinqkD6I9MLD6oKdsIPaQ8-qIAZWJMin1yVZaH5TIC0aeO_KaaK3GMNdvY23tEetPcVi2Df-xwxAHsLgTcWN48_XsDN-OzyC1zewPXVBVy__9PF-Rhuv1yOxxdXMP745eICxpefL276cJl5UA6hMvpvFcLt5fjj5RUoYJP0wFs-vlcL0mWis1MfJqSAKgrBZ1SblANjAyhIC-VzOXWoMZZhWiinCECCsJCjR95ZjulzNQt9GNN3Xpt5gTBTKT-_os8EjCSqKgnss8Ja56HAuSpO6PM15GqJYCzh3wTIrHWdPbAz-lI7AlcNXW3CBHzQRQEOVSZiZ9r5cMhioVCGTa48LUhzzCSoIiLI5bWTGlTtH_SX6IJOVTGB1BqDaSBYk3_ZhBLGUyzsqg_nuTJzFM_xF688aEIpabi2FcwxwOT2jv1495erz2fj848XHybgVMjRkQ0NKPC6QBOKNWTaxz1JVzqEYGGSaUdRGh2AWStT8F7RaxmmVtxzItYo9DwP4CrjQRWW4Bc8zKwNpdMmvKKw_3R99TOoB-2jXTPtoCp5NzQBaTN2tAq86pWHQrk5usPUSjIICGiyPnxEJ1FGG5ENHhjrsG7wN3e2Mln0TtSttQ07h8NUpffR5ZATREmxtNCLKSkc7Eq5LHrDIYafGnBvjgaMUIRgSzEkpMo5ClQ-YGZXZtJrHZDk5gi2LK3X9YkYxpT3Cm8Fv7TGqCVQzoioowhRlBYInVMfXEWISbVLq4Jd0dmTzLDKyUD4kGIZ2A9oglsDZnPswSrXaS5hsm67zgdbehj0ByNYgM-tC7VhyEidPVipoqgDLjhd1qHKud_ZKuDGrpuQquF8r0OaYwwpgrFs29mDAs085DCrHCPV2yrkFAcLVL4imx2NElgsSBvKbYS9Mki-OEqS2vy1rXqg5kobH0B19uBNksBCG72oFoyNGMsOZ5VH8SyXl5UOOYXPL2fjj3fj6-u7q7MvX65vJ334bJdc6jaG4hImGeChx8Gw0hkajn8-8gl9KBVBdBPjkHvBqAVmgAUu0HCo87MSe7cf_8q5-JezL-PL8eX11Q18uL56NYbP1_9-QZZH8KU2yJ6gUHk4PRomSY_3WGE4dNYumi_Xp6-PkyTWMlqROut96-s3SZIQmtgfT-Vns0F7WagUm-i6Pec9KaupkPOuJIVX53aFDvgzr6XUqKldSrxa9rCVTMQ52weV3m_wbywhIrXl-rBUPuAJaaEaGhIaE9QxJn7h1F6rkDmlDTknfr3CwPp4SsN1eKk6p2kPMzp1sJBKjtVeIM3rKHr4YS49qSoKCmKTxW9rKy1iJV1ZAf29NpkHVM7EasIG3ErGuigqHxwlNRLgsViiFy9vZa_bc6pKJRoPdjYDJXlq0H9DcUroEfDWiUEb0IE9RaoXqGYCvElp03sMkxMuMVwcjWVbO6cz6_hQhtwVo_5N_w0shpAWVt2TBWLS9gVtWeAsTCBzehmNXCqDBRjrKHZNIMnD_jGpSGFbKHPfxu6-DmAQMw9vR0ms_ELn3iYJlEVFGv-qFtODaBDlMjRiWg4_JYpoM5_wGbfSGru3pIwoT6g0VKooyNd9OAOKTJQc5IkLM1cysLJVQaEiYcJA0hzUQU0L_An8qhKORwbkxeBXiGU8PmcJztA1DPUCjSf-kuYESFVzMwqPhkVwAcICl0J1KIH24cqSJw6jouxD3oowLlzzBCZ0tBvSf_9g0tkDh6FyxoOpigJm1kWOSECEaRVgItImkgZv725uL69-vrt-fzP-8pfzMTGFVBlKZrhEw1xzDexGHchoG3NHJ3AnYYjxKHj_11_Obm6gJPyRCcLKktaEDcqAKwvBKaLD2tQEmTVeoioiVCMcjI1gYZgEC6Vy95wwAmeo2sACw4kEKvcQ4n_BLiW8la3rE2UCdvcJTBxlcGYcTXURtsIEwPrAG7_ypPASnSf9NqkN6StOIlSiXGUYb6q4p5SuvORz9KFJlPQPOtOEoahSC6RH6FtCIu9X-H6Hy1F3XPckXfitA8AdBCwWHYA9aSNglExOWvmwVC5ohpD2MJS8v5P1PQyoWPi6fZjMisrnE5Y50w-hcshE1kuC7vf7owSsoz-ShMi1dJEbMkbm1V4YSqoM4EPp0HvAB5WGYt3vAERVOwDc8cDZEZTWBad06ID0IDA44QWSO6qyA9D0QuTzDit4XQUi8SpFD6NRknDLmyTJT_D6XZJAWqByMMWwQjQxIl1Yy7n7rUZWe5gWmksey51aoh4EOd8yzUqbzK7qCtg0v7GcC7khalMHMNmlSUAEQBLd7kqY1PpclXW6LFQkzhmlkIXOsoIzL3UPkUaGpoORzB49yrLrmrZBJwEeyXn0WGQdVLZKtCXVWWqtDLmkwAC3cAojQkn82RNwQ8o0tdAGfVz5AU5hkLxJkvj_GE6ZdW2exIeATrM1dHpv0NeP3vxyeXVBy-NGe5Gyq2yKylG6ZOj2oj2DJTMckmVqLS_GAHAKzGMaAdtEh9NNzVJI8Se5TBT4_uz8zySQmU8jsMWLtKmdu2G-bMcOS1hiAQPo_szlWbwk8Qnx8exU7Agbq2zMAnSa32A_6SUHsH8bf384oE8-HFCh9Qh_35bGsQ2t6N5II6v-BvtsZZYlf9EZD3bErO4IL0-LGYiYpHd7MW6E8N-7MtgYz8uQzfdvGy1YBHtLZ6fujqkLAGXzjeLg9X8hHSd5YMcUaooFdD-qoujC5qfy6IX7SDfT7nu2dyk0F2PehY3NP7wLYfGB8RR3-cRru9u7iIAdqatUVohUttCW1OHrjdTzmjR1W1JX6Y7E2BJFiWKyKJGC8-HozUbin2Xtv35gTtIVibUAISpibCnP2Wl2J0hm6a-pTUgOiC6GnNyViF8FrcwMmNIJIWICB-KtHZnRtNbEsqMCDCkdiGDKxFsSWobcYyInJLS_TSN5aLAhkYyzdutNO73yMnCB0moTelHk_lE8GKUBLiA92drbQmebDEG8Rop2S25qnUHHjHOxALVSXLHap12lUeGtA4_eNgemvzYnaZ-T2Sd_5U44N0_XpfK-pkVaqv6gP4RFQ4TqrtGvsAzNv1EqESEZ5XES5F48WnFDaohvADX_X2UgW4Ro97xs-Uj0Nrj50OBmuI2b1u6CPepS2PvZqd1CN8sRgO-Kkrwiz9dlNzs1W0E8ON6C7_GWGjtP-q2NB6_lAF95lJ-dVc5oZj8LzLQi3zQ5RJk05xlGecjxwZRJQnTAqWQToZ_p4e6ORG9nCp6SOLUh2AUv3ojkHEgdkbM0-4XB20b6jZ2p7q6-kpLqeQelqH6Ua2czjwGOR4lIfi3Jdef5qfLULhp-dFuzQ3ZrW7ljOu4o6bRQXluamLDTWc1WhCfD7cXNGDzOedKxr02GD3DUq_kyj4r2kx6Ti4MolEOYAvRA2hQ5xkQ62EzTsIKG4ZGxE6WK4vlmgKgcpxEarFGFotnHps7_rVIuoDukPokuClrjKoKEzPaasZ7fWZKqoAo7r2LQbIwYjXDntblvfNGOkqjiUe0Uxj4bPT66i5lA45L48xKBnIGfEThzOpvjdwg8-obA1FbEE18ucPS8PJ2dhrt2t721OLJSzGLcEZbfbeJuTA90o58vyW-50s73oJ4azmQSQpih7tOfSAEkyJBeNNfJVSGr3kkxkAkjzyFGo6TXApJ8lvQ2wKB6_sqzkjHvKib1NOfhs0hnK_cXVAlMtZii83HclMn4RoddXPExOIk1luinD3AIQ9q-9dkaDvlEB5E6JMnDSBo2tmdt2Of8-fKt_oXk15ztxVvRVeLKunuakatpFQKt4laH5wGRbTPw6T6O21Ce4VCZhP1CxZ7aWNAZLOwS_UH_MYjSO36wweeLopFreJ0jj78JVNlj-F17DJ_fgzeJ0zu6L5OSORglveFx49Z3RAgpc8itSQeEXUtTMoTuvzE7eq4n-aEtyY_pSH5AQ_KH-pHm3u4F_cgnWdut6Xyr_4CGKW9ETzEbbNqF55uQ95jxg4PI66fy_65EFfKXNiDv41y-G5WlZx8rONyIe777qBUc7igYg_vKbsDFbFK84ePFotxcML75NnNreM-NO13bRMKq0lRGCCR47lSZxyvVOG2qXUbnq-Z5ZBx0F7xLZskBDW-nYw52iHu7U6HVj9hwyLcF8MjkawJqC29pMCQBEakqwOvhsxoMH9PgNoy-hwabLWzv9H_D5wl0GxmUgdoE-u2zBHqKmeCc8xvrvs0qmURvsWjKiMNWmH2wVVPPW0xXuczZKX5V8CO6yvScB0dR8G0U0W0zWJkSlRpprji3IJOd0Hwjc1Oe08WxN7WS9FJLhCv3VfF2hq49RPSUSAWD_4RDDyqTYWteSGJ7cHsOU-QCqJtb5DgSE2Y-lQta8U3_EXkPeaim0SK0ybdM_ebJJqCZazRtBAnbaSSGo-QFnQQ8VqbpnHZana1u4hkADZ86VftQo9-Hn-FTCu7i8mn47HIn6rljtLwmtvhuuMXFBi3lzmlxd6PE7y39NXz5yRUW_EZLnW_jTb5dRsTFa2vul-TVBqJYOgiFlfdLWObS6ozUWN7FgfMzumzzjyPo3mBqvzEU_X8C8qMIyAs5iA9Vtn4hB7mhtd2tMaidzXSKf4CF3GxeBniGiCz4GuxlROQz3aRG9vEUF9kU33j2FxMAXv8UA4A_xAHi4b7GAh5NTGX9Yx7QduX_Fg9oO-b7eECG_n6TxkX3b-TbY0F7k8bR3--m2qm196ny-ITUr1WHt9szuvdRwhYHYAbaLveqvpqP77ZwipSbNlW_4CKvWNXLiBjEm6gomF9CkTdzlvWAqqERbLeg1i0p8W2UhicsoKxCfLNkZzwkCry47L-TccnTVf_5on_0oqL_Y2t-BN03_EqihoPvq_rbkr-Gw7e_u-6_HT2u-_BU5W_H-HfVfnqX8P9G9W9pwRcavfZbkBHL_G4GvwDtrJ3xELdEdyiModD3KJftcueBha9DR-4vJGCo4aP1rzxMONNM6ksMuid-5fkWhVlCtqEXLl5RjT9e3jS3J3OsJ0gTivIJvXUcr_VpQIdZvy5LMzYeDecI9zXRCToUGHlN6eyvmAbojtsv3I_lFQMBCr8dczddQ_fMpfknZebxc5rrd4fJ8PgweXs4OO6y_L93_gc"><img src="../examples/townhouse.svg" width="270" alt="Three-storey townhouse, ground floor" /></a><br/>
<b><a href="../examples/townhouse.arch">townhouse</a></b><br/>
<sub>Three storeys in one file (ground floor<br/>shown) — <code>level</code> blocks, one stair<br/>shaft, one drawing per page.</sub>
</td>
</tr>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=zVjbbhu9Eb7XUwysC9uopKzkOLFd-MKJ3diokxSx0hQoiiy1nNXyN0VuSa5kJQjQh-gz9MH6JMUMuTrZORS9qS-M1S7n45xPXbiAws5qUQQIC9v3wTpcQmUbj_Dvf_wTrEGQTiyUmUKNDuKBHpTOziDXOEedw0Tb4t4POt1OF-4wBGWmHoSRECqEWgvTn2o7EZoIQu5BqznC-4_ju5vLKz7DOJFE1LVeQrCAc3RLvt-WnS4dm53xz0mjtCR-lAflfYMSrOEvvkIMIEL8UQiNA7gSRRXx9z1MrFwSmTBgnVRGuGWnyxzypx5zoKQH4RAao_7eIHy6GV_fvAMRQVgp3jLXuQ9CuRwmqO0C8EH54ImViQ0VlNpa5ztdYocOezFDKGy8NqDvJQWJAL4SDuleYm1BbyQWWjj0SSpRhjPIJfrCqQlCv_-btybvdMFhbV3woAI0RqKDfI4uqELoQWGNwSIoa3ye5AoRf8n8lMr5ELkEgyg9GEtWNaHTBUlvbQmKBFoYModWJkChUZho5_H1FVxf3by5Ht_B5YeLT_DuPenpTQ8u3l3C-PpiDDd3fOpP72_ejQdwEfVM2ofKOvXFmiA0FE3oJYV2upBXqKZVaHU6s3NkxibLQH4AqEKFbuWRZIwcH8Ss1uifrR144OfTnK5qNd_pQqk0kg4WwsMES-uQvnqEQovGo48GRDmAT1WymRShmUHJ2lH-kQU6Xej3PWosAkS-fc6azoUrKo4rurPfnytcgHiwJh_ATbSCUyGgAWUgVA4RgkLne2CEc5ZEO4suzzrb961eYPQyy1iwGB1R2n0f7dgPts8PPSZtagrYvHXbfyUe4SjLMnIeO0fnlER2n9K65IwxAwhtDUa_EZB7pXX-LK9QyJw8XMBCGWkXMLGNkT5Skq_WCgtSti1hqsUXZaaDlnc_QI1zQR6Zw8Xr1x_ffry9GF_dRRvxrT6Z3Qm2cqiEgVmjg6r1Upkp-UlSy6b3evJSEXXDHkEHpo44iyf2fSs6fTWWU8QIHlgTA3hrfUjyULxW6JDtg3S0IjfjSBX37DBwmmXPRsMsA4mlaHTwv-fXYWGjGqRN1CJ6GH8RFFTJaQthiIeAWsPSNiAmtgmDDkfH3ngnCe_B1w5QKgoeZrMOwNQpCcdZB2DDJaD96-54Att101daHjmswsoHQIUOQC3IYy6OQAsjfSFq7AAY60IFTd0BkGrmQTTBgtC60wHQGOATnMNJtuahC7YJ6GChZKjgYCG0hgJNQKeVQX-YyC7hHF4-QSaxDlU6M4ZzGG1Jhw8BnbIOGDZUqrg36H06f31xe0skLU03-ZZQDioieMaSkRFcY2J2KBut46Xk2LEYlSEKR4EzhL03G74U7QHxfiXPfUVmXLG14gjG8BUOsl52CAef0v_LQ3pzeQiFth7h2xYQ8fd5AbVwQVGMbECRs32FA5KOkfjh8nAH4F6FokLzCxhHL7LIUHz41mEcZ-2sZYQCJDLv1RdkhT6wsbSYoIa9a6H1HnDWpONb9FrNOWYCHBDdCuT4JMse6MYW5JYPJphItQWUBFojRXY3wJ6vwf4YDye0RBoF42Km5DkXNzJytBnlgOFpliVHHZJ4ngNUmWDXcrXk8nOSzBpIxhIBhicrhNNtgA2J1hCtTFsYx0ffw9iSowsXEMg4KfdaOsG5TjiJ5ozSGdiyjG7N0U-Jq6mpfI-eZ1kPlPEU7KFSPkGuKgilkQGMK2wvXaV49DFBxLTmwaQi3GZFv0qJg-iQkU7J88WGylZKP87WOiflUW1h1qm6MJ-PUDa0toIZHq21NhxlWdRR2TijQuMQvC0FldfWHU1RUXzaGkrd-IpUgVwLk4tnWfZwcrzypztbir0dyDbCvDL3IKZCGSocZJF17NmyJFziiG5vDbjDW7Bz_AnC6OhHCIVtKKP-DOP0RxilU3L6MzY4YHcguuwmLMS-hwX60KbVHnUG1t2TmicYFkgtTliNAqy4Ay18bPmMpZ6Xe7zDwQ5zSp4Xnwn1F0VNrvQF4XmWPTzJ9NHoOIPZjOuwh-EIgkMhPRxw44IORif0_fAMhkfglEfnqY_h8gyj7IRoKZgqjDU3tZqMHmsM1QN-oJQ1zLIeJZWUsU4pYREHUrlYTTnvtkGNbqun4dZn3cecrRtjZdYTE1xfXVxefdjo5NYtI2Mzn7G1U77tAKzRSzgQjyB5OFrYRkuYIFx9vr3689Xt57c3f2HjxAtHsPeHNZt7my3l_21hnIhQ_Rgg6z0_zVYA8XkHA-X_XFjb1uOJ2kpXrspiPJYqWaFc0WjumrfASKiEFPldg3FzmsBeiVAlJKLYhkA5_IUy_QolUwxbnPh7F2r0a3W6RRvtoKUYfWfXLsNVs6m5IT97YuAuhHMK1zMeJRPhN6Kms9ER7_t2ygRRFGS4qRN1BTEFcES15vH0sqhQxiWHbQIXwLkSPKRu1s3IyQAOXsWBsp2-N83GA-fMStQaZQzE9dSNEkRCnAmJ_aaGidCFNcso_vbgfbjTTbAFf7EdobOPyUfb5M8pQX2PfLRLLmLPnOKLbh-ubj_ZISfne1TXW_6f7A2On2gEWo6_3wW0jRJdyI6WyKlGVGpacTasnZqLYnmWBtt22E3-wX2ID4rngjjiQbAJmYOLxkhhaBKqLG1ueApOs3Ii4aUUtiMFu6et0dBA_FiqpMh1X_p8tJLqRdsisUJ2quSE1kYGYiSvOpy-46T8ZJ9DKA-jjVb-0jYTjXvfBR61wBMbgp19BzXbQb1TZvoYdVGsqjjJPIh8thV8uFnBXyZbbrAkvOKFSUx9m0xtCcwQLyipHu9C-Mou0H0Hg8a-TQgq2KeJi_-yvEu7WPXs443Uoq299_w1RgV7G1WYmNCojIOgBND44ISMWY-aobico6yRUOn1ymF5c-DF0oO3tGfL51ZJ3hJRq2PgQApP6cxhEQTZBX4Xd5RSiak1QvvDBJvWhO9f3Y0_fHw9vtvKY-T1tK9I-4uF0PcgCmd93OjpuDBeqFAxV_RdTHSbMCuhLfimrh16H1e2cS-Bcoo9mGBBW7j2AtI4hVPcwzmhNK-SbtLq4t37cYItLEVWGnqSnvd5fyvO4q7DNLMJGT1mecoJ7b6MT22tRkXobOwNqAY0GuNKb3f7GjUYF7BsCd9MghMFLb-j_BTMcZlEPVUC1ijmcS3UroPa5jiQskAqL6YOMW7OHl2qecfcrnsTJtvb__Vv-Vr5sTAHKIXWHpTpwaJSRRWlJJ4EGAxQqmmcJmboudrF5ER45O1TbkyXP_L3TTcn0XyvzXk0A2x2nHEzp_xqGZ9zvlutadOm05rWY7gZlOt-wKVJcnx9cwe1mGI7ROTUpeVpj8vBwpV10LYoJUdWJcwU4nTJjVlQQWNqWmtnf6Mt7uP1W6x5FEafJ0vYu3BFdSvMNL0XAWFvlI1e9LOX_dGLPcb-1vkP"><img src="../examples/two-storey.svg" width="270" alt="Two-storey house" /></a><br/>
<b><a href="../examples/two-storey.arch">two-storey</a></b><br/>
<sub>A void over the ground-floor gallery,<br/>and eaves on the storey above.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=rVrvctu4Ef-up9ixpxO7lXSU_CeJr7mOL3F7mWbsjuNOpp9MkFyJqElABUDLaudm-hB9hj5Yn6TdXYCknPR67dWfZBFcYP_99rcLHcIlvJwv4QlO5hm00OrS2VltWwRrwBqEBh-xgX_89W8QaoR3Nze3s9--v373cXZ5_W729sPV5e3l9dsrwCfVbhqcTw4nh3AJQZsd1LbzCNrzm0Wnm0qbNWxrdAj4iG4HrW4a3WJwvEy5dYcV2Ed0U_AWdEgvO72uw-QQNo0yECz42m75QagdIjTKrDu1RlhZ19IbKoByCKqwXYCfr3T4OTgVanT0zICv1QYv-KgAlbUOCuUMAPzjr38Hu0ED2fwcABQ0qFYir1Zm7ckotO2vL99egV3x561qGtDGB1QVfacN6DCSrFe2qVjyVlehhsV5lkHYWpL9iPG0vEabYEmkdmC3hg-izVpE6RbKBpUDgCN1PPvmqDgG4CNWukXjtTWw6ZoGSQyIHN7l_fX11a0ccqVK9Kz1p3oHSpTmQypTgbEBFNTarMkHBn8Fd6QdBnDWtuSJxfzsDFpSA-dwmZaSiSaH4LfarMm_2sDKdo047tPbr4cn5AwdwG8RN_LYmmZHZ3vYqh2fu0aJGpJPx5scigviO8YG2hXIv41EZU4KfKQtjo5zcBg6ZzyYjvS1LsaZsWYWj_ugTUXRNTmE_NP9x0_vr39zf_Ptx7vb37-9u3qXQ6kMWQIf0YDabJodGVMH3ovMtFHuoY8D8X2AUrUIK2fbOYn1ja5izObg0VSe1gS7Va7qX3vhYaUcoKngiL7zJKLBVfiKX4TSmkc0QVuyQc6Hz6Hz6KfgKNJUY816LI1CJjj1iM6rBirtsKS3j6ewrXVZA6ddSsZGmQdymu1CPUPlaT9n0KWgbvQj2Zk9P86cQpUPnKCyyq4CNKqq0Eni5yl5ctrp3e0lmXd2c_3hD3O4jr5rUfnOYcVqkGUu2IKUX-iBEpvs0qs3ORQr034bZbAhyZVTW5OilqViQ0HznhFj63QIaETjAktFMDQOd36d1K87fkGbSvugzbrTvlZFI77cywby-EZtCJloWz6N1SYkg5FIjn4_OewRSqCOLUVBvLbo6TsTkY2MJXbjTFOucrYQJGS4DDNtwGGJ3k9jerJDOBQDLOav4YmMTUkpEslynanEPZNDOIV2CauGdM4bbUIO-LTBMng6tkgTfUrVNHz8wMpubfcvzCrIaivNYRRtS0bTLWfF1lIuBE1PPQtRkAva5WzmixHKTQEVxaBqxFwMghHgppNDxr8EET2u7saw2qPIqyyDthWwVLBWTYM7AVGGqFc9REXLsqX4WwoN-jfv0ZQAY2Nd8HO4NGBdpY1yO16Qp0D1UGDYIpoEqVSHyPUedraDrbMBv4Y8yiMM9qIsmkpCRFMljZCsDWXZZ_VD3BV3bNEEcJ3xoiS5uw-kqC9B-SAgBs7KWRP68JSdaOHkMC011oUafI0RPL0cynRtgW5cqUOsNlyyplCh049YTcEg5_5ugxVB3Z16QDgXh9gVbK17CHaTvKjlMIvlWb8gQb1nqEvQxI7ZRSOsnK7WONSlPRVjzSwJimyoKUQZchTFbYlDNhVoynrIBUE62GpT2S3td5plUCFuJLHOs-wiFiR2yIMAAH0jRqXTSGKHcVFkJ6Xw0IPtV9b2cVyQ3egBbTmu-byPRPPkEI7O-fGKDzOl2vS7y7vv7u9ubu6vL29vbz7lx_MJ85-DOyJX31GZPIC_TAA6o4MnKQCHkK-druAsy0WzBWkmRbDP1r4ULIiJ1Lp8YLpFuf4UOodEs0qsIF81na9zFqvWipJRKKGikmYNAaRqVjMWYdB7OJrP52fZMZRWcingNCIDbcUnE2jxRm1Y7r8qK9eU99d3N306zCcAUY0JxKDtNhN-YTabzWIE_6InORtNKEkW_6PVhpQVDlgGUB58cF3Jis32_1jgy2WWEf_NCJFSZbNdiMnjv4bzV7xiSR7SxjP9oRiTUxCQG4SysR4rlmi70GiDQmF9rKweWh1ctEdEPjaiFq6ailauAhw9TXfHAgy8h7hAGAgx7TJAiSY45G0YZFIqUWYYC63l0gd2tZpFgFEGcmuYiKoAv9xY_w2zHTK28JjqjWiETwGdtg4Gx5KN_gJH2TQ7hqOXWTb6sHyV0ef0ge0A34uzxgySKArRvT4M53CtWkqOVKI5W_oirT3UHZUENlGxo2RjoVSrlSljkSYLr7TzIdnh6OyEjzfWa3tPpxgSYFBsIYrFd-IH0WSsQ8SfC0qSHmVVpJtzuKIEEyISatwBGjGDpuDTTRP51IzswEKlJiup2Epwl5NbU7yYEp3BSjz-jAH4jSKc29ONeCX8kHrZdJmxl5bssUzUey7jHn9IxujV-HlsJU5LUs8_T7L_-o_l3RgUiK2INIn5puAbxA03AMRZrH3gb0dFhKo7keREYB90KGs0kkBe7fxFZEoqPeIugTE7gp_rGkx8ZkyD-25iRDgnEJuj6o27b5XmQiRZAgBe_xmBAuqJTAWNKrCBgw8i8yv4SMoc8BuLsyybUp08hi-cfm8XCmR-J4Us77J4-WyXTzHrDkD-WGyhQj1yF6XZ_8ldd3uVMjEJzvdRm7jX4g1Empdx5dWhphAnqidVx5VUcx8QN0JILuB1zzb-1CkX0M0q7cs9jtazBUnPfh_mBOQzOWP1prqPyRzgaPmyD2np02mjAYJFDSnQXpi--Rzj5pDzw1yq46jjoCimBG5RGVaRVIpTFSnGhixA3-jAco1q0Q_Thr6LSIMIsV-uTZ7MHRvBXxjrWtUAFaqLUTfHUoXy941J5AEDhePOMI4LYmJI1xWY7j-A5YKx1-pR7-NHS8-zn41JfGrlVJD-tNl3AdmODWUNCE4TYz8j67MfKKiTxWHUWveDms9hmqcH3Im88ONRC09ZRn14chazaTI9TygiVWepQrf3SlTylsBAgbWW8GrJRP0c55mOtGOcBIma9IViepaN50KiqO3CKE2FtP7URCW0j-y3emPuYx9Bkf8yS4A1ivxx6DOnSczIa_PwTFaBFY-iAhydDMKiVsv9NNqTVTBhGkRt79fcfUcUXZxmY1HPjrX3pr8Xws9vnp48S-Vnh9h7EwVRIZkim1LspTfPn-05eEUMeAGlCqqxPLiMFYRL9YgC_5DnYiqtVh5Dn8c9wYlJxOz2hYe3V9d3t1cxn8ScHtfcLWb9hJbZsqR6Z6bcZNDRiCpJYUqDLHZmsI8kmfqVjaNetbSEOn3302vHHYKxQsBwE2qwbpgqjqcuFQ-itrpMLJn2ANKo8rChURMDAzvghacueUo0lSVzHW4I-F5A2bmgtJkO0L61qcOk-k3lP7YiioCHEuvo9Cxj5U645ZymQ7HwRvlwPE09L8WxEIEIfl6bdYNQ2G0z9HHSiyo4i2sa3TLnZjRjaseiecY3THsoIQpca0Nzhb4rVg1tzeNJNm0cuJm-qfRBLHqUvHoyZenPfMiRfUxU9FRO1dqqa7DXTHIoRvgDz02JJPuyRloHQa2lmBJGrTpnNPOeSDbu2TCp3Rtl7hBqEq68u7CP8yx7kuYIhAbtCZYAiH8_RvCCvPhlWdEhP17WkiJBiBgd8t8KLm1nqOX7T4JP-kMSHLHg08-0H2F3mhT8dIr1O2nK-9SUSu6tDJsYI4aRVb-Kmmu-dRFuMAyF4lg3pp0y_chzv6P3tkWZCDqKQSqQxY44SCXZ_eltSu2YIsPglik3j12wWuNUeuGhbT1NU6HVfvjzYLzkVouy2iBWHrAp7FYo1n5s1XZLkysyPVMHU9ZEW-xmxlQNAHiIIZ56nWVPr7NsT8K23HM5i5kXNgTbJlefjT39MssGwlEor83AdvH5BKXYfTYKYQaxshEpbMKSmppAgVcfVEC2FiFpYrnSaObO8tOMx5PGwwFPTyKEMPYfcFCkha8zmkkGH_2svZz5hY-jfMMbXV1-vGMvSXWItghpxjFNxP3z-4Le0eKInucG9YA88xc9KywbRUP_nAzJlU41W7UbOt-ZetKjQnTR1wO_awvbROCU8QvoMJUcwDIohu208X54iH-osp-fnmXT5SJLDdPpmSRtb6Y-hkbZ26RWre87_-fs_YBmHeqt9jgaSgpGS2awXvFaSSZejD4UMvS4pjH4-AoJwzBNGLr2o5Hfp-Ji8tbxBU1wMuDc5JnsqfBOnMPvDZmW5jD9NVTvBSn3DrfUzGAFyzhbFxnzU2hZJPNtrFiHmeXrRxVnC1RgYz9Cd8Izbv1iOd7ZLkhS0N1Efx9E8xBr8JknhWMKTaNJ3JR9Kc4k3Z5Ypdj9fotVbHyf-fcz3I-0MbLXUyKOJ32QEBN84jLXyzVlzZK_LK3vPLmpZ2Fn_SkXr7LsicpR36PH1QfplItX-8cUkBndsr3wUKtQ1tOIasM8moNhPFs7jw4eXYDxtjJ1TVdo768_vn931YPNkH5w8IF3PBhSekWuicwKCvvU45mwTaSwRsdIRhNIDE6XXu7CHJOtIA2-9LhpECy3Sa4zcmuQWoM0Bh5sKxaInjo9P9uLgHNBZuhtm04PXzBoYr3cGSpT8ST2yOPeDYsq7CN-zaQxcl-wfA-a2LiuoLWP6I_3j6mrN-U9SYWeU_wYnvJ6eQb7yPTlCOvFL_8r8QuSz-JPzv49W-l_SvCTmk2W9x1P6Go62d4FMl2teVBdsPmFDEnkNx1UmXybLnrpeauCLuE33351Bx4FiSRkbBdmFL17PyuZw1W6bru5fXd1CxtdPvjI9Cvs2yOmHjSyZ7vIkKm_Sf9w9eu7hFZ2xYxo9k28gUtES3oyv9fyxOrY37knUkUl1FHrTteqo9ECtMqttREGJRdtfCWpnNOcbJAHfAq5TG-2tW3ilD8lL8tevCI264cL9USluFHqf_Ahg2O-sqODFrtk4dpyBzD8tITGutOMflyy7Ee9MX7OmTXRUpbZtyGzb8aXAANf2l88LEnr9xcPEUhHk1nN_2EomcvlSeJnFGgvxpc1w0WHk-kyZ3lOpsuhbFT89RIxUKwSO6u0V22h152QNCp9ox9NbVE5abectSvZ5yL2adERtdyYKvBd0blCSbQUnVmrxm7pt0kVioh1o_7M3F2HOo6aV4yQNAIkoWS4oEODfA0IsHH2j1iGvRtCfsBgf1_s4ODSlfUHZdbxe1LiYJktz2fZq9ninL79fvL95J8"><img src="../examples/tiny-house.svg" width="270" alt="Tiny House" /></a><br/>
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
