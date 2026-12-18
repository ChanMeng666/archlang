<script setup>
import PackageCards from "./.vitepress/theme/components/PackageCards.vue";
</script>

# Packages built on ArchLang

Things other people have made with ArchLang come first. ArchLang's own packages follow.

## Community packages

<PackageCards list="community">

[![The furnished ArchLang flat beside preliminary electrical and plumbing sheets from archlang-mep, an independent community package by bytesCaleb (not reviewed by ArchLang's maintainers). The sheets are not a compliance check.](/community/furnished-flat-mep.svg)](/community/furnished-flat-mep.svg)

</PackageCards>

**Made something with ArchLang?** [Add your project](/reference#community-packages): the listing
criteria say what a project needs.

### The archlang-mep sheets

The picture in the first card shows the same furnished flat three times. ArchLang drew the floor plan.
The independent community package `archlang-mep` by bytesCaleb (MIT) drew the two service sheets.
ArchLang's maintainers have not reviewed the package.
Its sheets are not a compliance check. See the [community listing criteria](/reference#community-packages).

`archlang-mep` includes `nz`, `au`, `us` and `cn` rules. Setting-out schedules and a material take-off
are available only with the `nz` rules.

With Node.js 20 or later, run `npx archlang-mep plan.arch`. [Source and MIT licence](https://github.com/bytesCaleb/archlang-mep)

## ArchLang packages

Made and kept up to date in the ArchLang repository.

<PackageCards list="official" />

<!-- community:start -->
## The full list

Every package above in two tables, with how to start each one and its licence. The whole list is also [JSON](/community.json).

<details class="full-list">
<summary>Show the tables</summary>

**Community packages.** Independent projects by other people. ArchLang's maintainers have not reviewed them, listing is not an endorsement, and none of them is a compliance check. See the [community listing criteria](/reference#community-packages).

| Project | By | What it does | Start | Where | Listed as | Licence |
|---|---|---|---|---|---|---|
| [archlang-mep](https://www.npmjs.com/package/archlang-mep) | bytesCaleb | Preliminary electrical and plumbing sheets, setting-out schedules and a material take-off for ArchLang plans. Not a compliance check. | `npx archlang-mep plan.arch` | npm, [source](https://github.com/bytesCaleb/archlang-mep) | independent package, not reviewed | MIT |
| [@webwriter/floor-plan](https://www.npmjs.com/package/@webwriter/floor-plan) | webwriter-app | A WebWriter widget to draw and furnish a measured floor plan, powered by ArchLang. | `npm install @webwriter/floor-plan` | npm, [source](https://github.com/webwriter-app/floor-plan) | independent tool, not reviewed | MIT |
| [archlang-section](https://github.com/gerontec/archlang-section) | gerontec | Rudimentary building sections (Schnitte) for ArchLang floor plans as SVG, PNG and DXF, read from ArchLang's exports; also a stair check. | `git clone https://github.com/gerontec/archlang-section` | GitHub, [source](https://github.com/gerontec/archlang-section) | independent tool, not reviewed | MIT |
| [archlang-roof](https://github.com/gerontec/archlang-section/tree/main/roof) | gerontec | A timber roof frame (ridge beam, rafters, headers round chimneys and roof windows) and a PV module layout for a gable roof of an ArchLang plan, with a framing plan and cut list. Not a structural, electrical or fire-safety design. | Source in the `roof/` folder of archlang-section | GitHub, [source](https://github.com/gerontec/archlang-section/tree/main/roof) | independent tool, not reviewed | MIT |

**ArchLang packages**, maintained in the ArchLang repository:

| Package | What it does | Start | Licence |
|---|---|---|---|
| [@chanmeng666/archlang](https://archlang.uk/start) | The compiler and the `archlang` CLI: `.arch` source to SVG, PNG, DXF and PDF, with `describe`, `lint` and fixes. | `npx -y @chanmeng666/archlang compile plan.arch` | MIT |
| [@chanmeng666/archlang-3d](https://archlang.uk/3d) | A 3D preview (GLB, replay) read from the same `.arch` source and checked against the plan. | `npm install @chanmeng666/archlang-3d @chanmeng666/archlang` | MIT |
| [@chanmeng666/archlang-mcp](https://archlang.uk/mcp) | An MCP server, so an AI client can write, compile, check and fix plans. | `claude mcp add archlang -- npx -y @chanmeng666/archlang-mcp` | MIT |
| [@chanmeng666/arch-plan](https://archlang.uk/embed) | The `<arch-plan>` web component: compiles a plan in the browser and shows the drawing or its diagnostics. | `npm install @chanmeng666/arch-plan` | MIT |
| [@chanmeng666/archlang-font-cjk](https://www.npmjs.com/package/@chanmeng666/archlang-font-cjk) | The optional font for Chinese, Japanese and Korean labels in PDF and PNG exports. | `npm install @chanmeng666/archlang-font-cjk` | OFL-1.1 |
| [ArchLang for VS Code](https://marketplace.visualstudio.com/items?itemName=ChanMeng.archlang) | Highlighting, live diagnostics, hover, completion, rename and formatting for `.arch` files. | From the [Marketplace](https://marketplace.visualstudio.com/items?itemName=ChanMeng.archlang) or [Open VSX](https://open-vsx.org/extension/ChanMeng/archlang) | MIT |

</details>
<!-- community:end -->

## For developers

The rest of this page is for programmers who use ArchLang from their own code.

The [JavaScript library](/javascript) lets your own program read a plan's facts and add element
types to a single compile, with no fork of ArchLang. Checked against `@chanmeng666/archlang`
%ARCHLANG_VERSION%; import only from the package root, `@chanmeng666/archlang`.

### Without a fork

Three complete programs are in the repository's
[`tools/extend-without-fork`](https://github.com/ChanMeng666/archlang/tree/main/tools/extend-without-fork)
folder. Copy a file into your project and run `npm install @chanmeng666/archlang` beside it.

**Room statistics.** `describe()` returns each room's uses and area, so counting them is ordinary
JavaScript. A multi-storey plan lists each storey under `levels`; `room_stats.mjs` counts them all.

```js
import { describe, formatDiagnostic } from "@chanmeng666/archlang";

const facts = describe(source);
const errors = facts.diagnostics.filter((d) => d.severity === "error");
if (errors.length > 0) for (const d of errors) console.error(formatDiagnostic(source, d));
else for (const room of facts.rooms) console.log(room.label, room.uses, room.area_m2);
```

**Facts for a layout engine.** An engine that proposes where furniture, a kitchen run or a bath
goes needs the plan's geometry, not only its room list. `describe()` names rooms, doors, windows
and furniture; `resolvePlan()` gives the geometry behind them: wall centrelines with thickness and
category, each door's hinge and swing (`doorLeaves()` turns a door into its leaves), each window's
sill and head, and each piece of furniture's footprint. `engine_facts.mjs` joins the two per storey
and prints JSON; the folder's README has a table of every fact, where to read it, and the gaps.

```js
import { doorLeaves, resolvePlan } from "@chanmeng666/archlang";

const { ir, levels } = resolvePlan(source); // `ir` is null when the plan has an error
const storeys = levels.length > 0 ? levels.map((l) => l.ir) : ir ? [ir] : [];
for (const storey of storeys) {
  for (const wall of storey.walls) console.log(wall.id, wall.category, wall.thickness, wall.points);
  for (const door of storey.elements.filter((e) => e.kind === "door")) console.log(door.id, doorLeaves(door));
}
```

An engine hands its proposal back as text, never as a hidden change: a byte span and the
replacement text, as `reroll()` returns its own, or one `.arch` file per alternative, compiled and
compared side by side.

**A drawing element.** An element is an `ElementDef`: it parses its statement, resolves it, gives
its bounds and draws primitives. Pass it to `compile(source, { plugins })`, and to `describe()` and
`lint()` the same way: without it `lint()` returns no findings at all, because a plan it cannot
resolve has nothing to check, so an empty list there is not a clean plan. `survey_marker.mjs` adds `marker (x, y) r <mm>` in about 60 lines:

```js
import { compile, registerElement } from "@chanmeng666/archlang";

const marker = registerElement({ kind: "survey-marker", keyword: "marker", parse, idPrefix, resolve, bounds, render });
const { svg, diagnostics } = compile(source, { plugins: [marker] });
```

A plan with a mistake, in ArchLang or in the plugin's own statement, comes back as diagnostics
with a code and a byte span, as long as the plugin reports its own through `ctx.diag`. The
compiler holds every coordinate `bounds` and `measures` report to its modelling range, and charges
the `drawCost` you declare (72 when omitted) to the drawing budget before anything is drawn. It
checks none of them against what `render` draws: report every coordinate, and never declare a cost
below what `render` emits. The full contract is the
[`ElementDef` reference](/reference#architecture-for-contributors).

What is not supported:

- The ArchLang CLI, MCP servers and playground do not load third-party code, so a plan that uses a
  plugin's word compiles only in your own program.
- A plugin lasts one call. `registerElement` checks a definition and returns it (it throws on a
  malformed one); it installs nothing, and the next `compile()` without `plugins` does not know
  the word.
- An exception thrown inside a plugin's own code is not turned into a diagnostic: it escapes the
  `compile()`, `describe()` or `lint()` call.
- Paths inside the package (`@chanmeng666/archlang/dist/…`) are not public and can move in any
  release.
- A plugin's own diagnostic codes are not in ArchLang's [error catalogue](/errors).

### Contribute to ArchLang itself

A built-in element, a fixture symbol or a language change goes to the repository as a pull request:
see [CONTRIBUTING.md](https://github.com/ChanMeng666/archlang/blob/main/CONTRIBUTING.md). A package
of your own can be listed above once it meets the
[community listing criteria](/reference#community-packages).
