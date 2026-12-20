<script setup>
import PackageCards from "./.vitepress/theme/components/PackageCards.vue";
</script>

# Packages built on ArchLang

A package is an add-on someone made that does more with your plan, such as drawing extra sheets
from it. Packages other people made come first; ArchLang's own follow.

## Community packages

<PackageCards list="community" />

**Made something with ArchLang?** [Add your project](/reference#community-packages): the listing
criteria say what a project needs.

### The archlang-mep sheets

The picture on the archlang-mep card shows the same furnished flat three times. ArchLang drew the floor plan.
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
<!-- community:end -->

## For developers

The rest of this page is for programmers who use ArchLang from their own code.

The [JavaScript library](/javascript) lets your own program read a plan's facts and add element
types to a single compile, with no fork of ArchLang. Checked against `@chanmeng666/archlang`
%ARCHLANG_VERSION%; import only from the package root, `@chanmeng666/archlang`.

To check a plan and write a DXF for a CAD colleague from your own program, follow route 2 of
[Check a plan, then hand it to a CAD colleague](/floor-plan-tools-for-ai-agents#route-2-the-library-in-your-own-program)
on the Floor-plan tools for AI agents page. Route 1 in the same section does the task through the
hosted server and shows where it stops: its `compile` tool returns no DXF.

### Without a fork

Four complete programs are in the repository's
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

### Can I accept an edit to a plugin plan?

Copy [installed_proof.mjs](https://github.com/ChanMeng666/archlang/blob/main/tools/extend-without-fork/installed_proof.mjs)
to the project root and run `node installed_proof.mjs` there with Node 20.6 or later.
It prints the resolved package path and version and tests one local element, `deskpad id=mine`.
It needs an npm or pnpm install in that project's own `node_modules` and exits 1 if any check
is missing or fails. A pnpm workspace member and Yarn Plug'n'Play do not qualify. Two builds can carry the same version. On the npm build checked
(1.74.1), `impact()` threw and Plan JSON silently lost `mine`.

For an edit on the lowest storey, keep the original source and use the same package, plugin
definition and options on both sides.

1. Pass `{ plugins }` to `resolvePlan()` for each source. Stop on errors or a missing plan.
   Find the written id and kind in `ir.elements`. Check presence and the plugin's actual
   vertices against the intended edit. Without the definition, this example gets `E_PARSE`.
2. Call `impact(before, after, { plugins, lock: ["mine"] })` once. Omit the lock if you
   intend to change the desk. Require `ok`, which says only that both drafts resolved. Also
   require no error in `diagnostics.broke`: a drawing over its size limit resolves but draws
   nothing. Read `keeps.broke` if the plan has `keep` lines. Inspect `changed` and read `unknown` for the
   id on either side. If the desk must stay, require `lock.checked`, `mine` in
   `lock.locked` and `lock.ok`. A wider desk and a removed desk both
   give successful analysis and a lock violation on a host that detects them.
3. Keep any decision that needs dependency evidence pending while `unknown` lists the
   desk, whatever the reason (here `reads-undeclared`). Even an unchanged desk can pass the lock with that unknown.
   If a call throws or required evidence is missing, withhold automatic acceptance for
   the decision that needs it.

Use `diffPlans(before, after, { plugins })` for structural changes such as the window
widening from 1200 to 1400 mm. In this example its summary is empty for no edit, a wider
desk **and** deletion. It cannot establish that the desk stayed. For export, inspect
`planToJson(source, { plugins }).dropped` for an `extension` row naming `mine`.
The JSON document itself loses the desk. Keep the source for the next edit.

### Contribute to ArchLang itself

A built-in element, a fixture symbol or a language change goes to the repository as a pull request:
see [CONTRIBUTING.md](https://github.com/ChanMeng666/archlang/blob/main/CONTRIBUTING.md). A package
of your own can be listed above once it meets the
[community listing criteria](/reference#community-packages).
