# Write recognition output as Plan JSON

ArchLang does not read images, and it will not: the compiler takes text and has no image decoder.
A recogniser is the program that does the looking: a segmentation model, a vision model, a scan
pipeline of your own. This page is for the author of one. It says what to make the recogniser
write, so that ArchLang can read the result as a plan and lint it.

The target is **Plan JSON**, the JSON form of a plan. It is rows of rooms, walls, openings and
furniture in millimetres, so a program can write it without learning the `.arch` syntax. The keys
are in the schema, [`schemas/plan.schema.json`](https://github.com/ChanMeng666/archlang/blob/main/schemas/plan.schema.json),
which the MCP server also serves as `archlang://schema`.

Two other pages cover the neighbouring cases: [Draw a plan from an image or PDF](from-an-image.md)
is for an AI assistant that reads an image and writes `.arch` itself, and
[Import a plan](import.md) has the worked recipe for a label mask.

## The steps

1. **The recogniser writes one JSON document per plan.** Rooms first, each with an `id`, a corner
   and a size in millimetres. An image has no scale, so the recogniser has to be given one or
   find one; [the image page](from-an-image.md) shows how to anchor it on a known length.
2. **Let the walls follow the rooms.** A `walls_from_rooms` statement derives an exterior ring and a
   partition on each shared edge, so the recogniser does not have to trace wall centrelines. Write
   `walls` rows only for walls it measured.
3. **Place each door and window by a relation**, not a coordinate: `between` two rooms, or on one
   room's `edge`. Such an opening stays in its wall when a room is resized later.
4. **Compile it.** `archlang compile --from-json plan.json -o plan.svg` reads the document. A document
   that is not a plan is refused with the JSON path of each fault (`E_JSON_*`), and nothing is
   written.
5. **Write the source and lint it.** The library's `planJsonToArch` returns the `.arch` text; then
   `archlang lint plan.arch` reports what is unsound in the plan, as for any other plan.

```bash
archlang compile --from-json plan.json -o plan.svg
node to-arch.mjs plan.json > plan.arch
archlang lint plan.arch
archlang describe plan.arch
```

`to-arch.mjs` is six lines (the CLI compiles Plan JSON but does not print it as source):

```js
import { readFileSync } from "node:fs";
import { planJsonToArch } from "@chanmeng666/archlang";

const { source, diagnostics } = planJsonToArch(JSON.parse(readFileSync(process.argv[2], "utf8")));
for (const d of diagnostics) console.error(`${d.severity} ${d.code}: ${d.message}`);
if (source === undefined) process.exit(2);
process.stdout.write(source);
```

An agent can skip the files: the MCP `compile` tool takes the document as `plan_json`.

## A worked example

A recogniser that names each room by its class wrote this. It found two bedrooms and gave both the
class name as their `id`, and it added a `confidence` of its own:

```json
{
  "version": 1,
  "plan": "Recognised flat",
  "units": "mm",
  "walls_from_rooms": { "exterior": 200, "partition": 100 },
  "rooms": [
    { "id": "LivingRoom", "x": 0, "y": 0, "width": 5000, "height": 4000, "label": "Living" },
    { "id": "MasterRoom", "x": 5000, "y": 0, "width": 3500, "height": 4000, "label": "Bedroom 1" },
    { "id": "MasterRoom", "x": 0, "y": 4000, "width": 5000, "height": 3000, "label": "Bedroom 2" }
  ],
  "walls": [],
  "openings": [
    { "kind": "door", "id": "d1", "relation": { "between": ["LivingRoom", "MasterRoom"], "at": "center" }, "width": 900 },
    { "kind": "door", "id": "d0", "relation": { "edge": "LivingRoom.top", "at": "center" }, "width": 1000 }
  ],
  "furniture": [],
  "confidence": 0.92
}
```

`archlang compile --from-json` draws it, and says the two things it settled on the way:

```text
warning[W_JSON_UNKNOWN_KEY]: plan JSON /confidence: unknown key, ignored
warning[W_JSON_RENAMED_ID]: plan JSON: 1 id is declared by more than one row, and a plan declares an id once, so the other row was renamed: /rooms/2/id "MasterRoom" is now "MasterRoom_2". A reference to such an id (a door's `relation`, a fixture's `room`) still means the row that keeps it: the first room that declares it, else the first row.
```

The source `planJsonToArch` returns:

```arch static
plan "Recognised flat" {
  units mm
  walls from rooms exterior 200 partition 100
  room id=LivingRoom at (0,0) size 5000x4000 label "Living"
  room id=MasterRoom at (5000,0) size 3500x4000 label "Bedroom 1"
  room id=MasterRoom_2 at (0,4000) size 5000x3000 label "Bedroom 2"
  door id=d1 between LivingRoom and MasterRoom at center width 900
  door id=d0 on LivingRoom.top at center width 1000
}
```

`archlang lint plan.arch` then reads the plan, not the image:

```text
4 warnings in 3 codes: W_BEDROOM_NO_WINDOW ×2, W_HABITABLE_NO_WINDOW ×1, W_ROOM_DISCONNECTED ×1
```

`W_ROOM_DISCONNECTED` is on "Bedroom 2": the recogniser found no door into it. That is the kind of
finding to send back to the recogniser, or to a person: a door it missed, or a room that is not
one.

## What reading a document settles, and says

The reader treats `null` in an optional field as if the field were absent. It can also keep
reading a plan in four situations where it issues a warning.

| Warning | What was in the document | What ArchLang does |
|---|---|---|
| [`W_JSON_UNKNOWN_KEY`](error-codes.md#w_json_unknown_key) | a key the schema does not have (`confidence`, `doors`) | ignores it, and suggests the key it may have meant |
| [`W_JSON_IGNORED_FIELD`](error-codes.md#w_json_ignored_field) | a known field that has no effect, such as a bed's `width` without `height` | uses the catalogue size for that bed, gives the first path for each reason and counts repeats |
| [`W_JSON_RENAMED_ID`](error-codes.md#w_json_renamed_id) | one `id` on two rows | keeps the first room (or the first row), renames each other row with a numeric suffix (`MasterRoom`, `MasterRoom_2`), and lists the renames |
| [`W_JSON_SWING_CONFLICT`](error-codes.md#w_json_swing_conflict) | a door with both `swing` and `swing_building`, pointing to different sides | reads `swing_building`, and says which side is drawn |

A missing opening `width`, an unknown opening `kind` or a number written as a string for a
room's `width` stops the reader with an error at that JSON path. Other checks depend on the
drawing. For example, the compiler checks a garage door's lift against its head height when
the component containing the door is placed.

A reference to a repeated id still means the row that keeps it: the first room that declares it,
or the first row when no room does. In the example, the door `d1` is between
`LivingRoom` and the first `MasterRoom`. If the recogniser meant the second, give the rows their
own ids in the document. A wall is the one case that is followed: when a wall is renamed because
a room has its id, an opening's `wall` or `on.wall`, a fixture's `against_wall` and a bare wall id in
an `align`, `offset` or `fixed` row of `keeps` that named it are rewritten to the new name, and the warning lists them.

## What the checks do and do not tell you

`lint` and `describe` read the plan the document states. They tell you whether that plan is
internally sound (rooms that can be entered, doors on walls, fixtures that fit) and what it
measures. They do not tell you whether it matches the image: ArchLang never sees the image. A
recogniser that puts a wall 300 mm off produces a sound plan of a different building. Compare
`archlang describe` with what you know of the original (room count, areas, which rooms touch) and
confirm a few lengths on site.

To do that object by object, list what should be there, measure a few points on the original and run the
[comparison example](https://github.com/ChanMeng666/archlang/tree/main/tools/editor-host/interchange#is-this-draft-really-that-sheet).
It finds a window that is 300 mm off or missing, and lists what it could not check. The list and the
measurements have to come from the original, not from the recogniser that wrote the plan.

## Tips for the recogniser's author

- Write millimetres, and snap to a grid (50 or 100 mm) before writing. Rooms that should share an
  edge must share it exactly for `walls_from_rooms` to put a partition there.
- Give every row its own `id`. A class name plus a counter (`bedroom_1`, `bedroom_2`) is enough.
- Put a recogniser's own fields (scores, source pixel boxes) in a separate file. In the document
  they are unknown keys, and each one is a warning.
- Write one of `swing` and `swing_building` on a door, not both.
- A room that is not a rectangle can be a `polygon` room or several rectangles joined by an `open`
  clause of `walls_from_rooms`; [Import a plan](import.md) shows the second.

## Next

- [Import a plan](import.md), for the mask recipe and its measured limits
- [Draw a plan from an image or PDF](from-an-image.md)
- [Error codes](error-codes.md), for every `E_JSON_*` and `W_JSON_*` code
