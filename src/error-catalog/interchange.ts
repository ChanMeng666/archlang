/**
 * Error catalogue: the interchange family. Plan JSON and the source-rewriting tools around it:
 * `impact --set`/`--lock` and `--expected-hash`.
 *
 * Merged into `ERROR_CATALOG` by `mergeFamilies` in `src/error-catalog.ts`; each code is written once, as its key.
 */

import { defineEntries, e, w } from "./entry.js";

export const INTERCHANGE_ENTRIES = defineEntries({
  E_SET_OVERRIDE: e(
    "`archlang impact --set NAME=value` cannot override that name with that value.",
    "`--set NAME=value` replaces the expression of the root plan's one top-level `let NAME = …` with a numeric literal and compares the plan before and after. It is refused, and nothing is compared, when NAME is not exactly one top-level `let` (absent, bound only inside a block, a component or a `level`, a value-function `let f(x) = …`, declared twice, or reassigned with `NAME = …`), or when the value is not one number as the language writes it (`4500`, `4.5m`, `45cm`, `-200`). Raised by `applyLetOverride()`, never by `compile()`.",
    "Name a top-level `let` the message lists, give a plain number, or compare two whole files with `archlang impact plan.arch --against old.arch`.",
    "let W = 4000\nroom id=a at (0,0) size W x 3000   # archlang impact plan.arch --set D=4500: error, D is not a top-level let",
  ),
  E_JSON_SCHEMA: e(
    "Plan JSON does not match the schema.",
    "A value passed to `planFromJson` has the wrong shape or type for its JSON path (e.g. a room missing a numeric `width`, a non-array `rooms`), or it uses a construct the JSON form cannot represent — scripting (`let`/`for`/`if`/`component`) and `import` are intentionally not supported.",
    "Fix the value at the reported JSON path (the message names it, e.g. `/rooms/0/width`); express geometry as concrete numbers, and author scripting/imports in `.arch` source instead.",
    '{ "rooms": [ { "x": 0, "y": 0, "width": "big", "height": 3000 } ] }   # error at /rooms/0/width: expected a number',
    '{ "rooms": [ { "x": 0, "y": 0, "width": 4000, "height": 3000 } ] }',
  ),
  E_JSON_KIND: e(
    "Unknown element kind in plan JSON.",
    "An element in the JSON names a `kind` (or lives in an array) the builder does not recognize — e.g. an opening whose `kind` is not `door`, `window`, or `opening`.",
    "Use one of the supported kinds: opening `kind` must be `door` | `window` | `opening`.",
    '{ "openings": [ { "kind": "portal", "width": 900 } ] }   # error at /openings/0/kind: unknown kind "portal"',
    '{ "openings": [ { "kind": "door", "x": 0, "y": 0, "width": 900 } ] }',
  ),
  W_JSON_UNKNOWN_KEY: w(
    "Plan JSON has a key the format does not have; it was ignored.",
    "A document passed to `planFromJson` (`compile --from-json`, the MCP `compile` tool's `plan_json`) has a key its schema does not list at that place, such as `doors` beside `rooms` or a room's `name`. Nothing reads it, so what it says is not in the drawing. Each key is named once for each kind of row, at the first row that has it; after 20 lines one more counts the rest. An output-only key (`area`, `edges`, …) is known and never named. It is a warning, so that a stored document with a key of its own still opens. Raised by `planFromJson()`, never by `compile()`.",
    "Rename the key to the one the message suggests (doors, windows and cased openings are all rows of `openings`, told apart by `kind`), or delete it. The keys are in `archlang://plan-schema`, also `schemas/plan.schema.json`.",
    '{ "rooms": [ { "x": 0, "y": 0, "width": 4000, "height": 3000, "name": "Kitchen" } ] }   # warning at /rooms/0/name: did you mean `label`?',
    '{ "rooms": [ { "x": 0, "y": 0, "width": 4000, "height": 3000, "label": "Kitchen" } ] }',
  ),
  W_JSON_IGNORED_FIELD: w(
    "A recognized Plan JSON field has no effect on this row.",
    "The field has the right type, but the drawing does not use it. A single furniture dimension cannot set a size. A window or cased opening does not use door fields. A placement or facing target can determine a fixture's turn. The `x` and `y` beside a placement clause report where the clause put the element, and an edit to them alone moves nothing. A zero scale on paper leaves the sheet to fit automatically. Each warning names the first JSON path for that reason and counts further occurrences.",
    "Remove the field at the reported path or follow the message to make it apply. For example, supply both furniture dimensions to override the catalogue size.",
    '{ "furniture": [ { "category": "bed", "x": 0, "y": 0, "width": 1200 } ] }   # warning at /furniture/0/width: missing height',
    '{ "furniture": [ { "category": "bed", "x": 0, "y": 0, "width": 1200, "height": 2000 } ] }',
  ),
  W_JSON_RENAMED_ID: w(
    "Plan JSON declares one id on more than one row; each row but one was renamed.",
    "A plan declares an id once, whatever kind of element holds it, so a document passed to `planFromJson` (`compile --from-json`, the MCP `compile` tool's `plan_json`) whose rows repeat an id would be written as source that does not compile (`E_DUP_ID`). A recogniser that names rooms by their type does this: two bedrooms both come out as `MasterRoom`. The first room that declares the id keeps it, because a room is what a reference names (a door's `relation`, a fixture's `room`); where no room declares it, the first row does, in the order the source is written (walls, rooms, `outdoor`, openings, furniture, columns, fences). Each other row takes the first free name of `<id>_2`, `<id>_3`, …, skipping any the plan itself gives a row that writes no id (`room_2`), and one warning lists every rename with its JSON path. The root and each component body are separate frames. A reference to the id still means the row that keeps it. Where a wall is renamed and no wall keeps the id, a reference that can only name a wall (an opening's `wall` or `on.wall`, a fixture's `against_wall`) is rewritten to the wall's new name, from the root into a component's body too (`x.k`), and the warning lists those paths; a category word such as `exterior` is left as it is. Raised by `planFromJson()`, never by `compile()`.",
    "Give each row its own `id` in the document, and point each reference at the row it means. Or accept the names in the warning.",
    '{ "rooms": [ { "id": "MasterRoom", "x": 0, "y": 0, "width": 4000, "height": 3000 }, { "id": "MasterRoom", "x": 4000, "y": 0, "width": 4000, "height": 3000 } ] }   # warning: /rooms/1/id "MasterRoom" is now "MasterRoom_2"',
    '{ "rooms": [ { "id": "MasterRoom", "x": 0, "y": 0, "width": 4000, "height": 3000 }, { "id": "SecondRoom", "x": 4000, "y": 0, "width": 4000, "height": 3000 } ] }',
  ),
  W_JSON_SWING_CONFLICT: w(
    "Plan JSON door has a `swing` that its `swing_building` contradicts; `swing_building` is drawn.",
    "`planToJson` writes a door's `swing` (`in` or `out`, the side it resolved to) and, where the source said `swing inward|outward`, that word as `swing_building`. On the way back `swing_building` is the one read, because it is what the author wrote, and `swing` beside it is not read at all. So a document whose `swing` was edited while `swing_building` stayed draws the door the old way. The warning names each such door by its JSON path, with both values and the side `swing_building` resolves to on that door's wall. Raised by `planFromJson()`, never by `compile()`.",
    "To set the side by hand, delete `swing_building` and keep `swing`. To keep the building-relative word, delete `swing` or set it to the side the warning names.",
    '{ "walls": [ { "id": "w", "category": "exterior", "thickness": 200, "closed": true, "points": [ { "x": 0, "y": 0 }, { "x": 4000, "y": 0 }, { "x": 4000, "y": 3000 }, { "x": 0, "y": 3000 } ] } ], "rooms": [ { "id": "r", "x": 0, "y": 0, "width": 4000, "height": 3000 } ], "openings": [ { "kind": "door", "x": 2000, "y": 0, "width": 900, "wall": "exterior", "swing": "out", "swing_building": "inward" } ] }   # warning: /openings/0 is `in` on its wall',
    '{ "walls": [ { "id": "w", "category": "exterior", "thickness": 200, "closed": true, "points": [ { "x": 0, "y": 0 }, { "x": 4000, "y": 0 }, { "x": 4000, "y": 3000 }, { "x": 0, "y": 3000 } ] } ], "rooms": [ { "id": "r", "x": 0, "y": 0, "width": 4000, "height": 3000 } ], "openings": [ { "kind": "door", "x": 2000, "y": 0, "width": 900, "wall": "exterior", "swing_building": "inward" } ] }',
  ),
  E_JSON_DERIVED_IN_INSTANCE: e(
    "Plan JSON cannot carry a `place`d component that derives its walls in this plan.",
    "Plan JSON carries `walls from rooms` as the statement, never the walls it derives (ADR 0028 §3). A placed component's statement goes in the payload's `components` record, the body each instance resolved to, with one level of `instances`. Two plans do not fit that record, and `planToJson` (`compile -f json`) refuses them, naming the instance, rather than drop the walls: (a) the plan nests a `place`; (b) the component comes in through an `import`. A plan of either shape whose components derive no walls is exported flattened instead, and `dropped` reports its `place`s.",
    "Keep the plan in `.arch` source; or flatten the nesting, or copy the imported component into the file; or write that component's walls by hand.",
    'component inner() { room id=a at (0,0) size 4000x3000\n  walls from rooms exterior 200 partition 100 }\ncomponent outer() { place inner() as i at (0,0) }\nplace outer() as o at (0,0)   # compile -f json: error, instance "o.i" (nested)',
  ),
  E_JSON_MIRROR: e(
    "Plan JSON door, dimension or flattened instance's piece is `mirror: true`, which `.arch` source cannot state.",
    "`planToJson` reports `mirror: true` on EVERY door and dimension inside a reflecting `place` (`mirror x|y`, or a nested composition that reflects): the flag records the FRAME's reflection. A piece of furniture has a `mirror` clause, so its flag is printed back as that clause, unless its dotted id says the document flattened an instance: source cannot declare that id, and only the `place` states the reflection. A door or a dimension has no clause, so a `place` frame is the only thing that can reflect one, and converting that payload back to source would lose the reflection (a sliding door would take the other track, a zero-offset dimension's number would read on the other side). It is refused instead.",
    "Keep the instance in `.arch` source (the `place … mirror x|y` that produced it), or drop `mirror` from the element if the unreflected drawing is what you want.",
    '{ "openings": [ { "kind": "door", "x": 0, "y": 0, "width": 900, "mirror": true } ] }   # error at /openings/0/mirror',
    '{ "openings": [ { "kind": "door", "x": 0, "y": 0, "width": 900 } ] }',
  ),
  E_LOCKED_ELEMENT_CHANGED: e(
    "An element `archlang impact --lock` names changed between the two versions.",
    "`--lock <id,…>` names elements that must stay as they were. An element is changed when, on the lowest storey, it moved (an opening also when it slid along an unchanged wall), resized, was re-hosted (another wall or different joined spaces), changed its placement rule (at the same spot too: `at center` and `at 2000 from start`, a room `at (4000,0)` and `right-of a`, or a name the rule reads defined another way), was re-thickened, changed its door swing or any other resolved field, vanished or appeared. A relabel is not a change. Each violation carries the element's span on both sides. Raised by `impact()`, never by `compile()`.",
    "Put the locked element back as it was in the older file, or drop it from `--lock` if the change is intended.",
    "window id=w1 on s at 1200 width 1200   # was `at 1100`: archlang impact new.arch --against old.arch --lock w1: error, moved 100 mm",
  ),
  E_LOCK_UNNAMED: e(
    "`archlang impact --lock` names an element whose id was not written, or no element at all.",
    "A lock names an element by the `id=` its author wrote. An assigned id (`room_3`, `window_2`, or the internal name of a wall `walls from rooms` derived) shifts when a statement is inserted ahead of it, so a lock on it could follow another element; it is refused. So is a name no element of either version carries, or one that stands only above the lowest storey, which a lock does not check. Raised by `impact()`, never by `compile()`.",
    "Write `id=<name>` on the element in both versions and lock that name.",
    "window on s at 1200 width 1200   # assigned window_1: archlang impact new.arch --against old.arch --lock window_1: error, write id= first",
  ),
  E_STALE_SOURCE: e(
    "The file is not the revision `--expected-hash` names.",
    "A command that rewrites a `.arch` file (`fix`, `finish`, `repair`, `fmt --write`, `reroll --write`) was given `--expected-hash <sha256>`, and the SHA-256 of the input file's bytes (a BOM and CRLF line ends are part of them) is another value: someone changed the file after you read it. The command checks the hash before it computes anything and refuses then; it reads the file again just before it writes and refuses if the bytes changed while it ran. Nothing is written either way. The second check narrows the race with another writer; it is not a lock. Raised by the CLI (exit 4), never by `compile()`.",
    "Re-read the file, re-apply your edit to what is there now, and pass the new hash: the `source_hash` a `--json` run of the command reports (or the `written_hash` of your own last write).",
    "archlang fix plan.arch --expected-hash 9f86d081884c…   # error: plan.arch changed since that hash was taken, exit 4",
  ),
});
