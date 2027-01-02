<script setup>
import PackageCards from "./.vitepress/theme/components/PackageCards.vue";
</script>

# Packages built on ArchLang

A package is an add-on someone made that does more with your plan, such as drawing extra sheets
from it. Packages other people made come first; ArchLang's own follow.

## Community packages

Made by other people and grouped by what each is for. **Made something with ArchLang?**
[Add your project](/reference#community-packages): the listing criteria say what a project needs.

<PackageCards list="community" />

### Houses drawn with ArchLang

gerontec drew [two houses in Bavaria](https://gerontec.github.io/archlang-houses/) with ArchLang, from the
basement to the roof. Each has a 3D page and floor plans. The author calls the roof frames
“a preliminary design, not a structural proof”.

- [House 1](https://gerontec.github.io/archlang-houses/house-1/?lang=en): two homes under one roof.
- [House 2](https://gerontec.github.io/archlang-houses/house-2/?lang=en): an apartment house with three dormers.

This is independent work on the author's own site. ArchLang's maintainers have not reviewed the
designs, a link here is not an endorsement, and none of the drawings is a compliance check.

### The archlang-mep sheets

The picture on the archlang-mep card shows the same furnished flat three times. ArchLang drew the floor plan.
The independent community package `archlang-mep` by bytesCaleb (MIT) drew the two service sheets.
ArchLang's maintainers have not reviewed the package.
Its sheets are not a compliance check. See the [community listing criteria](/reference#community-packages).

`archlang-mep` includes `nz`, `au`, `us` and `cn` rules. Setting-out schedules and a material take-off
are available only with the `nz` rules.

With Node.js 20 or later, run `npx archlang-mep plan.arch`. [Source and MIT licence](https://github.com/bytesCaleb/archlang-mep)

## What contributors added

People outside the project wrote these changes and design notes, and ArchLang has merged them. Each line
says what one lets you do and links its pull request. Names are GitHub accounts.

<!-- contributions -->

## ArchLang packages

The ArchLang maintainers build these packages and examples. External examples have their own repositories.

<PackageCards list="official" />

<!-- community:start -->
<!-- community:end -->

## For developers

Both [JavaScript library](/javascript) examples below use the same build. Checked against `@chanmeng666/archlang`
%ARCHLANG_VERSION%; import only from the package root, `@chanmeng666/archlang`.
For a new project, install that release with `npm install @chanmeng666/archlang@%ARCHLANG_VERSION%`.
If your package differs, use the copy of both programs inside it. Two builds can have the same version.

### Without a fork

For work offline, releases after 1.86.0 carry both programs in
`node_modules/@chanmeng666/archlang/examples/write-an-extension.md`; from 1.75.0 to 1.86.0 they are in the
package's `README.md`.

<!-- extension:start -->
- **I want to read facts or check a plan.** Use the JavaScript library directly. No registration needed.
- **I need a statement of my own that draws.** Register an element and pass it to each compile that needs it.

Both programs use Node.js 18 or later and the package root. Each includes its own plan.
Save either block in your project beside `node_modules`. `ERR_MODULE_NOT_FOUND` means the package is
not installed there: a global install or `npx` does not count.

#### Check a window

Save as `window.mjs` and run `node window.mjs`. Expect `light 1200 mm`, then
`1000 pass` and `1400 reject`. The minimum is your rule. Both verdicts are expected.
A source error prints its diagnostic and exits 1. If the window cannot be attributed
to the workshop, the check stops with `unknown`.

To tell repeated units apart, read `instance` on the window, door or cased opening
returned by `describe()`. For example, `place wing() as west at (0,0)` gives the
wing's windows `instance: "west"`. The plan-level window below has no `instance`.

```js
import { compile, describe, formatDiagnostic } from "@chanmeng666/archlang";

%workshop%

for (const d of compile(workshop).diagnostics) {
  if (d.severity === "error") {
    console.error(formatDiagnostic(workshop, d));
    process.exit(1);
  }
}
const light = describe(workshop).windows.find((w) => w.id === "light" && w.room === "shop");
if (!light) {
  console.error("unknown");
  process.exit(1);
}
console.log(light.id, light.width, "mm");
for (const minimum of [1000, 1400]) {
  console.log(minimum, light.width >= minimum ? "pass" : "reject");
}
```

#### Draw a desk

Save as `desk.mjs` and run `node desk.mjs` in a fresh directory with the package installed.
It writes and prints `desk.svg` and `wider.svg`. Open them to see the blue outline widen
from 1400 to 1600 mm. Its right edge moves from 2000 to 2200 mm and its bottom stays at 1500.
The script then omits the definition (expect `E_PARSE`) and removes the statement
(expect `plain.svg`, the original workshop). Unexpected results exit 1.
To see the element's own error, `DESKPAD_SIZE`, change `wide 1400` to `wide 0` in the line that starts with `const statement`.
Only run definitions you trust. They execute as JavaScript in your process.

```js
import { writeFileSync } from "node:fs";
import { compile, registerElement } from "@chanmeng666/archlang";

%workshop%

%deskpad%

function draw(file, source, plugins = []) {
  const { svg, diagnostics } = compile(source, { plugins });
  const error = diagnostics.find((d) => d.severity === "error");
  if (error) throw new Error(error.code + " " + error.message);
  writeFileSync(file, svg);
  console.log(file);
}

const plugins = [registerElement(deskpad)];
draw("desk.svg", before, plugins);
const wider = before.replace("wide 1400", "wide 1600");
draw("wider.svg", wider, plugins);
const missing = compile(wider).diagnostics.find((d) => d.severity === "error");
if (missing?.code !== "E_PARSE") throw new Error("Expected E_PARSE without deskpad");
console.log(missing.code);
draw("plain.svg", workshop);
```

The package omits the longer examples, sample files and installed-host check in
[`tools/extend-without-fork`](https://github.com/ChanMeng666/archlang/tree/main/tools/extend-without-fork).
The [receiver examples](https://github.com/ChanMeng666/archlang/tree/main/tools/receiver)
count furniture, check a door order and read Plan JSON and GeoJSON in Python. They compare
the hob warning in two npm releases. Both links need a connection and follow the development branch.
<!-- extension:end -->

#### Preview a local edit

From the folder above, copy `preview.mjs`, `survey_marker.mjs` and `example/markers.arch` beside
`node_modules`. Run `node preview.mjs markers.arch` with Node 20.6 or later after each plan or
code edit. Reopen `markers.arch.preview.svg`. A failed read or compile leaves a “No current
preview” card. Use `archlang watch` for plain plans without the marker statements.

#### Write the desk in strict TypeScript

Compile the [TypeScript desk](https://github.com/ChanMeng666/archlang/tree/main/tools/extend-without-fork/strict)
and its receiver separately. `ElementDef.kind` accepts a new name, but the return types of
`parse` and `resolve` only allow built-in kinds. The example checks the kind at run time and
makes one local type assertion. It requires `drawCost` even though ArchLang allows omitting it.
On npm 1.74.1 the desk draws, but requesting dependency facts for it throws even with `reads`.
The development build uses `reads` for those facts.

#### Check your element

Run the [author check](https://github.com/ChanMeng666/archlang/tree/main/tools/extend-without-fork#check-your-element)
offline with your installed package and sample plans. It compares drawn and exported vertices,
tests a lock and distinguishes skipped lint from zero findings. On npm 1.74.1 and the development
build, a named theme works but a registered wall hatch still gives `W_UNKNOWN_MATERIAL`.

#### More library examples

To check a plan and write a DXF for a CAD colleague from your own program, follow route 2 of
[Check a plan, then hand it to a CAD colleague](/floor-plan-tools-for-ai-agents#route-2-the-library-in-your-own-program)
on the Floor-plan tools for AI agents page. Route 1 in the same section does the task through the
hosted server and shows where it stops: its `compile` tool returns no DXF.

For the repository examples, copy the program and its input files into your project.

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

An engine hands its proposal back as text, never as a hidden change: a span and the
replacement text, as `reroll()` returns its own (`span.start` and `span.end` count UTF-16 code units,
so `source.slice(span.start, span.end)` is the text to replace), or one `.arch` file per alternative, compiled and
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
with a code and a span (UTF-16 code units again), as long as the plugin reports its own through `ctx.diag`. The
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
  the word. In the development build a wrong entry in `plugins` is the error `E_PLUGIN_SHAPE` once the plan
  needs it, which names the entry and what it lacks.
- An exception thrown inside a plugin's own code is not turned into a diagnostic: it escapes the
  `compile()`, `describe()` or `lint()` call.
- Paths inside the package (`@chanmeng666/archlang/dist/…`) are not public and can move in any
  release.
- A plugin's own diagnostic codes are not in ArchLang's [error catalogue](/errors).

### Check a tarball before use

With the [receiver script and instructions](https://github.com/ChanMeng666/archlang/tree/main/tools/extend-without-fork#check-a-tarball),
check a trusted local ArchLang archive against the sender's npm preview. One offline command
tests the installed root, TypeScript, peer resolution, CLI and sample, then removes the packages.
You need both the ArchLang and TypeScript archives in advance.

### Can I accept an edit to a plugin plan?

Copy [installed_proof.mjs](https://github.com/ChanMeng666/archlang/blob/main/tools/extend-without-fork/installed_proof.mjs)
to the project root and run `node installed_proof.mjs` there with Node 20.6 or later.
It prints the resolved package path and version and tests one local element, `deskpad id=mine`.
It needs an npm or pnpm install in that project's own `node_modules` and exits 1 if any check
is missing or fails. A linked `node_modules` directory or a pnpm package link to a store
outside it gets `not proved`. A pnpm workspace member and Yarn Plug'n'Play do not qualify.
Two builds can carry the same version. On the npm build checked
(1.74.1), `impact()` threw and Plan JSON silently lost `mine`.

For an edit on the lowest storey, keep the original source and use the same package, plugin
definition and options on both sides.

1. Pass `{ plugins }` to `resolvePlan()` for each source. Stop on errors or a missing plan.
   Find the written id and kind in `ir.elements`. Check presence and the plugin's actual
   vertices against the intended edit. Without the definition, this example gets `E_PARSE`.
2. Call `impact(before, after, { plugins, lock: ["mine"] })` once. Omit the lock if you
   intend to change the desk. Require `ok`, which says only that both drafts resolved. Also
   require no error in `diagnostics.broke`. This lists only new errors. Run
   `compile(after, { plugins })` and require no errors there too. A draft already over
   the drawing budget can resolve on both sides and still draw nothing.
   Read `keeps.broke` if the plan has `keep` lines. Inspect `changed` and read `unknown` for the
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
