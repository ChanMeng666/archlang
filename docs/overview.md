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
  furniture counter against wall w_west offset 1500 size 400x600 in r_live

  title { project "Laneway House" drawn_by "ArchLang" date "2026-08-16" }
}
```

<div align="center">

<a href="https://playground.archlang.uk/#z=rVddjhs3En7vU3yQHjxGNApHMxrP7NoGvImBADGcRdZBkKdpdrOkZoYiGyR7JK1hIE97gGDPkAPkCHsUnyQosls_48l4F1g9UVTVV1_9sjTGKzhLpxUp79wKRlpayy1qF6NcEj7-8m9cXGP1n98RGxnhSaoAGVgJrXdLL1fTYlyM8dbFRtslGvIEHdC6oKN2lhSqLRpp1RSv78hv4VqyLMlC2rJAdJDwnYXSIUpbE6RxdglZjGHlihTW0hiclM7iOR9fQkY8b114WT6dgBLsQm9i5wmegjN3FCCXUtsQGZpdcx4y4RRjnJTa4jlfv4S0deM8Pv7yWzlBOSglg3z3dAJpFWJDqGRsvhwi1Urt2QUjtYLrIqptMUYZotdtOUUZdCS8R4ieKMI6Hxt8KJM7IaHFtcNC1lL131sjLWLnLQf3L-lKOeeLMUv1MpyeSTotjQzh4Jel9IrstEgoozd9Gr9xXaAR3hdAZ3UMWK0KYOm1wlzg4DNGK31MCQuQnnAmBGKj69sJAmenXJguNOUuykZaxUQhOUpzUaD3sWsLQOlVgOw4r8YUwIPBKArkMGv1Yn3DrgGgTSSvnUe2bikEzITAe5yIiXiKk2dzkQ4fjrRJhvi49qCXD5dz8QlGDuHjDLLen2Os6XM8MomHtRs-YZ-KA-2zrH0x671Ih4cwuEj_C4zZgSOzHqZA7hStXvgbo--IuywTDvqfBFbcsE0YWZHB6I2-40b-Et_qWDdkR-gCBZh8fZsvOf3cFFBubRPi4MRSthBYaxUbnJ8zuYJrcc8h-ZJMzw6s_k3GZsSCyRjL3FcjhZ6xOFDLjdtz7Nu4QPabO42V1c3COxvBld3XpIyYceQyz2shwHOOYEl6hCh9RFineWajQw7cEWJfV8FoxWIJub9j7Gc77LMrIZIYwdAiHoEkn3paqUxkxPxyp3q1o8Wax4QqUgV3eJk1S55aa2luSaV58vFfv2Y2qdPLbN_rZRNLBOIuT9NJWjI5hfw1OKPzVE7QFRm3Tj_8LFfVXwcU5lJi7TqjIPUKOibaQmC1ylOV66L88ebv33317et3N9__8LacHrvdV7Orbykee3995PwB7TRXtFVunRX6nuRYX-xjPRPintw-J5ySQU48Ije_mu_wLj-R62eSjDib7-yyWAEsOm91GqQLr9WS-jF89Pr0zN1iESjinJOt7b7A9hAhursB4TEI9uVPIPpevQna3j4GkTrhYYjadTaS_ywLzsERxBjvGoLv0kYgLX54-_Xr79-8-mkC5eXaoqKF85SrUFN-8GTk1rOKI60jF26uyoXkukqgUVaG-OXBnQ66MluWja6Fl7EhzyAWTe5JHdOmk1eBvJAwHk-ICYy-zTTTnpG3HDKB0qozgeVrSNTOeaWtjDQ9igs7duDwsG9ULka3Ok3tqu0QmDzsroTYnF-kgtrjaPUi3iidVqfs2x6zJg49qax_di7E5no_-d6x9Oi4ZDhSn2GVXvye22zec7sWYjPjOhrA_-EW8hi7H1VDCaQBNE2d2dObDxj7yXyM4F1FA7uE1rOLrs3U-HNEbwgdj9DN5QG9H6VXDHfP_catyfcGeMQcGMhMdwZ2Xl_fy8e6xj03ZWymOYBDrT8bwnYhxObZPYBKBm3xKYk-B5nHAYlLITYXadPKHVM3Uvu8rT1UuIjOTVLNN7lA0u9cCk8C5EaHCe-Aq8QVvBvyyp3Ag1YU0gbKKy4HOFsZkJ-EHg-G1wpuw9Z0AY00i7za9lau86RX1MYm75EJXxG13ICpiC1RfmJCXoltt6rIB_bOLnnz17GBjlOcvEJpaPee1NL7LeutJqi6yGtOSOh6t05vl951Vj0JULSQnYlpx877PDtcddrEU23R8l8dHjYB1uHWuipMnx4PN471A_3C8ySXYL6f1lucDmf-8RQXc4FTzIdK4OLn52Ah69TJfUv_f6x9kax9gf_JWD-3H3s45uKgjo8fogKIOhpe71vvfqY6fvL3I43xm2qL0StfN2-kXY6gZCSMZmJ2eSquTs8uR_hQfCj-AA">
<img src="../examples/laneway-house.svg" alt="The floor plan the program above compiles to — click to open it in the live playground" width="620" />
</a>

**↑ `archlang compile laneway-house.arch` — that program, rendered.** The walls join and hatch
themselves, the hinged doors draw their own swing arcs, the sliding and pocket leaves draw panels
instead (a pocket door has no arc, because it has no swing), and `dims auto all` measures the
building it was given.

**▶ [Click the drawing](https://playground.archlang.uk/#z=rVddjhs3En7vU3yQHjxGNApHMxrP7NoGvImBADGcRdZBkKdpdrOkZoYiGyR7JK1hIE97gGDPkAPkCHsUnyQosls_48l4F1g9UVTVV1_9sjTGKzhLpxUp79wKRlpayy1qF6NcEj7-8m9cXGP1n98RGxnhSaoAGVgJrXdLL1fTYlyM8dbFRtslGvIEHdC6oKN2lhSqLRpp1RSv78hv4VqyLMlC2rJAdJDwnYXSIUpbE6RxdglZjGHlihTW0hiclM7iOR9fQkY8b114WT6dgBLsQm9i5wmegjN3FCCXUtsQGZpdcx4y4RRjnJTa4jlfv4S0deM8Pv7yWzlBOSglg3z3dAJpFWJDqGRsvhwi1Urt2QUjtYLrIqptMUYZotdtOUUZdCS8R4ieKMI6Hxt8KJM7IaHFtcNC1lL131sjLWLnLQf3L-lKOeeLMUv1MpyeSTotjQzh4Jel9IrstEgoozd9Gr9xXaAR3hdAZ3UMWK0KYOm1wlzg4DNGK31MCQuQnnAmBGKj69sJAmenXJguNOUuykZaxUQhOUpzUaD3sWsLQOlVgOw4r8YUwIPBKArkMGv1Yn3DrgGgTSSvnUe2bikEzITAe5yIiXiKk2dzkQ4fjrRJhvi49qCXD5dz8QlGDuHjDLLen2Os6XM8MomHtRs-YZ-KA-2zrH0x671Ih4cwuEj_C4zZgSOzHqZA7hStXvgbo--IuywTDvqfBFbcsE0YWZHB6I2-40b-Et_qWDdkR-gCBZh8fZsvOf3cFFBubRPi4MRSthBYaxUbnJ8zuYJrcc8h-ZJMzw6s_k3GZsSCyRjL3FcjhZ6xOFDLjdtz7Nu4QPabO42V1c3COxvBld3XpIyYceQyz2shwHOOYEl6hCh9RFineWajQw7cEWJfV8FoxWIJub9j7Gc77LMrIZIYwdAiHoEkn3paqUxkxPxyp3q1o8Wax4QqUgV3eJk1S55aa2luSaV58vFfv2Y2qdPLbN_rZRNLBOIuT9NJWjI5hfw1OKPzVE7QFRm3Tj_8LFfVXwcU5lJi7TqjIPUKOibaQmC1ylOV66L88ebv33317et3N9__8LacHrvdV7Orbykee3995PwB7TRXtFVunRX6nuRYX-xjPRPintw-J5ySQU48Ije_mu_wLj-R62eSjDib7-yyWAEsOm91GqQLr9WS-jF89Pr0zN1iESjinJOt7b7A9hAhursB4TEI9uVPIPpevQna3j4GkTrhYYjadTaS_ywLzsERxBjvGoLv0kYgLX54-_Xr79-8-mkC5eXaoqKF85SrUFN-8GTk1rOKI60jF26uyoXkukqgUVaG-OXBnQ66MluWja6Fl7EhzyAWTe5JHdOmk1eBvJAwHk-ICYy-zTTTnpG3HDKB0qozgeVrSNTOeaWtjDQ9igs7duDwsG9ULka3Ok3tqu0QmDzsroTYnF-kgtrjaPUi3iidVqfs2x6zJg49qax_di7E5no_-d6x9Oi4ZDhSn2GVXvye22zec7sWYjPjOhrA_-EW8hi7H1VDCaQBNE2d2dObDxj7yXyM4F1FA7uE1rOLrs3U-HNEbwgdj9DN5QG9H6VXDHfP_catyfcGeMQcGMhMdwZ2Xl_fy8e6xj03ZWymOYBDrT8bwnYhxObZPYBKBm3xKYk-B5nHAYlLITYXadPKHVM3Uvu8rT1UuIjOTVLNN7lA0u9cCk8C5EaHCe-Aq8QVvBvyyp3Ag1YU0gbKKy4HOFsZkJ-EHg-G1wpuw9Z0AY00i7za9lau86RX1MYm75EJXxG13ICpiC1RfmJCXoltt6rIB_bOLnnz17GBjlOcvEJpaPee1NL7LeutJqi6yGtOSOh6t05vl951Vj0JULSQnYlpx877PDtcddrEU23R8l8dHjYB1uHWuipMnx4PN471A_3C8ySXYL6f1lucDmf-8RQXc4FTzIdK4OLn52Ah69TJfUv_f6x9kax9gf_JWD-3H3s45uKgjo8fogKIOhpe71vvfqY6fvL3I43xm2qL0StfN2-kXY6gZCSMZmJ2eSquTs8uR_hQfCj-AA)** — it opens the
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

<a href="https://playground.archlang.uk/#z=vVxdchtHkn7nKTLIB4MrgGyABAnSliM0FkdSjEZ2mPJ4IyYm0IXuAlDDRhemqpog7fDGHGLPsFfY9z3KnGQjM6v6Dw2QGsvmg4Sf7q-zsvI_s3AEH5cSbt9---N3726-uYF5JhZ2qdbwr3_-NwhwGz2wThv5CEuVZValEu5VlgnYKLcEkYNwTiRLmcJCGLGQfXBLCesMvzk4grky1g2cWuFtVjltwGm6JBP5ohALCXapiywFK-UJ3NxL8-iWKl-AzKwElYN8EKt1Ju0pKAs6lwdHwBekOpewkVn2JX5A3-EliL1Z6qz2BJ3Tl3YppTuB28LMRSItKAfyQZpEWWmvD44gtsrJGHpzdS8hlUbdyxQSvVoLayEXK2mP4f_-F-K1WEsTv4htIjIZv4jFg7T0dinTgj7J5ELmaQw9AUaK7OCIn-15Bk65TMIs08kdI_6kc3xwpu5Vvji10tyrRJ7aTMo1rnSj8oXtg9FZJlMo1sgWt0ROhGeCLWZOO5F5Eo3WK1jr7HGhcyIjWYrVXBqZQq71Hej5nBhlXZE-8i3CJDFsRJaBTBeI3RMw0xuZwkw8ljcwiYD4dBtef_vuPyHV2sCdylOLgkN7JIEY6ZbCwVLgKw0zSYxMoWczleJi1zq5k-50puY6S09nwuSnLEjHfVhnBe9njBsu0_jgCFI5F0XmcE_xGyOt64MUyRI2S2kkCJgVKkulgQ2JlUhcIbLsEdaFA-VOSNxjJDeGTOXSovxtSFLvZR9mMhGFrZ6IEpXLe4QzyjmZf0mcWkIqbWLUTMJg8HeLTDZyrY1jepERoPODI8BbH5k7yOSNylO9QeK_QlZ_DcLBV2ttv455sQLiOVGm9Ro3wDojpRvMRUJcV7MZyvIcdx53DhjPb3om72UGw_jUvxrF9LF1QpkYelasJKgUZtotga6wfa8XYu4Y4l4r4nJPQKqLWSYHS6kWSwcLsQaNbOgSAhS3OX29FPkihh5eJMW9tH1IjdjkYbeK9VoaIh4tCt-LCqZzmbsYXkC8zkQi4V___B9YKWO0gQcSX34jU1gLZUDPQea2UE7CTLgl0sEs-K-zCHeyMLlyhZEwFyuVKWlBJEZbC3fKJUuZn3pFm8kU7z0lXnqxO3XSGKQBaUvVyoIonEY5R76wRG40rEReiAzwgpODo4MjEqt1ph3Mjc69GPDuhcV_-Pb7j2_7Xnch18YtpclhKVfKrkl20eRaDfFMJHcxiDxFoyT_UQinzRRNbwzCSLr99tWfb4Cscc_qwi2P-7BZqmSJ8rpZPra3ia2yMAkpMyOTHHgWWHDijpEJDuYiEans46X0qWeON00wYwjrRHJnQWQ6X9RWfBJMKW6-hVyTwf4SDa7Os0e2pZAqIxOndG5PDshfHL4NHuYv6GEO4ecDgCJXzsJqdQCwMCqFYRQdAJAJhldDtPGpTcRaHgCQPYbh9RivIP5CsT4AaOwiXeeNJq38AIDN9QF-hTL1c9g4xqhtEH_wC155BK8qqfzu1bvvO6Wyj89d0jU6T-RJEHB_Ye8YhIWvkB9oCgi299B_PIa_BvH_Wwwqt07kTgnHTktY8rtpaqS1YoauRD9AD_mkNznb8Be0OHgBbmmkJOCNdDBXD6gY9vhLdtPCyNxBUjjLNpSo-oJxyGjNHgFNgXMyBSPRg-QJumV24oTL5CV4Gz26F8t8dIIv4z7EMp-u-M0xyTdJCVoi0nurUAAg0bkzIsGlEWRcOv1VYWWxGpAHPEHDG5_AB820Keuty7sPt-9e3xB0aU1Q69aFWWsrr1k1CNnLO4niWuaWl-LDBmbHFxZSmSirdN7H6CNx2SNkyqsHUvKFhSWuFKk4OYDaQ6t9RdkFZohKX9L_a2Ecr9ctVXKXS2tRnOFn6EX96Bh6w0lUezG6iPB1eJFk2kr4hWB5CelL-l84f79VP0nAWx_wDsjETGZweMMkHUJhpSXJJIgjiFVupYPhOIr7qKMQz7PCLuN-MFho58holWJz7f0ZCfEKFzwjA0A-nsIGhtbIVAEf37775k8338NSWxdkwy5llsVwFkWwWsFcG5D5qA_xZpqNpmhWYhhV35G0IPn22EObIs_RqtVsDkoTunJUDIoEy_3wkjxkQKIAZdAvFGOz1Ho5RuxcCiMN2j5Jhi_RWaZSaTluo4hGGHSZHEVg4CANLLS04PR68P27N28_XjcUyQMHqSOxJZMVePz-5o8fiXPQi4WDy3EUxTCTmd4cs_EV4THoLQKhHNpk6GJRknMNdhNMPdP24zdoyyxDseGl5928uv1IjOgHrmBk10MtLamlLWKdUMmdNMcn9EXlVj1FKmdBFHmypLh-PTAULACUosVCeRVFD1dkuOswM2FVDl0wmZwjShvmIooexlswmwTfkxrQ-pmGAT60zxxxeg0vYHgeBSW5jKKH8ygCo51wSF4g4gCCdX_5W_wR8vubv9y8hyFJosydeeRg7LpMoCgc6Xv3fZoqlPdTH7r0wccnvymRPpKEwzdGF3kK80xrc-ht2hEMBoOBl5LBZ_rzyN_mkg1dCgYFOtiAlVA53OusWMl-yKKq5CSTrnRJPn7pLYRJZR6sBqn-TC6VD2dqoZFPdJPCYLqHIdLN6zc3bBEFWLkWBmWEU6pEmSSTcb-CvZMphnwr6J2fR1F_GI1QypyG3vCiek8kx8kmxvhOOZgV2UJa-PaHjz---v71ScNXMGPlg5NG0fKDr0CbyVsApcc4Y5cRPuX3_NDwWY0u_xEuskGeEakqLBreCJJN9YjGXbQv9JpUBNf_sYoMC6cy5SgjWVxz1EHxqeWQj6KTuS4wfqIQz7tc2lhaMdvqwFhpHdnhPjLMB5CVw3cblcjjJts2U3z0NK8412Yd9Abjsfew9O8vXQCb5wHwK8-_TiD7NJC_vbcTCLkK0Bk5jOpAFwHnwsN4Pv4Rk5EButUKw0LPx7e4EVtc1PO5SuRU7nisD1jOI88HenHeSfxab1Jpppv9SJOARC9G-5CeoGkYBSh-1Y3F-dl9MrVPUsUAXqm60ciAT-19As9Fm9QZVt-mU4ylKLMCu1Z5M_lKZd7exvbGZUOKn6abfeISHt0koxtI7gOq3e8ZtANM3U9TdPP7wM6r-_n1DnVIVT69U-4ZAlVf5WQnFvpSeHKVkxrWDsLulPNgXTrfAcYsmzTFgPyqzxsXRhdrmbJfo_QHczFfKfxUx_oTlXl87n54618g6mHpUcqcYsoWnSOq0uABcOiE7x_QyoT84g1dfQicX_C9W5DBO1SQbKgqSLQjAfIHvtqnLP7eLUw2CkxmMCIlmejKHkY1Mr-jqwOZm2QbTlAsRnClJQlwZ5M2HF0d4LCeFZbtd5NY7sOMw_f8f5Ph7D4p2LsGLBQnTuSLTHKwgP7y9gYSbXJpauVbxakVpi4IidVcNBQl5qsPb97fvOZ13SvRLgVTsJNzWotxvKRyhDBS9P3ShONEGi2bVunJFqPYQQRI_3UZkTQdwxnF3L2zUaWS_kV5n2foLfLB7zg_YevBHCzzDp23NgjfP5yP6mkv70_4I2BGWHIZqAnut8pn00xrCY67f1ETUN7PwyY4I2wBc_zuqa7sHIvVqAX8mi5uATPCFrDPCCr5rwGPJy2V-hNffNgA9ghbyKEEWiJPWsijGvJHvviwlMA_cJjNCnfKitJHgaUuEcXKtDksnrpyoTHGjVIZSpOx7I7xeEjLQmGBhFNjMuzLn4Kzaio54LWDDE0uZSy-ci9zJw2HmyJJ8NuFEevl8bZoBxNZLny0Z-HBjL4VWeYFl6pCmCMUmUCH0oyWybzT2q6p7k5dgjUtxBV0Pfx7eRNXw9KXKQc3pfTgMi68omxU6pYwRA0ht8VZBnU5gNJtriCQefGq1sL2el_DJiVElgT4q4BeCyN3PaKm5EfwcaMhEcZSuF_2HhjUcpVYcL3NKxEVp2biEY0FjMjKcLUkxbYd1xEpkUAZEbZWwwZduNCD9OXq1kKD_-M__4481-iyzkwkJCyXc49OoKniLWHLcnnRwS7ejAZ76l5vC9GnBdw0Q6XwmYJwMLocR2Gzx1FUgraAPPxUPjhPGi-uzFdb2-kzGt5MrrAwsi5cCzr4Zf7j_h7TWAu9hcNwLVCKjMSGoIduA3rPzH_YIuyCO7sq4a52rxsDtUQbTx7BVOEusq9CIV3ZXrDfn7rtrOCrALWEDx8heLViWvwzAYM5roU6V927VMa0u5SuKh61mVI9xHdmmfoysEUOV-Sjxvkdw4e08NgTTjltCUQ3RYs3f48hQrkiWCzT0wrSl7rMJnjj_JsmZ5HK7RurPI1urd42BRGLIrtu9o68ITMbvJ-i4YovDXPvG7TX3KwO_dtm9xbrGo3G7xPmHotiCiuW0cnJWRlOVq1l5iiy_TKK4AUo-A8YDiveX_o1-iRm-77hcNLQpdbfEbBG7rz9Kmoq0db9IXTpSeE7A8e7wEbReVNpfhVYTYSxHLwNFtTgGWDDy2gfl-AIg3ejUvRZ3Wilf26qxqSpGiUcC2DfVzg3IYrtIO3s_KrhBRoiWVXOP2PptgJNpb1rRyB99C3HPppGHXtAycSaez0MqDB88JAssduPGLhxfbTNx1UnAHtcrQp-N9pM6ztkzTxQhNnIWZuisxZFLRBTLGBrWeNhBXJGGWeJUssGao0TPRfTrI6CPnd8UaGgAXkgx70bJdHzuZRTR61fzleRPZdVrIqKgp0S2IMizIr5W9JCWdr4chxQfNemZPLoch9V2MJvhp5I1Pl5tbZy0_aAKJFraKNE_clltTaEIbPyLLLc_RRHCEAsBDaqg6csHcl8ji0msgsMP_asq0O2RZwU0W8A0og72L-YlDRS9YGsFaH4BG5rGwtMTMq11gn0AaFcUJN1GMikiLPa4YvwgHrsUD3Afzq1Kr975gPGl_shrdP3srY_z4C8PN8PmSq73Ai79Jx4DuTFE5Bzo9IqgN_a-jLeC1y9jGoNxic4QCNM00TMVC7dM7DHdewn6FYWe8MN6b8inaw6l9Tev9oPMxPGOq2zGswEm6EX4xLm3BPziTBX488CM4yG3TgNmHabl2WkxXDfsgmCMQkg9fSpJmvmkSqG-zAqeQ0Ynf3mgBHqkCcUu3qMYWlOzlmiOjvf9BCfLXX00GlIodn45tC0cCHUXkw53aV_N6JeXx2cRc0C61m9zITXH24ZJMHOdkAZ9mVT5s5LY1Mr8XbcS576qXvbVqXIp5ku8oVkkKvK5HuUK6-YLXdfT2d2ww3RWzRcyCfBBTv9LMt0Vd_4J-zzpwBf7gfmBEytyi4F6tbg67IfTKoWaIwicJj3h9IdjE8m8ACjkwhWhxUS3jdhmDMGndRQzoI40ngp9a1diNaGVI08q9wh8htVM1WGR_J-pyGLEY9UhjlqP2fBfWeLrOdxPT9nIxONvTf6yBcafQqLlcY-CELm1M3f4opU6XBxrasaZncWIstwYKocnW1O1dbGEH6HeY4RHP6A3ut3GOcoBzo-6FBA40kkms-aa-3WBstiyKVc81DqTNM0E_ZC1hmOBYRBkNAY6fPwRCjttaeO_agT5tJW4fQgrJSjyUuWWGqrhFECP-6BRRE5L6z8lBGM9vBFc-yi1s0PI3t1Ptfa8J-T01UrkuRzf3O7nC3kAu5Fd982x9BxH8y4NqU4eQpJfsIMQCcM69rUPqPRflFv23fTxLOGz-qU7-tue_3e3yp_bnebBx2fXh8nGnv70TQavH_3hsMqafFr5Df1BmZpOg9v64dRurrGbBeradRGZ64-kOo7faEJtaPZR1LDcGOvZuxLRi2493hhBVdvxbbJU7rRLK61dVrkKX3YSV7H8LbMR_WG5EHVBuser_cexU_tl3P2fIIlNH5xaNU_pZoCcRtdgvsvcbn4NU2O4PEa_N-fdsJxbxSIa5rBno1imhv30-h-MDsuzSkZ1OrIhduonAdJG45S2bAiPNghrS2H6JAKT9R1OVFLRavGZeUxIpGn7JFpAlfXunpuo7cbczOZjp7XQf2DH7UdhYFnfr9vA6ezUauJut3ExVX45IX0pkbClkS-9ks-3C-RnrPlk1n7alKJzfOA-We--LY-yv2Mla22SA57XG9N1rTO7wtrMdtODplpAmJY1zu-dFfnszEhSEbyGgcfcdIfo13acDxt1HmqiH259_dwJ-XaBr3wuPMiy3yTF4cXcC4dbZwuFjgaenYSwQOcn4xgBXQUUM-sM0Xiz-WsVJrih3M8EHbQHn7hiK0-B9A9BPCGr3yCAVXT9zMGV1t9X298qTcRAgCsA486e2LUCqLLOmCUhhoQe9xmk6QTSumtJhAZcN-p4WCCegvNrt-OJiIpfLjbO2vhKz87qMBb2t0zVts2yhDL0btg6J4WjldV7ud519pcyxYM3xJCVZmP4jDySofSHsszQtcs2bksD7X4dCLoIo3OVjX_fnUQYpDJfOGWMMZUy0_KelHGKBgLAvgM1Ak8-fgdtWJ5spmPN_aZ2nA8YXTtsQV-1CcIkxo9k94J4QCu1gaB8YyFdLI6pYGnMJC-djdd5iPuuGr0aXwwCJmHRD9DEGQ-G7UayWSxSxw8MvGsNrLMV2VbtjyV1IXQLQ2NjmCZ17UlKxo3WokdrcDPbwa6elPUdtvZ6DoKZwz4QNu-VhL5jqeQlN4FRZ2S2mD8nh5XdUxmtKvHRcWhyTPR6pHLPkDkVbsFd_GrACmYHo_rFI66ABuxEcaAvgjUBqSCmp9urG_FFqAXyz7PzxPUb9n56-j-qfTlfGqpB0j_7KltRWW1dFR2Nc7rBfjKQ-3pDGJhe7sv6A9MB1J2wlWtwT2EngVCJ2WjoNkxZOSOXt-TXZKKByRyVfPoqo7tfWtXj7VVyi5dtocdjXezdgt1BzO2UaumxjYflA4id4MpzUymeFpSirTm2Th3-QIPnvOZ7pCkel9CikCM6vsRviKnInk51IWq0T6VNpPpjo6Pz5UCqy8bvb5R2aYrA4gKM0c_wjnWXkyE9JF7vZXRgVh61C0qq1pC2LyqKTmpF30JtS0RVFfEr569-Elj8bV45dOXPx53Lv9XYY4m4djf05i7mLqjmH417GZsJ3atT865VMQWp90lryNsJz9ghMoo40UlgxQz_PLI2s6isK9p8gk1_-MM3nXgoVMM5IxMi0RybIa3-COvlBT14p2_UqGc1ylCtX_9W-zHYSknU-nL-0YmdFUOO1SzDpgb1VdKP_hwXf5wCg36fnz77tb_2oMnzBd1vXaHCm3hcAtpocrxzwaEUJQqxNVPwvRhRj_kwRxYGKopY_ltIctUrqoKk2JWovDvdSzSkHZWvHn6ztDkwB-H8dWyB7wh6lNFrA-U8wOfNOD0mi569Bdh7t0H5DFeNKoA-cdjGHFt9N9l4rZ-OYEjXzwqN509wuErkyzfi3zhP8eW1-EoGl0MoslgdHlIyL8c_D8">
<img src="../examples/hillside-villa.svg" alt="Hillside Villa — a two-storey villa with an attached garage, ground floor shown" width="620" />
</a>

<b><a href="../examples/hillside-villa.arch">hillside-villa</a></b>

</div>

**The site plan** — the same language pointed at everything OUTSIDE the wall line: a surveyed lot
boundary, nine `outdoor` ground materials from lawn to swimming pool, a posted `fence` round the
water, a `garage` with the sixth door kind, and fourteen outdoor fixture families from the bins to
the trampoline. The ground is drawn and measured but is emphatically not floor area.

<div align="center">

<a href="https://playground.archlang.uk/#z=rVvdchu3kr7nU3RJF3GqKGb4J5FO-UKJaVsVR_TK8vFunTrFAWdADqLhgAEworSpVJ2H2GfYB9hH2Ec5T7Lb3cDMcEjJTiq-sPgz-NBo9H83T-E2kzD_dPt6Pr-BVS7WNlNb-Nc__wsEuJ0-s04b-QgrsVH5I2S6tBJ0AQIGA3jA_zZgy2VplqKAXLsupEbsChAWROcUPl7dzmCbi-IluEzCslR5qoo1KAuZyFegV6BcF0SR0vfaZdLwN8rC2uiySHud084pzO6leXQZrpW5laAKkA9is82l_Y62tLDLhMNlqrAqlYS3E3kOuSpkD24zZUEXEp_Ar5AoIpGPpCyIxJUizx9BWVvKFITtwi5TSRaW7DKdS9hqVTgkHD-67_eGfbClWYlE2pcQW-Uk_Ouf_905hSVSL8xjDNvSMUKuHZGDHMT3NpPSdaHAj2JdulRrE_tzw0Y4aZTILVjxyKeTyIXOKdhfS2EkbKQzEnTp9g5s4epjF-KVLBIZw1Zbv_lW6xxkkeTalkZWPLfOSOk6p7AyunBiLfk6-qNwxkEfPGmwUg8O15I0KGlhVZpC2YyeWwuTysKT8Yh_O6dwp1ySySKsrFeI8BXf783s8jXcvpt9nMHtu5vZDN5c_nj7EX6YvZnfzOjbq-u3-AC8vrn8fHX9tgeXgVGe_XhN1_NbEGC03rwEhdLQOQWxtLJweLwNxKm0iVFLCWdnv1hdxN9YiPFx-_d_xF3_jNNO5La3yrU2C2GkWGwGMTGFvscDkpB3TiG2SSbTMpe0p43BiWXuOaicBVwNuShSFMsK2bOzxlaFdVKkPbjCi9BL60yZODrOOzw3qmN1hapI8jKVKX1qNSTKJGUunNIF3v-dxSsVap05EInR1gsvStP3nVNwXk0EWCecTOG-D1ZttrlaqYRQan0MQsR8rimwFRNQIa14VMW6c8oyit9sdCpzSLW0UGjXg0tiB7y9mX_-SJf44fLt7OW-SijL1qTiMQtmF6xGaOUyXTqIt2IrTcyawAt3ks6qWPRYnXe6zFNYSrCJyGUKTjdEtAfv8FheQkkHWQiRsreXN5dvZ3DFdM5v381u4N3l-zcwf0Of3Mzezy4_znosNqjqUFppEVqsZcycRRLuVJEi8WGbSlCkSC2cvKXnT4jV8ecFb7u4nc8X15c3N_PPMWyksKQyyr2EcW8MG3-fXRBrgSLjoQe9C9iQbdsKcydTiBNhYiikTC2KlAVSXmUhphee1C5zWT24jIj1Rt_KBIVA5J1TyKVYscA4cSdRHiHJBZ5OOBB53oWlTOi9crS5hfnfZjfvUJmNIGPuMlGARTlBUdEGWZErdAK1mKXCZjIFIxMninUumyaciWWREw70vTSZFClsjf6FKe3BZ7TSCIyLkBL-zuK1KwuvZzdXf5u97qIsws4o56T3R0Zand9LgyuWkv0D-QyXqeSukNaCXq06pyBFkgEZGaKZmEEOCxcolwEZix4509Soe4kWMBhmZHywoOHLmE7fOWUrBXKzzYRTCfkfJJPwgviAKOxOmqB3zBIW2fnN1ez69vL2an7Nu29RociU24YWBYdzPb-5fdcNulJog3dUQCY3ym4zaaRXt1j-WgqnzQIPQEJtdemyyhAFRbr1xmSXPbI2q3u8ZlQNFi9v5L9LVcE2Avm31P8PtZQp2UziJpNKW6xEItKGe5LmXiUSlviBdSK5syByTVj1-bz-Vu_PiPGkoeXWOqGMDTavTB9ZEgTeskkDIS99wEMbUXSQCYufdE79cWtQC1tpgEOj7jNH2vCdGNR7El8rHpGVXWTx58XNfP7z4np-u5j926fL2_nN4s3lj1fXb-Mu05oasXLIzkyWRlmnkqAyyjKFGykd2oemsqEDuZfGlDkFWo5J8K6SxOobe8glL1p6tVKJRLWuFJBkiSxIr0OboulCR_8OLe0J_NYBKAt0dptNB2BtVAr9KOoAkKmGy4gdYCK2sgNskKH_kh8hCYRy2wFI1caCKJ0m8kWe08NN79oByOVaFmmnA8C3HbxHD2I-UvxdXAtzTC4KL5sCR-SdLlDBxEZCqgzbD_s9xFWsRsiqVu6tMBTsUWAX8yVSOKeKu6BUWzRQLwSZsbNUk_3ZSuMeQ6xHoD-efbiZf_iWqBBpahmyl2tXxwGoXqPJCDb_-z_A2rh8xDg3cWAzLXORyB6yBYNM5DsE9SY-0gf16RsfhuPBi6gbfQsvBoMoar6i_7_Fb_lVB-B3ZvLHTOY5JLJwRuJpLItTM5AXBbxH5en3e2N4gClsghNGwyjIdT3AOWy84SJcXVB81JTDVS6Kux5dsoNbeAXDKILw7xTkA4bD2tS2uUPP3ssc-nDytiHgJ545ZMpV-srSIQ4B4NY_CPBiMI6i7mhMbOhPD970I_9uFB2-G_I7gvBvMMqWhP37Him7RdYHkipFAVtNSz-K4Dd4cT6pt6bXHvAAZvAszHRQw9DrJ2B2z1NDR5pGNTX8uo0i-18mZhI1WDY5CrMW5ijMgGF46ejIRZCwgrdk6SuzyBATAMOUJkfBqv-UMBhF0QMeBCAXS5nDyTuR5ydQ_6OIjjBQ8B-bIXZrI_InfqOGCPFGo2EUPeAH1UZzsq8n-xux0W0Be09aAzPnnwJ-T4-3gBmjBVw6VbGmISUeeBJFD8Mm8CencuUeT_aAS_4QdkkLPKR7FfgkaoGPm-A_-ejgNUUHJwweMHzIsL-BDwdpg6Y80AaI_XDevNgQZe9R781Qh-3K7Z6P61apORtWjkYwYvIphN2iu6G1HFWnr9IFr9cFsKURjkiBnUpdhkoQATogCblcOQ6GGZAFtaKkTj-wGtODaw0xLYwxYoEYA-fqNaL413orC3YenBah4-LkHR27R58tEHTx09X168WP7y8_fZxxNEGhrZGr0grK7NAsa6zgmHW5kYXzaRplAkbcy9zCpw8UJjKuI1-jMNODX8RmiUE3nxYzyUL7gFpT2C85dqONC41MkGYjUyUcppbWK36ARu_tY-qDDKFyw0czBXTKhcxDQhSyhq4Hxu09JD2uLMYo61Ks5TecBSS6uJcFkbPSBkThi09iqe95u6R0FIQdCIOnw_9pCkV_NBgHqRhGUdRprfTGBPN4dBPCoeULC6ZRtC869HQLwVuNBsL5-GmEhn04hUvY6uROOrpqvvSg5pzvFBoSbYxKUUtCeM5spqu1Ppoj8H5vCBuPrFewRN_OusPy8EI5TlBhMo5IdIPcTaIItnmJATCJk8hzvRNFIr9tM5osmSeaTzwgLk-qE-MrFjvUPE-ONzookv6OQlazKdMzMjW0B-uScE5gFBqezYQ9cuG8P74QDkYX4ydZ7o2bJ4WtNjGzspyGA0-7pWyzLuA0DA_qO2Gmr3RlchscOK850D8PYsaWzu10KNThAWyX9b9SccGhnTS-hLItHWs41tvipVrpPI2JAKLKIzfSPtDBUm7RX34Pgu0WWivYCmXqxVCT7pekMrnrwbVUuKXHtjspt7bWQLwsqmN8RL6--Jay06LMc1JUvjQqZyyxXESWKI1DrSykArqorRc4aQwym_I9jVWjO7l1kOQSLxZ5gqxp3zodD5gjsKfmo36tc6jArYV4SAhFkL2Fw9Ggvrhadg3Wt_gSd6pI9Y6iJVVUwcfe5tOL_cs_XBYigOayKYZqtdAeWRUCkj2Cp6M9N3dkWUM862WDxrJBEFBK0ylcd-TeL86jqDs-r7w7hSbIoFQZTBn9DZ6dnZ3BFbsBfE0fU5WZStWptHfs-1URjCaIIskwEdDbM3LJuCIvbcYbIdseLvxpaqSl1nd4hNURpKV2Tm8YrImENI8OkJIMTxqCsOEwirrnUR3FYJQURWA01mcRo7FhpwVl9UoQkK8IknFlRlu5Rv8NYwwwrXQwwDvmCHjAETADN9xADWzKdU0hJRDRqCKR1iObngFw9wssCxDAmALYQR0K4q0jY2APoIWwQw9tnj1bFM52MQzEoHS3ZcA8Is5XAU36zwAthVXFVwJNp4Hb5_5Cn0LdJSygX4Paj6Z7SC0or20Li-WJPTxK0jzIecX4pjtqCJXDIAeOUNVE6V8ESo6jrIxK1_JLKKTRFZu-AJnoEiPGL0AOhs-jcGKxoFYNJxIRC_ikEnAyAdM2TJsadvcv-uMRWqppvXqK0l1RUZU99kRJJY9J2H9CJmBQAeDuNXv38xWyd42SXmXzTv0D1xhkhZZkFwv8dSsRcwrutQhfpC0oWag6TsHNNnIDXchGPE5FVKzhnYkdxiqZcPgMFtEFOBXyha1wDivLPhq3WHGjo82vKc_5-G42uwURYjKqB2LTWLm6d4Ox3MtxVDcZ2LmnaiMLi5G5wiISWIfxgV6tmk2pb0LaY-RKGmr31OuarQlct1F5rqiZailY9cUtH2z5yr1KX60XVL6HusTPaeiYi2nkxLwFb6Xnr_2Ck0PIrXAZYPmE3Su7vmGN6EVq5CEPASj5zCHHtntV82CX0qDpHEsGw1GDpjeUtOKykydAl5TgUAkaQSfTBiofdORBnwCQ-wB9jE0CAh_rIgAcZYzSAP6Pr4ScUynrolUKGQ4b5_qAC44cKUeb2GL0-bSNNwh4Ry6fAjfwfxoVlH2C0OcPps3Ll8ndsYvHVipwYzbA9ceMV9sSrHE8DJs1jQ9a58eOx_e_JwZjKiBejBqOd4i2Bf-rKkfHBeBRmBSwnI8p_x73m3DDyKMdAixlurCwLwAEMOj3G_RgrvLwJMCuBdC8_oYETaKnACS0RXBSQ9TGehLtp0mtWQnujMaU7MZATfHGbAi1vQWvWQpjFLXqMGGiJ_1cQig9YLmBGvX5S0ypqyon1Uq2Osmw2uQgo7mNQlfJHo8UwC9aFfS5SBKsgTPq2ohtRu3CgwkHMHKrDbeJygIzO-7q48QD12HQrIavaIDk7_-Ie3AZoDEIVRZSNKRGptiSoAZK04quxB1_k0vHvOaEB0_B6Z1ybE49S9JXK1YALiBQdbdR7X7Rn54fvkOz-G31JL-jQruvJDc7gI1xFt_t5OEi6x5ziV1xjHK2FjjX5NaxH3ghi-wLHJXnU_fNK8_0Dm9cUe2Bj8S9OFFQyRjrFQfn9YT5Vb_BCwwbSJleXPTDy98P_Tyn6wd-_o0ujZOYWjHZbicL93hG_jzM6_g5HXT7nPiGYl1s5K-lMtJ-FnkevwwrbCMt5ro8-2_5kMhtPRsiqkkg60TBjSBm8kalaS591oymSDXrBIU2G5GDMEYUa0mRbVOKBLZvhOO0OPCvipjC1Ewdtw3QnfRHo4OwrbWy3CyNzHMBlWEcTVsrp0cXLpe_NroC3gDt2-cLb77aIXRZLHJdFmvJMSImyt3--GK8Z3Yu6jRvGn0Bod8ffxmijYGFqwb1Azr2tF8nciMfaR5Ep8XesQesced7Eer5F5cNz79qWZKjblrqlta7TRr55vhoHi3vF0kmzJqSxKohMIiazvNheLBsI1S-1A_1nSKVTZ8SlrUzWiM2W11ROSVRuKiThmFw1QfrpGyKUJ9OF7UaUoPRlxaS5-32J43rQ34OjjBUF2pVRxXIERSdmjH4-qE_PliYySpla_jrQdtfHy60mSmX9cJpvR88p2DHll0M_tSy6eiPLhtE_ZZ4_pFl0z-3bFjz8uvONqpX_YFlfR8pf2m3kFE_neVX-fmIdbedWf9et-EHcPJGGev-oi78kXbvH-20_zWN9r-mz_6XtNn_VJfde9-TH3g-CfonON9I7lqoIowtVW2QaqiNRrZFnujikSImLLSLjUyp0q5cCBaKcrOUZs-TYzPHUMtH-9hE0-AjzYWDlX7m23_LmchKVf08DxxaQiROYWIP41QaEqcoeIU5LKbuKrFdnu6h5hwKRXq20mYD0jq1oSA2FP1jJx_cmV_Vc5aH8eDk5wY3TiiyV2kdm4x6E9hwj4MqE_0o6rWb9j4Yao0dtKYOqsSLHj4JbenmHG_G808HkwaDg0mD1jyAx_6ID598YcRgKdMBwMGIwXHEIDsD36X3bGpDcjGjPVzQmi0IkMJlzGoPKfy40h6J_T28SbSPNz5CYr9FYqiL6dr4UHTMSmT9HB-3iCQ3d7FZLA22i2TPJxVYsl_KXO-w7meUbMa1VN5S1bgv2EysXJUacsoWuswkIGEeuTG01DvWDB480QyeHG0GD1oQdMHHe8EHAPhsezle5jON1b3l4e72du8_0ZU8tnu_OQbxw-X7H-fX_9EYEdbkMoSDO2oHKuxTr0WOs-X1dK03VjEYoXLr64UY0nhosmphJAHNXG1ElzJTnGGjHFCaRIYrwxhshf-hYbJdSCXmgimeCMujHhk3-Yat1Ual_BsRqhrweLc_z-J6TlMYMawUFRvRrniiK-J8wt8gWeFjB3PJfrYTBdj3EqmDW01KMwwZbpFbjVODlgq1jRyvNRYaY20rPixtBBJLG34h0zuQFX7iWFtzMBz_ibbm3uDERd2dfKKpyZanuWgy_lJLkw3gHqnUtXl-IzJJe4sa_d66nblfivLsCX_Jng1blagRddUmTQNJT5_8if5oqnfFXk1EKLOTWHMiO0QX7isgVLunSd-cfkhB0pPkarPkAXr_0xmyfXzt91qlSMj9gml6jpqg1fQDLjTJsMafhcTNgDPmgezYN1PxNxXURI1fVs_FXu-4HIE_f3K1IJemgDc385-rskVliNGOLzWWMiX-Bqfcgv-FCj5FtoP3lDQGzrYlNA4wqUZfHJEWUJGMsiOe2N-WlFw73dCW-PPizdW_3366mS1-uPzxp8XtnEa843YlYxmy8mc6fnWzbhwCcKpuDKr-JNnMdsfUpPhLhvqBRqv7oMV9mDcWKABU0mkkEdPxXmt6tLf_nzjZcK9PV3c3yL0F5MFTbfzqgadONjpekKnnAL6GtPOLPaZXrbiGm31-MKBJ3hlZugMiR4dEohFz5dIfksuQLZTWqMLF8VEF36c-wGnOKTRxzo8m9e3GNGP1GCSwarSXIF7s19GluJe2mqnEq_LBFkXqnHBgWITpI_ofuo64-RvNMI9HAX2nNQpuvKu5fXf1kcbwuzzkw3XsOPxYCfMWKVOZ9kJB1Q8KWoXDhCGIY8pQ-EOEV2g-gR_kX4WMpIr7VzxaKIo1MPso2XLK5WFA3_8WqfWrCfae-CPCxfIRTi5Nkr0Xxdp_jsnKySAanJ9Fk7PB5IRwf-_8Hw">
<img src="../examples/garden-house.svg" alt="Garden House — a two-storey family house on a 22 x 22 m suburban lot, ground floor shown" width="620" />
</a>

<b><a href="../examples/garden-house.arch">garden-house</a></b>

</div>

<table>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=jVfdbhu3Er7XU3yQLywhsrOWZSlNkAJp4uIcHLcG4rS5dKjdWS1rLimQ1I9PEaBXfYK-S-_Po_RJDma4K63kFI1utKI4H4cz33wze4I3yF29VHlEiKtCO6il8rEmG_HXb38gVoRcWWd1rgze-Ly6UXYB2qp6aei8d9I7wTsq1cpEGG0jPC2djwHWYaO81XbxCp9WD2eegi7IRq3MmSrWOjj_-Gm321nCx_v3t7c_3H-4vb2_--HNzQ0GsaLeCeZUeOfq4Tk-VITSOxtROOfhlmQDtI1O3DR6re0CvHcEhVwFKmQPr_7iNO-NSJt7J6iUMa9acChbYK5iBVJ5hUqtCao5pSwFnvef40eXVsOGaMl-R4dy5a2OK8_hwB2Z8ix3NiptqcDAOuhaLjk87y2NsujfpUBffPe-j197wMrqGFDXPWDhdYGrrAeEXBnCxUv5YZ2PFVbLXg84wfU2ktfsREXG4Bk4YzpqZ0OK0fb1JMsyFHqtC_LwKxvkCt__dHODivSiiggpaHxnAdUBG2UMh6wsOcp1N6hhqXJ6JStezHNnVrVFWBr2XXLQhvK5hArPBfu8B8EFtU4jVjp_sBQCxlmGXzHIRtkQg1mWdR6mWcbP7UNuXCB8bsF2F-6AXSSwSQsz2cN8td1lOnW2f_5q08lkb5qeP3O2JCK6eO3vm0iq2Fw4fYL-L4EBtuwqjJqTQf8m7X2O_-iYV2T7WAUKbTIe0uIB-pwKhmP0NgItOl9ke9lB_y4lqo_9R-CbBB7gSio7uCkqe9yLyR73X8qYLmgDyxCHvnKddTBTuDqY046vKlZfwBTapmKw0Sub0xMd6FBWLmG0fegowEHlt5VwLpBN9P_6_Y9kqcMTORnk2ucro4QQlqgQwRNlMKTK4avuEQJ6KDALilDwpMwXRKaHtAhwvIr7WmnbxOtyT-qNLmLFFMyOC6zSdkEwVEYgbNhdzWRpfdfFa9dlY8rrbI_5TZYdk_7YpQ7dppMdLZL5i6fmjUtJOpJLbhWfgHZ4Md3x4p9Au_dkUC5YbQu3aUptLK4BbcCujgN2aCAFzJt2ER5_hcHVeG8w27m6MxAGNLXMcgxlnF1IxpO08_aXCNo-4H9_IncrG8nzY4huTUdrpdfFgjAovNpYqIDwWM-d4QaDfTNqZeJeUBvyjMZXHAyptRdJdA5s2lPQZnd80RqJzfQLNslF7G04ev9g01yhc87sqc1V1uvW47Ndye5wRnigZURuSHENSUCb9qztIhzGI7hSpThcZaPJ5U5zmCBb4XyjOXeuVP0DU6G78PIykb0x5Ztux4fS2k9Os3AlZ_WWMcLf-XoaQDb6RyyZ_oOjKzClRdoEtJWI4UuEym3IQ1tZLJVH7rwlP8JcBW2hFkrbEOXfXcmM8PEtXDIJbtW0fuGqZbfaw0eHbibE4DC7ylDXLIilJ5bcZhxr9i2VTQrKQ8jHtwhR2SLgU-PLpzQ_OFefhnQ8qFjQiJF5ivAuJkEdXLzIZPrMdYjkbTu0MXSyY5eH7Me76_f__vn6ncgrY8xV_oCgZaRErFSUrac8oljyKFVO8CpWxJdVdgcrqfKUR2UXhk4DcuJCMNrS3kl2f5xldZ0mr1PpbeXZfiDQAZbW5GFVTcUR_VLCRDJFMvad9JuWgNwnOnm7xjPcyQUCBim9w0NeSmIEkxVoNJkcVNDkKmFKUJq2Vx3r-h5tk6dybDxIjfp87mJ0NXeoQFHErZ1ZtrO_UQ8RgUPhmDQiIMF-p2uygTMdomeWv0zxF_0MUHO3phHcmnyrojYGKO9WtkgTrqeSPNk8JW-w0ZHjP8TSad4adGxpPl9pU2i7OA24_enD9XuhQMBg-_rsIsuez9hNPKYfUx7oShH4k-NkD1sCiDviPJMjMMl95Cvzn1JKQjImpCdVcAFvlC9GAprYsXQPLGiSlt3Y0joqxN9U2lAq06WyfIg2BjWpIHHec7MRhs6K9HNuE5fN96z5lrFBhgtdN12fbz08-3bQPHH2mzyPrzJE2kb0eWO_tZp1rfYQT60uu1bZaNqYpNn-6CzuyMlqdnDWRTvrsOHFbqh9YjUVqx4QdTQkr1TA0rtfKI-7t6037WttX_6W3nk_f0Sf32nfKrtWoflHRUJ_nI2nZ9n0bDzj1c-9z73_Aw"><img src="../examples/studio.svg" width="270" alt="Studio one-bedroom flat" /></a><br/>
<b><a href="../examples/studio.arch">studio</a></b><br/>
<sub>The flagship: fitted kitchen and bath,<br/>an enclosed bath off the hall.<br/><b>Lint-clean, and import-free.</b></sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=nVfNbttGEL7rKT4oh9iArFK0pShOEyApWhRoix6auzUiR-Q21K6wuzSdFgH6EAX6QH2TPkkxs6Qs2Y7r9CSRnPl2fr-ZfYa3iJ07W3PpnduCduTjlm1EZ2INQsE2empQOO9N6fwEnTcxsoXIB2yMD_Fy9AzAbIpYc3o_0b-DEmjrbCWvtjih29cmgFT-9JUi5FOsOmqagI1324S0mqCrTVGjZG-uOShwqLlp4Kw8GA_XxsZYBtkSBHHBROMsnFVYAHzN_iNCTZ5LcFnxBMHBOshxKMiictiaEIytki3nyRu3Y2tsFSZgKmrULkQusf546ypMxK_O2ICTVemcx5pjx2xXE6ycxdci9Gb6tRz6ZtU7epHAN623Jraep6Nn-FZN1CzIoQFus1GpmppmMFc_mwAv1nCJWHvXVpKoIYPOq9KaYj0d7RqyGL_v3Nm7_vN3DcUxfh8BrTUxYLsdAZU3JWZZNgJCQQ1jdpmerPOxhjdVHUcj9KeXr_1VY66NrUARJ9kkO01BRjC_MS6yLLtZZlmGhtbcYPyDiUXNFl_hR9Uaow0c8KF_naCO0NdczgBFF7T-AEVfCPr54hb9JwqRPXr_xkc4ErlDHNE7PcCZXdzifE9Nc6wtITzUnmd77fxCrDjw8R1JJu6ev-YyB1L8ztwGPSY1prKIbpfAxKpjsD5X-ViC_gzv-yKAb22AsdFpivschB0VnNrVOmgFNkybS5AdqhdUeBdS63S1a1hhj7shkhS2p1izVBBZNLyJIGnRinbTEXC3NcE3kb1xHudZdtB2syzD73r20AvocyENui-eT7febbyzMdlOcV_0zwOYQgTb8lXfwU7NS4V-0B5TvE3agT4GRe1q9iytGSLZUnqTohiWJftDJB9Xl5AWUIrjSfqgbd3a5wEdp6NPxXUFN-Xr8iqZ6gaXpppcsVpg2KMzZazxMstQG1sxLJNPxyF04rbmLykPwA9GSZvgvtEHBxzhifjjeFp6n8Nb3sOjWP-XffmX2ZdLwjtjS9elAKZCmEonJK08U9p5QCYVY8R8_tBps_k9PYmHIlNEvhiU2JbDURcPqeTTtYvRbQdcEdJ6esdlSE2WRk7NVAZRI22LV1htmjbUK2yZQus53JZTl0rZWMseGypYCmpP_ULciT2N3WfdFrXwuNudqd8KDWMDR201pY3ZMstu8tkRbYyPkDvypXdrfhg5FW6CToB5lt0sNCqPWJc_jiHEmGdfYtQeMEX-0OOBqW_ENHgnHIX8RZ-SYa741oKafsFIbatT_UR72djqeUDgSrea82GbUCrVFJ1kk6Uye7tDdIqsM-10gqKR5nWJZ1KlvDqk3pqazfBZOSnSBxbCDG5D_TYSad3cyfjGm7LifmZSRcYOJu8JdW-v0Jyk_cV8yLvE40WWpfjth-cteojuegB_KrqMts8C9oP6Khj74amAi9kjgIVrlSq_xMLF8jGXJdw6qPPlPJvML_aD-uWdcvzFbWiMzwKZ8nW8Ko3OTE2cgi5l-C_3mLPztOAMmO9FcHyEeWxd7Tr2fb0rCT9a72Lyyztd2BVHsUo4A1X1EZothgq5SBVy3McUjMV9I-518PwBEihqMj4FWDpxMs_3wRBxpWQqNGhD9D6b-ztQixf_H6ovo6fW-PwwPosn1OcTgS8eBd7vOEzXHC6VK9JVpuyvMSYtZrKrP5eRwigaF2QzG44UEpumzXIDd82-JltJvBL6z9fsBxNtDBO5DwVTsg4bRHf0fImV_IQVdm2oOaR7Ddty54wsNm1UTDdsmeq8ibe7p15F1GBvrOyMYUd2cCL6ljHLZEj9_ReW8hvrtG6uW9OUks_9hPznjz9VSTaIJJ8pzbttupHsmjYkjhUpHXwaMIp7o6cK_e0NFbFJdzLyJtZbjqYAoSZbng0X1lXkm7hCxTGg8y6FtDRbDUvYz4GzNydqUD8VBv7VljiSVtEHxEZANLFhvWUBO-9-5SI-cA3Tz6Wnzl6tP2L81hf1N2SvKfRfZNqN8yxfnGWLs3wubz-NPo3-BQ"><img src="../examples/two-bed.svg" width="270" alt="Two-bedroom flat" /></a><br/>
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
<a href="https://playground.archlang.uk/#z=pVrdciK3tr7nKVbZF7HrgA_g2PE4NReMzcxQmUC2jY8vQXQLWrGQiKQ2JqlU5SH2M5wHy5PsWmtJ3Q2T-cnOXEwZaH1aWr_fWupjGIBXZqVlxwfr5A58uSjdQhhYlGYltN3Cn3_8G0IhYXI3Go6ng-loMu4MxredyU_D8Wj87h7ki1hvtIST595Z_-L0rHXcOoZpIWGjbYClsyZ4QvDBSRnAGvp0P3mYvgdhcvq0Ei6XJv02ntxN37dB8Sdvy1BIZ1rHUMi18ptCOnkG00IgmISlyALkMlO55I22hdUStNjZMrTBW_pyo4UBH0SQHlS4JikBvAoSfkui0U6NTeIXv9PDc3x2DrkTWw_GhkKZ1RmMAhixlh6W6llCrpzMgrLG41HmwmUF5NJnTi0kdDo_e2ug0_FSyyzQ3vNrQqbt53Byf9qG-UJkT3M4GVeqZ-XgT_KXUgTrZl7lEh9pw0JmovRJUrukBfGx1nHzE2glUXAXiq1wOcL50jjlZYIbnpI98GsvQ_r28fQM3qMyomDC5CjzvijCSbbq4Mch4Fdt2BYqK0B5dJAs6B1six09U1gUOJTOeBBbsUMfWeMvrWNwVuTX9JRWz8qswFm7JqkWNhSwkDl-4SGIJ96QzoMuIHDP5E5eumeVSVjgF3_-8e_WMUgT3K4NhdC6DQsRijZoUZocv3xSISukIYUrj16SPckchLZm1XDdM5gYCSJ_Vt66HWhlAopcaglOihz9qg3zx9ndZPLjbDyZzob_ehhMJ3ezt4Ob0fjd_HvQUjxLEOkcsFWhSL4EizKACh6k8Ii7VSa3WzqSCrBVWoMXO_C2ijAvSe-3d4O309H4HbwfPtyN7qejm3t4O7mDwRgG9z8Nb6Zt3AIE5GKn1aoIsJbCl06upQlnMHBZ8UGYFRTCt47BWPClgbXNpcaFoEVQocwlSWIs5CJIiqoDF_Bi56PR0agiHUBb-4TAvJyPui1EkM_SgVjYMkBht7AuswJYvMyuKZKdLVcFqFCnFIuJAG24TK5OYa047nNrHfwwGt_en8EAdb3EX-jseovS4d4yr9yE4sNJdCLTyeVSlDrAkzK5B4p-VK4UeB7-CItS6Vw62NpS5yCyUAqtd7ApKRFVOUWrHA_ZTGwkWornZal1p5B0VnxYOrAmcJrKZfZEKBubPckAjML-apdLENC76HZhvYbMOqdy667JSHRYzpfs4gZTY_wGlxPoQi2tziNo5f74HQqsUAj0QLs1YDfSUAAK0nkohAH7TH9JWIusUEZ6OvGA9Me6ZUH8VspNlSTZWVAD91tlVienc3CSw9-UWsPSOhBaR1vE9PI4u38cjd_NJm_up3cPN9Ph7RwyYciYm43eAetrTUq1RnNqCVtbxRZu6FMaSvmidQzJ0HOWeA6LHWydCnhYY8n-INBldBsy4Ry6skfBQbjsrEUOd_Qmlscj-K0FUBrU2nrdAjiG-cqpHC668yo3o6fvYCNcUFgb2LmUh163C6FQ2VOVt5I3e6yTmA4MQaLDd9YyOOmp4pRe5qiABTrl4-Tuh8Hd5GF8C8LDVmp9DQKW6iWUjhAzmcN8qUtfzEGshDI-gCBcFKAWSwv0fGtA8IYkmpHew8mff_z_RfcUMmtdrgwlgCSyk95q9IsoFAGjCjreiA36TYDb4d3o_4a3jfWg1RPaGkQZCutkjgHEjkLq63W7c3C2NLmk9Ielh5BH4-mEizy6DArhhMKd54-ztw9349H04W44exx8-DC7mXz4MLofTcZzPhQGDNZdVDImiFw69Sxzgm1IRikDMPVLB3iGDaaMyCJIOOVhSa6KykxR7SWYcr2QzmPeINDSZIWoM463VA3JGRa7gP6ISEpLJhVnLYDoOy2AjdhIB4NzNksmNojpM6El9K57XXyEa1-5aQHkau1Rlxb9lh4sZE6FCctlq_XVTIcE73Q6HfCF1Br-B1eUGflS57_4xyGxnfmNMnIOrjS-yoGwVXkoSDe5eq7oW0yZVLuJGpDKYo2UhaKC-H0FzKV-DrmN671YS0oqDdKJYGfwBjkEZnWkbHkVn6l2eFhIbbeELBqxY82cc81iB3cPY7gd3U8H45thRVzIGb9BWzofYGOVCWzyuAPL-jj7aXLzw3A6u3sYz1MNZpE3wkgEyMSzCrtIPDCBs6BerqhWt4DdXuWv2Tr4T74E6ZR1AHXA9rtd-A1Ouu3uKZz0-t1u86-riy5-SH9k2noJvzewt7OFzHuIXSeHGrvH2JcJlP749gqhPgLpfwHkVQJ59SkQ8pvPg6SF8Xh_hZII3mdQzuu1_Ddr50CayCu_hHN53hCIPxzoRoTiC7q5uKqB6O-_EijW8M_hXDUEumoerA515tSdf_iP8N41gveEEtQp83neYyMt9opeBU6JWsoNKNOOaRFdnondOvaCBBqJZmcpMkwCzPbP4L6ObTihBLa3F5We3BIBNJLqCEYQkQOVv3az2GJgtedQ4X9e_SoBvfoF3QG0WEgNRx_44f-FW4W86AjrnU9dSk7f7YGnEELwFCsJ_PwQ_E3kLL2jKAOBRyZzCNtPsK--Frb_RdgUIKwKDoM92PPvatgf-OEEGmEjxB4sUtEkbSPACBalfyEyG2HfC61rzARLEJlyWYmNiN3HT2FU4bOfE37_qtt96fcb2hCh-BifuPGeV8SQQsxGDDJm_wDzAz98oIoyKK3Cbg-W-s8o6tWBqN92D2CH-PDRoagE0QhbqlnXFDTEWpEweBVK0hP8rbDF5opGNdypKJ9GMbF-NhtsFVLDRby7qj-NDgDjjIHy1_mMgfHgvW6dgLj44zecz7iiEQhouQyRdCvTqiRsNFNI4GLvpDz1k9jgyuypalyq9kz5ptxxCkGYzRlDJrjniaxMuNhhRJaFnToycsEdjhTULxCT0SgOl3iSiKRvUB0q7sRgIVgcvTQpgw_ChdjExA291SqHjZKOQBcybGWSqzpcZN_cY8cGP3PWRwqlhff7Roi6S80pWgODsV1Zon9gifosbIA3afbyhDmbe1XqpK7rViqZYmdLWGFq_nRrhX0ewjJ1xsYtzZDIq5iPxf6V2iKalTRaMbSPXTA73T8qpV5rILEHEeA7zDPxoJggG25W-9kBRv8Ao9dFkEMMx238R76KeQWdtNkXE9MuBDYYPFJYWUuN3MpeY79HzoHdjrbZk697_diicL-Pc9H04NKW2scW3yvqauLcgE4ijN9iQ4Kzs3ac7Wka1vBcJOL6tQwqY-nQE5usGi0qNE7DttIHlBXHU9ypsYeQAnAuqp6bbJawVfJpSm7rNRZ3dm9ytD3X_lmsF5VfpyTMod6MK8KNAxi1RiWIQEsy6wxmA-ODFHk7Dm2IDpTUVMe5SWqB8ZerC_6K2-wrfoDjFRlDTBwHzJ03d3JjHQ7s4JxBfGHdoSNieYoGYV-K_FEELH8NX2qosnahakCDGZ6S1LJ0NI1pTCax2UFlou3jeAf_83vTHIKMuYNsp6LLejBSEWRlquRnmPg-nvjsHzCZKW58eMbzvUPywW4EdutRFn_dLO2s8zTOwp1SulP5a7vHUTAwEk2J6evblL5iyB4ub7K9bz9a3vvS8o3gAl5RjYuLi3r5K0ovvLwmQnsATQLAdZAZQNy_39ifNdio9Jzm_ylFJ7wxD8yxU72OrLsQCxXEIk4LMHH75sVBot3Cb2QWGoN9SvVYDXxqcD81-YZfSoXz82khOaNLg8EV0sc0lVC5pCaXJ8cqf22S2SLfrVj6odWoZh0sjRQcl2L-T2vj0ssvLO1XtqrXfnmp3FtK_R965sdmTg38McRbGDp9GuGBiFc1B-CRUNfg7IWHTliD80T9ILS_QS6Z70FvZ16ZJ0jN0OVld19bfy23j0Zr14kCYfaQfWLpFDmXFf-LyJf7QjecPo4w_6HXR6evBqJUFfjKDsePC291GWRzAFjNSEmsdry4MJKoDC5jb3cWLxPn5NTVDRKWGldNsuhE33gunXGIw6XTLpceb_wUVvlc-SBMxpx08GEyfse9a1wBJ3FWFMdhmNP3Jk1plHNaX5RRGbZexY7puCqsv5TCBek6OH8nxhWnoPuzrO-jKX-V8TKm-jUTQWi7KuVZVaa8MCoIt6sNhrjCZDzYZd9TLvZC--U5zaXTNIxAq82QM9N1EXNlZbDAvx3cDEmJxh7OqTEnORUC9Qhbg_SzwMFfC7ByGkUOEE3F_p5s3eS9UevnwEaCHhZoZaDukmm2m0eHZ0_f28IH-yxT6_Y1W_RfHWyxB7d0Kl_JvwFHZPeTcJktTZDu6-F6vUPp9vCIesb9KNTZ9JFdA1k49rkX3ZdLGl3Xq7cZyfHR6oUNARlPY3W3-_LdwWpf2C2Rl4PVzMqbq191uy-vmIR8rApaXzX-nxIAqw3Jvy-CXYpqzNPuc-KspwWUlGNbf2-X4mhvscpfhxlPj4BLcJUle_WohDZ-VY8HpvjkPtBC5g1r8vjpjNtoQrjACUN3bzT0RYD-3wLICqEcs6vuRbfd618k8XEpumTkEdWBWetU3z-H1P_uv0eK9v2qGEQuUTna5ecC8u_Ann8eti53RIvE8z-sd1xD6td3lIe19fj6hbN2ycWMr_hs4Dd06nEOvZzAlacQqYYlFnKMQ4VfD2-EhdnFYQO9G6GxVeY3ZFTgWawtA32rfHUNuMArc1-wsXBqgpqbf-PBITxOWShx6yWVujq9b3TpkS-0Ya0ClhYR-H6eW7_U2KztcywkallVNI-T4FgEXbrk8zKzOIXG9mzZoAAei9YTj6bBB7k5S0KC8mlqwXMKuj3JYZ6mYHN2BtwkyVN1NUas8YDYYhOVSDzCLok-4V0h7FPLOR5BJDktq5FfnMhzvFeMt1w0IEHezpBDJOJvZ4Mf34zePUwe7uf7NoNVKXk8dMx3qiHarPmKxto6Sa8WzNMLTHhx_yR3_FKIMoHefKFPjdvG7Rk8FoInCyrwpRzfgiYv-2nwbli9CoH74m6oPhNwLgLKZLpM3kcBUd2--kLKEC-YsR0KFgrsO_G-II7291WJ4RVU0JKu6QE2zv6MV8BH9-k9t-oin35HccxssYMjfCvmRphn4eMvyAyP-t3-Zad71emd47e_t35v_Qc"><img src="../examples/bungalow.svg" width="270" alt="Bungalow with sliding, pocket and bifold doors" /></a><br/>
<b><a href="../examples/bungalow.arch">bungalow</a></b><br/>
<sub>The door vocabulary: sliding, pocket<br/>and bifold leaves — panels, not arcs.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=pVrvcttGkv_Op-iSKmX7jmRIUbRk7TlVTETb2tNJLkk5J19OGgJNYlbDGezMQCCzlao8xD3DPlie5Kp7ZgBQku29hB9sEWj09P8_P3AfZlDgRqyMFgpWwuaooRQPUkmjT8DJDXgrSvzFyJwJlEIr0YGVeiX1CgRk0maVEhas8ZXOxbC339uH-QPaLRhfoAXciHWpEKROf7pvQTpYVFJ5WFqzBouZF3ql0PVhgZmoHIIvhCeymv4XvX1YKmMslEpoqFwllNqCdEO4KaQDo5FotfGJF8s0u_j504f51bwPQucgPeBGOu_AG3CFqXv74RRfIPjagDZ6QI9LJTWySmYNS2PXDjKzLo1DqKUvSOvKPmAOtVDqhBWGQPz7b_-E0qjtymh4uelvX_GVzkeQEUolM-nZiPD7b_9LZsk8SYRKZAjCouiDEgtUIDwz__qHdMhQe2tk3gdtYGEqndMJC7MBobd1gZadQJRCuxrtrtzkSYUgPLzMNv1s-wqsyGXlSGqwxC24oM8CwhqFqyzmIFxQQG2hlFf_c8Bchc2iASKTq8cCN0b8NDs_h_np-3kfcitqTQwFeFshXP_3-29Pf3pH3NjKNx_m8GH-0-z95QWcXcPF5Q1czd__eD676sPs4hRuPsxu6AbRfbw8u7gZwgwshmCIgQ5mGYJ2nSTr7UMmLMf10lSWCKR38IDWywwdWWQLb-Hfvx3A1b-5v1v_cvLq2wP2nNAgrRVecgLpar1AS8ZfWZlDJnRvn9xt0Tkmd4Y5O2VKzGEpMpGjA40PaJM9G1sLvfWF1KsTcOg5wE3lSZYreAtH09Gotw9Gg4DpCNbrcCJFOYqsAG3WkiQiOsB8hRTA6GAhsnu6eEiGIWtTgHAOZEIpx3_29sNj0oHaSr0KyUMCdAilZzagjLl3oOQ9Cb6Wzot7HMK1AU9p6QpUqsn1JPBkcDiYgreSUx6kdh5FPoxFY8c44DyWDg5JHpFZ4xwL83o0GkFuat2HupBZ0dunQ1IUkvRBaGSO5EjcgBI6p0rBCUDmSpkL8HJMHPtHo9HoFbwcj4nBOHyZdv4ed4jC9cnOE_yNmb6jOEr-NcsoEtUYs2Tp-0CPjGAD4wP63zygFUrFoEqSx4CKMrsC0QdVBdSFUQhrqZRco-e4ISPnaCnuQsxUPtUrL0oMlXkGDjOj8yYdhG8MVwi1BJcJheAoTqV2MkeQnqoscjtoW4CwFBBINTS1CAffz28-zecXqaKehIQqjdTecWRGI1QebSfBdN7UYKk1a4yutw8LLGS4t2bLcFwaG_wfrRKs3A_Cc4TGG0H6Pkw4WBDLIVzLDdcjoXr74EpzT62s0iCU4TxA-JuR2oXgEbAWzmi7hdxWa1jKkCBk9DxX0ZxkF74tw71SWA-1sb4Ai4Lrr69lhkM4C93MSu-Ra9zlxZwbCIUEae5wLVM37e3DnbDZHeeug5c-FG_qcJAp43Ag9IBqLHWnE6qldDEPJTXJQkwLoR6Q01W6V30wVJFEaBRIXY4Oj3WQ7USKU0RS_mb3w3AxdlYBS4sIWWFkhieBZ7S05mYSQ-qFg7OLq9np2Y_XfSp5PtroheseHJ-NXUdql1m5wDx0KOETsz4FmKmygscNpTgKyWKUxCkYX8SwYWtRsHZGB4U-nBQHFFhQzN5x24uHU_frGOGOY40zTqyxI3OsNkl0Y3Ophd3CzGbFudAraiRGP6CmfhC0ENxfX7jQjolYOu4B5Pkdg_SbNLBIcRcKeVBxy5wrSiLhYHb619kP84sbGmO6ilnB85YvhCY9qCu4wlgfGlrI4ZB5SxozuB5SOHiYvKaKVArnW392vJkZq9FyI5xMpoc7TgVHmpjaPfII1anGJ6nGkyQKxUMcHS060p-uVprYYBwxUuJLz1Yhf-VyDbkUayT5o8Z3sRlxY4xtsywkl4e2ZGWCMsOUqKVehbpVGifJR8isjQ6aCA__UWb-u7vk51qo-6AX5-liC7OrH-B8fvH-5kPq58fDyWTyDXl1QlVmZZGGWPf3SljkhhedFIoGqSqSU1MFoaTiVk91PZVlT-6n2rgg7WYXF5c3s5uzy4thbFrjIdvEgai8Se3jrglNrbbhztrkGAtSEQxPpYSzdyWpNBA5dw7JAcwfavbN_JgVQuo-X7si71GLKdFCLp2XOvM866URgcxPNztrgVkPE98bjlazZnK2KTN3JBpSbRMbydO5khiLchhxJoNg2qbahwhMfMPwTjqmnktezuUatWM3w_c_w4fZxekQ5jrndgSXV6fzq6ZKlFVsUEC52Nih8qGHtEsJuXBJ3dVW2nUax_n83Q3JsBZc0GmtGXznDYcJFX0ElJSeiXUppOVxrBY2b1tgKo1hEvaFNdWq2PERvLz7dHt69l-3ZxfXZ6dzClbu8YnxWlCtxIEoac0QC2rmtShfDWEWz7h89-56fgOFYFMvEBZytUqFQ_ow052E0lKpxhhxQHUx9Uk-kvaFo9gONhUr8qbfkfeFY5cPcOORCtj3lz-x-7gVxU3AlUps26EvUyisjIblMIkdCDWbg2w6Pg6NyXlJ98Ok0gmJZqXsNz2MEinuP2thV1JD2IlEGymwQPKoCxF7MISL4DUoyEFUg9KmIODO48bfcepZDhIi0ZFeI_KwiSedIaWVLW6vcS7kYO60rGRgMoET2yjNhGb2tFxyFvGKyO0E1ZLKFzUW6gxXl2enQR5WsLsbpgpRG-ua3bIMe-eDkIoDhqdQttuABqd2wqOx0zXFjOVNB3AJXVSK5hXqJIm39CEHCqkCIZUIqtsD9kcK9cswNKYS32-G0vaEWPVfuCY9aw2aWnRtKpXDyvDmEUZnNlBJtYWMwlSLbXAj58td2K_3fv_tn3u889KyetfvZH6aI-NkwB5aSIeZDzzp9Jq6W5_sUYstLNDXiLo1B_fZmNqJcwiFdkgJ5RqjDzg-paNpEzuqi8oXxsK9pkbrzBq5X3TZNv7NDXKytPNpKRR6H8oKWkk7N6MuApzkDSwzisb0YBcatjEQ7O0fLF8vD3EvTEQkZYEbeBCqQp7Ow1LJ4cTrCG8dS07ZPpQmK7AfGzoP1Fobz7sySH3vhj3GcvY-xI73MeJOe_CPHkClycbrdQ_Cajsd9SDuJuMT_hIKflX2AJ40wl6PEZEnitD1fRgMBoOwm4bsDENR6ryD_8-H-X0S6j4ZlfghDVJx68yUye5r6TCFUylWTf_i-SS1LFtp5jYa8JrD6g2IVZ_LxGA8aS73gb8MDmgjjZQ1EiVfGRwcE6kzVbrOjPnqYHLY3OsDfxkc8goayOnAOCqmiYlqYv1obgqBahwy53YNdTtTaImW4lKsusCe6CIx1Ll5QlSoV75w3JW0Ya4xOlsmIQfXKLSDvcdDVTDj3rAHsWXkbwP8QI3HSmPDSqMJi6HpmIJsd_OPF9rtP1yYPvo-fvRABwnY4dBe4eWsB_BrJ_xSjTjhtFpWNAvxNtLv7oiUA5017rnwS8pywaH1U8btIynL69w_uqK1wjNMN22udbeg9n7noUcEjxWicI5r9eCPfZjfnOYwnq9CndK7G0lKLarRcbpuAQXcwAK3Ji4PcUwkpp1lkWeFsFnH4uzCnNGgGmHzI3VoxHE7QUX63SI8a2s2NbwcHxxMWzipgy39-oSRxi8yGtGzh09xqWcY1V9idNTy2cG0nvKpv6jZ4VGj2A4e9pSP-7o8rN0jLO0ZRv-ChRKnburtRCeNA384KLvRyXOFzN-mpbuDmh8_myYRyN-7Cg_staTHEyKtHFLVCz0rcV9xXKQXCZ9HJ3fjo406Tt50cMChwsGBhgp-PFlJWgp3j4bO0Z_DQo-6B7dSdA--9lUuTUfhg1Zhs1zKDHePrdtjP4e6dsKvI0H30BsUcGXMOhzL9B1tc6kfa-s6x34W4N0J11aIXW2Nxc6pb46bU503Vqx2tXXwWNtnsOTH4d0Ro3v0XHsrdBZPPyIwZzw-ao6nyXC7ezg-8fDkabF6VMZGzx_-PoAZ3fDqqB7Dq03E0lgvlDt5DpqJE1IAMb-WiPEpUqikbOmgOBGTgVrmvoDxIfeqXXro0h9Mv-EZ-gv0dZf-cDx8_fromy_Qux36aRToC_Q78hx9VR63o--bp_K0BscYHNzqVkr8Qkz-WF-mqbBh55TMCWydESa0JHFoJUEXlzFX0-IoYDw8hDUQHObRDnLpsvQiJzXmdohLqxAHagCBA0bhvNgGVOAvtHjT0VKv7sLJfBKvPAEj9gQTh4nXESwEjhdpgjKAQRFkntI3oEuj0z1zSssdby7U-nPaYGjEul0LqSEeTyqHCZNwUcqijgOCeUDh0pMvaqlzUxOPWuoYre2zR9NRcvZBcPYjetihH4_as56nr3fpjw6mX6R3u_QHVL--SP9I_uNH_Nvga4CVP9V7w4b3BP6Nl7s1a_DdTseKUF2cVpm47SxE2xY72CFuNVCGAI9lZbX09Hr2T4y1HzvYjQOLy4QoCp3Rdh9-afByfvvxfPbD_Pbj5fnPEYnRBOhFiC3QBnxJMN8G6nrFA2_AP-hVzcB5ETDcUmKGkF4iCQ1i4YyqPMKd8Hdh36M9I4AcIrtnxgxet2gDiXuXID6a0RqgnPLTgcIVgZ8E2O7AVGnxkz7ke8IRm32ZfwHA6Jnx7dWAHAPs81MzzeDwQCi5ov0zaCTpMAZhEqjegTXTO9AksoDr88uP89OIT9CLBeJM6b4UNr7laEA4GwF4NglPpEtpXQCzSE56jA4ewvfGF7BAzeRhWXYi6DrmvZ1fxUSIUgReziiZQ6W9VHD36fbdj1cXZzc_Xs1vyRa3P1yen59dn11ecImzpC9B-ekXAsya2STYkF_Pdczzl6YcFiK8TIaswOwe8yH8JyN69EqVoAHGaxLOtA2c-QXB8pZVCmU3gDzx1XwLFDRw_PLWIf02INCmuZ2812aOzN8ub3N09xDeZaGFbjDFeuJwtaZ3QuNuPoKTvyD_tZm2E_UnY--D3fcoEFa3-ul5xHT5mfPiuhPPCVWbzqGFefO6Pee6QNq-4yGufnoKveoF8Iyd8hhE7aA_nU6psDDPN6PR5s1o1I6pRJvExqccPQrocpwctww_wxHFHsGtzPEZGYM3w79hVHszHfWPD1sZyQKbw2mj9_cd07pnZGSXdzi-OZyO-vxzhn-J4w5Deg9ko-0mpCpzYSbT6PWlyCigo7Wfs1yHyQENwdOj6Z9hcjj6iiDspOcM3vKYTL4ixw4PQi2lVxjhmtKav2Hmn4FI-TYD57eLLeylF9DxuvAIewejg9eD0fFg_HqPkZpfe_8H"><img src="../examples/hexagon-pavilion.svg" width="270" alt="Hexagonal pavilion of six wedge-shaped galleries" /></a><br/>
<b><a href="../examples/hexagon-pavilion.arch">hexagon-pavilion</a></b><br/>
<sub>Six polygon rooms round a circular rotunda:<br/><code>room … polygon</code> meets <code>room circle</code>.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=pVnrbhs3Fv6vpziwfyRGJHUkX5K4dQFtosRGUzmwtbCLooiomTMaNhSpkhyPtUWAPMQ-Qx4sT7J7DjkzkpKmya5-WDI1_M79qn0YgTUVmBxyU1rwaK1IEbIKlZJ64WCBGq3wmEFuzRIuJ2NIzXJlNGrfhZUSKWYgdAZLaa2xmPU7-519GDVQ0oEvEJxYIj2uIyG5RNcFZ0B6cIUpVQZzhMpK71GD0Sn2YdZQmsGjzj7MmNyMIAtTwcimxSuhF-DEmogI32VOfCEd5FK1tJdCKXSeOVfoEfBe0CcweWefH1kJ79HqU2YeWhGh1NI_rLqQdWEh5goP4E_4-P4DvIP4MrpVVxdE6QvSQtDWw6SbHIDUIL1j3K9-Xd5MIDXGZlILT5paCSuW6NFKhxnM11DJzBcMyloJjN4MuvB8_Hp63oXBAQgH5QCEh4cf3384IFihQWSZRedIFriYXE9Hk2dj-Pj-34B3aNcgM5DayQy_jd85pmaJDmbloP-DzH6csSpMT2YOLDovrIcV2m8Dldp5oVNkPyErsesIi2BshrYndYYr1Blqz8BkF5J52MocvBLuPwUXYFEosJgrTL00-hQyYyy4ivy-C4XUC3TkUN_GNPFZFUYh5NL3TMleh0AfAjM9uRQLZEebFhaR_JUiTczpGbpOEUlSVsb6gtjMpF5AqoxDtQ7x9fPF1dXl1cXkJbweXVxdw_R8DP-cXEyv-zCrZZ7Vwm1i1yZ_4MBUGoyVC6lZwaKz3wQxexOFTx3gnlwYXoyu4B4wWyB7TDmkR46PkoS8ETn42guD5EmSdKEqZEp-uiq9o2A3mm98fP-BH-jDSFHkCU8yEoeRfemgKoSHpXhLZmjySfPplJ2bzVMOYYnoQZlUqN79WQXetP_U7iMtzIUvrDFLtiu8lT4tUIMttYO5SN-C0d5wRLtCWCTolbB-DZVQKiQXci56O9ymmGxSTPowLRBSox3-UaJOkb7Vxss6Hwof84411QMHvjLw4mo8DinGsfHnxhf8CKMCkSAuWPGs06ChNcz4EmfFAeTGQjno7Acmj_gt4VOCIjpSRy1nmcIgE6HQ2Uzmsxj9_H-bBdl4AmJeqKTOqGholiSwRTjaVAVaBFQOg5uSW16-eHE9nl7D6GoMo6uL6fnP4-nFsy5MLqcw_eX1xeRlH2aczRwLQTnKWrFmyNvhd7eH390esUoEWUpLvejsgyuXVLWk7zdlIRVaGw8LU8sgYJYbO4OHLJxw8IMWS_wxUCFPpcxM2UPmEm2XLMSaA6k92pVRgvLCwXb6UVJHC5XaGqX-m43JJHMK9ELoBZFlaZj_kFQpmgg592gpBpbmDh3pj4LKVLpV1vV09PLl-AourrnUPru8vHp-MRlNx22chFTvwEkPJ0kCeWl9gTZUHC533iL6GHlgNLuadOAK8tglCu0aNw6KbYN2DWeQhK8GtaPH4-vx9B-jZz8F3-awIFcQSjlwXioFqZE6Jb2bO7RBck5trBv2lBNKCM4AirSA30vNeRcyK6pYqAtjSVF4T4XOWLDoS6vJ80TlDUdEnQZSXwql1lAIF9R3c_4Lq_D1q9GE9Dc9v7jmf_o7TY50TJK6DFYy66UxMmc-5taV9k7eIVXu2EhQZqgK4yhuOYlYjLIrXEiqqMKDgD9KYcnSJg_VgL1hK24FcxA8mdKEt0JSP0X-y_6fFtJj6ksrFFENcRpScqgKcyTNFkZTX8PsSg-ZNXccup19UGJtSt-HFyQysxvgc3mHp6DkHd3fzIJcVzWSH2nPN6CSMQctqIFaU_h19kPc41ZmZDEpZOG4fwTLgCEWnO0aS81LqXwfJoIaBZMHbRqb9WFi2FE6-6CFtaZCSldCw6D_BJbB4TzJKR2LsJcZ5FpCCUoq3GMPC6ch4Jj7YBkn1rH9onpHCaBODzH4gg_vsYGcgRkpHzJ0qZVzhF7vd2c0ldKVsVyj8kah1NE0sc2NJ8LryUtyY7ItOHnvETWU2sydt2VKbbQSc1TBdZq-OC0wfdsl9XKKrsTa9UNzQGznbfLRrLt412JuLMLri8lk_DzYasbosPfx_Yc9boLuu-uDWbfpq0Py7-zDs8ufX19OxpNp7AM2es1Tyo1S65rXmC2N1B6UfEtlfg2G6HPMtNnXWhmChRzSmnIRfCenxrXbKIgE3GozaMbwG5UfM1gZJzk1UOHKLWIfXmJdMtmEVi4KT-KQE3HItgHSfEcqC7lh5gtcIsxViSsraZ5goSajn8fPIX4nXOhqRGzf0rXQxq9X5OkKvceQYWuv7bLGyWVNDR8ngxnMlUnfUs1fUlgLqfsdHn32pjF7XZlqD_7sQFTActkB2IfjJIToIElOmxBjRQSbD5KEMnn6tlFm3WJy2UzD5DHLVemKGXjDoKHxIXtayEVKs0RIQ0rojItQIVTeY1yNzm26Qr8DsLAyg-OkA6A58ZSrDkAmKfuV1CzdoRVKdToAOzqmI4U-zCMAcAZPkyTZbJX3N8rj1pyY4coX34PRar2RQe8EO1hAjdUIzrgGbqMGnFAwTkHs1k2Pq9Dt7VTMiBxaEeL3V2pUuxD-niT1599qyW4GcBYf_zX5rT4ctoeD5vCwPRw2h0ft4SGD7sNVaHDq9qYR3rFrcjuIuQ8tuMlDIQ3q02G63rEe0bklNpP6H2LvdgCP4GZQHxFzt0M6GtZHxNrtIR0dBsZ6vV5va9blk__p1fmb-bpDViQu2MBwBkef-A0bTSGuuL0QOutStqPT0MYHza2U8Q3Y-ejVq-dwBoMnnwNLrXGOIkHBHH1FWbtOVgTvNniant_AGQyHSdIejp_fEKMV9MIDzTcvri4nUziDjL959hP0AiMdfoI7Z5mduQKVooOm8YE2HofHCfwZVwkPq_g3O6CT7CBMhfBuC656Q3MObQbq_LEBR0nkT3hILDMWfyDWDj5BIXW80V9CSeLNh9WXINzfQ8CjoJcGqj14F3TFJV1mZ3PMeHz3USUbLyf_hcEW99F3Yjn8B2Z79aUBRfOTpL1ZOnQwx4wIbFMKSqRLtba2KbErRFI1JeGLvY1L8AgGgyTpDgdEMZAi2NJLJf16ix57Xy1ZUOcWvQruoxdDI9m5UGqvFoIBUmnTMkwuW-h1x-c_VXmDHry1RX_Fd0InUcF3MOyePK01xxQjaGwhg6H24QV3kLxNMXm-kWFpsIqjVNNkfh8bTJuhDne4NDsls9hhaBNxFYocXIW4CrUiGg1yZYzt80MBIDsL-GzvxwkHSqghT4_jGB1Cjpc9gasgyhaIRWGZkVpxg2HCPhewBrz42AAjljk_d1oYWmNlZ9kbdlujoYkq4WF4GDYnvgBKShvMzDGLMs-Mhh-IyI9044eVcT_OwMediJKeqm_TLzVDDCVqs0IuJWFgyWTYpUXYsDhzdS_PJeTm4vn0nCeM2C2KtvGLz3F1Jm4eOEhRe4s0Dvc_Iy45eXCbHisqOnQrLSuu0cam7MIXDFgLILMzw89t6M8R-NNGfYMkSWJKDbsJSj5Sv1HyLgTUyTE7QXy1XGzY7_PXh40UT5MaoqX55ets8yYT9Hj8TQ6-mvqWDh8ndbYL1493rke7XtYtE1Wu0O_wYCC4jQ4llvvtsMypKdbNBbf1fLcQdwgiorajXpg7QjcvGn5pQt94Jo5p9ffBPWQeqZ-dwSAW-V2JwwMhRYWMGVU9_FTV75psE3vg-Tr2wKexrVxJDPu2JQpXNkt50gmljQdh58chQtAvRs_GEfJh7KEPYv4JawzebVFscOy1jRYYC2Kniw4y56XV0pcWOSUFf4j1i7bb_DnwTOs-b5Y97u6YOE2pyLNAyM8URPcDcvmNovY5KpWwGdAfa-a4QyWMRvEVyDD4CWEP6xjaAaRxFi3ENwJkxwyI3qwC0zuIT5Pk_mlskXbVIJzUAPHtM3gNlzscHh1_Fq9KgyuFN7EQ9LsBg_aDVqkKsS5PhscBjXT5-K_ENbkACH-lbjclf2EmxntC-qOItsaTRwwfN2a6NrnYq311urVLASszdDvLlFOYRRFmkKGlBdRGfufJqB7_ImhcN_V4VdbMNO3KmoeEVHihzKKkKJD3LO3c8u8O9RokN8bz4PZZ33VSvwWoK334t1b1Zg3ExZLa-kGt85Mnx0mrxk-R0zc0h76heCpp6wpbRvwS8uOj46S1Jk2BXyCTv3GedmMQ376BzNOvEmD-7QI8-TYBcitp6otvX0_mZHD8N8g15_X7J17vzWo3Fk84tt9tDIf1L1e9_-vFeKN2FVT_BvilH6M4S5dDSGkZ4eB2-PH9h9vho5tmxx2-YOjbI_ry6NHNUb9ZcR_x8modG1EqQbkSi-83luTUcG2tFR64poXl-vYVv8HeDrr11uJg58awuZEcbPyCGWdyPq1_1Nu5ebh78zDcPPxLWke73B2FG0dE62ibFi11pFcYy_XKmt8x9bBHO-VeWJSHhVYoRLxVfzNfw17903w8p5S4N0yGJ73kSW9wssee867zHw"><img src="../examples/terrace-row.svg" width="270" alt="A terrace of four mirrored houses" /></a><br/>
<b><a href="../examples/terrace-row.arch">terrace-row</a></b><br/>
<sub>One <code>component</code>, <code>place</code>d four times —<br/>mirrored in pairs, widths from a <code>let</code> array.</sub>
</td>
</tr>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=rVrrbhs5sv6vpyg4WMTekbQtyZLtzGwAjy1MjM0NtmdyDg4OLKq7Ws11q6kh2ZGU2VnsQ-wTnic5qCL7JsmyMtn8iCWb_KpY9yryBVzCP4cBrGDQhzks8mkqQ0jlVAu9BqFVnkUgIJQ6zFOhQaOIZDYDrdQc_u9f_wabINy9GY_vO5fvrzv3lz--Hd8BrsR8kWK39aL1AnpduPr59pfxNfw0_vBufH_73124T7AJJQ0IiHQ-fwUCJvwropniBGKlmUqcKqVBED-tFwAAk6VI0wmoGCZChxPAaIamXI5ZmCqTa2zz14WQGiaeMfMX8WsutMznXaHDZAIys1pFeYim67CJQWKHGLt5f3d1e_Pj-Bpkxli9EazovzmEmFktUpiKdRuMAmlpgxXZDDMLVoFIU4hVrmmFQyamDR8DP6Nel4sXSmbWycEmGk2i0uh7d3DaHyqdoQazEFmkMTVEKkXxGY2DPf5n7xTmfUARJicwxVRlM2IgU07ARDAUWq_pNyZMMMpTBK2WThlO2ER-qaW1mIHwwOObn97cg9ChAS1sgiRd4eRglwoMzqXbbPh3JhELhAwxMm2IMJVT1MJiun7FfxaZSNdGeuyZlhFMMZFZBJMITajlFKHT-btR2eSlgYm3OytVNgEtjEUtDZKMSIwwRbtEzEBaA7-Mb-9vrsZ3bQdt1BZ7qViDgEUiMkvmlSgdgbFayFliQYRaGXeEUl4aF0pb_t1SpI9glcOWFoSF4YrpWp0jpJjNbNKFMWM9Ii6MV68jIzMjI3TaFCESgrEii9hc20TMIdOC69vLTzfvfyJdyAgzK0ORAkoW_VKs2esctoNiiyEmhA7bxJjI1vBFqblzv34X7t-MnY92YbIQC9Rw2YeUyIdigRP4DiYmFClC71U_CCYQyxUW_IssU5YVwNBg5BeED--9lxTAdECLIiJnFBBrEfIO_jYMYA7TXKbk7XxWIlcaoJob5iDFGWbRxAHHMk1ZGHOhZzLrwo_KJmDFlPQoNEKcp-kaItTyM0ZtyJRNpDP4UGWxnOUancE5WEilsd7oVMZ2DwuWZ5pCImyYwLvL-_HtzeVbyA1GcDwJVRZqtLUAZBJMUxdNIoxFnpLThuygulLfQmgr6fTmpAs31sAybMNUGJm14VHaMMHswcjssQ2hyjOLug2xltEMWTLGqs8IM7TOcZevCmBlEMx6PlWp4cgJeSZkxJz6I3IwTATb8PykC58S9gx39EJCrwiX5eisY-CsY_xfH9_eXN3cu0gNV5dv33Y-_Hx_Rzp3IUhZ0iZ_lil2YRLJOWgRydzADyTGm-g1GJzNKZb9kL32imRt09JIijla1PADqfwmej0BKx4Rfvxw_wZmqOZo2doisLiyEGs1d2E8RYa0Ca4hE3OkOOuwb8-DIHBbKIJRKEY2joxMFzTa9QIjx6oBkVs1AZGS8NZg1plNkIzZsEHckjk42Oubu_ub91cc8-A4wihfpDIUFiOYrj2Z79zJOebbRBpAcvwO7fCR1Fgy4Rlaxj-ppEHUFolk86vSqlLzNqUX53RzFSFMc-tSnJmwzzMpND7sWmFZMOwOPrMkXlsmQbSwVHkaeT5c5F9KmzSkYZZskOS2cbuQ5BpCZWxhMAW0TNFnN1W4I4n6C2rVUXFs0LJ0FOXD0LZpR5jQclyJ0KZrWCZryHwYCymBaLnwefzTw_XNu4eb93c31-MJKF385sMv49u3lx8nVBPUCZE9GYq9H967Q0sLcxSU7I0z62skNyzlA5MvKsOJYTlGGKZCc9RgO5FZjFpj5GxuoQx7b7vKmBRYiHzrRWGoMqTEIig2Gxdm7n7hgD1dW-xUUZsErnJWyrwLly6mrUFEES1mpsz__O8EVNZ6sZ0AS9M2-dQqK1KYaZUviB1fiHCmKmJpt7VIRQZHt76uuqU_vnWV3BH81gLIMxLafN4CeAETTr7DYMLRE3pB8GojfrHk-kFAFh4-VtxQGIRBELD1C8oWNtfIoItUhBjBJE5zk0xAzAQlhto2zjpAyQS63e4wgFApHclMWITjQZ8cugO9YXDShUtXHqiYkXsBrSWLJm5xtdDI6VpYlwaJO2_xmVj4QMWMwVSEj1ThqSKTp92Wrz2GQQtgOyW2AGoJsQWQKW0TyBctgNJ9KODywnoqa4HPOC3mutPpdKjGyEPLGckJQWYwmQuqZUQKZZ5p10XvFdzMMx3-13I1JMjorw4OVwTFSUqGjxnJZRAEsEUBfoPjoB2cwPEwCIL6Jxb8Cf3Vf6LSGeF3d4j7otRbyMzJz7yCJRoLS7Kzf9SrYPgHoPB_6dY4XT7whvKENV7Jwn6D495ZwZP75Dn5vQHC2HtABoMCxH0qQcqDTMX6pQFX7PFRyrjn6_3MOWFUFpdFCd88jsb4wcDzBzp3knXsnO84UiLS9CF7Hqh_Wkfy3_zBxpw1PqO2uOLaf8llYeaCL5t6Zxj4FkNYnzk53h33yQTavRHjUXw8PQ-Cv4xOgwCkYXQBg85pZ8gRmzIbeUZUS0ku-bkWwRmOL0hdKuzCJ5E-FvGV1o8v7-5duGCG6oY-CcPlBHSeGWdHndfe9zqvncl1XoNRuU2KDLPIravay6bJM22hP_wTHPPukzYMgz_BMSGcsL7P6G8MdFLUNaSSlwZuf37_PYmOczmlMznNLVK_5YF16Mt9uP2zTdAK4MgiLLFdJhVrXOnftBo2sSdV3eJGzinYKYR_w3VI_-I8CNoXI9JSUXeRFmsrhpWJPbEi6D-D4UzNG8MejD7Z38k-PryB7l7BZ9mHUZfBxgpv8lyBUJQxvrgRMIA5CGlSBJWVDk3O7irDVGZcPHKLDHOk0sx1cqJowjciFoPt982g3TsdBlXU8t9-3wVkngE6awCdDUsHr5BCEeMDwt64c3paxED3aSdLeMDZvBL8-Vym2AdmDgA7a4Cd7QAzVsTPhdZGDPRgZUSsg6VqOl0fBnbWADvbAbYMlyz7vWAXdTD3bWcmW4bzZ8FOh3Uw962Z0bi-ECssqtD720se1xQlB9eMVERl6fp7muPl-jO-NIVLSQ5rVNJgZogFX18Qog9HK3KQoA3OKsEJC5xlAQuLl62LZcQlreYffbes7_f2Gx7MvHPR1HaFrWuworJ09_XOAf9aAF-4r3Ljy6OP_PPIH8ENGKO_as61wEHGbqRVHmtwvFlxboRUTDGFozFVNlmI8Eak6RHvpQGBAYopa0hcDVinUYw1i0aQSDVybC2cFVTqJftRfcdZn3YwwR2kwkSmkUaezFQBhKdffBw64Io1UhC68jtemqozYPRUfqZmr4nv4pYXV-n7G_iDurg-UYq-pF1eVoW4aoO8zUOIGEudlPVbRaS3fQgR1-BrRCKZbR8C64dohLSnDjEWX30IjjPNQzQMa4ekruAtbTraPMTTRJbhw3JDUj42MBE23iHTqBH5pOaYbRFZhtvY8wr74jDsd03kPdiixG7ENMYebmNfhiEaI6cpwqero01sjh_s78aK8NHA0R3_3PZ3_3dnvs-4xocFZlAA0Y5zCmE9V6QwcWOVFjPc8ve4GVH2RJNbjFEjhZM6IefrZ70dhBpHjWM-aRzvPGgcN238bNPGR8MaJ4wDn5R-1BxzmK6KYxluns_PLJ3yTjfdc1TJse6e8De366hQnEfZiP5VzX54rN8Z_V80Lmxq9y9c61FfyplXWDd-o7bDTy9KFiiBanQDVAVThDC3jGwTrfJZ4iaVNGsw5cUX1arlWKS4SXA5nqjnYeIX-wmya-Ndv8HYBkPlZ4JuUOdvBYr2Xym9FOsujOkYfIVVdndujrg2PGhSC8x8x-0_kvIU9xtU_qgMfPPBNkLdD8BSRjahUUGwuc33pG6b_0I3HsH-bUwt26LWf4aab6XdNv_lUGrLLWr1beS8m9uoB3zojdw2bil5G3trfVtpVZrW-B7RFxha5RZJ2KQggo0e5kJmEKl82kj5vlqrYJ11uLmNWbpRnlXgSpOdaiiTfMUwyfS8YvdJDZZZibdyP83qGFYnHT2hDhc4i60F1VMOZk_L1m178BnXbS0aDa-ap1kuDvpQ9nC1zun53dQZFam-OHCN9HCvuFzTUWyv72bS58MdtuFCKF_aoP4sQ-euxt-nUhAsQqe7DxTk_o80viajUbGzKEfT8EVtisINO41rbNk0XF8bKq1l5O8KuWhXy6xBGFQx4WRFr4WbPVQWWnDjudgSUe-0MikqusCkdGepKag1gFjUBRrD-La0oSQHUTfxKgdUWMUJyGV8UziouUyvv8tlVN5kCFfSPjQwRl-N4SzAeQyfqehD2WM2BFM_FW9pQLk6jUGK_pPEO6x8ZxuF9myCzLdBzp4DmW-CiB2cDII956E9tRQ9S8UX-mvnm_5R6yuzSC1ZSaNaFeH5cLZXKqm5njRYbjhgfb-3tX6wd_3F160fcGl4OD9B29njofilAVfr-_vX-2bjQH68kwTDmpOMnl3fr6_fy_-olvoO128jV-7Xb7C1fr--vnb9aGv9RhBprj_tP7u-ciia0nPNVmv02sDPQ6Zr99NXfzyt2FfzXoKR2SzFDjUMuAa-_3N1ZKTF0sCUhqT-1cD3dKt6d395c_vw8_t3l_dXb8bXE_d6ZJ6nVnoQBv41R-OefGSRH2jHUtMQAjXXPcZSLUo3UNZVPqwWdgsuL4rG4zQIVtwcRFK76zNM8bOwLkClMq5tHwS8_bzqDPv9IFjRfzXxxdJ26Er1m-PRCyimLv5ZiS5e6BRjY365Q1Nj0-anVry2emkw5QviFIUuX4gsEsnIoUhT5rJoDriAKlsNkmCc60zy9SST93GLJEDD8RPfXvk2dXtSxJuOnsIJXOvaLyV58S0456ffisPn6gfnJc5z5yIgshFyhaDbHfqGtwInr4rLYNB22fU7kPBnqB2bM91qVJHxbTe3oU0Sp3tI9M4rdPLyNrt3NRpx04vNHn8XlcEWlZqUKiJ-iHpReRKdctWvkbkvBH4gWH_wtWBNETfBziuwgR_fFFgfZehu3ZXaLeltZUZoHl0IOK0J2um1RolyFM1TCkrXaB6PDofq94Nnob5GXzsobPDaGx2sr22w0SFgPEypqUzFohhG9d2cbVgFEyoSVhd1Z1B6DVPMwuToSZjeOee2oBaVN2FQWJnNnoZw5dhXQ_jnceUjEs6m5TjCPwXiOoEx6dPqrMIcZ7_mUks0R6TLssGu8Clb2vKUHKEugnqEYrTde5_gzfdBnrfBk7zdoaYbe88Z7XIZ7kpYkapZTpfl7vGK4ae01BxOCGnyqnyOt9A8xHKX5wublB0l81K-iSkmTfTe2aLu2Fy7Jw2hmmN1Je_GY8VTuoKNpxKVH-LWgsCoqdCPGhdHezefjr5ic_3dZFPmvqXz7w57heg5YrFwq6ZzW3tuKH0AHHH4NJx_vnk43LC_D849Af0KuNH5JlwDbxk-A9QvgHqcRRnJ96N_CGUQ_CdQTp_mhV_TbvoeTz0K9Z8H37D5okn5Dx5gWEeZ_0GQs-A_AHL-NCc7heHuuQs9BN-wud-k_Af5Hw0rEHEIB_NaDK5zIFrPB_GnfGxQi-Wr0SHR5RDYs-dgy4sSpDePqQyldZf4ZY9h4Niga1wS_wK_eKV9AltdT-3Vth-aFzwF_q_lQ-3yKpukZqVN0RdDC63-jqF94qUpL6H2M3uYruHoUofJW-FyO0BE7zyP-kF_1AnOO72Rq2F-b_0_"><img src="../examples/library.svg" width="270" alt="Public library on an A2 sheet at 1:200" /></a><br/>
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
<a href="https://playground.archlang.uk/#z=rVltbxu5Ef6uXzGwPsRBJZ3ez9FdDtCluubQJA7ioEZxOFjU7qyWJy65Jble65IA_RH9hf0lxQz3RZLtpL1UHyxpRT4cPjPzzJDuwhJGc7iDC8ggEzu0fZeLCKFMjUMohVIOhEXwKT9T4Vk_Ex6tFApyodB77IHRCDlacDLGQafb6cJbE6UI0oE2HmKMjBVeGj2ASw0CLAoFsRWl1FtGT4WPUpCaAEDwMvDzFf_kcoxkIiOev-h0QXpwYu8gMjqy6BFStNiDjZXRrjR2R7PogdAEWCjhMQaFIgGpwafCQyIiEWMPvFRkgDWFjjvdsE30YI3JaHoMAhIrMlToHGyV-B1jcJFF1FDSGmGlsMtgs_AglBrA0kbpK6G3nS7ZTzzywsIxVSanvQgFkRKFQzAa1jR9vWDuAFqGicaP9U4_8h4_VruSRn_0UuFHTZi_uEgohO_1D7_CL0Jv6XOM2x9-ZcilUuDkHYg8R2Fhg8qUPUARpbQ4bRwVZqg9CNgUUsVooTSFikFEvhBK7SFGL6QK-yjFngnqdBuMymnK6C2gNsU2BW_I0TH8-5__AlG5eG8KiISmqHDI1IljD_OIVNxip8uxU1rpPeqamcbpAJPhEIBt96UJCwfHOl6RY8fbIvKFFQpcikoFr_KUVEY7dJ4-sJseeMnADPNBcbLBiN3FFEgHJb1HwlqJjkdaYxKGYj8FkPGkthKF87AVG4U9WAdvjQYzCL56NlwvODZ4al_ouC_6G-mJ2lwJ3XvYxFL6lMEjU1hHZhRWY8zUFxqWry7f_CXENTlHaufJISYBEVnjHEjPuG1EwbhhtSR6AqNP3Ekq9Th7NQW09A5MqcMKzgR2fIoPG8x5SO4h39IqwjnMNmpPaU1hqbeOrKchD1HMUcTQFPoV6OgoEq5fQC6sl7Qd1-PHRqt9pWenTmVzt-gZL2ZkzqdTZJMkMsIq_ReVGvRow6RH3uQOHOkIRxiHt9ymPgSc9O5hNvJaJWNUcoNWeFR7WL1--_7vYAWpC9mnIcZEFMpX9p2bjHIifgowmh3u3KG9JSMPt1-mMkrBi12Q8QqpWrlis9OF9y9XcPVytXpPsnv9cvkeXi__urqC9y9_voJ3q-Wflz--WtW7IYs5vTAynE-BSOkgIafQu7GDThfWuaCysByDEjp2kchxDX9qon8xG65ZAjSYnHYvb8l4aReAt2j3wEIR4nKDkcnQgeh0IZF3GIMusg1aCuZMKiUz9BYdXL7hvbxdvl29g_PJYAZZBkpsULkeDKuvUqN7Cl5mVVSxPZ0uxKhNJrXwxoa91kKSG6k9F5pKzSgwsqxlmp3IKTGm5yXXMa4gEx5JVnMqwRyybAAvhbqtlMQbGC0Ir15MFN70E-mfEDOupD2SvrpMKEVFNkX0wYwgZvtOt6IHRrQ4PZ5Ali2azHfgvGR1NjuwbWDeK70-xYy2sjWaCjks21LkRJbT8izZbe0WHlLBKbshz7sCY66CgdO2ToaIo3pY2Ft5i64XxKIin5M9SD3EJCeH4a8wYZoOyQltxlrhFnW8brSC2pjKp5W9CrdyoxASa7LwA_MnlNEYJNeVTAFFar3bTrctfIXDGM5pZiLvfEFBxmWNEb6rTaC6vwYRx7x69rQHMVp5i_Gi6RJCRQvJYqiSJXJbWKwVo_5hh5iTTDmPOWz2kAodD2AZx3WNlRwNeIvakxQ2HmpqG9UY2FpTkqusKSl-KpkeUPKlGBeKy1Xm1rBBdn1I68roSsCdyCiA9gue_uZy8M2b5evVN8t3qyUE-KBu4I0nAypXM3DdZNRBWv9aw4b0dbAWNkohRhdZuUHo939zRq_BYm6sd1Bo6kUao3_5dR08_77xpHSwHPdYc5eTBQUfCcuxyp-P5pSHd3AR0rFhpPBoKTNJD3JVOO4vHcQyQ-1Yd0i4qFX0CmGjTLRreS4NZMJuqaQQ5Q7MLVorNCwnT1yTI8Iiidb5-vrm6sXy1erm8m-rdz-9urxePx3AsolTcnuopiEheJUmmpWw2zr3v6tojKXYauO8jJ44MJwuFjOMqTeDyAjraAaB9apmDq1w2GY9Y9eq7VJTukGHmg04uzZ251KTn8GHDkChyaws6wB0YTQMXM-GCxDc3oRuh0OTpEDAaDSDVKikz12WRudaubl-0aYRRUSuRIQxI68TVbh0DWIrqFMJiD8tX6yuWO0qudhaGR9IDse6N4B3uaU2XZysDCZh8FBQQpNeWwAbEe2oJfemB8YGddAih7xwaUV8LjFCkLqSn5CAFHSM6oo8Ny40XE762vRBB4Kdo2EH4H4R7AC0JbBDHYf1KRR5ByjyHIscCQqPO8zWDnVQJDcd-snvqyMZfKBW1-xwAWfdUTIW4-kZfGqG0FT4QG5WNCCZJ1NMaADvod_v90N7vIDEFDZUjF74fNSbOx77-KsDFT_x8_Im7AnvSJyY29ohnIG1ZjX9_Ac4H_aGTylTh0P-9OkIzpnif4a7GA5bxPDlGJRb8odAKawb0BDf9zt2WqSx9jOrcCP94CqHph_04A0XLV7rqdB4hUbPeSvzLzjlUVd14afQbx32yhZPTtyOsvz47FulQuiIKXFiqYXdMyQrZDiFV9XdG9setauH1y8GBwzlNxVw2021HI0OOeLOnFgfV6xTNxy-TO4Rn9-4XFIn_yAsN86Hrw_HSPW32cV93DK6KQG-bC4fUT4cI1VfLh4w1yTJjfvj5s4fo6GMbvQfN3d-yEIbhqHG97_y1YEgTjJ-bm-o4ABQAT-vnUsvJ39HYJvuiLXQzB-WqIIOvgVFmN8fAVZnNgI8jBgGnBIesQU14CWPPgMIgGHysYEUy3CAF9hu8cYXB3hXNJrgAh5NFttjwDLiHbaAgecDwPEB4PWLs4oSBiyjA3eYHLWks_PXuqPurEwOsTEWnJIxsgiMB1PIwgHeaKBulYzgvsKV1LMK-EchrA9nMu7VpVNY3aSFcqkkt2MMwpNc0_mGqzM-FWgDjlsnS4VP5Lni4z8dtUk32C4ZP49DxNSgRkNdJoQHdm0pY5_CeDochn3wSeIIIceYCD2eO583c0cEE4zhHiBE6RFEFWV0UVMLGfWgswbj2SlEE1oHOwmhFUCCbBHI9HEQnnGEUUUTY1QSRRijBuPiFCOEUCl1bEquVVLf6FFgI9Rv4alKHTJ5f8L4ZML8SxMmJxOI5M_OKCsPhUoqPCdH7aGLByaYakIo8MfuIEW7v0J0MmH-rJlA49tMS6Tvm8JD_-szbcU9aSS8UGZLB-f7fWl95tvsqbcJ95l0D15XYEf31YV27VUfI2uRYcwze9W1T-5TCDcoJkn4mEGnnrYvr1K3TxeIhwfB-tgc8pdyaC01fE8a9sMachnt3ADeVDnMB106xlNzD5EJrYFHaq7pJBruciiHk8JqyXuV8fPkxkm9Y2Xmt-MTQB0o1W5n5Hqp20w8gdqgjtIRXYhqkqITqBBBFRRHNostqcXdt21x-ZFAzr64zPi_WmY-rpcZz_7QMpPHljki5tnsK3czfWyZIIz_h2WsiHYjAHqrJJ_7i95s3pS98Xw4vJu3oO_C2LP2Tv4x8HDtUd1-EPRkSiV6cgw9mrTYy_rumed81nInSE4PwL9lu6ctOJExGp6wAU6UZ1-0PEZHYR_emJTJxXDY-7YBJ5LuDnuLP6PbnR3_q-KgrJzAmygV0lYNzU34wqtMaQ-jdhmKTvJuIiJyT2XYZ7FtsaX1w1swvWqMal6eURszrXP2URxWvOPIGE-O_Uf-fDw0Ar9cFO_Dh9IY_tbBTeVvsDHem6yO7cm0ju1pCO0HMkU4SbdC9JeXLCMQOkrpYGfyPl-u0ip8lxGwyHnTGdeQcI1EdyoAuTW_YeTh7PXhv17rrpaH8I3yzWYPZ_U_FKvnpKln4-F43h9e9Edzevqp86nzHw"><img src="../examples/materials.svg" width="270" alt="Workshop (materials)" /></a><br/>
<b><a href="../examples/materials.arch">materials</a></b><br/>
<sub>Per-element `style` overrides — wall<br/>materials and hatch fills, furnished.</sub>
</td>
</tr>
</table>

**And one that is here for its furniture** — the drawn symbol catalogue in a single plan,
from the WC's seat ring to the wardrobe's hanging rail. Twenty-six kinds; not one of them
carries a `label`, and most carry no `size` either:

<div align="center">

<a href="https://playground.archlang.uk/#z=rVrrjhpHFv7PUxzN_LAtAW6uc1ESaZLgjbWzdjS2V8r-gaL7QNdOUcVWVQ_DRpHyEPsM-2B5kt1zqvoCA4ydhD8Gpuurc_nOFZ_Dxxzhzae7d28_frqbwEKJpcvlGn779T8gwG9MZ46ZNWZFf_JtWBRWS5djBhvpc_A5wiY3CsFtV3OjIBVeKLMssNs6b53D5AHtFozP0QI-itVaIWRWbBwIWMhHX1gEY-kekBrWwjmpl134mEsHRiNIBzlahAU9lIezunUeb3P03cqhekB3DT6X1m87KJe5B7Pg5_nDtuNzi1jLlsG91Jlrg0itcQ6EUrCQD9g6B6kzYyxkZiWkdvByLnzehnvp0xz168JLJf22DdEobVDyQerl60xqqZdtMIuFTPH1Srr0VRfeelJAtM6fGBKsYJv4XGgQ4HKzCXjOsNwpSiX1EoymRzzoYjVHS2j01ze379_ftc7h5m5y0wZtfDhTqncNyGZfS0wx2E86cGaFG_4gwKJQbN-NKVQGS9MGoTNCaZ2DktqHuzZ0tRNbOgydDmgTMRfKCO9IW5DewUYo1Ya5SO_Jaz6oEPSZK0Pfkg3IsG1AOiggVSis0Cm7PzVKyQxd4JTQW5-zNUmmmbBpDg9CyUx4hE7HeStTPyP5CEQHor0xBVlT6qUDb0jBjMUjSZwpbIo7Jqev1zIl_l3zeYBeF969h9ubbye3H7pwE6hW0loutbHoYKbEHNWMw4O5b2xGl6U5_TFDl1o5x5evZiQ7wwKQg0gwQOWQT0YnG6224PHRE_c9UZ7upCdTs0IHC2tWlSldl-H6Xfjb-w8f4ce3k-8mH-C7m7u7n0juD2__MenCTCyJtp49Al_J7Bv47df_EvxXhPHNDLy4R7dLl0rOhTF-baX28FLAwspsycQZJwkIZfQyaEzI8y2MRwlkiOtX7KUMrXyIwNZ44aXRFWypRqCJMxz73nMYcly1QcBaEcUzoIDjMCFYQYEWWCG9KwFzFNncCJuF8ECwHPIsmbAIG0voms-ZwlN8Sb1UCLnQWSc1q3VBl4eY6paoM7NYOAzECnESSIIpvnDw3eTdx7sJKKEzt28NW-ioVtSHvilhCS3KI4j4Dv9VIPN-ASlqb9GFEBYOUmM1WleJ9J4JkiMsLGLHeaEzYgfL5CoO3nacWYg2CLtKcyFtG1KzWCCCF3OFbQi5KX6qxSJV2pChuy_TFsTjayW0b4Mtlm1YS6EN-0KZQi_R8rUZpkpwJpk5-W-cVbBzTEXhMLhMm2AfX6agMhAoQ6BSMGNDzgJDZhmufT4Lyg-68PGHCdx9-gu8_QA37-DTu-8nd7c3P5VJdSPUPTIBmmFtTUFKxfiKdirtVspoNEhKwNIhiWge0Cqxho2wbKeYCCGVNi0UM5nynck6C6kUcMVAB9J34a5Yukp10gVBrEpqxBLVZkqGZFJogvg_ycmGlTFy3O7QViwo_aZC10aFXGYZaoo7qnjBRkOy0d1kUuaCm7sJvP_75O6Hyc33VT6vUkqZxkOKhUxwETeFV1LjdUz9_LJCLxFyYzJwlN3JQEEjbx4QRKg2TqyIwxQybf5iJa01tn56LpzUIHwJ--RQKSFzJBVzqdGH43SrQr30eVXHRUxqlJnZbpXZ5yQUO6zwTF2MqSOYd47KbMjhqdAUZrHWRJIYh7AW0rqKDxVL9mhBLpsXHgqt5H240BYN7zlP7DBz50WqkIuQYJa2q6AQlUNNtuVaLpSqmwC2Q6Glf-Gg0BlaJzOkXkj4svCHViuTiwVaTiJz9BtE3bQx9VLcxgULyxAu-TZUGDIQmYJ50chYPt4iUl8IpbYxQ3dbfODsTdX2vVHCn8HPLWBRHaxWLYCllRmMkhbAWqzRws0A1sZ6K6RvAbhUKITeNT-gjfU5FOsWQCZXDkThQwwKpfjZHLNCxZrXakEwi8y-3kzDUcBHj1YaS-rK9F6jc9BPEvgZXibt5BW8vBwm_OaXndNMoZOny3PhTS-5TJ6AOFM8K0I8eAJlg8-JEuRoHN85fy_pOKyF9ZLzU32-F86PkqgKvxmNn8pArexnYAwaugwOqJILpab6FEx5fcA4JApjuNMY44Yc4wNyUJ9wWp3BuDoa3h90DbUfp3HGtQjhfdNH3LnI7Gs7VfIBOT_56M3wonIJZNlHsgRwOwlntzxFwGv4nmv1GRRUYsJssYNahiuhlj4uUQfDJHkkH5Wofw0Pn0H5YtQIsQMbyVDDBlfXsL0G7KcwBJ3tIJAPa3WDl0vBLhmhXyP8IJSqpSoFy0MGqDHnmPVqzGDyStlxkjwOkxrz2zhd9c6amHHm2oftl7ANUjBs__IIbP952MAchm1wJMAm-7DC508tQBDEIh5BZfZ1Nl1Yoz11LFX-Eh7GZMqNzHwOV0kCVOYQNApLrY714LjgSxrEgmNaAOc86AdGBXyu7bGY00MvKmoANpooKmF1Cx_k4fNhzGPo8txLat2LZVgLxLvIQC8cmDUSs19BZpAbQchMMVfIUyNkZqMrQbo7FghxxBaIuUZ4GPa-wAKEsAMZ2L4HObqoIC-fhSSEHchA1RqSLUuInw1JCPuQ_SeQo-EXSEkIu5BM0adSfgEkMRRKb1bsZchYlYSH3riCpLDn4kWLlU14MNRx4WEwqJ8bJsmxx8Y0azbgdh8LxZRuvTyFVj02HCQn0EKBFx7641No1WPD4WjnMY6HTqcDeymdvvtdryp2qdukBk1Xs9B1aHsbw17VU4eZMIw-YeCJAS182dkycOwrheWmf4V6fzPF7bKTRtf9emMYouRAA5YVYekWmvcuQ8fll2ouO-I2hefBMBKVgyLBtWGTyzQv-9W6Z89lhlWyYcViV9ucmOhW3k7yUpGsVb0oJfcpI4cKElLyRZI89imcpK6TRA3gH6bU4EaA5lqlZGaYY6gtOIZBok5VQ4gBtQsDliIIwZVxlCRhaYLE4SNYwc3T6GYPL6-SpH3RUKjHTcVRWcrtQC0LC9OratRVkjxejipJro4qVehpuQtgoN7VKGn3RpVSFAePF8nzSLxnaPqIQrPdMA_V-PGeRudwE5cSqbBWoqPtV2OzWy-xjIZ1YdfGhWGvptO8mrUZb2dpVq72hKed8youSMN6ixancbe1u9Ti0FiItCbpPW7DhorzJu0KflQipfXWlrdQtDi-x0hjo8uVbBzWd6kctG1SeZS0B_1k1-C94QFDOfnYcVjmxsfA1bgWom9Wq7CILcdsIux1DNf90s8dnjeMTJ_Lol_WAlrec2vEE2ncUzT1CHuoBoP7ROHBuGIgCfl4IpysyKTwxh4KSU7vMSI5w9cQVUqO_fB1vX-0hW7s4Rp7vRDhjH04JzcDs-B9-fOZYtQfJUHTYZPYdUNeg8bvpk7q-9Og1GUexwkrG_gc4S5GJ3C4PEx5J_SHcDLp8g2tnuxzOBejU3rF7fRhvUKn_CQ9H8Ip1mu003L5dBLnpJ1XMrVmI6KtT-H0T_o9rGWbwT66TJI2zQ9lkFBSvNrHqDgeh7Pf3W4cpHjtsSPKlYFX5aDYIDccb7cVwimIUXIUQolCZ3YbYmIPglv60lODoxAb4dFOc6R_TkEQ9xoQlXWrIRP-ROuGQYg3GIeSWsWcq14lVRwWagxN_Vfo9k5iXFz1R38Uo5f0L0ZHMDbCZtbM8amT48DRjIIjGA9CE4MPECUueSpBLo6DZBadO5hl9kAGlJQbIE983f8zfV1eflA7UWe__lVTqv6uaujuj2IQfjPzhZzRjx3ZYcDw6880tIfchw1HSfuyzjllH7bX0D0Bmhtz73JUi2ckG_R2ZKlNThbo_PHXbgnMzYZb1QPWrlNGWbTigNvQiX_GOJ3TL6ra8OR4_FXk9x7fpM9XuKt-clx4n_tivn88TK_l7cPjussM_TO3X46O3l52Rifbl35_FDd6o2d6os-Bu0zKFmt0qMVqAXjpFcLPsLbmn5j6pz9t8Fw6nW_h7Mam-a2gdSz_14OzftIfd5LLTn98Br-0fmn9Dw">
<img src="../examples/furnished-flat.svg" alt="A furnished two-bedroom flat — twenty-nine drawn furniture symbols across five room domains" width="440" />
</a>

<b><a href="../examples/furnished-flat.arch">furnished-flat</a></b>

</div>

**Two more, drawn on a smaller sheet** — the same language, laid out to a fixed scale inside a
titled A3 border rather than sized to its own drawing:

<table>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=tVvbchs5kn3nV2RQD7ZiSG6REm1Z3t4Nta3uVozH6pDk8e68iGAVyEILBKoBlChOR0fMR-w37IfNl-xmJlAXSr7tzOpFvACnMhOJvPMAzmD6YnIEDzCdTk5gA16ZtZZjH6yTOyht7SVsS-slOGs3HpwyaxAGbCUN5LZ2YSdcMRkcDA7gppTtR6A8hJI2awmVVSaAXdFHlRZmBMIU9G6lnA8QSgQOFmpTSOcDfiuWtg6DA1CBwUSAixu4uIb3lzdwBleXl3-awHvLW5WHQuZaOFmACPB8nmXZ6GieZYfj59MpvnmZZdnhKaMNDujZRBu-WNZKFxFm60RVIYqztSlGzGqwtM7f7ZjyXGhN6wMIWKBsFrBVoRwc4PvaS7-Ara11AVUdYDaFzQzZ30oRSulAmQi40tY68Hkpi1rLCXxELqXJtfXSR87F4CCeC4TSSTn2cr2RJkAlXFBBWTOCxfaWRL9g8uS9dLsoU0R0UhS-ET78_W__hW8QNz55BItC-typpXx-OAk2CO0XI9qRK5fXWuBziNxivFJaE4ZXm0rvwEvpwdjIDDIoo0b8dA4_nL25eP8jXH14dz6Bs8cK4ktRSaZy6aS440-NUPcStmKHUhPGbyVq3uAAhttS5SV9U1iJi_HIlCnsFrS1d_8-nMCNuJONRG63kY-4yBrmKtHxDJXh4_n1DWyF1hO4QUrwJemC9I3aNjtG4C0IcLWOdOd2U5HidR4TlQE_2aii0DLBNKrG6pHTkwI9abwSuTLrCVzQuRsbTmnLWmgt3e6ZjxIm_Y18EIVeFRE_0Z5uFymvULgn7ZDCB2KhQy1KDkHPz65vJnDm8vKdoIuOgic9XO6gcnaJhFsj-SGhVPmdkd6DXa1AiryElcgbThmb5Gu3BkqLlEbVJfrEHSuoZAaMJSMDNs_rSkk_Aj5r5UE-iDwgA6I9BrxqpuAPvbZ4ZVciF4UEodWdnMCVFAWRLvI7Oo9TUkoA4fISkroj9qbS0v9LgzwmuzehZePxL94aGI-91DIPkSlPSPj4jpqBk5V1wcNiyAc5PIUhSnu4aC_orXx6HZ7jcIG3anDAosQzQfmcvbm6vL7eV8FGNFs8c283Eo-FDCeZaDSpckNXk-_iXy7fn19PYPFXXKfVPa76Df7-t_-G35E8-rhy6l4E2XzOHNJXXrp7lXe-WjtbV9GK0LH5IILEw_Vs3rbKrD1eedpfCg9_Ob-6hLW0Gxnc7pSNVLsNlCE1cNJbfS9RbejY9Q6EBxV1ioyzg610EgqpZZB4H8UGhWNdoYwIqDn0iSr8CJa7IMeqkCaoXOjBARRObOmW_UlultL5UlUox7fnb96dXZ2_HYFBwkCZlXR4qVfObmCLRg0vPXJaIg3Go1Pw_6tffGadA9mxTkfTCkup7RZyYSAXzu1QXeslmVggVhorbSyIja3JUw4OGgXgs0x0oxLoAkpxjwJw6l4WE1j0VXpfafEE_AKc1Tq5PuGk8FBXr2ExHncPfxGdBd1yvu6ggscr3Lr5aJHYqkj4-fLdf_54-Z6kM0K7xY4KnMyDQMflT0HABz69dOdbT2ANyk-yWapDyS5M-DCBj06FgCbMJ0gKQ9BgkhiMJLOL36CpQ5WDpQxbKRGzUjKXPtmjqCXOqcK6NgBpzokRtfKBzAyvi-BBbaRHw4zyy6UJziq0N1qjtu_xg64R2e15OI6ixL10Yp0CIhRfHUjrGz2KhlmLpSQXVGmRywLtb4kUx4dFObkNn8mZ9hZQRU9hoeUqjO0qXl6xtPcyesCwteAku3KhoVB4Psoact6WApNoDAEjmNeDA1h4rdCgLKCw1vn-PbB0C2yKZVoBPBegpYj-yJMhgFdZBpsNmQYKkqZz_qCjSnFXZHErdoevo4mXsKhsficD0wErjjP4SFGTrZkMKLQZvmmo-Amt-BB-GwDUBlV4sxkAHMBi7VQB82xx2kZQHi8ETLOMnVp08YuVrn25gJV6CLXDQzF0M0DAZDKZZ-TuJgOAiDgAqATe6bMjXpuLSg4AfC60hOnpNMMlxrpQQl0NAAq18SDqYEFoTQujLpKaDwC0XEtTDIjuGwrfbECLhFaWBBCclCG5dgxjJrDwCq8x2gsKIjAMfI0KZsRGelipe0l4nfO3po3_HlkPhqN4j5_2_OPhiL3q8_PDEchfaxGsu0U9JuDn16PIZLx5ccXhCHxtnPKS1vJuXxsvQ_zg4yEGYHJHpyHg7dXZDzcX738k1J_OP1xdXN9cvKHTF2gTKpmH0zZcQR9jLCLCxhZSIxWA6h5qjApMge8LEejIkCv4LbFEYVQpN8pXpOFM_u8s-PF4PAZfSq2RbVSBZDtalaeAaPzFvwHE2LL4jgBBPgTpFKlzCqaOsgx-g-fZKDuE59MXmLu0r6Z4bw7x2_iKUoVE6c3WwqrWerxVRSi76l1Y2Ng2mN1ad3dKF2spSxW5YaaXdOVWrIIjgsV1yrDeNdaULFBavJQFrZ_AuWA3KFLOQvwuZS4wlyTTpgzrifKQWxOUqW3tMRxALbb1uuSgRmG4WAmHHh3yUpi19CC0pbRr0pHk9hbJuDUtvx1pzpI0j1hwLEZ-8_tjEP95kJMuyEkEaW5nJ7kJXurVaRMrj6IfifGvH8FGhZirLm0o0d8Y6XyfLcL7HEFtlhtfU5IL3Yw3vTnqEjudZ-ynp1mGrpmNK9tWdKl4fHuPBWnoaDDoQQrtlsKCShip-1Svhb7dwpNkT-dENtKSyKbXJ08cB8LIT8Aw99NZB4ffPAWE3nr3WSCioSHmKd0oFMYWn8N4le7pq0_p150KefkVDLXcPK2loYSvQHmRdTSV3-wByWL6eaB5K1F-HU3OI5zZFwiatrclvmmQWgPL9obzCll0cgiMfSgJWXydge1mOMN3_B-BOBQAjl1U8Z27jYuwXpRUwKu_SkBmH_CTGIZFlCFQXBSxCeugE29RpMZumVVOrIUyPkSjR4_CZz-LdQXKlTlI02qNNaZqEUHRRBKSctEqywKtX12RH0YnJ3OLdagm6eHSFUXLHNtu7H0MtRvQhgT8skcqpsfRqnYFFK9OZBFaiSWCWV5H-_I6x31DlhZjlBzgdMHjnULpp8vzNNpbWhjheNcg8tRJRjjF4Kpd3zlT3N5G7aoJ2VN1JJVDkqDosU2IvlbomeRDpVWuMB19TrHyVnkJi4-3WIe8fXf2_fm728sPN9cXb88Xh_tyTEFuZfVubQ19C307-K2mPGF80gh2LGtcG8X5IxMzJMmfEPrLeXbI4u1W--KZ0SXt1QeGP8cXT18rsiwInkjBv87Fytqj_Z7jBpjG041xxGPAGVd1W_a-ADj7EuARAXZNEwNmnwA8egLwIOVXKdXjJMrIbRtcn8Y4vS52GHP6-I3eUdBuq070BNNRhI0JNxSyolSBixBcymUL0lqFEVsTNhB0MWWxr3_8eKIV0vnQFcab3bl18w7j17gnMm1XK5XLni6kgtDwOr54WhfI6eEtCx33ltTh0U3_I68eQrS0cff-6bEL7GAetQdImLMO5vcilLg3WW_cvQdYB6X7gOwwnwb8EJRWYdcQWfP7JJ3ozjhfHv-Df5ywUgoNyixiEhPaj4KFaKYXaADb9F7vxrF0wHxif0SrpcRwWu8IF_soogu1gCDcWoZRE6-jIjZVHC6TXV38-fxtaiFQ7VtpKmNpjaQRcqzhUZZWh9JipJtrQkxOEYNOzwGD4hJ6HbDaZh3sbD2BS4O7U3pEqLHoLBtbjGlM00iotFCGAm5hdluxO4UFSqwpwkitn6Hl32J8nhJ3inhV8V1xy8kNW60p2UPOodBA8JM5YcNsWsZ7EwXHp375qA6CxU-sn0jXFGoFp2elVOsywFq4QppUuQKRhxoPDpQnF06wgp9YcG2EklMuVPmtlBVIRSan0yaAWBtpkxFMPXxpddHnmOvRGmKJB-1Rk0mJAC8weosyOMky5oQYfwJl3UfhxIVQ5g3KLGtQHLLf5k1knkbURRAtG0bvYHo0pyrRFnfFwh4dHlWWY9pyJ2XlOY3CMoIn3FxL4V5zASs-EGsiKsU9lLjELJau0WzKBSm0x1qYOz7051g3wYyIQE_mGWl-ss8ol0rXmC79IjbLw1EskC1aYaU-oFAb6haGeDiY7vXPg4105InEyJmUCDBrpXjyWIgtBFvGZq-kI3g5zwC6u7umI1rDFoJt4R7EMR7dpyBwRw-CEx2CiDmPCDAlMhji1T5Ea-c7vFB-0iqlJ0Lm2adRcMc-xOwRxEn2eYjZPsTRI4gpMfNpiCNW7TfCy6KpS3MgUNVLrfLUTacOFW5js8XhA8XiWLnCC482Q1OCnayEKr6zKTBvMhe2WOm6zpPJisnv_u79yLu_-0W7Owbbe9tjgo_bj2fz5H3T9mm7nY3JU9tldLb45Lj_k9tbnxqbb6dYNZcutvt8HCH4Fp8a256q-M6klIboScU2-utYrdb-722OkmRmMmQm7t6X5VObe7ERSbK_-fjTm2V_84tHp_iKlPxTm3sRFG0-7m5-8dnNvWiJNr-cfeVmn6oOtHmG8oqVgK8QmE-lBk5cZt---agh-6hTzvjy5m20zRDjA44Ov_Ko4h281XHz7GTe33yyJ7BW3yeTSSileaLU_C2RZXKzPs6PUHGdhk-o-wyF3Fjjg6PAcdLraCtPbXtZPDU2gbDN4ARFpuSYaYjgda_hzcMH6DSxq7e_HjFec4szmZuDlOakQnu_fNKRBVsEYimSSCXp3iPg-vLDzU9cym7atE37KDYneAaBAGItGwcUZMq8ZM_mTPZOOIVSTUbdN4mzJ0zi4-3bdnBp3r1Q3e208sndspPP8vZv2V1EC9bS_tgZPDLHq9oZRY2xfzDFaYG8XQnA8kxbajJ5iRGtrYC6cZyUzY6z7OFVJ1m1KzHsIaniu5Awglhq2UPFYpDErITQkMsu2g2uHw4e40Vz38GLn3we721n27ANe5MJd7UBh4FrL1PhDD82DF7Dwq5WHhugUXcLhcMePG2D8yKESg3vZx7enL-_uTpvmiWsxNRR6gzeWRsqp7CTmNtNR9FzEYS265q0vBVApPbWK3PXZHGdxCiN9mTAlMKUgjWSUhvfdY46YDUi_n0V3tHsc3g5Tk5I9y14J5_DWzlVrOW30Dd_xG8PEJ1uqJe8gjxwq9tjCubxSR0ln77MsoeX1DNuUbZ5nyKGmixtCNiSZ1JezDOGOH4CYSm8MgCP6WCMSEqHDtTm43k2eFLchEIhwdM3FXPHhxdEwgFFJQ8UIdgVJk6bJbbAqkorUuWl2I3i3phLN_4iDcVhV9sQzja1m1OtQrRDE7zq4j1WY5tkrVH45go4idOm0qXOMQ4mqZw9G_a5Soe6zpMwoTyl0P-UhwQk1x6GH4UvpRviQ09mc8wf6c5FX4QjCROu4TiLg07wKlvgSCjf4Y3IS2Xwwn5_9uaPlFly_ogk-7rC4Ur2Zj5IMhO4pDPH15ZFsFkauDfNioGOnGgji9Hc6QJHaQTtGTv5a61oojcNOAgs9RHo_XQyO6G6uJbiPo26YvmR2MjilBCCmc4JpjPlpAbL6zSyyGMBH29_uPiPmw9X57fI7u3NJdXOueXfOR3lwf9aCyfHypfNWZFp48YyVXpinSmWpohSk2aBTW9ginodfVvGkomx4PGreTZ6edQU_F6xwibjnU64OcC9ukVnSKdbfSOKqEPKQ0gUTIilt7oOcf7HgxOxeiOYH75CvqmuxXgHtbdXhYuDX2zMsTNOh9iwx4WUuIiAsTocCxElxjkcBsVWPs4F0UwYleraMtRGChP6giukv4tpJ0YKLxuhkct72XF50t_1HfLS2rtc-BinUCG_LbKSlTjuFG3j4kbs05M9IyZN3qYwmERmbVcAY54eGi7e8-eopfTHZpBK4j0zSCW-niWjQnCnQv7W1uTQ-5rlCmeXzOUxtzo7bB5zwbvVLV79GTb3qJx9yVh_FZWPYI_-z7DNZaAGEV3SVMBYKAP_iir8b4tYxyDF7syCOMmDzlyjDpZGlCZwxsGMFuRhmqHWR4N2yncDtP2eXjMI345qs73kepy_i7eA6-OB5jSx3UxjnTTYThPmWG4XZIqDjS3S9qGJRjxtzIJjHt2KbNppHPzMi4ftrE5eCuWopEQjv9SixIFGDBRHKWfiGiWmJyOYxxLlirMpvNXI5jGXLrkYTOhpJByXiQcsKEcb1YR5KZeiZ76GBWeDCwi1M57pCWzBiByy0oO9PnIbptIMYwxg7Uo8892MLq1NvwkR-q6lo-mmN0lfqhbFGCCFyViU41NVqebb4YM1BxWRojCP3ctVbOoeMAv-WZpC5L4aVW5xEoaG_QopcXSPY3segsHGBM0dFd0GeScGwuOjs0-JxSR_gDGGXyNoP9rBH6DXYcQ-W8q-mySlk558xUP-wDM8_x8P4TPrcZI--sJD4ml3EqOveEjDyT_pITEu_aqIffZyNm-6fOT098P3vcGuZ54GVEwxgY9UhuHxO0UF-zjQThfVW1IZWwea93ZUh2jGlpeyidzwSsbfzYieDWomNxe2Dqj7C_Bil34U1Jo5sk90C6hKzGuhwkBk75dQTTTPTddOJs_xJLZG_intSpT2otOXM894TpyEVbQzj9vkEmJM1wY5k77Ym3HBmn6JIjC2vzm_uri8-sSPoCj2ipP8lJrHXwrFg2dv9JpNAz3I5DhQn3pP_EMaJ6rmN1jsJeL8RhI6T_bRCI-zOAKEPSuOt_DB7a-uiFFHvzqYN10mFnhryPincilqjVH-2REqL5HMk3uUfzynFOpeOidM_HXOK4Qd4UDK26uzjxfvf7y9_PP51Q_vLj_yOAoSSFvQoEE8_qCClrFnXzn7C477Ppqgpm8po7pd7mCYxm3j5zQPMstmL8bZyXj6Ykht8N8H_wM"><img src="../examples/courtyard-house.svg" width="270" alt="Courtyard house wrapped round an open court" /></a><br/>
<b><a href="../examples/courtyard-house.arch">courtyard-house</a></b><br/>
<sub>A ring of rooms round an open court —<br/>the case where a window's outward face is<br/><i>not</i> the side its bounding box suggests.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=7VrdbhtLjr7XUxDyRWKsrG3JkZP4wBdO4j3xTGIfxJo1BouFVeqm1HXcquqpqrasPRhgHmKecJ9kQbL6R7LjOOcEi71YXxi2VM1ikR_Jj6zeg1OYDCdwD6MRrCDkDvHAB-twAwGdUylCbiuP8N__-CdYg5A5tdZmCSU6kIUDWDi7glmBd1jMYF7Y9NYPe3u9PTjdEaI9hBxhXukiIyFhUyKEXAWwptjASt2iB4-GlhrwmAZtzQCUyRrx2vf2ILdrUFAWyoBXGw_eDuFMpblsTtsoA9Zl2ii3kXVzm21Y0BxTu0IPOniwawOlWuJxbw9myqU5pHZV6gJnsHY6oIdg14Z1H34aDf3dctD9ZPzgk0P5RJmMJGboU6fnCAcHv3prZrB0du1BxcP4__jP2RDO7tBtQk7msFXwOkOxEZuRzT6rjA5-NoDZ0ulsNiDRpSrR0Uc-VQXSH5leeVBVsDN-SHvwQQXMwJoU-eSqLAvNZwKkTRv_zTFV5B5rsLfXekd70N5XLIJ973PEAOwtBN5Y3Dz9eAZX09PzL3B-BZcXZ3D57k9n76dw_eV8Oj27gOnHL2dnMD3_fHY1hPPMg3IIldF_qxCuz6cfzy9AAZtkAN7y8b1akS4znZ34MCMFVFEIPqPapBwYG0BBWiify6lDjbEM00I5RQAShIUcPfLOckyfq0UYwpS-89osC4SFSvn5NX0mYCRRVUlgXxTWOg8FLlVxTJ9vIFd3CMYS_k2AzFrX2wO7oC-1I3DV0NUmzMAHXRTgUGUidqGdDwcsFgpl2OTK04I0x0yCKiKCXF47qUHVy_3hHbqgU1XMILXGYBoI1uRfNqGE8RwLux7C-1yZJYrn-IsXHjShlDTc2AqWGGB2fcN-vPnLxefT6fuPZx9m4FTI0ZENDSjwukATig1k2sc9SVc6hGBhlmlHURodgFknU_Be0WsZplbccyzWKPQyD-Aq40EVluAXPCysDaXTJrygsP90efEzqHvto10z7aAqeTc0AWkzdrQKvOqFh0K5JbqD1EoyCAhosiF8RCdRRhuRDe4Z67Bp8Ld0tjJZ9E7UrbMNO4fDVKW30eWQE0RJsbTQqzkpHOxauSx6wyGGnxpwt0cDRihCsKUYElLlHAUqHzCzazMbdA5IcnMEW5bW6_pEDGPKe4W3gl9aY9QdUM6IqKMIUZQWCJ1zH1xFiEm1S6uCXdHbk8ywzslAeJ9iGdgPaILbAGZLHMA612kuYbLpus4HW3oYDUcTWIHPrQu1YchIvT1Yq6KoAy44Xdahyrnf2Spga9c2pGo43-qQ5hhDimAs2_b2oECzDDksKsdI9bYKOcXBCpWvyGaHkwRWK9KGchthrwySLw6TpDZ_basBqKXSxgdQvT14nSSw0kavqhVjI8ayw0XlUTzL5WWtQ07h88vp9OPN9PLy5uL0y5fL69kQPts7LnWtobiESQa4H3AwrHWGhuOfj3xMH0pFEN3EOOReMGqFGWCBKzQc6vysxN71x79yLv7l9Mv0fHp-eXEFHy4vXkzh8-W_n5HlEXypDbInKFTuTw7HSTLgPdYYDpy1q-bLzcmroySJtYxWpM563_n6dZIkhCb2x2P52bRoLwuVYhNd1-95T8pqKuS8K0nh1bldowP-zGspNWpu7yReLXvYSibinO2DSm9b_BtLiEhtuTkolQ94TFqohoaExgR1jIlfOLXXKmROaUPOiV-vMbA-ntJwHV6qzmnaw4JOHSykkmO1F0jzOooefphLT6qKgoLYZPHb2kqrWEnXVkB_q03mAZUzsZqwAbeSsS6KygdHSY0EeCzu0IuXt7LX9XuqSiUaD3axACV5ajR8TXFK6BHw1olBG9CBPUWqF6gWArxZadNbDLNjLjFcHI1lWzunM-v4UIbcFaP-9fA1rMaQFlbdkgVi0vYFbVngIswgc_ouGrlUBgsw1lHsmkCSx8MjUpHCtlDmtovdlzqAQcw8vJkksfILnXuTJFAWFWn8q1rN96NBlMvQiGk5_JQoos1yxmfcSmvs3pIyojyh0lCpoiBfD-EUKDJRcpAnLsxcycDaVgWFioQJA0lzUAc1L_An8OtKOB4ZkBeDXyOW8ficJThD1zDUKzSe-EuaEyBVzc0oPBoWwQUIC7wTqkMJdAgXljxxEBVlH_JWhHHhmscwo6Ndkf4v92e9PXAYKmc8mKooYGFd5IgERJhXAWYibSZp8Prm6vr84ueby3dX0y9_eT8lppAqQ8kM79Aw19wAu1EHMlpr7ugE7iQMMR4F7_76y-nVFZSEPzJBWFvSmrBBGXBtIThFdFibmiCzxneoigjVCAdjI1gYJsFCqdwtJ4zAGao2sMBwJoHKPYT4X7BLCW9t6_pEmYDdfQwzRxmcGUdTXYStMAGwPvDGLzwpfIfOk35takP6ipMIlShXGcabKm4ppSsv-Rx9aBIl_YPONGEoqtQC6RH6lpDI-xV-2ONy1J_WPUkffusBcAcBq1UPYE_aCJgks-NOPiyVC5ohpD2MJe_vZH0PIyoWvm4fZoui8vmMZS70fagcMpH1kqCHw-EkAevojyQhci1dZEvGyLzaC0NJlQG8Lx16D3iv0lBshj2AqGoPgDseOD2E0rrglA49kB4ERse8QHJHVfYAml6IfN5jBS-rQCRepehhMkkSbnmTJPkJXr1NEkgLVA7mGNaIJkakCxs597DTyGoP80JzyWO5c0vUgyDnO6ZZa5PZdV0Bm-Y3lnMhN0Rt6gAmuzQJiABIortdCZNan6uyTpeFisQ5oxSy0llWcOal7iHSyNB0MJLZo0dZdl3TWnQS4JGcR49F1kFlq0RbUp2l1sqQSwoMcA0nMCGUxJ89ATekTFMLbdDHlR_gBEbJ6ySJ_0_hhFlX-yTeB3SaraHTW4O-fvTql_OLM1oeN9qLlF1lc1SO0iVDdxDtGSyZ4YAsU2t5NgWAE2Ae0wjYJjqcbmqWQoo_ymWiwHen7_9MApn5NAI7vEib2rkt82U79ljCHRYwgv7PXJ7FSxKfEB_PTsSO0FqlNQvQaX6Dl8kg2YeX1_H3h3365MM-FVqP8PdtaRzb0InuVhpZ9Td4yVZmWfIXnXF_R8z6hvDyuJiRiEkG12fTRgj_vSuDjfG0DNn85XWjBYtgb-nsxN0wdQGgbN4qDl7_F9Jxknt2TKHmWED_oyqKPrQ_lUcv3Ee6mW7fs71LobkY8y5sbP7hXQiL94ynuMsnXtvf3kUE7Ehdp7JCpLKFtqSOX7VS39ekqd-Ruk53JMaWKEoUk0WJFJz3h69biX-Wtf_6gTlJXyTWAoSoiLGlPGcn2Y0gmaW_ojYh2Se6GHJyVyJ-FbQyM2BKJ4SICRyIt3ZkRtNaE8uOCjCmdCCCKRNvSegYco-JnJDQ4TaN5KFBSyIZZ93Wm3Z64WXgAqXVJgyiyJeH8WCUBriADGRrbwudtRmCeI0U7Y7c1DqDjhnnagVqrbhidU-7TqPCWweevGkOTH-1J-mek9knf-WOOTfPN6XyvqZFWqr-aDiGVUOE6q7Rr7EMzb9RKhEhGeVxEuRePFqxJTXEN4Ca_68ykC1CtHtetnwkei1uPjS4GW_jprO7YI-6FPZ-dmK30M1yBOC7oiSvyPN12c1OzFYQj4624Hu0pcbOk35r49ErOcBXHuVnF5UzmtnPCjOtyDdNDlEmzXmGUR5wfDBlkhAdcSppI_QzPdzfkejtQsFjEuc2BLvixa1IzoHUETlLs18YvWmkX9mF6u_qKympnndQihpGuXax8BjgaJKI5FeSXHeenytP7aLhR7c1O2C3dpU7ouNOkl4H5bWliQk7ndVsRXgyXJ9dTcHjkicdL7XJ8B4OBzVf5lHRy2TA5GI_CuUQpgDdlzZFjjGTDjbTNKygYXhk7ESponi-GSAqx2mEBmtUoWj20db5v1XKBXQH1CfRRUFnXEWQkNleM9bzO0tSFVRhl1UMmtaI0Qg3XpvbxhfdKIkqHtZOYeyz0eOju5gJNC6JP88RyBn4CYELp7MlfofAw28ITG1FPPH5AidPy9PZSbjpdttbiyMrxSzGHWH5bRt3U3qgH_18Tn7LlXZ-APXUcCGTEMIMdZ_-WAogQYb0orlOrgpZ9VaKgUwYeQ4xmSSDDpDks2TQAoPq-QvPSsa8q5jU05yHzyKdrdxfUCUw1WqOzsdxUybjGx12ccXH4CTWWGKY3sMBjGn7zmcbOOAT7UfqkCT3E2nY2J61YZ_y5_O3-heSX3O237NVhM6zAoXLa52-jp6HyWcFzNOCWXKcptH9lZSw0SQZjI8aM78lgkaRLLcYPRC2K03CGPr_xmzlqR7hh7YIP6ZD-AENwh_qD5p7tGf0B59kbb-m151-ABrm2oqeYzZq6fvTTcE7zPjBUeTZc_l_V6IK-XMbgndxTt6PytKzDxUct-Ke7gZqBcc7CsYkdWFbcDG7E2_4eNEnNwmMb75d3BqmcyNN1yiRQKo0lZaeBC-dKvN4xRmnP7XL6HzVMo8MgO5md8klOaDh0XTM0Q6R7nYOtPoBOw35tgAeYXxNQG3hLQ3GJCAiVQV4NX5Sg_FDWtqF0ffQUrOF7Z1-bPw0oe0igzJQl9C-eZLQzjETnHN-Y923WR6T2i1WSxlx3AmzD7Zq6muHeSqXOTvHrwp-QB-ZLvMgJwq-jiL6XUYpU5tSI835lhZk0hKab2SOyXOzOIam1o5eMolw5T4n3pbQNYSInlORZ_Afc-hBZTLszO9I7ACu38MceUCtm1vdOKISpjyXC1PxzfABmQ55qObRIrTJt0z9-lFS3swZGlpPwnaI_XiSPIPZw0Nlmk5mp_XYYvdPAGj82Km6h5r8PvyMH1NwF5ePw2eXy1APHKPlFbG3t-MtbjTqKPeeFvdbJX5v6a_hy0-useA3TOp8G2_W7V1EXLxG5v5FXjWg2acOQinlfQ-WeWd1Rmrc3cQB8BO6bPOPQ-hfYWq_MaT8fwLyowjIMzmID1W2eSYHuaK1_a2xpF0sdIp_gIVctZfzTxCRFV9LPY-IfKabzcg-HuMibfGNZ382AeD1jzEA-EMcIB7uayzgwQRT1j_kAV1X_m_xgK5jvo8HZOhv2zQuun8j3x4J2ps0jv52N9XOrb1NlcdHpH6tOrzZnpm9ixK2OAAz0G65V_VVeXzXhFOk3Hyp-oUTeeWpXkbEIN4MRcH8Uoi8KXNXD4waGsF2C2rTkRLfDml4wgrKKsQ3PXbGNaLAs8v-WxlfPF71ny76h88q-j-25kfQfcOvJGo8-r6qvy35azh887vr_pvJw7oPj1X-box_V-2nd_v-b1T_jhZ8wTDovpUYsczvSvALyc7aBQ9VS3QHwhgKfYty-S13EFj4OnTkPkEChho-Wv_Cw4wzzay-VKB72xeebzWYJWQtvXDxymj68fyquc1YyqzMWJhRlM_oLeB4zU4DM8yGdVlasPFoWEa4r4lO0KHAyGtKZ3_FNEB_2n0BfipX_gIUflvlZr6B_qlL80_KLOPnNGfvj5Px0UHy5mB01Gf5f-_9Dw"><img src="../examples/townhouse.svg" width="270" alt="Three-storey townhouse, ground floor" /></a><br/>
<b><a href="../examples/townhouse.arch">townhouse</a></b><br/>
<sub>Three storeys in one file (ground floor<br/>shown) — <code>level</code> blocks, one stair<br/>shaft, one drawing per page.</sub>
</td>
</tr>
<tr>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=zVjdbhu7Eb7XUwysC9uopKzkOLFd5MI5dmOjTlLESlOgKLLUclbLY4rcQ3IlK0GAPkSfoQ_WJylmyNWf7STFuakvjNUu5-P8_3XhHAo7q0URICxs3wfrcAmVbTzCf_75L7AGQTqxUGYKNTqIB3pQOjuDXOMcdQ4TbYs7P-h0O124xRCUmXoQRkKoEGotTH-q7URoIgi5B63mCO8_jm-vLy75DONEElHXegnBAs7RLfl-W3a6dGx2xj8njdKS-FEelPcNSrCGv_gKMYAI8UchNA7gUhRVxN_3MLFySWTCgHVSGeGWnS5zyJ96zIGSHoRDaIz6rUH4dD2-un4HIoKwUrxlrnMfhHI5TFDbBeC98sETKxMbKii1tc53usQOHfZihlDYeG1A30sKEgF8JRzSvcTagt5ILLRw6JNUogxnkEv0hVMThH7_V29N3umCw9q64EEFaIxEB_kcXVCF0IPCGoNFUNb4PMkVIv6S-SmV8yFyCQZRejCWrGpCpwuS3toSFAm0MGQOrUyAQqMw0c7jq0u4urx-czW-hYsP55_g3XvS05senL-7gPHV-Riub_nUX95fvxsP4DzqmbQPlXXqizVBaCia0EsK7XQhr1BNq9DqdGbnyIxNloH8AFCFCt3KI8kYOd6LWa3RP1s78MDPpzld1Wq-04VSaSQdLISHCZbWIX31CIUWjUcfDYhyAJ-qZDMpQjODkrWj_AMLdLrQ73vUWASIfPucNZ0LV1QcV3Rnvz9XuABxb00-gOtoBadCQAPKQKgcIgSFzvfACOcsiXYWXZ51tu9bvcDoZZaxYDE6orT7PtqxH2yfH3pM2tQUsHnrtv9OPMJRlmXkPHaOzimJ7D6ldckZYwYQ2hqMfiMg90rr_FleoZA5ebiAhTLSLmBiGyN9pCRfrRUWpGxbwlSLL8pMBy3vfoAa54I8MofzX375-Pbjzfn48jbaiG_1yexOsJVDJQzMGh1UrZfKTMlPklo2vdeTl4qoG_YIOjB1xFk8se9b0emrsZwiRnDPmhjAW-tDkofitUKHbB-koxW5GUequGOHgdMsezYaZhlILEWjg_8jvw4LG9UgbaIW0cP4i6CgSk5bCEM8BNQalrYBMbFNGHQ4OvbGO0l4D752gFJR8DCbdQCmTkk4zjoAGy4B7V93xxPYrpu-0vLIYRVWPgAqdABqQR5zfgRaGOkLUWMHwFgXKmjqDoBUMw-iCRaE1p0OgMYAn-AVnGRrHrpgm4AOFkqGCg4WQmso0AR0Whn0h4nsAl7By0fIJNahSmfG8ApGW9LhfUCnrAOGDZUq7gx6n85fnd_cEElL002-JZSDigiesWRkBNeYmB3KRut4KTl2LEZliMJR4Axh782GL0V7QLxfyVe-IjOu2FpxBGP4CgdZLzuEg0_p_8Uhvbk4hEJbj_BtC4j4-7yAWrigKEY2oMjZvsIBScdI_HBxuANwp0JRofkJjKMXWWQoPnzrMI6zdtYyQgESmffqC7JC79lYWkxQw96V0HoPOGvS8S16reYcMwEOiG4FcnySZfd0YwtywwcTTKTaAkoCrZEiuxtgz9dgf46HE1oijYJxMVPyFRc3MnK0GeWA4WmWJUcdknieA1SZYNdyteTyc5LMGkjGEgGGJyuE022ADYnWEK1MWxjHR09hbMnRhXMIZJyUey2d4FwnnERzRukMbFlGt-bop8TV1FS-R8-zrAfKeAr2UCmfIFcVhNLIAMYVtpeuUjz6mCBiWvNgUhFus6JfpcRBdMhIp-SrxYbKVko_ztY6J-VRbWHWqbownw9QNrS2ghkerbU2HGVZ1FHZOKNC4xC8LQWV19YdTVFRfNoaSt34ilSBXAuTi2dZdn9yvPKnW1uKvR3INsK8MncgpkIZKhxkkXXs2bIkXOKIbm8NuMNbsHP8AcLo6HsIhW0oo_4I4_R7GKVTcvojNjhgfycbycxfEJ5n2f0jgF04Gh1nMJtxjfQwHEFwKKSHA24q0MHohL4fnsHwCJzy6Dz1GFw6YZSdEC05eoWxHqY2kNFj_qdczQ-UToZZ1qOAT9nklJIJcSCVi5WOc2IbcOi2-g1uS9Y9xtm6aVVmPc3A1eX5xeWHjS5r3c4xNvMZ2y7l2-psjV7CgXgAyYPLwjZawgTh8vPN5V8vbz6_vf7b4WBVqUaw96c1m3ub7d7_bdGaiFB9HyDrPT_NVgDxeQcD5e8uem1b8EjdoytXJSseS1WmUK5oNHe0W2AkVEKK_K7BuHFMYK9FqBISUWxDoBz-RAl9jZIphi1O_L0LNfq5GtqijXbQUoy-s2uX4YrW1Nwsnz0yDBfCOYXr-YuGW-E3oqaz0a3u-3YCBFEUZLipE3UFMQVwRLXm8fSyqFDGBYRtAhenuRI8QG7WtMjJAA5ex2GvnYw3zcbD4MxK1BplDMT1RIwSREKcCYn9poaJ0IU1yyj-9lB8uFPp2YI_2SrQ2Yfko23y55SgniIf7ZKL2M-m-KLbh6vbT3bIyfke1NyW_0fr9vEjRbrl-OkK3TYxdCE7WiKnGlGpacXZsHZqLorlWRo620E0-Qf3CD4o7tnj-AXBJmQOLhrxhKEppbK0VeEJNc2xiYQXRti2--yetkZDw-pDqZIi1z3j89FKqhdt-8IK2amNE1rpGIiRvOo--o6T8qM9CKHcjzba7AvbTDTuPQk8aoEnNgQ7ewI120G9VWb6EHVRrKo4yTyIfLYVfLhZwV8mW26wJLziZUZMfZtMbQnMEC8oqR7vQvjKLtA9gUEj2SYEFezTxMX_WN6lXaz66fFGatHW3nn-GqOCvY0qTExoVMZBUAJofHBCxqznkHYxtDijrJFQ6fXKYXmq92LpwVvageVzqyRvcKjVMXAghad05rAIguwCf4j7Q6nE1Bqh_WGCTSu8969vxx8-_jK-3cpj5PW0S0i7hYXQdyAKZ33ctum4zF2oUDFX9F1MdJswK6Et-KauHXof16lxZ4Byij2YYEEbsvYC0jiFU9yROaE0r3mu01rh3ftxgi0sRVYaSJKe93m3Ks7iHsI0swkZPWZ5ygntLotPba0tRehszPRUAxqNcd22uxmNGozLUbaEbybBiYIW01F-Cua46KGeKgFrFPO4smlXNe0OO5CyQCovpg4xbrUeXKp5_9uuYhMm29v__R_5WvmxMAcohdYelOnBolJFFaUkngQYDFCqaWyxZ-i52sXkRHjk7VNuTJff8_dNNyfRfK_NeTQGbXaccWum_GpRnnO-W61Q0xbSmtZjuBmU637ApSlvfHV9C7WYxgAwFnLq0vK0Y-Vg4co6aFuUkiOrEmYKcfLjxiyooDE1rbWzv9KG9eFqLNY8CqPPkyXsnbuiuhFmmt6LgLA3ykYv-tnL_ujFHmN_6_wX"><img src="../examples/two-storey.svg" width="270" alt="Two-storey house" /></a><br/>
<b><a href="../examples/two-storey.arch">two-storey</a></b><br/>
<sub>A void over the ground-floor gallery,<br/>and eaves on the storey above.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="https://playground.archlang.uk/#z=rVrvbuO4Ef_upxgkKJK0tk924uxurndFbjftLbpIimyKRT9FtDS2WEukS1Jx3OKAPkSfoQ_WJ2lnhpTkbO967TUfFl6LGnL-_eY3Qx_DNbyazuEZzqcZNNDowtlJZRsEa8AahBqfsIZ__PVvECqEd3d395Pfvr9993Fyfftu8vbDzfX99e3bG8Bn1WxrnI6OR8dwDUGbPVS29Qja85vLVtelNmvYVegQ8AndHhpd17rB4HiZcusWS7BP6MbgLeiQXnZ6XYXRMWxrZSBY8JXd8YNQOUSolVm3ao2wsq6hN1QA5RDU0rYBfr7S4efgVKjQ0TMDvlJbvOKjApTWOlgqZwDgH3_9O9gtGsimlwCgoEa1EnmVMmtPRqFtf3399gbsij_vVF2DNj6gKuk7bUCHgWS9snXJkne6DBXMLrMMws6S7CeMp-U12gRLIrUDuzN8EG3WIko3UNSoHACcqrPJ16fLMwA-YqkbNF5bA9u2rpHEgMjhXd7f3t7cyyFXqkDPWn-q9qBEaT6kMiUYG0BBpc2afGDwV_BA2mEAZ21DnphNFwtoSA2cwnVaSiYaHYPfabMm_2oDK9vW4rhPb7_sn5AzdAC_Q9zKY2vqPZ1ts1N7PneFEjUkn443OhYXxHeMDbQrkH9ricqcFPhIW5ye5eAwtM54MC3pa12MM2PNJB53o01J0TU6hvzT48dP729_83j3zceH-9-_fbh5l0OhDFkCn9CA2m7rPRlTB96LzLRVbtPFgfg-QKEahJWzzZTE-lqXMWZz8GhKT2uC3SlXdq-deFgpB2hKOKXvPImocRW-4BehsOYJTdCWbJDz4XNoPfoxOIo0VVuzHkqjkAlOPaHzqoZSOyzo7bMx7CpdVMBpl5KxVmZDTrNtqCaoPO3nDLoU1LV-Ijuz54eZs1TFhhNUVtlVgFqVJTpJ_DwlT047vbu_JvNO7m4__GEKt9F3DSrfOixZDbLMFVuQ8gs9UGKTXTr1RsdiZdpvqwzWJLl0amdS1LJUrClo3jNi7JwOAY1ovMRCEQwNw51fJ_Wrll_QptQ-aLNuta_UshZfHmQDeXyrtoRMtC2fxmoTksFIJEe_Hx13CCVQx5aiIF5b9PSdichGxhK7caYpVzq7FCRkuAwTbcBhgd6PY3qyQzgUA8ymb-CZjE1JKRLJcq0pxT2jY7iAZg6rmnTOa21CDvi8xSJ4OrZIE30KVdd8_MDK7mz7L8xaktVWmsMo2paMphvOip2lXAiannoWoiAXtMvZzFcDlBsDKopBVYu5GAQjwI1Hx4x_CSI6XN0PYbVDkddZBk0jYKlgreoa9wKiDFGvO4iKlmVL8bcUGvTfvENTAoytdcFP4dqAdaU2yu15QZ4C1cMSww7RJEilOkSu97C3LeycDfgl5FEeYbAXZdGUEiKaKmmEZG0oyz6rH-KuuGODJoBrjRclyd1dIEV9Ccp7ATFwVs6a0IWn7EQLR8dpqbEuVOArjODp5VCmbZbohpU6xGrDJWsMJTr9hOUYDHLu77dYEtQ9qA3CpTjErmBn3SbYbfKilsPM5otuQYJ6z1CXoIkds49GWDldrrGvSwcqxppZEBTZUFGIMuQoitsC-2xaoimqPhcE6WCnTWl3tN9FlkGJuJXEusyyq1iQ2CEbAQD6RoxKp5HEDsOiyE5K4aF726-s7eJ4SXajB7TlsObzPhLNo2M4veTHKz7MmGrT764fvn18uLt7vL2-v7_7lJ9NR8x_jh6IXH1LZfII_jICaI0OnqQAHEO-drqERZaLZjPSTIpgl61dKZgRE6l0sWG6Rbn-HFqHRLMKLCFf1a2vchar1oqSUSihopJmDQGkqlcTFmHQezidTqeL7AwKK7kUcByRgbbikwm0eKO2LPdflZVryvvbh7suHaYjgKjGCGLQttsRvzCZTCYxgn_RkZytJpQki__RakPKCgcsAigPPri2YMUmh38s8NU8y4j_ZoRIqbLZNsTk8V_C5WteMScPaeOZ_lCMySkIyA1CUVuPJUu0bai1QaGwPlZWD40OLtojIh8bUQtXTUUrVwFOn8f7MwEG3kNcIAyEmHYRoEATHPI2DDIplSgzjIXGcukDu1pNIsAoA7k1TERVgF9urf-a2Q4ZW3hM-ZVohM8BnbYOeseSjf4Cp9k4O4PTV1k2-DB_ndHn9IHtAN-Js4YMkigK0b0uDKdwqxpKjlSiOVu6Iq09VC2VBDbRck_JxkKpVitTxCJNFl5p50Oyw-ninI831Gv3SKfoE6BXbCaKxXfiB9FkqEPEnytKkg5lVaSbU7ihBBMiEircAxoxg6bg03Ud-dSE7MBCpSYrqdhKcJeTW1O8mAKdwVI8_oIB-K0inDvQjXgl_JB62XiesZfm7LFM1Hsp4xF_SMbg1fh5aCVOS1LPv0yy__qP5d0ZFIgtiTSJ-cbga8QtNwDEWazd8LeDIkLVnUhyIrAbHYoKjSSQV3t_FZmSSo-4S2DMjuDn2hoTnxnS4K6bGBDOEcTmqPzKPTZKcyGSLAEAr_-MQAH1TKaCWi2xhqMPIvML-EjKHPEbs0WWjalOnsG_Of3BLhTI_E4KWd5l9urFLp9i1h2B_LHYpQrVwF2UZv8ndz0cVMrEJDjfB23iQYvXE2lexpVXh4pCnKieVB1XUM3dIG6FkFzBm45t_KlVLqCblNoXBxytYwuSnt0-zAnIZ3LG8qvyMSZzgNP5qy6kpU-njXoIFjWkQHth-uZzjJtCzg9zqY6DjoOimBK4QWVYRVIpTlWkGBuyAH2jA8s1qkHfTxu6LiINIsR-uTZ5MndsBH9hrGtUDVSorgbdHEsVyt81JpEH9BSOO8M4LoiJIV1XYLq_AcsF46DVo97HD5ZeZj8bkvjUyqkg_Wl96AKyHRvKGhCcJsa-IOuzHyiok8Vh0Fp3g5rPYZqnB9yJnPjhqIWnLIM-PDmL2TSZnicUkaqzVKHbByUqeUtgYImVlvBqyETdHOeFjrRjnASJmvSFYnqWDedCoqhtwyBNhbT-1EQltI_st_zKPMY-giL_VZYAaxD5w9BnTpOYkddm80LWEkseRQU4Pe-FRa3mh2l0IGvJhKkXtXtcc_cdUXR2kQ1FvTjWwZv-UQg_v3lx_iKVXxzi4E0URIVkimxMsZfevHyxZ-8VMeAVFCqo2vLgMlYQLtUDCvxDnouptFp5DF0edwQnJhGz2xMPb29uH-5vYj6JOT2uuVvMugkts2VJ9daMucmgoxFVksKUBlmN9YEbla3jZrawcYbFYjq1uDUwNnaCQsBwGyqwrp8qDqcuJQ-idrpILDnYJ_qXm4YtjZoYGNgBJ5665DHRVJbMdbgm4DuBonVBadOXidgYcvFeCGD5WjfEgbmqb3hEqFIXeuLhnBtPIVxJMTkOyRRmxuO5flBDsbzEtTY0EugaWlVTp8yTRTZOnJWZYLtj79AHMchpcsr5Z-bnoDy7AsWvXYgSjS3bWuwsHT6lQAxQ0Yk4ri8qpHUQ1FpqIUHMqnVGM22JXOGR8rPr1gaJ10eKRBvvLuThMsuepbcBYTEHgsVg8e_HCJ5dLL5PVnThj5c1JxcKj6JDfq_gwraGOrb_JPi8OyShCQu--Ez7AfSmRv-nM6TfSU_dxaEUYm9lVsQp3k-culXUG_OliZT2fqYTp7Ix_JTpJpaHDbm3DcpAz1EcUn1b7olClJKcn96mzIwZ1c9dmTHz1ATLNY6lle27zos01Fkdhj_PtQvulLbUiyKWHrBe2p0wpMPYquyOBk9keq78pqiIddjthJkWAPAMQjz1Jsue32TZgYRdceByFjNd2hBsk1y9GHr6VZb1fGGpvDY9WcWXA5Dl_rNJBhOAlY1oQe_E2yEPEQx8UAHZWgSEiaRKn5g7y08zni4aD0c8_IhjJYbuIw6KtPBNRiPF4KOftZczn_g4iTe80c31xwf2koB7tEVII4px4t2fj_s7R4sjOpoa1AZ5ZC96lljUimb2ORmSC5Wqd2rfN64T9Uzz51ROrjpc9PtmaesInjI9AR3GkgNYBGXWNXYbH4aH-IcK8-XFIhvPZ1nqdy4WkrSdmboYGmRvnTqtrm38n7P3A5p1qHba42CmKBgtmcF6xVshGVgx-lDI0OOKptjDGyAM_TCgb7pPB34fi4vJW2dXNIDJgHOTR6oXQhtxCr83ZFoao3S3SJ0XpFo73FEvgiXM42hcZEwvoGGRTJexZB0mlm8PVRwNUD2N7QRd6U64c2OxtdrbNkhS0NVCd51D4wxr8IUnhSIKy6JB2ph9Kc4k3Z5Zpdi8foNl7Ftf-Pcz3I-sL5LPC-J9512QEJF75jLXyTVFxZL_vbSuceSenIUtulPOXmfZM5WjrsWOq4_SKWevD48pIDO4JDvxUKlQVOOIav04mYNhOBq7jA4e3F_xtjI0TTdg728_vn9304FNn35w9IF3POpTekWuiZQIlva5wzMhi0hhjY6RjAaIGJwuvFxlOeIUOkh_Li1qmuPKZZBrjQz9E7NPU9zetmKB6KmLy8VBBFwKMkNn23R6-A_1_sdwiDfzBRyixk-XOSOhLPN88f30obua_0nNG8v7lideFZ3s4EKWrqo8qDbY_EqGDvIbCSoVvkkXp_S8UUEX8JtvvngAjwIN4kPbhgmF08HPNKZwk66v7u7f3dzDVhcbHzvAErt2g7kAjcDZLjK06W6mP9z8-iHBh10xRZl8HW-0EvORHscftBCxXHV32InlUE1z1ArTNeWgVYdGubU2Qmnk4oqv-JRzmqMf8oDPIZdpyK6ydZyap2xi2bPXRC99f0GduA1NEPofUMgglq_A6KDLfbJwZZmS9z_VoDHpOKMfa8y70WmMn0umMbSUZXa9weTr4VC9JzCHi_slaf3h4j4C6Wgy-_g_DPlyuYxIhIkC7WR4-dFfHDiZ1nLjmJPpcihqFX8NRJQQy0SXSu1Vs9TrVlgT1aLBj5B2qJz0P87alexzFRun6IhKbiAV-HbZuqWSaFm2Zq1qu6Pf-pQoIta1-jOTaR2qOLpdMWTRSI2EkuGCDjXytRrA1tk_YhEObtz4AaPv43IPR9euqD4os47fkxJH82x-OcleT2aX9O13o-9G_wQ"><img src="../examples/tiny-house.svg" width="270" alt="Tiny House" /></a><br/>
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
