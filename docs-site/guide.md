<script setup>
import PagePictures from "./.vitepress/theme/components/PagePictures.vue";
import { EXAMPLES } from "./.vitepress/theme/examples-data.js";
// The hero is examples/one-room.arch verbatim — the smallest complete plan in the
// repository, and the same file the playground opens under "One room".
const hero = EXAMPLES["one-room"];
</script>

# What is ArchLang?

ArchLang is a deterministic DSL and compiler for floor plans. You describe a plan in
plain text; the compiler produces a clean, deterministic drawing in SVG, DXF or PDF,
with linting and geometric validation.

::: tip Want a plan rather than the language?
Your AI can write the ArchLang for you: [get a floor plan from your AI](/start).
:::

**Edit the source below** and watch it recompile live — this runs the real compiler
in your browser. It is the whole of
[`examples/one-room.arch`](https://github.com/chanmeng666/archlang/tree/main/examples/one-room.arch):
a shell, one room that says what it is for, a door and a window pinned to the wall by
position rather than coordinate, and one dimension chain.

Replace every `5000` with `4500` to narrow both the room and the shell. The room width
between wall centrelines goes from 5000 mm to 4500 mm. The overall dimension measures
between the outside faces of the walls. It goes from 5200 mm to 4700 mm.

<ArchLive :src="hero" :rows="18" />

## Where a wall ends

Each point in `wall` sits on the centreline, halfway between the two sides.
The example above uses `close` to make a loop. For an open wall, check each end separately.

- A **free end** stops exactly at the point you wrote.
- A **joined end** extends half the wall's thickness past that point, with the edges
  shaped to fit at a corner.

An end counts as joined if that extra piece would touch another wall, even just at the edge.
The extra length fills gaps at corners and T-junctions.
A lining written with `face` can have its side against another wall. That contact alone does
not count, so the lining [stops at your points](/reference#a-wall-against-another-wall).

<PagePictures id="guide/wall-ends" />

The walls in the picture are 400 mm thick, so the right one extends 200 mm past the mark.
For a wall with `thickness 10in`, the extra length would be 5 inches.

When two straight ends [form a corner](/reference#wall), the outside edges meet and
the inside edges meet, just like a bend in one wall. If the walls are equally thick
and meet at a right angle, each extends exactly half its thickness past the point.
Two walls that meet end to end in a straight line make no corner. Each extends half
its own thickness past the meeting point.

## Core ideas

- **Millimetres, top-left origin, +x right, +y down** (matches SVG).
- **Explicit and parametric** — every element has exact coordinates and sizes, so
  the same source always renders the same drawing, and changing one number changes
  exactly one thing.
- **Deterministic** — there is no runtime, no clock, and no randomness; loops and
  conditionals expand while the drawing is built. See
  [ADR 0003](/adr/0003-expand-time-scripting).
- **Zero-dependency core** — SVG needs no extra packages, even for angled walls.
  PNG and PDF exports load optional packages on demand. See
  [ADR 0002](/adr/0002-optional-dep-geometry).
- **Reads its own plans** — `archlang describe` returns rooms, areas, adjacencies, and a
  modelled access graph; `archlang lint` flags habitability problems. Both are image-free
  facts and advice, never an auto-arranger. See [Analysis](/analysis).

## Install & use

```bash
npm i -g @chanmeng666/archlang     # puts `archlang` on your path
```

New to the command line? [Install ArchLang](/install) goes one step at a time, from Node.js to your first
drawing.

No install at all: write `npx -y @chanmeng666/archlang` wherever this page writes `archlang`. The
package also installs `arch` as an alias, but on Linux, macOS and Git Bash that name is the
coreutils command, so the docs never use it.

```bash
# Compile to any format:
archlang compile plan.arch -o plan.svg              # SVG (default, zero-dep)
archlang compile plan.arch -f dxf -o plan.dxf       # DXF (zero-dep)
archlang compile plan.arch -f txt -o -              # ASCII plan on stdout (zero-dep; multi-storey: add --level <n>)
archlang compile plan.arch -f pdf -o plan.pdf       # PDF (needs optional pdfkit)
archlang compile plan.arch -f png -o plan.png       # PNG (needs optional @resvg/resvg-js)

# Inspect and correct it:
archlang describe plan.arch --json                   # rooms, areas, adjacency, access graph — as data
archlang lint plan.arch --json                       # architectural soundness warnings
archlang validate plan.arch --strict                 # the ship-gate: valid AND sound
archlang fix plan.arch --dry-run                     # preview the machine-applicable diagnostic fixes
archlang fmt plan.arch --write                       # format in place
```

Use **`archlang <cmd> --help`** for any command
(flags and worked examples for that command); `archlang help` lists them all and `archlang --version` prints
the version. The full, always-current list (every flag, format and exit code) is the
**[CLI reference](/cli)**, generated from the same manifest that `archlang manifest --json` serves — the
manifest the help itself is rendered from.

Or call it as a library (`npm install @chanmeng666/archlang` in your project):

```js
import { compile } from "@chanmeng666/archlang";
const { svg, diagnostics, scene } = compile(source);
```

[The JavaScript library](/javascript) shows the rest of the API and how to generate plans from
your own parameters.

## Where to next

- The full [language reference](/reference) covers every element, value, and
  control-flow construct.
- [Relational placement](/relational) lets rooms position themselves relative to
  one another.
- [Furniture & fixtures](/furniture) covers placing pieces by coordinate or snapped
  against a wall, and the fixture symbol catalogue.
- [Analysis: describe & lint](/analysis) explains the semantic summary, the access
  graph, and the soundness rules — the channel an AI agent uses to verify a plan.
- [Find and repair a disconnected room](/repair-a-room) follows one plan through three saves:
  a lost door, the warning that finds it, and the fix.
- The [error catalog](/errors) documents every diagnostic with a cause and a fix.
- [Examples](/examples) shows complete plans and their rendered output.
- [The MCP server](/mcp) connects ArchLang to Claude, Cursor, VS Code and other MCP hosts.
- [ArchLang vs Mermaid](/vs-mermaid) compares the two text-diagram languages and says when to
  use which.
