# extend-without-fork

These programs use ArchLang from outside the repository. They import the package root,
Node modules and the companion files named below. The page that walks through them is
[Packages built on ArchLang](../../docs-site/extend.md) (published at https://archlang.uk/extend).

For strict TypeScript, [build the desk and hand it to a separate receiver](strict/README.md).

Checked against `@chanmeng666/archlang` 1.74.1. To [check a tarball](#check-a-tarball), start
outside the project. For the other programs, copy a file into your own project and install the
package beside it. In a new folder run `npm init -y` first, or npm installs into the nearest folder
above that has a `package.json`:

```sh
npm install @chanmeng666/archlang
node room_stats.mjs example/flat.arch
node survey_marker.mjs example/markers.arch > markers.svg
node engine_facts.mjs example/engine.arch > facts.json
node installed_proof.mjs
```

| File | What it does |
|---|---|
| `room_stats.mjs` | Room statistics: rooms and area per use over every storey, read from `describe()`. A room with several uses counts toward each, so the rows can add up to more than the total line |
| `survey_marker.mjs` | A drawing element, `marker (x, y) r <mm>`, passed to one `compile()` through `plugins` |
| `preview.mjs` | [Preview a local edit](#preview-a-local-edit) with the survey marker |
| `engine_facts.mjs` | The facts a layout engine reads, per storey, as JSON: rooms, walls, doors with their swing, windows with their sill, furniture footprints and the fixed points the language has, from `describe()` and `resolvePlan()` |
| `installed_proof.mjs` | A local check of a plugin's error, vertices, structural diff, impact, unknown reads, lock and Plan JSON loss |
| `author_check.mjs` | [Check your element](#check-your-element) using your own plans and `installed_proof.mjs` |
| `symbol_cases.mjs` | [Test a symbol](#test-a-symbol) with the same checks, independent vertices and a parameter edit |
| `receiver_install.mjs` | [Check a tarball](#check-a-tarball) the way a receiver installs it, offline |
| `example/flat.arch` | the plan `room_stats.mjs` reads |
| `example/flat.txt` | what `room_stats.mjs` prints for it |
| `example/markers.arch` | a plan that uses `marker`; it compiles only with the plugin |
| `example/engine.arch` | the plan `engine_facts.mjs` reads |
| `example/engine.json` | what `engine_facts.mjs` prints for it |

The four commands that take a plan file print errors with `formatDiagnostic` and exit 1, or 2 on a
usage error.

## Preview a local edit

Copy `preview.mjs`, `survey_marker.mjs` and `example/markers.arch` to the project root
beside `node_modules`. Run `node preview.mjs markers.arch` (Node 20.6+) after
each save. Try `r 400`, edit the stroke in `survey_marker.mjs`, replace `r` with `oops`,
then restore it. Diagnostics include the source range when available (JavaScript string
offsets). To use your own trusted extension, change the import and call in `draw`.

Reserve `markers.arch.preview.svg` for this command and reopen it after each run.
Each run replaces it with “No current preview” before reading, or deletes it if that fails. If neither
works, because another program holds the file, the run says that the previous drawing is still there: delete it by hand.
A run that was killed, or could not remove it, leaves `markers.arch.preview.svg.lock`. The next run waits
2 seconds and names it. Remove it when no preview is running. A `.tmp` file from a killed run goes with the next run.
Only the latest run to claim the path can publish, and only while the plan still holds the bytes it read. Match its SVG comment to the printed run ID and input
SHA-256. Keep the logged package version and path with your code. Exit 1 means no
preview for that run. Remove both marker lines in a copy for `archlang watch plain.arch`.

## Check your element

Copy `author_check.mjs` and `installed_proof.mjs` together. Use the [same local install](#check-the-installed-host).
Run `node author_check.mjs` or add `--json`. Exit 1 means some evidence failed or is unavailable,
2 means the program could not run. Without `installed_proof.mjs` beside it, Node stops first with exit 1. Only run trusted code. Replace a `samples` entry with your
definition, smallest success and refusal, expected error, plain twin, placement and one edit.
For a reads check, `param` names every name the element reads: one, or a list. Change nothing else in the edit.
Give hand-calculated millimetre vertices in order for one furniture polygon per plan. For an element
that also draws lines, make `points`, `moved` and `turned` lists in drawing order: the polygon, then
each line's two ends (`"1000,800 1000,1200"`). Anything else its `render` draws, and any `yieldsWalls` or `yieldsElements` hook,
makes the drawing rows fail and is listed as unmeasured. DXF checks all four coordinates of each A-FURN line.
For collisions supply the ordered `plugins`. Set `replaces` to the exact previous definition
only for a deliberate replacement with the same kind and keyword. For a built-in, the omit row then
asks that the built-in is back, and the projection row that the document holds the element.
The SVG row wants the outline drawn by your element, not the same outline from another one.

The table separates available functions, declarations and observations. Lint runs only on a
compiled success plan. `[]` there means zero findings. The author records both versions,
licence and uninstall result. The script reads the installed version and tries omitting the
definition and then the statement. It cannot verify provenance, licensing or actual removal.

Expect exit 1 on both builds. The theme changes the background but the custom wall hatch
gives `W_UNKNOWN_MATERIAL`. On npm 1.74.1 dependency and lock calls throw and Plan JSON loses
both elements silently. The development build names both losses, reports the desk's unknown
reads and the tree's dependency on P, and rejects both edits under lock. Keep the original
and defer any decision that needs missing evidence.

## Test a symbol

Copy `symbol_cases.mjs`, `author_check.mjs`, `installed_proof.mjs` and `survey_marker.mjs` beside
your local install. The symbol cases are tested against the development build. Run
`node symbol_cases.mjs` for the survey marker and rectangle. Add
`--negative` to include three faulty width declarations. Read stdout as JSON. Exit 0 means
every requested row was verified, 1 means a failure or missing evidence, and 2 means the
runner caught an error outside the cases. A malformed case gets its own failure and
the remaining cases still run. The command reports the installed version and resolved
entry path. If the local install cannot be verified, the version is null and the report
gives the installation status. Node itself stops if it cannot load a required file.

For your own test, import the function and replace a case's definition, plans and expectations.
For example, save this as `short.mjs` beside the four files. Run `node short.mjs`. It should exit 1 because
the marker draws a diamond and two lines.

```js
import * as host from "@chanmeng666/archlang";
import { marker, runCases } from "./symbol_cases.mjs";

const short = { ...marker, element: { ...marker.element, drawCost: () => 2 } };
const report = runCases(host, [short]);
console.log(JSON.stringify(report));
process.exitCode = report.ok ? 0 : 1;
```

Use the [author check](#check-your-element) fields above. Keep one symbol on a flat plan.
Only furniture polygons and lines can be measured. A circle, path, arc or text mark
makes the drawing check `not supported`. Bounds and cost are then `not run`.
Write the vertices by hand in millimetres, including each line end. Give the full
coordinates you expect in the scene. The drawing check compares them exactly. The SVG
check rounds the expected vertices to two decimal places and the DXF check to four,
after reversing the Y axis. A small drawing error can fail the scene check even when
both exports round to the expected values.

Supply the placed object's `placedId` and the unique statement `refusedText` that
the error must cover.
The location row compares the half-open UTF-16 offsets and the slice, including after Chinese text.
For each verified outline, the declared bounds must cover the observed vertices and
`drawCost` must cover the number of tagged primitives. Larger estimates pass.
These checks cover only the supplied examples. They cannot bound arbitrary JavaScript
or tell how much of the compiler's budget was charged.

For a direct dependency, set `changedParam` to the one top-level name you change.
List any additional names in `param`. The check takes the union, so including the changed
name there too is harmless. The rectangle changes only P from 1.4 m to 1.6 m.
Its right edge moves from 2000 to 2200 mm and the lock catches
the edit in all four cases. Only the complete declaration explains the move through P.
Compare both `reads` rows and the `explanation` row. An omitted P gives an empty parameter
list, a malformed declaration gives `reads-invalid`, and no declaration gives
`reads-undeclared`. The automatic marker id cannot be locked, so its case explicitly
sets `edit: null` to request drawing and refusal checks without an edit. Its `omitted`
record lists the checks outside that request. To test an edit on an automatically
numbered symbol, supply the edit and set `expectUnnamedLock: true`. Both comparisons
must then refuse the lock on that id with `E_LOCK_UNNAMED` and locate the object on
both sides. This verifies the refusal. The reads and explanation checks still run.

A `failed` row records a mismatch or exception. A missing observation is `not supported`
and a blocked check is `not run`, each with a reason. For example, a failed success plan
blocks lint. Only a lint run can report zero findings.

## Check a tarball

From a built package, the sender runs `npm pack --offline --ignore-scripts --dry-run --json > ../preview.json`
and `npm pack --offline --ignore-scripts` in the same directory. The preview goes outside the package so a second pack cannot include it. Send the archive and
preview together, with a TypeScript archive from `npm pack typescript@5.9.3` (run once online).
For a cached release append `@chanmeng666/archlang@1.74.1` to both npm commands before redirection.
An offline cache hit restores a previous download. A first fetch with an empty cache fails with `ENOTCACHED`.

Use trusted files only. Copy `receiver_install.mjs` outside the source tree. With Node 20.6+ (or 18.19+), npm 10+,
`tar` and a local TypeScript archive, run once with the expected version.

```sh
node receiver_install.mjs chanmeng666-archlang-1.74.1.tgz preview.json 1.74.1 typescript-5.9.3.tgz
```

Exit 0 means the file lists and SHA-512 match and a fresh offline install passed the root import, strict TypeScript,
one shared host with a sample peer, file and stdin input, a bad plan (exit 2), the packaged studio and
uninstall. This runs package code. Optional renderers and plugin behavior are outside this check.

## Check the installed host

Run `node installed_proof.mjs` from the directory containing the copied script and a direct
`node_modules/@chanmeng666/archlang` install (Node 20.6 or later). The script uses its own
one-storey plan and makes no network requests. Check the resolved path in its JSON output.
Use a real `node_modules` directory in the project. A symlink or junction for that directory,
a package found in a parent folder, and the repository's self-reference stop with `not proved`.
The package itself can link to a pnpm virtual store inside that directory. A link outside it
(including pnpm's global virtual store, a workspace package or `npm link`) gets `not proved`
before the package loads. Yarn Plug'n'Play has no `node_modules`, so nothing is proved there.

Each check prints `proved` for the expected observation, `not proved` for missing or different
evidence, or `failed` for an exception. Exit 0 requires all of them. For example, a proved
`wider.lock` means the lock **rejected** a wider desk. A proved `none.unknown` means the
host identified the desk's undeclared reads. The dependencies themselves remain unknown.
On the npm package checked (1.74.1), expect exit 1. Compare the actual observations with
[the edit sequence](../../docs-site/extend.md#can-i-accept-an-edit-to-a-plugin-plan).

## Facts for a layout engine

Issue [#1682](https://github.com/ChanMeng666/archlang/issues/1682) lists the facts an engine
that proposes furniture, kitchen, bath or services layouts needs. Each row says where a program
reads it today, through the package root only, or that no public output has it. `engine_facts.mjs`
prints the rows it can read from those two calls alone; the joined outline, `perimeter_net_mm`,
the measured clearances and `vertical.connections` need the extra call or option their row names. `ir` is `resolvePlan(source).ir` for a one-storey plan and
`resolvePlan(source).levels[i].ir` for each storey of a multi-storey one; `describe()`'s storeys
are `describe(source).levels[i]` the same way. Fields whose names start with `_` are internal and
are not listed. A plan that uses `import` needs `engineFacts(source, { world })`, as `compile()`
takes `world`, or it gives `E_IMPORT_NOT_FOUND`; the `node engine_facts.mjs` command passes none.

| Fact | Where to read it | Status |
|---|---|---|
| Storeys | `describe().levels[].level`, `.name`; `resolvePlan().levels[].level`, `.ir` | has it |
| Room floor, to wall centrelines | `describe().rooms[].floor_polygon`; a round room has `[]` there and its circle in `.floor_circle`; curved edges are in `.floor_arcs`; also `.uses`, `.area_m2` | has it |
| Room clear floor area | `describe().rooms[].net_area_m2`; `describe(src, { facts: ["quantities"] }).quantities.rooms[].perimeter_net_mm` | has it |
| Room clear floor ring (inside the wall faces) | `describe(src, { facts: ["quantities"], netFloorRings: true }).quantities.rooms[].net_floor_rings`; `net_floor_rings_omitted` when they cannot be traced | has it |
| Walls: centreline, thickness, height | `ir.walls[].points`, `.closed`, `.thickness`, `.height`; a curved segment's arc in `ir.walls[].arcs[k]` (`center`, `r`, `sweep`) | has it, `walls from rooms` included; the id of a wall `walls from rooms` derived (`exterior`, `living\|bed`) is an internal name no `.arch` text can spell |
| Walls: type | `ir.walls[].category`: the author's word (`walls from rooms` writes `exterior` and `partition`; a `wall` takes any word) | has it as a word; the core gives no word a structural meaning |
| Walls: joined outline | `joinWallSet(ir.walls, [])?.result.outline` (`null` when no wall), as polygons through `loopsToPolygons()` | has it (ADR 0031) for the standing walls; doorways are cut through it, so its holes are not one per room |
| What each wall hosts | `ir.walls[].openings[]`: `ownerId`, `kind`, `at`, `width`, `sill`, `head` | has it |
| Doors: rooms joined, width | `describe().doors[].between`, `.width` | has it |
| Doors: swing | `ir.elements` with `kind: "door"`: `hinge`, `swing`, `doorKind`, `host.wallId`; `doorLeaves(door)` gives each leaf's `hinge`, `farJamb`, `leafEnd` and `radius` | has it |
| Windows: sill and head | `ir.elements` with `kind: "window"`: `sill`, `head` (always resolved); `describe().windows[].sill` only when the plan writes a height, sill or head somewhere | has it |
| Windows: room and facing | `describe().windows[].room`, `.facing` | has it |
| Cased openings | `describe().openings[].between`; `ir.elements` with `kind: "opening"` | has it |
| Furniture: footprint | `ir.elements` with `kind: "furniture"`: `at` and `size` (plan axes, already turned), `rotate`, `category`, `room` | has it (`describe().furniture[]` has no footprint) |
| Furniture: declared clearance | `describe().furniture[].clear` (`clear front\|sides`, declared and measured) | has it |
| Furniture: measured clearances | `describe(src, { facts: ["clearances"] }).clearances`: `wcs`, `tall_units`, `low_units`, `hobs`, `doorways`, `stairs` | has it, for those rules |
| Furniture: the catalogue's clearance in front of each fixture | `describe(src, { facts: ["clearances"] }).clearances.furniture[].catalogue_front_mm`: what the catalogue lists for the category, absent where it lists none | has it (the number can be read; whether the space is free, nothing here says: `W_FURN_CLEARANCE` reports only another freestanding piece in that depth, never a fixture that needs a wall (a WC, basin, sink, counter, stove or fridge), a rug, a wall or a door leaf, so no warning is not a clear floor; a declared `clear front` at least as deep takes its place, see the declared clearance above) |
| Voids | `describe().voids[]`: `at`, `size`, `room`; a polygon void's ring in `.polygon` (its `at`/`size` are the ring's bounding box) | has it |
| Stairs and lifts | `describe().verticals[]`; a turning stair's `.flights[]` and `.landings[]` (its `.bbox` holds floor that is no stair); across storeys `describe().vertical.connections[]` | has it |
| Columns | `ir.elements` with `kind: "column"`: `at`, `size` | has it |
| Fireplaces | a `fireplace` furniture piece | has it as furniture |
| Shafts, chimneys, drain stacks, water and drain points | none | gap: the language has no element for them; a field cannot report what a plan cannot say |

The two field gaps (the clear ring, and each fixture's catalogued front clearance) were core work
that only added fields: roadmap cards RM9.192 and RM9.193. The shafts row would
need a new language form, which is a decision for the project's owner, not a field. Since 1.78.0
`describe(src, { facts: ["walls"] })` (`describe --facts walls --json`) also lists, in `walls`, every wall a
storey draws, the walls `walls from rooms` derives among them. Each row has its centreline, thickness and
category. `engine_facts.mjs` reads `ir.walls`.

**Suggestions back, without new syntax.** An engine can return what it proposes the way `reroll()`
does: a UTF-16 span and the replacement text (`{ span, replacement }`), which the user applies or
not. Or it can write each alternative as its own `.arch` file, compile each, and compare them side
by side, with `diffPlans()` for what moved.

## What this does not do

- The `archlang` CLI, the MCP servers and the playground never load third-party code, so
  `example/markers.arch` is refused there (`E_PARSE`). Only your own program, which passes the
  plugin to `compile()`, `describe()` or `lint()`, reads `marker`.
- A plugin is per call. `registerElement` checks a definition and hands it back; it installs
  nothing, and a later `compile()` without `plugins` does not know the word.
- Nothing here edits `src/elements/defs.ts`. That list is the built-in elements, changed only by a
  pull request to this repository.
- Pass the plugin to `describe()` and `lint()` as well as `compile()`. Without it `lint()` returns
  an empty list for `example/markers.arch`, because a plan that does not resolve has nothing to
  check: an empty list there is not a clean plan.
- A mistake the plugin reports through `ctx.diag` is a diagnostic; an exception thrown in its own
  code escapes the call. `registerElement` throws on a malformed definition.
- The compiler trusts `bounds`, `measures` and `drawCost`: it range-checks only what the first two
  report and charges the third (72 when omitted) without counting what `render` draws.
- Imports come from `@chanmeng666/archlang` only. Paths inside the package (`dist/…`) are not its
  public surface and can move in any release.
- A plugin's own diagnostic codes (`MARKER_R` here) are not in ArchLang's error catalogue, so no
  catalogued fix or documentation page comes with them.

`test/tools-extend-without-fork.test.ts` holds the programs' output, diagnostics, per-call plugin, the facts table's paths and root-only imports; the CLI's refusal of `marker` is not tested there. Nothing here is part
of the npm package, and the core never reads it.
