# Packages built on ArchLang

The [JavaScript library](/javascript) lets your own program read a plan's facts and add element
types to a single compile, with no fork of ArchLang. Checked against `@chanmeng666/archlang`
1.74.1; import only from the package root, `@chanmeng666/archlang`.

## Without a fork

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

## Contribute to ArchLang itself

A built-in element, a fixture symbol or a language change goes to the repository as a pull request:
see [CONTRIBUTING.md](https://github.com/ChanMeng666/archlang/blob/main/CONTRIBUTING.md). A package
of your own can be listed below once it meets the
[community listing criteria](/reference#community-packages).

## ArchLang packages

- [`@chanmeng666/archlang-3d`](/3d) makes a 3D preview from the same plan.
- [`@chanmeng666/archlang-mcp`](/mcp) lets an MCP client write, compile and check plans through a local server.
- [`@chanmeng666/arch-plan`](/embed) provides the `<arch-plan>` web component for drawing a plan in a web page.
- [`@chanmeng666/archlang-font-cjk`](https://www.npmjs.com/package/@chanmeng666/archlang-font-cjk) supplies the optional font for Chinese, Japanese and Korean labels in PDF and PNG exports.

## Community packages

[`archlang-mep`](https://www.npmjs.com/package/archlang-mep) by bytesCaleb produces preliminary
electrical and plumbing sheets for discussion with the trades. It includes `nz`, `au`, `us` and `cn`
rules. Setting-out schedules and a material take-off are available only with the `nz` rules.

The drawings below show the same furnished flat. ArchLang drew the floor plan.
The independent community package `archlang-mep` by bytesCaleb (MIT) drew the two service sheets.
ArchLang's maintainers have not reviewed the package.
Its sheets are not a compliance check. See the [community listing criteria](/reference#community-packages).

[![The furnished ArchLang flat beside preliminary electrical and plumbing sheets from archlang-mep, an independent community package by bytesCaleb (not reviewed by ArchLang's maintainers). The sheets are not a compliance check.](/community/furnished-flat-mep.svg)](/community/furnished-flat-mep.svg)

With Node.js 20 or later, run `npx archlang-mep plan.arch`. [Source and MIT licence](https://github.com/bytesCaleb/archlang-mep)
