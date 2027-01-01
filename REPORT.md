# HUNT-53: what Plan JSON and OpenPlan3D conversions lose

Read-only hunt on `c3bf5f5b96f47676dfdebb26a308317198327229` (`origin/main`). No product code was changed.
Nine findings are confirmed: each was rerun with the built CLI from a new empty directory (`bash hunt53/verify.sh`).

| # | Severity | Finding |
|---|---|---|
| [F1](#f1) | P1 | Flush `face` walls that change thickness come back with another shape and net area, and nothing says so |
| [F2](#f2) | P1 | OpenPlan3D import says it succeeded, but an opening taller than its wall makes the result uncompilable |
| [F3](#f3) | P2 | A wall whose id is `exterior` or `partition` makes the imported plan uncompilable |
| [F4](#f4) | P2 | Editing `x` or `y` of a related opening or a centred piece in Plan JSON does nothing, without a warning |
| [F5](#f5) | P2 | A round room on a grid has its 48-gon snapped again: another area, and false room overlaps in a shipped example |
| [F6](#f6) | P3 | Dimensions written by a `for` loop gain `W_DIM_OVERLAP` warnings after the trip, unreported |
| [F7](#f7) | P3 | `W_DIM_NO_WALL` disappears after the trip, unreported |
| [F8](#f8) | P3 | OpenPlan3D sizes that round to 0 are written as 0, so the result does not compile |
| [F9](#f9) | P3 | Two OpenPlan3D values are read and lost without a report row |

**The export half of OpenPlan3D does not exist.** The only code is `archlang import --from openplan3d` and
`openPlan3dToArch()`; an exporter is the conditional card CR9. Import was tested, and its result was then sent through
Plan JSON. There is no round trip to OpenPlan3D to test.

## Totals

| Run | Inputs | Result |
|---|---|---|
| Every tracked `.arch` file and `arch` block in Markdown | 1,682 storey results | 455 the same, 519 differ, 4 not readable back (reported `place`), 704 do not compile alone (mostly fragments in docs) |
| Random plans, 12 kinds × 250, fixed seeds | 3,000 plans, 3,366 storey results | 1,247 the same, 2,091 differ, 13 refused on export and 15 on reading back (nested places, documented) |
| Random OpenPlan3D projects, ordinary sizes | 400, and the same 400 as interchange files | 0 problems |
| Random OpenPlan3D projects, some walls 110 cm high, openings anywhere | 400 | 270 imported "successfully" and do not compile (F2) |
| The other 130 of those, as interchange files | 130 | 0 problems |
| One random edit to an exported Plan JSON | 5,895 | 2,999 refused, 875 warned, 1,617 changed the plan; the rest changed nothing |
| Hand-written OpenPlan3D oddities | 29 | 4 refused with an understandable reason; F2, F3, F8 and F9 come from here |

"Differ" is not "wrong". Most rows lose what the export reports (`level`, `zone`, `roof`, `snap warnings` and so on) or
differ only as documented: auto ids come back written, which changes lint hints, and relations come back as numbers.
Without any reported loss, the SVG changed in 54 of 3,000 random plans, all of kind `face` (F1).
No run threw, and no document the exporter wrote came back as source that fails to compile.

Independent checks on the OpenPlan3D import, from the input numbers alone: the centre and width of openings on straight
walls, the centre of each furniture piece, the sum of the room areas against width × depth, and equal room
areas from the web and interchange forms. All agreed.

## Confirmed

Inputs are in `hunt53/cases/` or written by `node hunt53/make-cases.mjs <dir>`. `archlang` is `node dist/cli.js`.

<a id="f1"></a>

### F1 · P1 · Flush `face` walls that change thickness come back with another shape and net area

**Input** (`cases/01-face-step.arch`): a 720 mm wall continues as a 450 mm wall at (5000,0).

```arch
plan "Step" {
  units mm
  wall id=n1 exterior thickness 720 face left { (0,0) (5000,0) }
  wall id=n2 exterior thickness 450 face left { (5000,0) (8000,0) }
  wall id=e exterior thickness 300 face left { (8000,0) (8000,4000) }
  wall id=s exterior thickness 300 face left { (8000,4000) (0,4000) }
  wall id=w exterior thickness 300 face left { (0,4000) (0,0) }
  room id=a from walls at (1000,1000) label "A"
}
```

**Run:** `archlang compile a.arch -f json -o a.json`, `planJsonToArch` on it, then `archlang describe --json` on both.

**Actual:** the export prints no note and has no `dropped`. `net_area_m2` goes from **22.78** to **22.68**, and the SVG
changes. The thick wall now ends at x = 5360.

**Expected:** the same plan, or a `dropped` row. By hand: inside the walls the room is 7.4 × 3.25 m less the thick part,
4.7 × 0.27 m, so 22.781 m². With the thick part 360 mm longer it is 22.684 m². The language reference says "the thick part
ends at x = 5000", and that the `dropped` report "covers every clause the format has no field for". The scope table
(`test/tables/plan-json-scope.ts`) calls `face` `by-result`, which means the document holds what the form produced.
It does not hold the step.

**Where:** `src/plan-json/to-json.ts`, `resolvedToJson` (writes centrelines without the step flag of
`src/geometry/wall-by-face.ts`) and `droppedFromStorey` (does not report it). **How often:** 54 of 250 random `face` plans.

<a id="f2"></a>

### F2 · P1 · The import succeeds, but an opening taller than its wall makes the result uncompilable

**Input** (`o3d-low-wall.json`): a room with 200 cm walls and a door that gives no `height`, which means 210 cm.

**Run:** `archlang import --from openplan3d o3d-low-wall.json -o i.arch`, then `archlang compile i.arch`.

**Actual:** the import exits 0 with "7 imported, 0 left out … next: archlang lint i.arch" and no warning. The compile exits 2:

```text
error[E_OPENING_ABOVE_WALL]: Door "d" has a `head` of 2100 mm but its host wall is only 2000 mm tall
```

**Expected:** source that compiles, with a `W_IMPORT_DROPPED` for the height that could not be kept, as the importer already
does for heights above 100 m; or an error from the import. `docs/import.md` says the plan "can be checked like any other",
and that "nothing is left out without a word". Here nothing at all can be checked: `describe` has no rooms. A window on a
100 cm half wall with the default sill and height does the same.

**Where:** `src/import/openplan3d.ts`, `emitFloor`: doors and windows write `head` without reading the host wall's height.
**How often:** 270 of 400 random projects in which a quarter of the walls are 110 cm high.

<a id="f3"></a>

### F3 · P2 · A wall whose id is `exterior` or `partition` makes the imported plan uncompilable

**Input** (`o3d-wall-id.json`): four walls with ids `exterior`, `e`, `s`, `w`, and a door on `exterior`.

**Run:** as F2. **Actual:** the import exits 0 with no warning and no `ids` row. The compile exits 2:

```text
error[E_ATTACH_WALL_REF]: Door "d" is attached `on exterior`, which matches 4 walls — reference a unique wall id
```

**Expected:** the wall renamed and listed under `ids`. `docs/import.md`: ids are "rewritten otherwise (`--json` lists every
rewrite under `ids`)". An `on` reference matches ids and categories, and the importer itself gives every wall one of
these two categories. The same happens with `partition` as soon as there is a second partition.

**Where:** `src/import/openplan3d.ts`, `Ids.take`: it avoids reserved words only. Related but different: RM9.539 covers
the same words in Plan JSON, and HUNT-41 covers `suggest`.

<a id="f4"></a>

### F4 · P2 · Editing `x` or `y` of a related opening or a centred piece in Plan JSON does nothing, silently

**Input** (`cases/06-edit-xy.arch`):

```arch
plan "Edit" {
  units mm
  walls from rooms exterior 200 partition 100
  room id=a at (0,0) size 6000x4000
  door id=d on a.top at center width 900
  furniture id=f desk in a centered size 1200x600
}
```

**Run:** export to JSON, set `openings[0].x` from 3000 to 1500 and `furniture[0].x` from 2400 to 500, then
`archlang compile --from-json` on both files.

**Actual:** exit 0, no diagnostic, and the two drawings are byte-identical. The edits were thrown away.

**Expected:** `W_JSON_IGNORED_FIELD`. `docs/error-codes.md` defines it as "The field has the right type, but the drawing does
not use it". A polygon room already works this way: its unchanged bounding box is accepted in silence, and a changed one
warns. The schema calls `relation` an "alternative to x/y on input" but does not say that it wins. A polygon room with an
arc also ignores a changed box in silence.

**Where:** `src/plan-json/from-json.ts`, `validateOpening` (the `hasRel && hasXY` exemption), `validateFurniture`, and the
`curved` exemption in `validatePolygon`. This is what remains of HUNT-37 J2, whose card is done. Rows marked `instance` are
excluded here: the reference says that edits to them are ignored.

<a id="f5"></a>

### F5 · P2 · A round room on a grid has its 48-gon snapped again

**Input** (`cases/04-circle-grid.arch`):

```arch
plan "Round" {
  units mm
  grid 100
  room id=r circle at (4000,4000) radius 2000
  dim (1000,1000)->(7000,1000)
}
```

**Run:** the round trip of F1. **Actual:** `area_m2` goes from 12.57 to **12.36**, with new `W_GRID_SNAPPED` warnings for 44
corners. In `examples/hexagon-pavilion.arch` the trip also adds four `W_ROOM_OVERLAP` warnings between the rotunda and its
neighbours. They are false: with `grid` removed from the same document there are none.

**Expected:** the loss of `circle` is reported, and the reference says "the document keeps its 48-sided polygon". By hand that
polygon is 24 × 2² × sin 7.5° = 12.53 m². The value 12.36 is a third shape, because corners moved by up to half a grid step.

**Where:** `src/plan-json/emit.ts`, `emitArch`: it writes `grid` in front of the unsnapped ring, which the compiler then snaps.
**How often:** 11 files of the corpus, among them the examples `aquarium`, `hexagon-pavilion`, `library` and
`showcase/library-pavilion`.

<a id="f6"></a>

### F6 · P3 · Dimensions written by a `for` loop gain `W_DIM_OVERLAP` after the trip

**Input** (`cases/02-loop-dims.arch`): a 20 m room and a loop that draws four chained `dim`s, two of them 400 mm long.

**Run:** the round trip, then `archlang lint --json` on both. **Actual:** the SVG is byte-identical. The original has no
`W_DIM_OVERLAP`, the returned plan has **3**, and the export reported nothing. `examples/showcase/cafe-bakery.arch` gains 6.

**Expected:** the same lint, or a `dropped` row. `docs/error-codes.md` explains the rule: two dims "generated by one `for` are
skipped". The export already reports the same loss for components (`component arguments`: "which a `lint` rule comparing
statements reads as two"), but not for loops.

**Where:** `src/plan-json/to-json.ts`, `droppedFromStorey`; the rule is in `src/lint/rules/dims.ts`.

<a id="f7"></a>

### F7 · P3 · `W_DIM_NO_WALL` disappears after the trip

**Input** (`cases/05-dim-faces.arch`): `dim faces (1000,2000) -> (7000,2000) offset 600` in a room with no wall at either end.

**Run:** the round trip, then `describe --json`. **Actual:** the warning is in the original and gone from the returned plan; the
export has no `dropped`. **Expected:** a row, as the reference gives for the two other warnings that the format loses
(`snap warnings`, `unknown materials`). A reader of the JSON takes the two points for measured wall faces.

**Where:** `src/plan-json/to-json.ts`, `droppedFromStorey`. **How often:** 47 warnings in the two runs.

<a id="f8"></a>

### F8 · P3 · OpenPlan3D sizes that round to 0 are written as 0

**Input** (`o3d-thin.json`): walls 0.00004 cm thick, which OpenPlan3D's own rule ("greater than zero") accepts.

**Run:** as F2. **Actual:** the import exits 0 and writes `thickness 0`. The compile exits 2 with `E_WALL_THICKNESS` for every
wall. A door 0.00004 cm wide gives `E_DOOR_WIDTH`. **Expected:** a dropped entity with its reason, as for a wall 0 long and
furniture scaled to 0. **Where:** `src/import/openplan3d.ts`, `emitFloor`.

<a id="f9"></a>

### F9 · P3 · Two OpenPlan3D values are read and lost without a report row

**Input** (`o3d-two-heights.json`): walls with `height` 300 and both end heights 250, and a room with `details.roomType: 7`.

**Run:** `archlang import --from openplan3d o3d-two-heights.json --json`. **Actual:** the walls are 2500 high. Neither the 300 nor
the 7 appears in `fields`, `dropped` or `notes`. **Expected:** two rows in `fields`. `docs/import.md`: "the `--json` report lists
… every dropped field with a count". Using the end heights is right; leaving out the other value is not.

**Where:** `src/import/openplan3d-model.ts`, `readWebProject`: both keys count as read.

## Not confirmed, or not defects

- **Fixes that go away.** A door on `on <wall> at` comes back at coordinates, so the machine fix of `W_DOORWAY_BLOCKED` is not
  offered. It follows from RM9.867 (open) and the documented "relation becomes a number", so it is not counted.
- **`W_HOB_NO_LANDING` appears or goes** on one storey of a multi-storey plan. The rule asks whether the building is a
  dwelling, and one storey alone can answer otherwise. The loss of `level` is reported.
- **Source-only warnings** (`W_SET_VALUE_WORD`, `W_REASSIGN_DEPRECATED`, `W_AREA_AS_LENGTH`) go: they are about the words written.
- **One number moved by a rounding step** on a second trip (7951.2 to 7951.200000000001); nothing drawn or measured changed.
- **`null` in Plan JSON** is read as an absent key. No document says so; no harm was found.

## Checked against earlier work

Compared with `docs/plans/product-roadmap/cards.md` and the reports of HUNT-34 to HUNT-52. Not repeated: RM9.867, RM9.539,
RM9.595, RM9.636, RM9.648, HUNT-37 J1, HUNT-51 L10.

## Not run

- `npm run check:quick`, vitest and the other suites: no product code changed.
- The MCP server, the 3D package and plans with plugins.
- OpenPlan3D itself: this machine has only this repository. What it accepts is taken from the docs, fixtures and code here.
- Random interchange files with rotated objects, sections or raw captures; only the repository's fixtures cover those.

## Rerun

```bash
npm ci && npm run build
bash hunt53/verify.sh                 # every finding, in a new empty directory
bash hunt53/run.sh <out dir> 250      # corpus and random plans (about 2 min; default 150 per kind)
npx tsx hunt53/o3d.ts 400             # random OpenPlan3D projects
npx tsx hunt53/o3d-cases.ts           # hand-written OpenPlan3D oddities
npx tsx hunt53/mutate.ts 9000         # random edits to Plan JSON
```
