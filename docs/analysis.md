# Analysis: `describe` & `lint`

ArchLang compiles a plan to a drawing — but it can also **read the plan back as
facts**. Two pure functions turn source into machine-readable, image-free output:

- **`describe(source)`** — a semantic summary: rooms, areas, adjacencies, what every
  door/window/opening connects, the furniture, a modelled **access graph**, and a
  **circulation** model (how far you walk to each room and the pinch on the way).
- **`lint(source)`** — advisory `W_*` warnings about habitability, against a chosen
  profile.

Both are exported from the package (`import { describe, lint } from "@chanmeng666/archlang"`)
and surfaced on the CLI as `archlang describe` / `archlang lint` (add `--json` for the
structured form). They power the **Describe** and **Lint** tabs in the
[playground](https://playground.archlang.uk). Neither renders anything, so a
text-only agent can author a plan and **verify it matches intent without ever
looking at an image**.

> **Philosophy.** This is the line ArchLang draws on purpose: it reports *facts* and
> gives *advice*, but it never silently re-arranges your geometry. The compiler stays
> a faithful, deterministic renderer; the intelligence ships as data you read, not as
> an invisible architect that moves walls behind your back. See
> [ADR 0005 — no invisible architect](adr/0005-no-invisible-architect.md).

## `describe` — the semantic summary

`describe(source)` returns a `SceneSummary`. For
[`examples/studio.arch`](../examples/studio.arch) (abridged to the shapes that
matter — run it yourself for the full object):

```json
{
  "ok": true,
  "plan": "Studio 1BR",
  "units": "mm",
  "scale": "1:50",
  "caption": "\"Studio 1BR\" — a 4-room floor plan, 42 m² total: Living / Kitchen (24 m²), Bath (4.8 m²), …; 3 doors, 3 windows, entrance via d_main.",
  "bbox": { "w": 7000, "h": 6000 },
  "bbox_outer": { "w": 7200, "h": 6200 },
  "rooms": [
    {
      "id": "r_living",
      "label": "Living / Kitchen",
      "uses": ["living", "kitchen"],
      "area_m2": 24,
      "net_area_m2": 22.33,
      "bbox": { "x": 0, "y": 0, "w": 4000, "h": 6000 },
      "adjacent": ["r_bed", "r_hall", "r_bath"]
    },
    {
      "id": "r_bath",
      "label": "Bath",
      "uses": ["bath"],
      "area_m2": 4.8,
      "net_area_m2": 4.13,
      "bbox": { "x": 4000, "y": 4400, "w": 3000, "h": 1600 },
      "adjacent": ["r_living", "r_hall"]
    }
  ],
  "doors": [
    { "id": "d_main", "between": ["exterior", "r_living"], "width": 1000 },
    { "id": "d_bath", "between": ["r_hall", "r_bath"], "width": 800 }
  ],
  "windows": [
    { "id": "window_1", "room": "r_living", "width": 1500, "facing": "W" }
  ],
  "openings": [
    { "id": "o_living", "between": ["r_living", "r_hall"], "width": 900 }
  ],
  "furniture": [
    { "id": "kitchen_sink_1", "category": "kitchen_sink" },
    { "id": "sofa_5", "category": "sofa", "label": "Sofa" }
  ],
  "access": { "…": "see below" },
  "totals": { "rooms": 4, "doors": 3, "windows": 3, "floor_area_m2": 42, "net_floor_area_m2": 38.29 }
}
```

| Field | Meaning |
|-------|---------|
| `caption` | one deterministic sentence summarising the whole plan (room count, total area, the rooms and their areas, door/window counts, entrance) — **always present**, composed only from the fields above so it never diverges from them. On two or more storeys it leads with the building's level count, rooms and `totals.floor_area_all_levels_m2`, then the storey's own figures under its level ([Levels](#levels--one-storeys-facts-at-a-time-v121)) |
| `bbox` | overall extent on wall **centerlines** — the coordinate space the source is written in (room `at`/`size`, wall points), so this is the number to compute *with*. Rounded to 0.01 mm, as are `bbox_outer` and the `w` and `h` of `lot_bbox`; coordinates are not rounded |
| `bbox_outer` | Overall extent of room rectangles and **outer wall faces**. Use this figure to quote the building's size. The outer width of `examples/materials.arch` is 16,215 mm. Where two straight wall ends form a mitre or bevel, the measurement follows the drawn corner, as it does where three meet with two in line and the third square to them. Straight ends that nothing meets stop at their last point. Oblique bends within one wall and curved ends (measured without caps) can differ from the drawn outline. A thickness change along a shared measured face stops at the written joint. At T joints, other junctions of three or more ends, in-line centreline walls and walls too short for a mitre, the square caps match the drawing but can differ from `dims auto`. |
| `rooms[].uses` | the room's [`uses` tags](language-reference.md#room) (or the inferred kind when none were authored) |
| `rooms[].area_m2` | floor area in m², rounded to 2 dp — `w × h` for a rectangle, the exact **shoelace** area of the ring for a [polygon room](language-reference.md#polygonal-rooms-v123). A room is drawn on wall **centrelines**, so this runs to the middle of every wall round it |
| `rooms[].net_area_m2` | **net internal** area in m², rounded to 2 dp: the floor no wall stands on — the room's own shape less every part of it a wall's band covers, each band as the drawing draws it (faces, free ends and straight measured thickness changes flush at the written point, square caps at other junctions, mitred joints and corners of two straight walls, the thicker of two walls in line flush on the point where a third meets them squarely, true arcs; openings not cut). A wall on the edge takes half of itself, a wall standing on the floor takes what it stands on. Always `<= area_m2`, and equal to it when no wall touches the room. Computed exactly in closed form, or **absent** when it cannot be, or when the storey has spent its net-area total (a count per storey, rooms in element order; then `totals.net_floor_area_m2` is absent too). This is the figure to quote as a room's floor area (rule: [ADR 0027](adr/0027-net-internal-area.md)) |
| `rooms[].floor_polygon` | the room's floor as a closed ring: a rectangle's four corners, or the polygon's own vertices. This — not `bbox` — is the room's shape |
| `rooms[].bbox` | the room's **vertex extent**. For a polygon room it is the box the ring fits in, which is bigger than the floor |
| `rooms[].adjacent` | ids of rooms sharing a length of boundary within tolerance (a point alone does not count) |
| `rooms[].adjacent_omitted` | **Present only when the room's adjacency list could not be completed.** `"budget"` means the next measurement would exceed the storey's 5,000,000 steps (about 94 overlapping round rooms reach this limit). `"plan-budget"` means it would exceed the 20,000,000 steps shared across all storeys. In either case, `adjacent: []` leaves adjacency unknown. `describe()` measures storeys lowest first and rooms in element order. The top-level summary reuses the lowest storey's lists. `--level` filters the result without resetting either budget. |
| `doors[].instance` / `windows[].instance` / `openings[].instance` | the name of the [placed instance](#instances--the-composition-as-facts-v122) that created the element, including the full path for a nested placement (such as `east.inner`). Absent on a plan-level element, even if its wall belongs to an instance. |
| `doors[].between` / `openings[].between` | the one or two spaces the connector joins. The [access graph](#the-access-graph) distinguishes the outside from a room whose id is `exterior`. On a wall at least twice as thick as the contact tolerance (400 mm by default), the centre and jamb probes read the floor 1 mm past each face. On thinner walls they stand one wall thickness from the centreline. On a thick wall, if the centre misses the floor on one side but the clear span covers just one room there, that room counts if the opening centre touches its edge within the original tolerance. See [how ties are resolved](#the-access-graph) |
| `doors[].straddles` / `openings[].straddles` | every room the opening covers on one side of its wall when that is more than one: a wall runs into the opening (measured just inside each jamb). Listed even when those rooms are the `between` pair. **Present only then** |
| `doors[].leaf` / `doors[].clear_opening` | the door's own width and what it leaves to walk through, mm. On a `double` door `leaf` is one leaf and `clear_opening` the width with both open. **Present only on a door that writes [`leaf` or `clear opening`](language-reference.md#door).** `width` stays the hole in the wall |
| `doors[].lift` | `{ kind, rises_mm, overhead_depth_mm, clear_depth_mm, headroom_mm, headroom_to }`: where the open panel of a `garage` door goes. **Present only on a door that writes [`lift`](language-reference.md#door-kinds-v125).** `rises_mm` is how far the panel goes up the wall above the head (absent on `lift vertical` with no `head` written) and `overhead_depth_mm` how far it reaches into the room there: the panel alone, with no allowance for track or springs. `clear_depth_mm` runs from the inner face of the door's wall to the nearest wall face opposite, the least over the door's width: any wall counts, whatever its height and whatever opening is cut in it, a `status demolish` wall and a wall that only touches the line of a jamb do not. It is `0` where a wall meets the door's own wall between the jambs, and absent where no wall stands opposite. Nothing compares the two depths for you. `clear_depth_omitted: "budget"` stands in its place when the plan's `lift` doors times their storey's wall edges come to more than 1,000,000. [`headroom_mm`](#the-headroom-over-a-sectional-door) runs from the head to the lowest point above the panel and `headroom_to` says what that point is on |
| `doors[].on` | `{ stair, landing }`: the landing of a turning stair the door stands on (`on <stair>.landing [<n>]`), counted from 1 as a person climbs. **Present only on such a door.** Where the plan writes a height, the door also has `sill` (its threshold above this storey's floor) and `level`, which is the landing's `level_mm` in `--facts stairs` value for value, and `head` is measured from the same floor. `between` names the room the stair climbs from (where its first flight stands), not the one drawn under the landing |
| `doors[].centreline_at` / `openings[].centreline_at` | where an opening placed `between` two rooms landed: `{x, y}`, the centre of its span on its host wall's centreline, in plan mm. Its `from start` counts from the shared run, so the source alone does not show this. **Present only on a `between` door or cased opening** |
| `windows[].room` | the room beside the window on its own wall. The window's centre must reach the room's edge, or its face on a thick wall, and the room's floor must be the first one beyond the wall somewhere along the glass, so a window past a partition belongs to its own side. If several rooms qualify, an indoor room comes before one open to the sky, then those within 1 mm of the longest stretch of glass, then one whose edge is at the wall's centreline, then the first id. The order you write the rooms in never matters. On an `arc` wall, if neither test finds a room, the window uses the face probes above. If both probes on a thick wall miss, the window looks again one wall thickness from the centreline. For a bay outside a room drawn to the arc's chord, the probe continues one wall thickness past the chord along the inward normal, unless a wall blocks the way. `null` when no room is found. If the reading stops at a step limit, every window of the storey has `room: null` and `room_omitted` gives the reason (`budget` for the storey, `plan-budget` across storeys); `--room` then keeps them all. `facing` is then read from the wall alone |
| `windows[].kind` | the window's kind word (`fixed`, `casement`, `tilt`, `tilt_turn`, `sliding`), only when the source wrote one. The hinge side is not here, as a door's is not. |
| `windows[].facing` | the **true compass** direction the window's wall faces (`N`/`S`/`E`/`W`), away from the room it serves. The wall sets the direction, even beside a corner. It is read against the plan's [`north`](language-reference.md#plan-level-settings) setting. Under the default `north up` the top of the drawing is north, so a top-edge window faces `N`; under `north right` compass north points at the page's right edge, so a right-edge window faces `N` and a top-edge one faces `W`. A `north <deg>` bearing snaps to the nearest cardinal (an exact 45° tie rounds clockwise) |
| `windows[].facingPage` | the same direction **before** `north` is applied — `N` = toward the top of the drawing. **Present only when the declared `north` actually turns the answer**, so a plan on the default `north up` is unchanged |
| `windows[].sill_default` | `true` when the window's statement writes no `sill`, so its `sill` is the 900 mm default and not the plan's own number. **Present only then, and only where `sill` is** (the plan writes a height somewhere); a written `sill 900` does not have it, nor a `sill` whose number comes from a `let` or a component's parameter |
| `windows[].reveal` | `{ from?, mm, frame_mm, far_mm, frame_default? }`: where the window's frame stands in its wall, in mm. `mm` runs from the face `from` names (`outside`, `inside` or a room's id) to the near side of the frame, `frame_mm` is the frame's depth and `far_mm` what is left behind it; the three add up to the wall's thickness. **Present only on a window that writes [`reveal` or `frame`](language-reference.md#where-the-frame-stands-in-the-wall).** With `frame` alone there is no `from`. `frame_default: true` says that no `frame` is written and 60 mm is assumed |
| `furniture[].seating` / `furniture[].cabinet` | an island's `seating`, only when written: a list of one seated side, `{ from, to, overhang, stools, facing, clear?, clear_omitted? }`. `stools` are the middles of the stools in order from `from` to `to`, each on 400 by 400 mm of floor; `facing` is the unit vector a sitter looks along. `clear` is `{ declared, measured }` for a `clear behind`, where `measured` is the least free depth behind any stool, at most `declared`; `clear_omitted` gives the reason when the step budget ended first. `cabinet` is the outline of the cabinets under the worktop, in the same coordinates. The stools are in no furniture count and no legend |
| `furniture[].height_mm` / `furniture[].sections` | a tall cabinet's `sections`, only when written: the cabinet's height and what it holds from the floor up, each `{ kind, base_mm, height_mm }`. Both are in mm over the local finished floor. The sections are in no furniture count, no legend and no fixture schedule |
| `furniture[].clear` | the `clear` depths the piece declares: `{ front?, sides?, left?, right? }`, each `{ declared, measured }` in mm, where `measured` is the depth found free of furniture, walls, door swings and columns, at most `declared` (for `sides`, the narrower side; `left` and `right` are the piece's own). **Present only on a piece that declares one.** For each zone, `allowed` lists up to 50 ids of pieces that `allow` let stand nearer than `measured`, once each in source order. The list can be shorter if it reaches its work limit, which is independent of the depth measurement. `allowed_omitted` counts any remaining qualifying ids. `corners: { left?, right? }` is present with `clear corners`, each `{ side, front, short }`: the two depths of the rectangle where the front meets that side, and the shortest straight move in mm that clears it (0 when it is clear), with `allowed` and `allowed_omitted` as above when `clear corners allow <kind>` lets pieces stand there. A corner the step budget did not reach is absent, and `corners_omitted` gives the `reason`. `columns_omitted` is present only when the columns were not read: `"budget"` means that would exceed the storey's 5,000,000 steps, `"plan-budget"` the 16,041,000 shared across all storeys, lowest first. `measured` is then the depth to everything else, and a column may stand nearer. If the furniture, wall or swing checks stop, the affected zone has `front_omitted`, `sides_omitted`, `left_omitted` or `right_omitted` in place of its depth. Each keeps `{ declared, reason }` with the same two budget reasons. A partial search gives no measured depth |
| `voids` | the holes in this storey's floor plate — one `{ id, at, size, room }` per [`void`](language-reference.md#void--a-hole-in-the-floor-v129). **Present only when the storey declares one.** `room` names the room sharing the most floor area with the hole. Ties go to the room whose id sorts first. The tie margin is the area of a strip 0.000001 mm wide along the longer side of the hole's bounding box. Only rooms whose total overlap exceeds this margin count. If none do, `room` is `null`. If measurement stops, `room` is `null` and `room_omitted` gives the reason (`budget` for this storey or `plan-budget` across storeys). A polygon hole adds its ring as `polygon` and its area in m² as `area_m2`. Its `at` and `size` describe the bounding box. Room areas include the floor occupied by holes. A void with a `rail` clause reports `rail`: the railed sides of a rectangle, or a ring's railed edge numbers (`[]` for `rail none`) |
| `outdoor` | the [ground surfaces](language-reference.md#outdoor--ground-outside-the-building-v131) outside the building — one `{ id, kind, label?, area_m2, bbox, rail?, steps? }` per `outdoor`. **Present only when the storey declares one.** `area_m2` is the exact **shoelace** area for the `polygon` spelling, never the `bbox`. `rail` is present on a `balcony` and absent on every other kind — an empty array there means "no railing", which is a different fact from the key being missing. `steps` is present only when the surface writes the clause: `{ dir, side, risers, treads, going, bbox }`, with the steps' own footprint, which is outside the surface's `bbox` and not in its area; then, where their height is known, `drop`, `drop_from`, `riser`, `foot_level` and `foot_above_ground` (else `drop_omitted`), as [Entrance steps](language-reference.md#entrance-steps) says. Ground surfaces stay outside floor area. The optional [outdoor schedule](#the-outdoor-schedule--named-ground-as-data) lists the named ones. |
| `fences` | the [fence runs](language-reference.md#fence--a-boundary-line-on-the-ground-v131) — one `{ id, style, length_mm, closed }` each. **Present only when the storey declares one.** A fence is not a wall: it is absent from `walls`, from `access` and from `input_graph`, and it hosts no opening |
| `totals` | Room, door and window counts and floor area. `floor_area_m2` measures the union of the room outlines on this storey. `net_floor_area_m2` measures that floor after the standing wall bands are removed. Each connected group of rooms flagged by the overlap check contributes one union rounded to 2 dp. A group that exceeds the outline allowance contributes its original rounded row sums and retains its overlap warning. Net work has a separate allowance. Disjoint rooms, including rooms sharing an edge, retain the sum of their rounded rows (five disjoint rooms of exactly 40.000 m² can therefore display 40.01 m²). A missing net measurement omits the net total. The caption and Plan JSON use the outline total. The drawn room schedule reports both. See [ADR 0027](adr/0027-net-internal-area.md) for curved boundaries and the measurement limits. |
| `totals.gross_internal_area_m2` | **gross internal area** of THIS storey in m², 2 dp: the floor inside the inner faces of the storey's `exterior` walls (authored, or the ring `walls from rooms` derives), joined as the drawing joins them with openings left uncut. It counts the partitions and any floor no room covers, and excludes the shell and a courtyard ring's court; a court bounded only by partitions is counted as floor. Separate buildings on one storey sum. Exact from each loop's closed-form area, never a bbox. Like every total here the top-level figure is the LOWEST storey's, and each `levels[i].totals` carries its own storey's. **Absent** when the storey has none, and then `totals.gross_internal_area_omitted` names why: `no-closed-exterior-ring`, `exterior-ring-subdivided` (an exterior wall divides the shell), `nested-exterior-rings`, `too-much-work` or `inconsistent`. Every resolving summary carries exactly one of the two |
| `totals.gross_internal_area_leaves_out` | what that figure leaves out, present only when it does: the ids of the rooms with floor outside every exterior ring, measured from the room's shape, on a storey where a ring closes and an open shell stands beside it or off it (the shell `W_EXTERIOR_RING_OPEN` reads, slits included). A closed porch built off an open shell gives the porch's figure, and this names the rooms behind the gap. A ring over part of a room puts that part in the figure and lists the room, since the rest is left out; the list says what is short, not how much. A closed core standing inside a room encloses the core, so the room is listed. A room with no `uses` whose label or id ends in a word for a place outdoors is not listed. Absent on every other storey, and past that reading's counted cap. `totals.gross_internal_area_all_levels_leaves_out` is the same for the building's figure, as `[{ level?, rooms }]`, top level only |
| `totals.gross_internal_area_all_levels_m2` | the BUILDING's gross internal area: the sum of every storey's figure (equal to it on a single-storey plan); top-level `totals` only, never in `levels[i]` or a summary narrowed with `--level`. This, not the centreline `floor_area_m2`, is the "about N m²" a brief means, and the figure an intent's `grossInternalAreaM2` binds to on a plan with `level` blocks. **Absent** when any storey's figure is, and then `totals.gross_internal_area_all_levels_omitted` is `{ level?, reason }` for the first such storey (`level` only on a plan with `level` blocks) |
| `totals.floor_area_all_levels_m2` | the BUILDING's floor area: every storey's `floor_area_m2` summed and rounded (the sum of the printed storey figures, like every display total), the "m² total" a multi-storey caption states. **Present only on a plan of two or more storeys**, top-level `totals` only, never in `levels[i]` or a summary narrowed with `--level`; a single-storey plan's building is its `floor_area_m2`. It comes after the building's gross internal area keys (`gross_internal_area_all_levels_*`), so every existing key keeps its place |
| `totals.outdoor_area_m2` | Sum of **all** outdoor surface areas on the storey, including unnamed surfaces. Present only when the storey has at least one surface. Each surface counts in full, so overlapping areas count more than once. |
| `schedule_outdoor_totals` | With `schedule outdoor`, the [outdoor schedule](#the-outdoor-schedule--named-ground-as-data) reports the subtotals and total of **listed** surfaces on this storey. |
| `accTitle` / `accDescr` | the plan's declared [accessible metadata](language-reference.md#accessible-metadata-acctitle-accdescr) — **present only when the source declares them** |
| `axes` | the plan's declared [positioning axes](language-reference.md#positioning-axes-定位轴线) — **present only when the source declares an `axes` block** |
| `site` | the direction **names** the plan's [`site` block](language-reference.md#site-and-orientation) licenses — `street`, `back`, `equator_side`, `sunrise_side`, `sunset_side` and the `hemisphere` they were read in, every one of them a compass letter on the same `north` as `windows[].facing`. **Present only when the source declares `site` with a `street`**; a `site` without one names no direction here. The three `_side` names are a *drafting heuristic for an aspect, not a measured daylight outcome* — there is no sun model, latitude or date in ArchLang; see the note in the [language reference](language-reference.md#site-and-orientation) |
| `site.lot_area_m2` / `site.lot_bbox` | the LOT, when the block declares a [`boundary`](language-reference.md#the-lot-line--boundary-v131) — **absent otherwise, and absent from every `site` written before v1.31**. The area is the exact **shoelace** of the ring; `lot_bbox` is reported beside it for framing, and nothing is derived from it (a splayed lot's box is not its lot) |
| `lot` | the same two keys, `lot_area_m2` and `lot_bbox`, for a `site` that writes a `boundary` and no `street`, which has no `site` key to carry them. **Present only then**; with a `street` they stay on `site` |
| `scale` | the **effective** drawing scale. Annotation only on its own; with a `sheet` it is operative, and it is the scale auto-fit chose when the plan declared none |
| `sheet` | the sheet the drawing is issued on — **present only when the plan declares [`paper`](language-reference.md#paper-and-scale-the-sheet)**. See [The sheet](#the-sheet) |

A text-only agent reads this and confirms "4 rooms, 42 m², a bath adjacent to the
hall (not the bedroom), a 1000 mm front door" — no rendering required.

On a large plan the whole summary can be more than you want to read. Two flags bound
it at the source: `--select rooms,totals` emits only those top-level keys (the
`ok`/`plan`/`units`/`diagnostics` envelope is always kept), and `--room r_bath,r_hall`
keeps only those rooms and the doors, windows, openings and furniture that touch them
(plan-level facts — `bbox`, `bbox_outer`, `totals`, `caption` — stay whole-plan).

```
archlang describe plan.arch --select rooms,totals --json
archlang describe plan.arch --room r_bath,r_hall --json
```

For `describe --room`, `--zone`, `--select`, `--facts`, `lint --code` and `validate --code`,
at least one name must remain after splitting on commas and trimming spaces. For example,
`--room ","` and `--select " "` are usage errors (exit 3). Omit a filter to leave the
result unfiltered. In MCP, `describe` reports the number of fixture schedule rows the
room filter removed in `scope.omitted.schedule_fixtures` when it returns that list.

Use `--accessible` only for SVG output. The accessible SVG uses the area-qualified caption for its `<desc>`, with each id said in words
(`entrance via the door to Hall`; an unnamed room is `Room 1`), because that sentence is read aloud. An authored
`accDescr` overrides it on the sheet. The library reports the derived caption and
exposes authored text separately in `accTitle` and `accDescr`.

Set `DescribeOptions.captionAreaBasis` to `true` to name the basis after each area. The default
is `false`. CLI `describe --json`, MCP `describe` and the regular `compile --json` summary use
this option. Each room names its net area whenever it is available. An outline figure names wall
centrelines when the whole perimeter is verified against walls, or the room outline otherwise.
Totals continue to report outline area on the same basis. With `compile --accessible --json`
the summary uses the description printed on the corresponding SVG page, including an authored override.

### Polygon rooms: what is exact, and what is measured (v1.23)

A [polygon room](language-reference.md#polygonal-rooms-v123) is not approximated by its
bounding box anywhere in this layer. Three of its facts are **exact** — closed-form
arithmetic on the ring, identical on every run and with or without the optional geometry
backend:

- **Area** — the shoelace formula. `describe().rooms[].area_m2`, the drawn area label, the
  `schedule rooms` row and Plan JSON's `area` all read that one number.
- **Adjacency** — two rooms are adjacent when their **boundaries share a run of positive
  length**: an edge of one and an edge of the other are parallel, no further apart than
  200 mm (the default) whatever the walls' thickness, and overlap along that direction. This is the same
  question the rectangle rule asks — a shared corner still does not count — asked of edges
  at any angle, so a trapezoid's sloping party wall joins the room behind it.
- **Containment** — a door, window or cased opening is attributed to a polygon room by its
  distance to *that room's own edges*, so an entrance on an angled facade connects the room
  it actually opens into. A fixture is "in" the room when its centre is inside the ring.

The circulation facts are **measured on a grid**, exactly as they are for rectangles, and
are therefore resolution-bounded rather than exact: each room is rasterised over its
bounding box and every cell whose **centre** falls outside the ring is dropped before the
flood-fill, so an L's notch is never counted as floor and the reachable-area number lands
within a cell of the true area (see [Grid resolution](#grid-resolution--why-cellsizemm-is-worth-reading)).
A doorway on a side square to the page is stepped in from across that side, as in a rectangle,
so a rectangle written as a `polygon`, or an L with the same door, reads the same. On a slanted or
curved side the walk starts at the floor nearest the doorway. Either way it stops at the first floor
a piece closes and never starts behind it.

Two rules keep the rectangle they are written about, and say so rather than guess:
`W_FIXTURE_BACK_TO_ROOM` does not fire inside a polygon room (no north/south/east/west
side to be the fixture's back), and `archlang repair` declines to push a piece into one,
reporting it in `unresolved`. `W_ROOM_OVERLAP`, by contrast, **was** generalised: it runs
an exact ring-vs-ring intersection test, so a room tucked into an L's notch — overlapping
boxes, disjoint floors — does not warn, while two floors that really do intersect still do.

### Curves: what is exact, and what is chordal (v1.24)

A curve has two truthful descriptions — the circle it is, and a polygon close enough to it
— and this layer deliberately uses each where it belongs. The rule is short:

| Fact | How it is computed |
| --- | --- |
| A circular room's `area_m2` (label, `describe()`, `schedule rooms`, Plan JSON) | **Exact** — πR², closed form |
| A `room polygon` ring with an `arc` edge: its `area_m2`, extent, `floor_arcs` and drawn floor | **Exact** — the vertices' shoelace plus each arc's segment `(R²/2)(θ − sin θ)`; the floor a `path` of true arcs |
| Such a ring's net area, its label pin, and whether walls back its curve (`W_ROOM_NOT_ENCLOSED`) | **Exact** — the winding of its true edges; an arc edge measured by angle against the concentric arc walls |
| A curve two such rooms share (`W_BOUNDARY_NO_WALL`) | **Not judged** — as a `room circle`'s curve is not: only the rings' straight edges share a run |
| Any room's `net_area_m2` crossed by a curved wall band | **Exact** — closed-form arc pieces (ends, centre, swept angle) on the boundary of the covered region; π(R − t/2)² for a circle walled all round by one concentric thickness. Angles are read through `atan2` ([ADR 0027](adr/0027-net-internal-area.md)) |
| `floor_circle`, `dim diameter`, `dim radius`, the `dims auto` R/φ call-outs | **Exact** — the authored centre and radius |
| The drawing extent, a wall's outer-face box, a spatial-index cell | **Exact** — the arc's closed-form extremes, so a bulge is never clipped |
| Which wall hosts an opening, and how far along it sits | **Exact** — distance to the arc, and run length `R·θ` |
| The occupancy grid, the circulation flood-fill, path widths | **Chordal** — a 48-sided inscribed ring (7.5° per chord; an arc edge of a room ring at the same absolute angles, k · 7.5° about its centre, between its exact ends, so rooms sharing a curve share its vertices) |
| Room-vs-room overlap, outdoor surface vs room (`W_OUTDOOR_OVERLAPS_ROOM`), and a fixture's wall collision | **Chordal** — the same ring, through the polygon tests |
| The drawn poché fill of a curved wall | **Chordal** — the visible faces stay true arcs |

The chordal ring is inscribed, so it is **conservatively small**: a grid answer never
claims floor the circle does not have. At 7.5° a chord's sagitta is about `R/467` — 19 mm on
a 9 m radius — which is well inside the tolerances the circulation rules already work at.
Where the difference would be visible in a *number a reader trusts*, the exact form is used
instead; that is why the area is never taken from the ring (a 48-gon is 0.29% short, enough
to move a `toFixed(1)` label). A room ring's arc is held to a chord at most 100 mm off its
curve, the slack a room's containment allows (R ≤ 46,705 mm for an arc of 7.5° or more; past
it, `E_ROOM_ARC_SAG`), so its chordal answers stay inside the tolerances that read them. Two
rooms either side of one curve cut it at the same canonical vertices; where one ring also has a
vertex the other lacks (a curve split at an arbitrary point), they can overlap by up to that
sagitta along it, and the room-overlap check holds such a pair to it.

**Where curves meet.** Two rooms are `adjacent` when they share a length of boundary
within the adjacency tolerance. Overlapping floor areas alone do not qualify.
A `circle` and a ring drawn with two semicircles follow the same rule. Two arcs
must overlap in angle beyond the uncertainty in their endpoints. The distance
between their centres plus the difference in their radii must fit within the
tolerance. This allows for a centre that shifts when an author rounds a vertex.
Touching at a point does not count by itself. One circle just inside another is
adjacent where they fit that sum, whether or not they also touch. At the
default 200 mm tolerance, circles of radius 2000 and 1950 are adjacent up to
150 mm between centres, including the 50 mm at which they touch. If they touch
where the sum equals the tolerance exactly, they are not adjacent.

A polygon can trace the curve with two or more consecutive edges. The edges must
turn about one circle, span about 7.5° each at most, and keep every point within
tolerance of the curve. That circle follows the rule for arcs, so the polygon can
stand on the curve, inside it or outside it.

A ring that traces the curve all the way round can have its corners rounded to
whole millimetres. So can a shorter run that ends at each side with a longer edge
or a corner sharper than 30°. A short run that leads smoothly into more short
edges may need corners written more exactly. A run that bends by less than about
1.4 mm counts only where its corners lie on the curve itself. A straight tangent
with corners in whole millimetres, even one split into several edges, does not
follow the rim. Coarser rounding can bend a split tangent enough to count.

A door at a tangent point can still connect the rooms. It appears in
`describe().doors[].between` and carries reachability, as it does for the
aquarium's rotunda (ADR 0005). When an intent check could not measure point
contact, its prompt leaves the door position for the author to check.

## The sheet

A plan that declares [`paper`](language-reference.md#paper-and-scale-the-sheet) is issued
on a real sheet at a real scale, and `describe()` reports which:

```json
"scale": "1:200",
"sheet": {
  "paper": "A1",
  "orientation": "landscape",
  "scale_denominator": 200,
  "scale_auto": false,
  "fits": true
}
```

| Field | Meaning |
|-------|---------|
| `paper` / `orientation` | the declared sheet (`A4`…`A0`, `landscape` or `portrait`) |
| `scale_denominator` | the **operative** denominator — the `200` of `1:200`. Every annotation size is a fixed sheet-millimetre value times this |
| `scale_auto` | `true` when the plan declared no `scale` and the sheet auto-fitted one (the finest of 1:50 / 1:100 / 1:200 / 1:500 that fits) |
| `fits` | Does the building (without its `status demolish` walls) fit the sheet at this scale? Sheet fit keeps square caps on straight segments, so it can give a different result from comparing `bbox_outer` with the available space. The margins grow to clear the `dims auto` chains and axis bubbles. The bottom margin also holds the chrome band **and the row of schedules, `legend` and `notes` below it**. That row must fit across the paper beside the left margin. `false` triggers [`W_SCALE_OVERFLOW`](error-codes.md#w_scale_overflow). The page grows past the sheet to avoid clipping the drawing. |
| `drawing_fits` | the same question about **everything the plan draws** — the building plus whatever is drawn beyond its outer faces, which `bbox_outer` does not contain: ground, a fence, a lot line, eaves, a `status demolish` wall, a fixture outside the shell, hand-written dimensions, and the axis bubbles those can push out. **Present only when it is `false`**, so an existing summary is unchanged; absent means the whole drawing fits. `false` with `fits: true` is the [`W_DRAWING_OVERFLOW`](error-codes.md#w_drawing_overflow) condition. It is `false` whenever `fits` is, so a margin-table row too wide for the paper makes both `false` |

`fits` is a question about the **sheet**, not only about the building: a plan whose walls
fit comfortably can still answer `false` because the schedule and legend it asked for take
the band below the drawing. Adding `schedule rooms` to a tight sheet can therefore flip
`fits` and raise `W_SCALE_OVERFLOW` with no change to the plan's geometry at all — which is
the honest answer, and was not reported before v1.27.0 (the tables were laid out but never
measured, so a page could be emitted taller than its own `paper` with `fits: true` on it).

What `fits` measures is still only the **building**, and that is deliberate — it is what
auto-fit picks a denominator against, so widening it would re-scale every site plan. A plan
draws more than its building, though, and none of that could ever make `fits` say no: a
4 × 3 m cottage with a 40 m yard answered `true` and was issued on a page 57% taller than
its A4. `drawing_fits` is that residual: the same rule on the extent of everything drawn,
hand-written `dim` lines and numbers included, except that the `dims auto` band is reserved
only where the drawing does not already hold it (the chains stand off the building, so on
ground drawn past a facade the band lies inside the drawing).
Neither is a claim that the page **grew**: both are decided without laying the page out,
against the margins the layout will keep, so where that model is exact a `false` comes with a
page grown by the overrun, and where it is not (the `dims auto` band reserved along a curved
facade, or on a top or right one with no opening, that no chain runs along; the deepest
storey's margin tables reserved on every storey) the overrun it reports is larger than the
growth, or is reported on a page that came out paper-sized. It can also miss growth: a
positioning axis set out beyond the drawing can still grow the page with no warning, as it
could before.
The page that was actually emitted is `scene.sheet.page`.

The whole `sheet` key is **absent** for a plan with no `paper`, so an existing summary is
unchanged. `scale` and `sheet` always agree: the operative scale is resolved once, before
anything is drawn.

## The access graph

**Room names in `validate --graph`.** An exact room id takes precedence over a label. Labels
match regardless of case. An empty label names no room. If a label matches several rooms,
even on one storey, the check fails (exit 2). The CLI and MCP `validate` list the ids to use in
`graph.ambiguous_rooms[].write`, ordered by storey and then by source. The report lists each
ambiguous label once, using the first spelling in the graph. For example, if rooms `a` and `b`
are both labelled `Den`, write `a` or `b` in the graph. Only an id that repeats across
[storeys](#vertical-circulation--the-building-graph-v121) needs a level prefix.

A requested connection has to join two different rooms. If room `a` has the unique
label `Den`, both `{"a":["a"]}` and `{"a":["Den"]}` fail validation (exit 2).
The CLI and MCP list the resolved room id once in `graph.self_connections`.
Remove the connection, or replace one end with the id of the intended neighbour.

`describe().access` models the building as a **graph of connectors** (doors and
openings) and walks it from the exterior. For the studio:

```json
"access": {
  "entrances": ["d_main"],
  "hasEntrance": true,
  "edges": [
    {
      "doorId": "d_main", "kind": "door", "between": ["exterior", "r_living"],
      "nominalWidth": 1000, "estimatedClearWidth": 940,
      "hostCategory": "exterior", "hostWallId": "exterior_1",
      "exterior": true, "ambiguous": false
    },
    {
      "doorId": "o_living", "kind": "opening", "between": ["r_living", "r_hall"],
      "nominalWidth": 900, "estimatedClearWidth": 900,
      "exterior": false, "ambiguous": false
    }
  ],
  "rooms": [
    { "id": "r_living", "depthFromEntrance": 1, "reachable": true, "bottleneckClearWidth": 940 },
    { "id": "r_hall",   "depthFromEntrance": 2, "reachable": true, "bottleneckClearWidth": 900 },
    { "id": "r_bath",   "depthFromEntrance": 3, "reachable": true, "bottleneckClearWidth": 740 }
  ]
}
```

| Field | Meaning |
|-------|---------|
| `entrances` / `hasEntrance` | the door(s) that connect the exterior to a room, and whether any exist at all |
| `edges[].doorId` | the door's or opening's id; on the run a `status demolish` wall leaves open between two rooms, the **wall's** id with `kind: "opening"` (one edge per pair of rooms along it, or per stretch where a wall that stays divides it, as wide as the clear run between the faces of the walls that stay). Demolished walls end to end on one line, or either side of an old doorway, are one passage, named by the wall written first. A wall with the same room on both its faces joins nothing. Rooms are read where they are drawn against the old line: one whose edge is farther from that wall's centreline than the wall is thick, or than 200 mm, is not joined through it; and where the rooms are left as they were and a new wall is written beside the old line, clear of its thickness, the passage is still read on the old line, so move the rooms' edges to the new wall. A walk is held to the passage's width unless a gap with no wall drawn beside it is wider; `circulation.ways_around_omitted` says where that was not looked for |
| `closed_ground_omitted` | **Present only when checking access to a drawn street or path would exceed 1,000,000 steps on this storey.** The value is `"budget"`. The graph treats walkable ground as open even where a barrier might cut it off. Doors onto water still lead nowhere. The human-readable output of `archlang describe` and the playground Facts tab flag the fallback. `lint` records one [coverage skip](#coverage-what-lint-did-not-check) |
| `walled_courts_omitted` | **Present only when a courtyard access check hits a work limit.** That check runs on a storey with no drawn street or path, and on one with a street where a gate opens onto water. The value is `"budget"`. A door to a courtyard may still count as an entrance. The limit can come from the walls or floors of another storey used in the check. |
| `open_runs_omitted` | **Present only when the storey's demolished walls were too many to read**, so which rooms they leave joined is not known: `"budget"` for the storey's own step budget, `"plan-budget"` for its share of the total across storeys (16,041,000 steps, in equal parts). `rooms` is then empty, `circulation` is `null`, `--overlay circulation` draws one line that says so in place of the walks, and the storey's `syntax` is `{ "omitted": "budget" }`; `edges` holds the doors and openings only. `lint` files a [coverage skip](#coverage-what-lint-did-not-check) and reports no room as cut off, a brief's `reachable` and an unmet `adjacency` there are `E_INTENT_UNMEASURED`, and `validate --graph` lists the pair under `unread_connections`, not as missing |
| `edges[].leaves` | both ids of a **pair of leaves** written as two `door`s: two hinged doors on one straight run of wall (points of the wall where it does not turn may lie on it), each hinged on its outer jamb and closing onto the same point, joining the same two spaces and opening onto the same balcony or none. They are one doorway, so one edge and at most one entrance, read as a `door double` of the same span is, except that the walk always looks across both leaves; at a `door double` it looks past the middle only where furniture leaves less than one leaf's width of it, so a piece put before the middle can shorten a walk by up to about the width of a leaf. Either way furniture before one leaf leaves the other to walk through; `doorId` is the leaf written first. Leaves a millimetre apart, or hinged on the shared jamb, are two doors. `doors[]` still lists both |
| `edges[].nominalWidth` | the connector's drawn width; of a pair of leaves, both widths together |
| `edges[].estimatedClearWidth` | the connector's width before accounting for columns or furniture. A door loses about 60 mm to its leaf and stop, measured on one leaf of a `double` door, the moving panel of a `sliding` or `glazed_sliding` door (the middle two of four, half the width, on a `glazed_sliding` door with `slide both`) or the wider leaf of a pair. An `opening` keeps its full width |
| `edges[].clearOpening` | present on a door that writes [`clear opening`](language-reference.md#door): what it leaves to walk through, as written (half of it on a `double` door, since the written figure is with both leaves open and a person passes one), and no more than the flight's width on a landing. The checks and every width along a route read it in place of `estimatedClearWidth`, which stays the estimate (a written `leaf` less the 60 mm) |
| `edges[].exterior` | whether this connector reaches the outside. When true, the first end of the edge is the outside. See below for how to read `"exterior"` in the door and opening lists. |
| `edges[].straddles` | as `doors[].straddles` |
| `edges[].onto` | `"water"` when the connector opens onto an `outdoor water` surface and onto no walkable one drawn over it (a `deck` or `paving` bridge keeps it a way out): nobody walks in or out there, so its outside end is `""`, `exterior` is `false`, and it is no entrance and joins nothing. Which ground can be walked on is a property of the kind (every kind but `water`), and the topmost surface at the door decides: the last one drawn there, so a pond drawn inside a lawn is water at its door and a deck drawn over the pond is walked on. `doors[].between` still names `exterior` (the side with no room). Plan JSON's output-only `edges` leave the door out, as they do every connector that joins nothing, and `input_graph` and Plan JSON's own reachability check count it as no way in. **Present only then** |
| `edges[].closedGround` | the closed ground the connector opens onto, when walls, fences or water shut that ground off from the street or path the storey draws, or, on a storey that draws none, when its own walls close the ground in on every side (a courtyard) ([which ground is closed off](language-reference.md#it-is-not-a-room-and-it-obstructs-nothing)). It is no way in: its outside end is `""`, `exterior` is `false`, and it is not in `entrances`. The value is the id of the ground's first `outdoor` surface (the door itself may stand at another surface of it). Where that one surface gives its name to several closed grounds, a lawn a dividing fence cuts in two, each has its own number after the id: `lawn#1`, `lawn#2`, in the order the doors and openings that open onto them are written. A courtyard is named as `--facts egress` names it: by the `outdoor` surface at the first connector into it, else `@` and that connector's id. Connectors with the same value join over that ground, so a room reached only across a closed garden is reached; connectors with different values do not. `doors[].between` still names `exterior`, and Plan JSON's output-only `edges` leave the door out. The ground outside a courtyard's gate is read at the middle of the gate alone: water in front of one side of it closes nothing. Not worked out, so absent, on a storey whose ground or walls take more work than their counted caps. **Present only then** |
| `edges[].on` | as `doors[].on`: the stair landing the door stands on, so part of that stair lies between the door and the room. `estimatedClearWidth` is then no more than the flight's width |
| `edges[].ambiguous` | The wall probes could not tell which two spaces the connector joins. This can happen where three or more rooms meet. On a wall at least twice as thick as the contact tolerance (400 mm or more by default), it can also happen when the opening spans two rooms on one face and its centre falls in the gap between them. The graph lists the edge but leaves it out of every route, even when one end is known. When the probes decide, lint, circulation and `suggest` all read the same pair in `between`. |
| `rooms[].depthFromEntrance` | how many connectors you pass through from the nearest way a person arrives by (`1` = opens straight off it); `null` if you can't get there. A door onto an `outdoor balcony` is no such way for a room a door from the ground reaches; on a storey a stair or lift reaches and no door from the ground does, the rooms it lands in are `1` ([shafts](#vertical-circulation--the-building-graph-v121)) |
| `rooms[].reachable` | can a person get to this room at all, from outside or, on such a storey, from where a shaft lands? |
| `rooms[].bottleneckClearWidth` | the smallest estimated connector width along the widest path in the access graph. A balcony door counts only where it is the room's one way in. For obstructions along the walk, see `circulation.rooms[].bottleneckClearWidthMm` |
| `mainEntrance` | which entrance is the **front door**: `{ door, basis, candidates }`. **Present only on a storey with more than one entrance.** The candidates are the exterior doors with a leaf that are not a `garage` door, do not open onto an `outdoor balcony`, and do not open into a private room (a bedroom, bath or WC with no living, dining, kitchen, entry, hall or circulation use beside it, so a studio's door stays one); width never decides. In order, each step must single out exactly one door: the one door into an entry, hall or circulation room, of any leaf, but only when every other candidate opens into a service room (utility, storage, garage) (`basis: "entry-room"`); else, with `site`, the one **hinged** door not into a service room whose wall faces `site.street` (`"street"`; a wall at 45° faces no single side, and a street side with only service doors is refused); else the only candidate (`"sole"`). Otherwise the choice is refused, `door: null`: `"tie"` (the candidates are listed) or `"no-candidate"`. A storey a stair or lift arrives on from a storey below that has a candidate of its own names none (`"upper-storey"`) |
| `rooms[].depthFromMainEntrance` | connectors passed from the main entrance (its room is `1`) **without going outside**; `null` for a room reached only through another door from outside. Present only when `mainEntrance.door` names a door. `depthFromEntrance` is unchanged beside it |

**Rooms drawn to a wall face.** Inch measurements round independently. For example,
`21in` rounds to 533 mm and `10.5in` to 267 mm. Where half the wall thickness
exceeds the contact tolerance and ends in half a millimetre, a room edge up to
that next whole millimetre counts as touching. This applies across the wall.
It does not extend the ends of the opening or close a 1 mm gap.

When a room edge meets a wall's face in the lengths as written, the analysis
counts it as touching, however those lengths rounded. For example, a `16in` wall
at `x = 8ft` ends at `8ft8in`. Rounded, that room edge is 2642 − 2438 = 204 mm
from the centreline and half the wall is 203 mm, but the window counts towards
the room. An edge written at `8ft8.0625in` is a sixteenth of an inch away and
does not touch. Sums, `let`s, component parameters, loops and imports are
followed. The drawing, `bbox` and areas keep the rounded millimetres.

Only rounding is corrected. Where a condition gives one answer for the rounded
lengths and another for the written ones, the room and wall are read as drawn.
An edge drawn further from the face than half the wall's thickness is also read
as drawn. If the written lengths give a storey another number of rooms or of wall
segments, that whole storey is read as drawn. The comparison is bounded work: a
plan is read as drawn when its step budget, which the further readings share, runs out.

`compile()` reads the same contact where it has to know which room a wall meets: `flush`, a
fixture's derived rotation, the side a door opens to, and the rooms named in the
opening schedule. An edge with an `arc` is read on a wall that curves with it about
the same centre. On an edge shared with another room, only the part beside the wall
is read on its face, and where two walls overlap, on the face further from the edge; the two rooms still share the line as drawn. A piece placed `flush`
in such a polygon room can stand on the wall's face, a millimetre outside the floor as drawn.

This needs feet and inches in the source. A plan written in millimetres, or
converted to them by `fmt` or Plan JSON, is read as drawn, so the same 1 mm is a
gap. These also use the rounded lengths: the sizes in the opening schedule, where a door's
swing is drawn, the face a window's sill is drawn on, the 3D model and the
`--overlay circulation` drawing. The overlay can therefore leave out part of a walk
that `describe().circulation` reports for the same plan. The language server's diagnostics are
those of `compile` and `lint`, so they go by the lengths as written.

**After demolition.** Even for a thick `status demolish` wall, the access graph
samples one former wall thickness from its centreline on both sides. Two different
rooms must each occupy a side alone and meet the ordinary edge tolerance at
the centreline (200 mm by default). A door through a standing wall instead
uses the face test above.

**What if the centre falls exactly on a shared room boundary?** With at most two rooms
touching the opening centre within the original tolerance, the room covering more of the
clear span on that face wins. For equal lengths the room declared first wins. For example,
if two rooms split one face equally and a third meets only the opposite face beyond the
tolerance, reversing the first two declarations changes which room connects to the third.
If all three touch the centre within tolerance, a shared centre probe leaves the edge ambiguous.

**Is `"exterior"` a room or the outside?** For a row in `doors[]` or `openings[]`, find the
edge on the same storey in `access.edges[]` whose `doorId` matches the row's `id`. For two doors
drawn as a pair of leaves, match either id in `leaves`. Only the first leaf supplies `doorId`.

- In the row's `between`, only index 0 can mean the outside. It does when the edge has
  `exterior: true`, or when `onto` or `closedGround` is present. A door or opening onto water
  or closed ground still lists `"exterior"` there even though the edge has `exterior: false`
  and uses `""` for that end.
- Every other `"exterior"` is a room id. For example, `["exterior", "b"]` connects two rooms
  when the edge has `exterior: false` and neither `onto` nor `closedGround`. On a front door
  into the room named `exterior`, `["exterior", "exterior"]` means outside first, room second.

When a main entrance is named, lint's `W_PATH_TOO_NARROW`, `W_ROOM_VIA_PRIVATE` and `W_WET_ROOM_DOOR`
judge a route from it: another door from outside counts as a way in only into a room the main entrance
cannot reach from inside, or when it is a `garage` door. So a patio or balcony door no longer
hides a route blocked from the front door. A room with a door of its own from outside is judged by
that door, and when the walk from the main entrance cannot reach it at all `W_PATH_TOO_NARROW` says
so with its own message ("From the main entrance the walk to … is blocked; the room is reached only
through its own door from outside"). When the fact refuses, they measure from every
exterior door, and the coverage report says so (`no-main-entrance`). Which rooms are reachable at all does not
change.
`circulation` below, and `W_CIRCUITOUS_PATH`'s ratio, still measure each room from its nearest
entrance.

This is what makes a sealed-off room or a wheelchair-impassable corridor visible as
*data* — the playground's Facts tab (its Describe section) draws it as a reachability diagram.

## Circulation — how a person walks the plan

Where the access graph counts *connectors*, `describe().circulation` measures the
actual **walk**. It floods a nav grid whose free cells are eroded by a body radius,
so a route only passes where a person really fits — through doors and cased openings,
never through a pinch between furniture or columns. It is `null` when the plan has no modelled exterior
entrance. For the studio:

```json
"circulation": {
  "entranceId": "d_main",
  "cellSizeMm": 100,
  "bodyRadiusMm": 300,
  "rooms": [
    { "roomId": "r_living", "walkDistanceMm": 3700, "bottleneckClearWidthMm": 940, "detourRatio": 1.25 },
    { "roomId": "r_bath",   "walkDistanceMm": 4200, "bottleneckClearWidthMm": 740, "detourRatio": 2.02 }
  ],
  "routes": [
    { "fromRoomId": "r_bed", "toRoomId": "r_bath", "walkDistanceMm": 4600, "bottleneckClearWidthMm": 740, "detourRatio": 1.3 }
  ]
}
```

(Two of the four rooms, from `archlang describe examples/studio.arch --json`.)

| Field | Meaning |
|-------|---------|
| `entranceId` | the first entrance in source order. With one entrance every walk starts there; with several, each room names its own |
| `cellSizeMm` / `bodyRadiusMm` | the nav-grid quantum (distances are rounded to it, so they're coarse) and the radius obstacles were inflated by |
| `rooms[].walkDistanceMm` | walking distance to the room from its **nearest** entrance, over the eroded grid |
| `rooms[].bottleneckClearWidthMm` | the narrowest unavoidable clear width on the widest walk in from **any** entrance. Furniture or a column can narrow the walk. In a passage (a room used as `hall`, `circulation` or `entry`) its walls and columns do too: the width there is that of the widest circle that can move from one doorway of the passage to the next, measured between the drawn faces, straight or curved, where they stand at most 3 m apart. A niche or a narrow end nobody has to cross does not count. Furniture narrower than the walls leave is still read on the grid, and the walls of any other room are not read: a 600 mm way between a cabinet and a corridor wall, or between two walls of a living room, is not reported. Where every way through is narrower than about 450 mm and a column stands beside the wall, the number may name a narrower way next to the widest one and so be too low; the warning is still right. And on a storey whose walls take in more than about 2,500 m² the grid's cells are over 100 mm, and two lines close together may be read as one, so the number may be too low there, and the warning itself may then be wrong. At a pedestrian door or cased opening in a straight, axis-aligned wall, the walk takes the smaller of the connector clearance and the longest continuous span left between the jambs by columns inside the reveal or within 1 mm of either wall face. At a door or opening from outside in any straight wall, furniture, stairs, lifts and escalators count too, as far as 600 mm inside it. The part of a stair that leaves headroom to walk beneath does not count. Headroom is read from the height the stair really climbs. The width is the shortest distance between the pieces and the jambs, where a piece is its `polygon` outline, or else the rectangle its `size` covers, even when it is drawn round. Where there are several gaps, each walk takes the width of every gap it goes through, so a wide gap into a dead end does not hide a narrow one, also where the floor between the door and the pieces joins the two. At most eight gaps of one door are told apart. The fixed panel of a `slide` door is not taken off the doorway. A `rug`, `carpet`, `mat` or `doormat` is stepped on and does not count. An open leaf is not a piece: its loss is in the connector clearance, and the smaller of the two holds. A `garage` door, where the car stands, is left out. Reaching one part of the room is enough, so a pinch farther across it may first show up in the [next room](#where-does-the-walk-to-the-bedroom-first-fail). Where furniture leaves a pair's wider leaf less open than its narrower one clears, the walk uses the narrower leaf on plans up to 5,625 m². Past that the grid is too coarse to tell and uses the wider leaf. `access.edges[].estimatedClearWidth` keeps the wider leaf's estimate in both cases |
| `rooms[].detourRatio` | the walk over the straight line, both from the inner wall face of the room's own entrance (the walk-nearest one, not the straightest) — how far the route wanders from a beeline (`≥ ~1`) |
| `rooms[].entranceId` | the entrance this room's walk starts at: its nearest, ties to the one written first. **Present only when the walk has more than one entrance** |
| `routes[]` | key functional routes (kitchen → nearest living/dining, bedroom → nearest bath), same three metrics |
| `blocked[].widestWayInMm` | The grid tries smaller bodies and caps each route at the widths of its entrances and openings. It reports whole millimetres. `0` means even a point cannot get through. `1` marks a route where only a point gets through. On the default grid, the smallest body tested is 100 mm wide. Its failure does not tell you how far apart the obstacles are. Where the door from outside is what stops the walk, the width left there is measured between the jambs and the pieces instead. |
| `blocked[].runs` | The ids of the stairs, lifts and escalators that close the door from outside. Present only when they, and not the furniture, seal the room |
| `columns_omitted` | present only when the storey's columns were too many to read, so a walk may cross one: `budget` for the storey's own step budget, `plan-budget` for the total across storeys |
| `sides_omitted` | present only when the walls and columns beside the plan's halls, circulation spaces and entries were too many to read, `"plan-budget"`: no line between two of them is read on the storey, so a walk may be narrower than its `bottleneckClearWidthMm` (or a blocked room's `widestWayInMm`). The count is 3,000,000 reads, shared by all the storeys of one `describe()` or one `lint()` and spent lowest storey first, so a storey can be read in full and the one above it not. Both read every storey once before anything else, so they leave out the same ones. What `lint` reads again to check a wider door comes out of the rest: where that is too little, the warning stands, its hint names no door, and `lint` files `hint-budget`. For a storey left out, `lint` files `plan-budget` |
| `ways_around_omitted` | present only on a storey with `status demolish` walls, `"budget"`, where no way around the passages they leave was looked for: the passages' boxes hold more than 8,000,000 cells of the walking grid (many, or long slanted ones), or the key routes past them would take more than 16,000,000 cells to search together (64 routes on a grid of 250,000 cells), and then none of the routes is searched. A `bottleneckClearWidthMm` there can be the width of the doors and passages on the way although a gap with no wall drawn in it is wider. `lint` files `way-around-budget` |

The entrances here are the ways a person **arrives** by. A door onto an `outdoor balcony` is
not one for a room a door from the ground reaches without going outside: nobody arrives in the
living room from its balcony, so its walk, and the hall's widest way in, start at the front door.
A balcony door into a room nothing else reaches stays that room's way in. (Which rooms are
reachable does not change; `access.entrances` still lists the balcony door.)

The entrance search starts at the centre of the doorway and works outwards.
It keeps the nearest start on each separate patch of floor, including ties.
At a `sliding` or `glazed_sliding` entrance it checks the whole doorway and caps the width at
one leaf's clearance. A `glazed_sliding` entrance with `slide both` opens in the middle alone, so only the
middle half of its doorway counts, for the start and for what furniture leaves of it. The search uses bounded work, and so does measuring what furniture leaves of the
doors from outside, in one count for all storeys. An incomplete search gives `null` for circulation.

A door on a stair landing starts its walk at the **foot of the stair**, in front of the first flight,
not at the door: nobody walks under the landing, and the steps are not counted. Where something
covers that spot, no walk starts from the door.

A plan with several front doors — a terrace of houses on one sheet, a building with a
street door and a garden door — is walked from all of them at once: every room is measured
from whichever entrance is nearest, so no room is reported the long way round, or left out,
because a different door happens to come first in the source.

The three per-room numbers answer two different questions, on purpose. `walkDistanceMm`,
`detourRatio` and `entranceId` all come from the room's **nearest entrance by walk** — the
route a person would take. `bottleneckClearWidthMm` is the widest way in from **any**
entrance — what you can get a sofa or a wheelchair through, whichever door that means. So a
room can report a wide bottleneck through one door and a walk from another, and its detour is
measured from its nearest door even when another door is in a straighter line (the museum's
`g3` reads 2.33, from a door that is nearest by walk but roundabout).

**The detour is per walk-nearest entrance, not the least over every entrance** — so one record
describes one route. `detourRatio` divides the walk `walkDistanceMm` reports by the straight
line from that SAME entrance. The walk starts at a cell's centre, a little inside the door, so the
way from the wall's inner face to that cell is added to both: dividing the two reported lengths can
give a slightly larger number. The alternative, each entrance's walk over its own straight line
with the smallest ratio kept, would call `g3` direct again but would no longer describe the
walk that is reported beside it, and a room could then read "direct" while its walk is the
long way round. `W_CIRCUITOUS_PATH` therefore names the entrance it measures from, by the rooms it joins
("The walk from the entrance (the exterior door into "Hall") to "Bath" is 2.33× the straight-line
distance from that entrance"; its id is in the hint), so a warning on a room with a straighter door
elsewhere says which door the ratio is about.

### Ties — the same numbers however the plan is drawn

A grid distance is quantised, and a quantised model meets exact TIES: a doorway centred on a
cell boundary, a room centre equidistant from four cells, a bed whose clearance leaves a ring
of equally near free cells. The grid breaks every such tie by a rule a turn or a flip of the
plan preserves, never by page order:

- an entrance on a lattice line seeds the walk on **both** sides of it, and the straight line a
  detour divides by runs to the nearer side;
- a doorway between two rooms is carved on a **symmetric** set of rows: both sides of every
  lattice line, each seed to its nearest seed opposite, by both L-shaped runs;
- among equally near cells a room is measured to the one the walk reaches **first**, then the
  nearest (straight line) to its own entrance, then by its offsets from the room's centre; its
  seed point sits on the same 1/1024 mm lattice as every input coordinate.

The cells themselves stand in the **middle** of the rooms' extent. Where a side is not a whole
number of cells, half of what is left over lies along each edge, where the outer walls are. So
`place … rotate r mirror m` of a plan reports the same circulation — every walk, bottleneck,
detour, entrance, key route and sealed room — as the unplaced plan. Between sizes the grid still
rounds: a passage beside a wall can read up to a few cells wider than it is, or narrower, the same in
every frame. A width a `W_PATH_TOO_NARROW` warning quotes can so be less than the gap drawn: 300 mm
beside a sofa can read 200.

A straight wall blocks every cell any of its body is inside; a cell its face only touches stays open. A
curved wall blocks every cell whose centre its band covers. A wall thinner than a cell still blocks: the
grid also blocks every cell its **centreline** passes through, so an 80 mm partition on a 100 mm grid
cannot be walked through.

A room the grid cannot reach at all is simply **absent** from `rooms[]`. Four things
obstruct it: furniture (halo on every side), a
[`column`](language-reference.md#column) (halo on every side of the part that stands clear of the
walls; the walls square to the page are cut out of it), a
[vertical run](#vertical-circulation--the-building-graph-v121) (halo lifted outside its entry
edges) and a [`void`](language-reference.md#void--a-hole-in-the-floor-v129) (halo lifted on
**all four** — you cannot walk across a hole, but you can stand at the railing). Walls block
and doors carve, as always.

Two advisory lint rules read this model, and the same model backs the opt-in
`archlang compile --overlay circulation` render overlay (see
[ADR 0008 — circulation as facts](adr/0008-circulation-as-facts.md)).

### Grid resolution — why `cellSizeMm` is worth reading

**Areas are exact; anything measured on a grid is an approximation, and `cellSizeMm`
tells you how coarse.** Room areas, adjacency and the access graph come from exact
rectangle arithmetic. Circulation distances and clear widths are read off a raster, so
they are quantised to the cell — treat them as "about", never as a dimension to build to.
The grid is centred on the rooms and samples everything relative to it (snapped
to 1/1024 mm), so moving a whole plan changes no circulation number — exactly, except in the
vanishing case of a relative coordinate within about one float ulp of a half-quantum.

The cell is derived from the area of the box round the storey's rooms: a **target cell size
bounded by a total cell budget**, `cell = max(100 mm, ceil(sqrt(boxArea / 250 000)))`. So
resolution is what stays fixed, and cost is what is capped:

- Every storey whose box is at most **2500 m²**, such as 50 × 50 m, grids at exactly
  **100 mm**. An L-shaped or scattered storey counts the empty part of its box too.
- Past that the cell grows as `sqrt(boxArea)`: `examples/museum.arch` (100 × 60 m) sits at
  **155 mm**, and four times the area only doubles the cell.
- The grid never exceeds ~250 000 cells whatever the shape, so the budget alone bounds
  the work; there is no per-axis clamp (one would re-introduce the scale-relative
  quantisation this replaces on a long, thin building).

The per-room occupancy grid behind `W_ROOM_NO_CLEAR_PATH` follows the same rule on a
proportionate budget: `max(100 mm, ceil(sqrt(roomBoxArea / 25 000)))`, so every room whose own
box is at most 250 m² is measured at 100 mm. It starts at the first floor straight in from the doorway,
across the doorway's whole width. Where pieces stand on all of that floor, the room cannot be entered.

This matters because the numbers a large plan most needs are the ones a cell-count-based
grid destroyed: at 100 × 60 m the cell used to reach 775 mm, so a 900 mm door was a
single cell, the 300 mm body radius was a third of one, and a compliant 1.8 m corridor
and an illegal 1.0 m one reported the same clear width. See
[ADR 0008](adr/0008-circulation-as-facts.md#addendum-2026-07-resolution-scales-with-area-not-a-fixed-cell-count).

### Where does the walk to the bedroom first fail?

Pick a route **in travel order** and a minimum clear width. Here we ask for **900 mm**
from outside through `front` into `entry`, through `pass` into `hall`, then through
`direct` into bedroom `bed`. From the repository root, run this command with each
filename below.

```bash
npm run -s cli -- describe docs/lessons/entry-route/blocked.arch --json \
  --facts clearances,egress --select rooms,windows,access,circulation,clearances,egress
```

1. **Check each crossing.** Match ids on the same storey. `rooms[].adjacent` reports
   shared boundaries. Find `front` in `access.entrances`, then match each
   `access.edges[]` row by `doorId` and the two ends of `between` in either order.
   Subtract 900 from `estimatedClearWidth` for the width margin in mm. If there is
   no crossing, name the boundary and leave the margin unknown.
2. **Check the approach.** Match the id in `clearances.doorways[]`. If
   `approach.blocked_by` names an obstacle, subtract `approach.need_mm` from
   `approach.blocked_by.clear_mm` for the **depth** margin. A measured cased
   opening **wider than 1200 mm** always has `approach.blocked_by: null`.
   Read `stretch.clear_mm` for the longest continuous gap, with `stretch.pieces`
   and any `stretch.columns` for the obstacles. Compare the gap separately with
   your target and `stretch.need_mm` (1200 mm). At exactly 1200 mm the ordinary
   depth check still applies. Look for `stretch` itself because `width_mm` rounds
   to whole millimetres. A null `approach` means the check was unmeasured.
3. **Check the floor between crossings.** `access.rooms[].reachable` follows
   connectors. Read `circulation.rooms[]` by `roomId` for the walk. Its
   `bottleneckClearWidthMm` is the best width reaching **any part** of the room
   from any entrance. A good reading on entering a hall can hide a pinch
   halfway across it. Here the walk through `front` reaches `entry` at 940 mm
   (+40). Where `pass` clears 1000 mm (+100), the walk into `hall` still gives
   940 mm. For a missing walk, check `blocked` and `unmeasured`.

   Where there is only one way in, compare the first room below target with
   every crossing so far. If its reading is lower than all their clear widths
   and the approaches are clear, the floor narrows somewhere after you reach
   the last room that met the target. It can narrow **inside that room**.
   These facts cannot pinpoint the spot or name the obstacle. Check the plan
   before blaming the next door.
4. **Call a failure first only after verifying every earlier leg.** Try
   `alternate.arch` with just `--json --select access`. You can report that
   `direct` is 60 mm short. The walk up to it is unknown, so the first failure is
   unknown too. Keep that distinction when a required measurement is missing,
   a crossing is ambiguous or several ways in could explain a room's result.
   For example, `access.open_runs_omitted` leaves passages through demolished walls
   unknown even when no edge is listed.

| File | Reading with all the facts above |
|---|---|
| [`no-door.arch`](lessons/entry-route/no-door.arch) | `hall` and `bed` share a boundary. Wall `divider` has no crossing. The walk stops at that wall and `bed` is unmeasured (`no_door_route`). |
| [`narrow.arch`](lessons/entry-route/narrow.arch) | The first shortfall is opening `pass` at 800 mm (−100). A walk reaches `bed`, still at 800 mm. |
| [`blocked.arch`](lessons/entry-route/blocked.arch) | `direct` clears 900 mm. Just inside it, bed `cot` leaves 100 mm of the 300 mm approach depth (−200). The door graph gives three hops out, yet `circulation.blocked` gives `bed` a `widestWayInMm` of 0 on this grid. |
| [`pinch.arch`](lessons/entry-route/pinch.arch) | All approaches are clear. The narrowest crossing is 900 mm, yet the walk drops from 940 mm in `hall` to 700 mm in `bed` (−200). The source shows a 700 mm gap between wardrobes `wardA` and `wardB` in `hall`. |
| [`alternate.arch`](lessons/entry-route/alternate.arch) | Door `direct` is 900 mm nominal and 840 mm clear (−60). The only other crossing, `bypass`, clears 1100 mm. The widest walk to `bed` gives 940 mm (+40) via that opening. |
| [`camera-only.arch`](lessons/entry-route/camera-only.arch) | In the playground’s 3D preview, **Walk** mode lets you jump the camera to Bedroom via **Go to a room**. The walk stops between `entry` and `hall` because `pass` is a window. From `hall` you can still walk to `bed`. |
| [`clear.arch`](lessons/entry-route/clear.arch) | The only route reaches `bed` through the 960 mm door `direct`, with 900 mm clear. The walk meets the target exactly (0 mm spare). |

To read each door by itself, clone the repository (the script is not in the npm package) and run
[`tools/door-widths`](https://github.com/ChanMeng666/archlang/tree/main/tools/door-widths) on any of
these plans. Each doorway gets its drawn width, its leaves and the one deduction behind
`estimatedClearWidth`, apart from the narrowest figure on the route (a doorway, or a stair flight on
a plan with levels). That estimate is not a
measurement. A 1049 mm door reads 989 mm whatever its stop and handle leave open. The script takes
a section of the real door, with its opening angle and the two surfaces measured, and lists
the width at the stop and at the handle as unknown without one.

Use [egress](#egress--the-doors-between-each-room-and-the-outside) to cross-check the
drawn connections. In `alternate.arch`, follow `bed`'s `shortest_route` into `steps`
and look up its `via` in `nodes`. It goes out through `direct`. The first compulsory
node (`next_must_pass`) is `hall`. Both ways share `front`, so `second_route` is
false even with the detour. The target is yours and the walk is a grid estimate.

## Positioning axes — the datum grid, as facts

When the plan declares [positioning axes](language-reference.md#positioning-axes-定位轴线),
`describe().axes` reports them with the labels the drawing prints. The key is **absent
entirely** on a plan that declares none, so an existing summary is unchanged.

```json
"axes": {
  "x": [
    { "pos": 0,    "label": "1" },
    { "pos": 4000, "label": "2" },
    { "pos": 8000, "label": "3" }
  ],
  "y": [
    { "pos": 3000, "label": "A" },
    { "pos": 0,    "label": "B" }
  ]
}
```

Both lists are in **label order**, not coordinate order: `x` runs left to right
(ascending `pos`), and `y` runs **bottom to top** — since `+y` points down, `y[0]` is
the axis with the *largest* `pos`, which is why `A` reads `3000` above. Labels are
derived from sorted position (never authored), so they are exactly what the bubbles
show and what a reviewer will cite ("the wall on axis ②").

This is the read an agent wants before nudging a coordinate: the axes are the
coordinates that are *meant* to be structural. With `dims auto rooms|all`, the axes
within the building span supply the ticks of the middle dimension chain.
[Axes beyond that span](language-reference.md#positioning-axes-定位轴线) still appear
in the summary and on the drawing.

## The room schedule — the drawn table, as data

When the plan sets [`schedule rooms`](language-reference.md#sheet-tables--room-schedule--legend),
`describe().schedule` preserves the row order and numbers on the sheet. It gives
each room's full name even if the sheet shortens it. The key is
**absent entirely** when the plan does not opt in, so an existing summary is unchanged.

```json
"schedule": [
  { "no": "01", "id": "living", "name": "Living", "area_m2": 12, "net_area_m2": 10.78 },
  { "no": "02", "id": "bath",   "name": "bath",   "area_m2": 9,  "net_area_m2": 7.98 }
]
```

- `no` is the drawn number: 1-based **source order**, zero-padded to one uniform width
  across the table (`01`…`09`, `001`…`100`) — cite it the way a reviewer will ("room 02").
- `name` is the room's `label`, falling back to its `id` when unlabelled (`bath` above).
- `area_m2` and `net_area_m2` match the room's `rooms[].area_m2` and
  `rooms[].net_area_m2`. The drawn `TOTAL` row uses `totals.floor_area_m2` and
  `totals.net_floor_area_m2`. Shortening a name on the sheet leaves these figures unchanged.

The `legend` setting has **no counterpart here**, deliberately: it is pure rendering, and
every fact it shows (the wall materials, the fixture categories placed) is already in
`furniture` and the source.

When the plan also declares [`zone` blocks](language-reference.md#zones--wings-and-departments-v122)
the rows **group by zone**: they are ordered wing by wing, each row carries the dotted path
of its innermost zone, and `no` becomes the row's position in the **table** (which is what
the drawn number labels) rather than in the source. The drawn table gains a heading row and
a `SUBTOTAL` row per group. Grouping is on the *innermost* zone, so every room appears
exactly once. Each group measures the union of its own rooms. The `TOTAL` counts floor shared across groups once.

```json
"schedule": [
  { "no": "01", "id": "lobby", "name": "Lobby",     "area_m2": 32, "zone": "west" },
  { "no": "02", "id": "gal_a", "name": "Gallery A", "area_m2": 16, "zone": "west.galleries" }
]
```

## The fixture schedule

With [`schedule fixtures`](language-reference.md#sheet-tables--room-schedule--legend),
`schedule_fixtures` lists the groups drawn on each storey. Each row holds `family`, `count`,
the declared `room` ID if present, and the full `label` if non-empty. The family groups
aliases together. The table omits floor lamps and keeps custom furniture categories.
For example, a `wc` and a `toilet` in room `bath`, both labelled `Guest`, yield one row.

```json
{ "room": "bath", "family": "wc", "label": "Guest", "count": 2 }
```

## The outdoor schedule — named ground, as data

When the plan sets [`schedule outdoor`](language-reference.md#sheet-tables--room-schedule--legend),
`describe().schedule_outdoor` gives one row per `outdoor` with a written `id` or `label`.
`describe().schedule_outdoor_totals` gives the same storey's printed subtotals and total.
Both keys are absent without `schedule outdoor`. To read just the figures, use
`archlang describe plan.arch --json --select schedule_outdoor_totals`.

```json
{
  "schedule_outdoor": [
    { "id": "paving_1", "name": "S12", "kind": "paving", "area_m2": 12.5, "zone": "unit8" },
    { "id": "s13", "name": "s13", "kind": "paving", "area_m2": 12.5, "zone": "unit8" },
    { "id": "driveway_3", "name": "Aisle", "kind": "driveway", "area_m2": 30 }
  ],
  "schedule_outdoor_totals": {
    "groups": [
      { "path": "unit8", "name": "Unit 8", "count": 2, "subtotal_m2": 25 },
      { "name": "(no zone)", "count": 1, "subtotal_m2": 30 }
    ],
    "total_m2": 55
  }
}
```

The two bays and the aisle add up to **55 m²**. Add a 10 m² lawn without an id or label
and the sheet still says **55 m²**, while `totals.outdoor_area_m2` rises to **65 m²**.
Both figures sum the rounded surface areas to two decimals and count overlapping surfaces
in full. Neither contributes to `totals.floor_area_m2`.

- Rows follow sheet order. Each `id` and `area_m2` matches the corresponding surface in
  `outdoor[]`. The name is the full label before clipping or the id if the label is absent
  or empty. A written `label ""` still lists the surface, even with an automatic id.
- A row's optional `zone` is its innermost dotted path, including any placed instance.
  `groups` has one entry per printed `SUBTOTAL`, in declaration order. `path` identifies the
  innermost written zone. A placed instance alone creates no heading. The trailing
  `(no zone)` group has no `path`. Each `count` takes that many consecutive rows from
  `schedule_outdoor`, starting after the previous group.
- A flat table has `groups: []`. An empty table also has `total_m2: 0`.
  The [JSON Schema](https://github.com/ChanMeng666/archlang/blob/main/schemas/schedule-outdoor-totals.schema.json)
  describes the value of `schedule_outdoor_totals` on each storey.

## Zones — the declared grouping

`describe().zones` reports the plan's [`zone` blocks](language-reference.md#zones--wings-and-departments-v122)
— wings, departments, phases — and the rooms each groups. The key is **absent entirely**
when the plan declares no zone, so an existing summary is unchanged.

```json
"zones": [
  { "id": "west",      "label": "West wing",      "path": "west",
    "rooms": ["lobby", "gal_a", "gal_b"], "room_count": 3, "floor_area_m2": 64 },
  { "id": "galleries", "label": "West galleries", "path": "west.galleries",
    "rooms": ["gal_a", "gal_b"],          "room_count": 2, "floor_area_m2": 32 },
  { "id": "east",      "label": "East wing",      "path": "east",
    "rooms": ["office", "store"],         "room_count": 2, "floor_area_m2": 32 }
]
```

- **`path` is the identity**, not `id`: nested zones are dotted (`west.galleries`), and it
  is what `describe --zone` selects on. Zones are listed in declaration order.
- **Membership is declared, never inferred** — a room is here because it was *written*
  inside that block ([ADR 0005](adr/0005-no-invisible-architect.md)).
- **Nesting rolls up.** `west` lists the galleries' rooms too, so a wing reports its whole
  area however its interior is subdivided. The cost of that is deliberate **overlap**:
  `west` and `west.galleries` both count `gal_a`, so **summing `floor_area_m2` across
  `zones` double-counts** and is not the plan total. `totals.floor_area_m2` stays the one
  whole-plan figure. (The drawn schedule takes the other view — it partitions on the
  innermost zone. Floor shared across groups counts once in the schedule total.)
- **`level`** is present on a multi-storey plan: a zone belongs to the storey it was written
  on, so the same zone id on two floors is two entries. Top-level `zones` is the lowest
  storey's, like every other top-level fact; `levels[i].zones` is that storey's.

Read one wing with `archlang describe museum.arch --zone west --json`: the rooms narrow to that
zone's members (nested zones included) and so do the doors/windows/openings/furniture
touching them, marked `filtered: true` + `selected_zones`. Whole-plan facts (`bbox`,
`totals`, `caption`) stay whole-plan, and — as with every other narrowing flag — `ok`,
`diagnostics` and the exit code come from the **unfiltered** plan, so reading one wing can
never make a broken building look sound. It composes with `--level` and `--room`.

### Placed instances are zones

A [`place`d component instance](language-reference.md#placing-instances--place-v122) is
implicitly a zone named after the instance, so a building composed of wings reports its
grouping with **no `zone` declaration at all**:

```json
"instances": [
  { "name": "west", "component": "wing", "at": { "x": 0, "y": 0 }, "rotate": 0 },
  { "name": "east", "component": "wing", "at": { "x": 42000, "y": 0 }, "rotate": 0, "mirror": "x" }
],
"zones": [
  { "id": "west", "path": "west", "rooms": ["west.g1", "west.g2", "west.g3", "west.corridor"],
    "room_count": 4, "floor_area_m2": 216 },
  { "id": "east", "path": "east", "rooms": ["east.g1", "east.g2", "east.g3", "east.corridor"],
    "room_count": 4, "floor_area_m2": 216 }
]
```

An implicit zone carries no `label` — the instance name *is* the heading, so the drawn
schedule groups read `west` / `east` rather than the component's name printed twice. Note
the zone path and the id namespace are separate concerns: wrapping a `place` in
`zone north` makes the zone `north.west` while the rooms stay `west.*`, because a zone is
metadata and never renames anything. A **legacy bare call** (`wing()`) declares no zone —
it is a macro, not a thing.

## Instances — the composition, as facts (v1.22)

`describe().instances` lists the plan's [`place`d component
instances](language-reference.md#placing-instances--place-v122) in source order: the
addressable name (which is also the id namespace of everything inside), the component it
was made from, where its local `(0,0)` landed, and the exact rigid transform it carries.
Absent entirely when the plan places none.

Every room, door, window, opening and fixture born inside an instance also carries
`instance` (and rooms/fixtures `component`), so a flat list of ids is still attributable:

```json
"rooms": [
  { "id": "west.main", "instance": "west", "component": "wing", "area_m2": 54, … }
]
```

Read it as the answer to *"what are this building's real degrees of freedom?"* — a wing is
one `at`, not N coordinates. `freedom.elements` says the same thing element by element:
inside an instance, `placement` describes how the element was authored **within its
component**, and the `instance` field says its position on the page additionally derives
from that instance's frame.

## Levels — one storey's facts at a time (v1.21)

A plan built from [`level` blocks](language-reference.md#levels--a-multi-storey-building-v121)
is a **drawing set**, and rooms, adjacency and circulation only mean something *within* one
storey. So `describe()` keeps its contract and appends one:

- every top-level field — `rooms`, `doors`, `access`, `circulation`, `totals`,
  `input_graph`, `freedom`, `schedule`, … — describes the **lowest storey** (page 1, the
  same drawing `compile().svg` returns);
- **`levels[]`** appears whenever the plan has at least one `level` block. It lists
  storeys in ascending order. Each entry has the **full single-plan shape** plus
  `level` and `name`. `levels[0]` repeats the top-level facts. Without a `level` block,
  the key is absent.
- **the building's total** is stated wherever a total is read as the whole plan's. On two or
  more storeys the top-level `totals.floor_area_all_levels_m2` is every storey's
  `floor_area_m2` summed (the rounded storey figures, like every display total), and every
  caption leads with it, then names its storey and puts every one of the storey's figures in
  that storey's clause: `"Two-storey house" — a 2-level floor plan, 7 rooms, 112 m² total;
  level 1 "Ground floor" (3 rooms, 56 m², 3 doors, 2 windows; entrance via front): Hall
  (15.4 m²), …`. Each page's accessible `<desc>` is its storey's caption with its ids said in words
  (`entrance via the door to Hall`), and the
  `archlang describe` text header reads `Two-storey house — 2 levels, 7 room(s), 112 m²;
  level 1 "Ground floor": 3 room(s), 56 m²`, with `--level 2` naming level 2. A single
  `level` block gives one entry in `levels[]` and no `floor_area_all_levels_m2`.

```json
"levels": [
  {
    "level": 1,
    "name": "Ground floor",
    "rooms": [{ "id": "hall", "label": "Hall", "area_m2": 15.4, "adjacent": ["living", "kitchen"] }],
    "totals": { "rooms": 3, "doors": 3, "windows": 2, "floor_area_m2": 56 },
    "access": { "entrances": ["front"], "hasEntrance": true }
  },
  { "level": 2, "name": "First floor", "…": "…" }
]
```

Read one storey with `archlang describe house.arch --level 2 --json`: that level's facts become
the top-level ones and `levels[]` narrows to it, marked `filtered: true` +
`selected_level: 2`. Like `--room`/`--select` it is a **display filter** — `ok`,
`diagnostics` and the exit code always come from the whole building, so reading one floor
can never make a broken plan look sound. It composes with `--room` (which then narrows
*within* that storey).

`lint()` runs the rules **per storey** and concatenates the results in level order: each
floor needs its own reachable rooms and its own bedroom windows. Every diagnostic a storey
raises carries `level`, in the library and in `--json`, so a gate sees the whole building
while a reader still knows which floor to open. What a floor does *not* need is its own
front door — see the next section.

## Vertical circulation — the building graph (v1.21)

Rooms, adjacency and circulation are per-storey facts. **Vertical circulation is not**: a
`stair`/`elevator`/`escalator` drawn with the **same id** on two
[`level` blocks](language-reference.md#vertical-circulation--stair-elevator-escalator-v121)
is one shaft, and that is the only thing in the language that joins two floors. Identity is
the whole rule — nothing is inferred from geometry (ADR 0005), so two runs at the same
coordinates with different ids stay two different shafts.

Two fields carry it, and they sit at deliberately different levels:

- **`levels[i].verticals`** — the runs drawn on *that* storey, as facts:
  `{ id, kind, dir?, room, bbox, flight_width?, rail?, flights?, landings?, turn? }`. `room` is the
  room a stair is boarded in: the first room whose floor holds the point 1 mm beyond the middle of
  the edge it is stepped onto (the arrow's tail, on a block stair that of the flight boarded on that
  storey), so a flight that runs under or over another room is not said to be in it. Not through a
  wall: where that point lies in a wall with no door or opening cut there, the stair is on its own
  side of it. So it is where such a wall stands across the last 280 mm of the flight (one tread), as when
  a stair drawn against a partition pokes out past it; the room is then the one hard by the wall's near face (a `status demolish` wall is no wall; past 4,000,000 wall segments read for one
  storey's stair edges, counted before the first is read, that storey asks no wall). Then, and where there is no room beyond the edge, it is the room 1 mm inside the
  flight from that edge, then the room over the flight's centre, then `null`. A lift or an escalator is read at its footprint's centre (the rooms at an escalator's two ends are in `vertical`, below). Absent when a storey draws none. A block stair's `bbox` is the union of its pieces, which holds floor that is no stair,
  so only that form adds `flights[]` (`bbox`, `run_mm`, `entry`, in climbing order), `landings[]`
  (`bbox`, `turn`) and `turn`, the net of its landings' turns: `left`, `right`, `half` or `none` (three left turns are `left`, four are `none`),
  as the person climbing turns.
- **`vertical`** — a **whole-building** block, present only at the top level (never inside
  `levels[i]`) and only when a run actually spans two or more storeys:

```json
"vertical": {
  "connections": [
    {
      "id": "stair",
      "kind": "stair",
      "levels": [1, 2],
      "stops": [
        { "level": 1, "dir": "up", "room": "hall" },
        { "level": 2, "dir": "down", "room": "landing" }
      ]
    }
  ],
  "reachable_levels": [1, 2]
}
```

A stair's or an escalator's stop adds `steps_off` only when a person steps off it in another room than `room`, the
room it is boarded in: `{ below?, above? }`, the room reached from the stop on that side, read
beyond the edge stepped off across as `room` is read beyond the edge stepped onto, `null` where
that flight ends in no room and absent where there is no such stop, or where an escalator only carries people away to it. The two ends of a block stair
can stand in two rooms, and so can the head and the foot of one straight flight on a middle storey.
An escalator's stop is read at its ends as a stair's is, never under its middle. On the last stop of one that carries
one way (both stops write the same `dir`) nobody boards it, and `room` is the room it is stepped off in.

**Reachability through a shaft.** A storey is *grounded* when it has a way in from the ground
of its own through an exterior door or cased opening that does not lead onto an `outdoor balcony`.
A door opens over a lower storey's footprint when the point just outside it (one wall thickness off the wall at its
centre) lies on one of that storey's rooms or inside its closed exterior wall rings (even-odd,
edges included), and its own storey draws no `outdoor` surface there but a roof deck: an
`outdoor deck` that no `steps` and no other walkable surface it touches (`planting` is not one)
joins to the ground. Where another door onto the same deck opens over no footprint, or a stair, lift or
escalator from a storey below stops on the deck or against it, in no room, every door onto it is from the ground.
Past 2,000,000 steps of comparing a storey's outdoor surfaces and stairs, no deck there is a roof deck: each is ground. Such a door stops being a
way in only when its storey still has another arrival: a door from the ground over no footprint,
or a shaft from a storey grounded by one that lands in one of its rooms (no walk starts from it, and
`W_EXTERIOR_DOOR_ONTO_ROOF` names it unless the deck is drawn). A person may still cross the deck from one room to another. Where it is the storey's only arrival it grounds the storey as it always did.
Reachability then spreads along the connections to a fixpoint over
storeys **and rooms**: a shaft carries you on only from a stop whose room you can walk to
on its own storey — from the front door if the storey is grounded, or from a room another
live shaft lands in. The rooms it lands in become **arrival rooms** — the floor's entrance,
one floor up. A stair standing in a store with no door therefore connects nothing, and the
floor it leads to is not reachable through it. `reachable_levels` is the answer. (A stop
whose footprint lies in no room still counts as soon as its storey is reachable. On a shaft with
`steps_off` each flight is ridden on its own, from the room it leaves to the room it reaches, so a
person who steps off in one room must still walk to the other to climb on.)

Two lint rules read that, per storey:

- **`W_NO_ENTRANCE`** stands down on a storey with an arrival room. Before v1.21 an upper
  floor had to invent a balcony door to lint clean; `examples/two-storey.arch` no longer
  does. On a storey with no arrival room, when another storey has a way in, its message says
  which storey and why: no shaft joins it to another storey, its run stops on no other storey,
  the shaft lands on no room there, or the shaft starts in a room nobody can walk to.
- **`W_ROOM_UNREACHABLE`** starts from the arrival rooms, so the same BFS answers the same
  question one floor up. A door or cased opening onto a balcony lets a person cross from
  one room to another on the same balcony. It gives no way in from the street.
  Separate balconies do not connect the rooms that open onto them. Balconies that overlap
  or share a stretch of edge count as one. If a cased opening exceeds the step budget
  for checking slabs, it establishes neither a ground entrance nor a shared balcony.

Each storey's own `access.entrances` and `access.hasEntrance` stay **honest** — they report
that floor's doors, so the upper storey of a house with one front door reads `false`. Its
`access.rooms[]` count from where a person arrives: on a storey with arrival rooms, each arrival
room that a shaft a person arrives by there (below) stops in, at either end, is `reachable` at
`depthFromEntrance: 1`, its `bottleneckClearWidth` the width of the flight stepped off into it (the
width the circulation walk seeds there). A stair with arrivals at opposite ends in different
rooms starts a walk in each room. Every other room is counted through the doors from those.
Where the transfer check finishes, an unreachable room with a door or opening can raise
`W_ROOM_UNREACHABLE`. A room that holds only a shaft boarded on that
storey (a stair on up to a floor reached only through it) is counted through its doors.
A trip back down to a room you had to cross on the way up adds no arrival there. The bedroom
you crossed to reach the foot of the stair is still on the way (`W_ROOM_VIA_PRIVATE`).
You can arrive in a different room on the same storey by changing lifts on another floor
when the direct arrivals have no door route to that room.
The flight down and the flight up of one stairwell written under two ids read the same.

A storey with a door from the ground counts from its doors, and a room those doors reach keeps that
count whatever shaft lands in it. A room they do not reach but a live shaft lands in (a store beside
a garage, reached by the stair down from the hall) is `reachable` too, as `W_ROOM_UNREACHABLE` and
the intent check's `reachable` read it: it is at `depthFromEntrance: 1`, counted from the shaft, and
a room beyond it through doors is one more for each door. The depth is then the steps from where a
person first sets foot on this storey, not from the street. `bottleneckClearWidth` is `null` for
these rooms, because the storey's widths are measured from its own doors.

A stair whose head is hard against a solid wall, or out past it by less than a tread, is still an
arrival: `access.rooms[]` counts from the room on the flight's own side of the wall. The walk needs
floor in front of the head and finds none, so where no other way in reaches that storey its
`circulation` measures nothing and lists each room as `unmeasured`, `unreachable`.
The cross-storey answer is `vertical.reachable_levels`.

**`W_STAIR_UNMATCHED`** is the other side of the identity rule: a run whose id appears on
exactly *one* storey of a multi-storey plan connects nothing — usually a typo. It is
advisory and deliberately simple, so a top-floor flight to a roof hatch, and a lift that
stops short of a storey it passes, both carry it.

**`validate --graph` across floors.** For a multi-storey plan the intended-graph check is
the **whole building's**, not page 1's: storeys are scanned in ascending order and their
rooms pooled in that order. A room id is unique in its storey only, so an id that several storeys use
names no single room: written bare in the graph it fails the check and comes back in
`graph.ambiguous_rooms` as `{ name, write }`, `write` listing the spellings to choose from. That spelling
is `L<level>/<id>` (`L1/hall`, `L-1/store`): it is case-sensitive and takes an id, never a label. The report's
connections name such a room the same way; an id only one storey uses stays bare, in `write` too.
[Shared labels](#the-access-graph) fail the check across storeys just as they do on a single storey.
A room type still selects the first matching room on each storey. If several storeys match and
one of those rooms has a repeated id, the type is ambiguous. Otherwise it selects the lowest match. Nodes stay
rooms; a shaft contributes **one undirected edge per adjacent pair of its storeys**, between
the rooms it lands in on each — a lift serving levels 1/2/3 links 1–2 and 2–3, never 1–3, and one
that serves only 1 and 3 links those two. A
run that lands in no room on one of the two storeys contributes no edge there.

**Circulation.** A run's footprint obstructs the nav grid exactly like furniture, with one
exception: the body-radius halo is lifted outside its **entry edge(s)**, so the landing you
cross to reach it stays walkable. A stair has one entry edge — the arrow's tail, which is
the foot of a `dir up` flight and the head of a `dir down` one, so the same shaft is
approached from opposite ends on the two storeys it joins. An escalator has both narrow
ends. A lift car tries its south edge first, turned or mirrored with the car. It needs
continuous floor at least 600 mm deep and 600 mm wide, clear of voids and other runs. A door or
opening through a straight wall can join rooms drawn to the wall faces. The wall thickness
does not count as missing floor. The clear opening must be at least 600 mm wide, or 75% of
the car face on a car 600–800 mm wide. A curved wall does not fill a floor gap.
If that side fails, the walk tries
the opposite side, then either flank with floor. The first step off must lie in the car's
own room. Past 4,000,000 things read on a storey, every lift there keeps its original edge.
Where no arriving run has a walkable starting cell, coverage reports `arrival-no-floor`.

A storey with no door from the ground of its own is **walked from the runs that arrive on it**:
each arriving run is an entrance whose walk starts in the row of cells in front of the edge a
person steps off at, seeded at the run's width, and the rooms the doors reach are those
walkable from the arrival rooms — the same rooms `W_ROOM_UNREACHABLE` starts from. Neither a door
nor a cased opening onto a balcony starts a walk. Each balcony is a way through on its own. A room whose only
door opens onto one balcony is not reached by stepping out onto another (the access graph
`describe().access` counts from, lint's reachability and the walk all read it so). Balconies
whose shapes overlap or share a run of edge (one balcony round a corner drawn as two) are one
way through. This is the graph `access.rooms[]` is counted on; `access.edges[]` still lists each
balcony door with the one `exterior` end, as on every other storey. The
`--overlay circulation` drawing is walked from the same runs, so on such a storey it draws what
`levels[i].circulation` reports. (Drawing one storey alone with `toScene` cannot know which runs
arrive on it, so its overlay is walked as a storey with no shaft: draw from `compile().pages`.)
`levels[i].circulation` carries the run's id as `entranceId`, and
`W_PATH_TOO_NARROW`/`W_CIRCUITOUS_PATH` measure that floor as they measure a ground floor. A
storey with a door from the ground walks from its doors, whatever shafts land there: a room only a
shaft reaches has no measured walk, no walk is drawn to it, and it is listed under
`circulation.unmeasured` with the reason `by_shaft_only` (`no_door_route` is a room nothing reaches).

A **direct arrival** comes from a neighbouring stop that can be reached without crossing
this storey. Its landing determines the starting edge of the walk. The walk follows doors
and openings from all such landings first. For example, if a narrow door leads from the
landing to a bedroom, an alternative trip up to the attic and back down into the bedroom
does not remove that door from the route.

The transfer check groups rooms you can walk between through doors and openings.
It checks each group those direct walks cannot reach. A neighbouring stop counts as
another way in only if you can reach it without crossing any room in that group.
You may pass through a different group on the same storey. This keeps a narrow door
on the route even when you changed lifts before reaching it. A transfer can add a walk
from the other end of a stair while preserving its direct landing.

Transfer checks share 5,000,000 steps across the building, starting with the storeys
that have the fewest elements. The order of the stops can affect how many steps the
search takes and which storeys reach that limit.
If the search cannot finish on a storey, the walk there uses only direct arrivals.
`vertical.transfers_omitted` lists those levels. Treat their room reachability, depth and
widths as incomplete. Lint coverage records `arrival-budget` there and withholds
`W_ROOM_UNREACHABLE` and other warnings that depend on the missing routes.
Completed storeys keep their results. If no other storey proves a failure, the
`reachable` intent check reports an unread result. On an unfinished storey, `suggest`
marks the search incomplete and withholds route-based suggestions. `repair` leaves
furniture in place and records why. The circulation overlay labels the storey instead
of drawing partial routes.

**Changing straight flights.** A room counts as one node even when a partition cuts it in two.
For example, `vertical.reachable_levels` can list all three levels and level 2 can have
`circulation.entranceId` equal to `s1` whether or not a door connects the two landings.
`W_STAIR_NO_TRANSFER` on level 2 means the walls and runs separate the edge where you step
off `s1` from the edge where you board `s2`. Check the warning alongside the graph.

This check needs a single arrival from below and just one other run, climbing on, with
matching straight stairs at both ends of each two-stop shaft, all on non-negative levels.
It leaves a storey with its own way in from the ground alone. Both rooms must already be
reachable and both landings clear. A short landing or a room the graph cannot reach keeps
its own report.

The arriving stairwell blocks its whole footprint. If the drawn `void` opens only part of it, there
is floor over the flight's low end to walk on and the check says nothing. It says nothing either
about a flight narrower than its box. The next flight blocks only the part
with less than 2 m of headroom, using the storey's `height` (3000 mm by default). You can
walk under its high end but still board at the foot.

Only horizontal and vertical wall segments at least 2100 mm tall count as barriers.
As in the open-shell check, a wall below a standard door head could be a parapet.
For each door or cased opening, including one made by `open between`, the check leaves
out every segment its cut touches, even where walls overlap. A window leaves the barrier in place.
For a slanted or curved opening the check uses the box enclosing its cut.

The check lets a point walk even outside the rooms and round the building. Every distinct
wall face and stair edge divides the floor, so any positive gap leaves a strip to walk through.
Furniture and body clearance play no part. A route through an omitted wall or beyond the
drawn floor can hide a break.

A missing navigation grid or exhausted budget gives no transfer warning. The check has
5 million steps per storey. The cost grows with the number of distinct face coordinates
on both axes and the number of barriers. In a square hall with a full partition and two
flights, adding 98 staggered wall segments still gives a warning (103 segments in all).
Adding one more gives a `stair-budget` skip. Walls that share coordinates can fit many
more segments into the same budget.

The edge stepped off at is the **head of the flight from the arrival side**: arriving from
below, the end opposite where the storey below boards that run (its arrow's tail), and
likewise from above. A stair draws one flight a storey, so where the stop on that side has a
further stop beyond it and its arrow points that way (coming down onto a stair that climbs on to a
stop that climbs on again, or coming up past a middle stop drawn `dir down`), the flight between
the two is this storey's own drawing, and the edge is where this storey boards it. The walk starts in the room beyond that edge, the room `steps_off` names. A second
stair drawn on the same rectangle under another id (the flight down and the flight up of one
stairwell) keeps no halo across that edge either, whichever of the two is written first (`entranceId` names the first written). It is not this storey's own tail: on a middle storey whose flight
climbs on, you arrive at the head of the flight below, not at the foot of the next one. The
run's halo is lifted there too, so the landing is walkable. An escalator is stepped off at
that one end only; a lift car on the side with floor, as above. An escalator's direction of travel is read
from its two stops' `dir` ("which way this run travels from THIS storey"): `dir up` at both
ends is an up escalator, which nobody arrives on the lower storey by, and `dir down` at both is
a down one, which nobody arrives on the upper storey by. Drawn the stair way (`up` below,
`down` above), the direction is not said, and the escalator is read both ways, as a stair is.
The same direction holds for which storeys are reached at all (`vertical.reachable_levels`, the
rooms `W_ROOM_UNREACHABLE` starts from): a storey only a down escalator joins to the floor below
is not reached, and `W_NO_ENTRANCE` says the escalator carries people only away from it.
When there are arrival sides both below and
above (the storey is reachable from either independently), or the neighbouring stop is a
different kind of run, the walk starts in front of the run's own entry edge(s) instead.

A block stair on either stop is read on the flight itself: arriving from below, the head of the
lower stop's last flight (or the back edge of the last winder, where the stair ends on winders), on
that piece's footprint, and from above the foot of the upper stop's
first. No axis is asked of it, because the two ends of a turning stair run different ways. So a
block that climbs on from a storey is stepped off at its last piece and boarded at its first, and
the walk starts in the room that last piece stands in. A last piece that ends where the stop draws
none of its pieces ends in the open, and the stop's own pieces still stand in the way.

Whether there is a landing at all is decided on the plan's geometry, not on the grid: at
nine evenly spaced points just beyond the edge, is there floor in the arrival room that no
wall band (except where a door or opening is cut through that same wall), void, other run, or
furniture within a body radius covers? The points are 1 mm out and about 112 mm apart on a
900 mm flight, so it is a sampled test: an obstruction narrower than their spacing can sit
unseen between two of them, and a slot narrower than it can be missed. On a large plan whose cell does not divide it, the cell centres fall in a
different place in a turned frame, so a test on cells read the same shallow landing as open
in one frame and covered in another. Given a landing, the walk starts in the row of cells
directly in front of the edge, or, when the grid's phase leaves that row with no free cell,
at the free cells nearest the edge (in front of it or beside the flight, within a body radius
and a cell or so).

The v1 arrow convention limits this. The arrival edge follows the drawn direction of the
run, not a search for the room, so a landing with no floor in front of it seeds nothing and
the storey's model measures nothing. The reason each room then carries is an existing one,
no new code: a flight whose head lies against the shell wall leaves its rooms `unmeasured` as
`unreachable`; a landing covered by something else (a `void` at the head of the flight,
furniture) on a storey whose room has no doorway reads `no_threshold`. Flip the footprint's
authored coordinates (or the run's `dir`) so the head opens onto the floor. When the run is
drawn along a different axis on the storey it is boarded from (portrait below, landscape
above), the head cannot be read on this footprint and the run's own entry edge is used.

## Freedom — how constrained the plan is

`describe().freedom` is a **degrees-of-freedom report**: for every placed element,
whether its position was authored **absolutely** (a literal `at (x,y)`) or **derived**
by the resolver from a higher-level clause. It is the "how much of this plan is
pinned down vs computed" fact an agent reads before editing — moving a `relational`
room shifts everything placed off it, while an `absolute` room moves alone. Facts
only: no advice, no scoring, no thresholds.

Each family carries counts plus one `elements` row per member, in `describe`'s own
emission order (rooms, doors, windows, openings, furniture). For the strip-and-attach
`examples/attached.arch`:

```json
"freedom": {
  "rooms":     { "total": 2, "absolute": 0, "relational": 0, "strip": 2 },
  "openings":  { "total": 4, "attached": 4, "absolute": 0 },
  "furniture": { "total": 2, "anchored": 2, "againstWall": 0, "absolute": 0 },
  "elements": [
    { "id": "r_living", "kind": "room",      "placement": "strip" },
    { "id": "d_main",   "kind": "door",      "placement": "attached" },
    { "id": "sofa_1",   "kind": "furniture", "placement": "anchored" }
  ]
}
```

| Family | Placement values | Meaning |
|--------|------------------|---------|
| `rooms` | `absolute` · `relational` · `strip` | a literal `at`; a `right-of`/`below`/… clause; a `strip` block row |
| `openings` (doors + windows + cased openings) | `attached` · `absolute` | `on <wall> at <pos>`; a literal `at (x,y)` |
| `furniture` | `anchored` · `against-wall` · `absolute` | `in <room> anchor\|centered`; `against wall …`; a literal `at` |

An element inside a [`place`d instance](#instances--the-composition-as-facts-v122) adds an
`instance` field to its row. Read the pair together: `placement` is how the element was
authored **inside its component**, and `instance` says its position on the page *also*
derives from that instance's frame — so the one genuinely free number is the `place`'s
`at`, and nudging a wing is one edit rather than N.

Every derived placement is still resolved to concrete coordinates in the rest of the
summary — `freedom` only records *how* each coordinate was arrived at. On a plan that
failed to resolve, `freedom` is present with all-zero counts and an empty `elements`.

## Symmetry — the plan's group and its repeats

`describe(src, { facts: ["symmetry"] })` — `archlang describe plan.arch --facts symmetry --json`
— adds `symmetry`: which rigid motions of the page map the plan onto itself, and which of
its rooms repeat. It is **opt-in**: without `--facts` the key is absent and every summary is
byte-identical to one written before it existed.

**What is measured.** The symmetries ArchLang can draw are the eight of the square — four
quarter-turns and four reflections, the group D4 that `place … rotate … mirror` already
acts by — combined with translations. A finite plan has no translational symmetry, so its
symmetry group fixes a point: its **stabiliser** is a subgroup of D4 about a centre `c`.
Any symmetry maps the plan's extent onto itself, so `c` can only be the centre of that
extent, and the seven non-identity candidates about it are each **tested on the shape**:
the whole labelled set of walls, rooms or drawn elements must map onto itself exactly.
The extent only nominates the candidate centre; no reported symmetry and no position is
derived from it, which is why a layer with no symmetry reports no `centre` at all.

Comparison is exact on integers — in doubled, centred coordinates `u = 4(p − c)`, so a
centre on a half-millimetre stays exact — whenever every coordinate is a multiple of half a
millimetre (every grid-snapped plan). Otherwise (an oblique wall's jamb, an arc's centre)
it is made at the 4-decimal precision the drawing's own exporters print, and the layer
reports `exact: false`.

Three layers, each with its own group:

| Layer | The set tested | Labelled by |
|-------|----------------|-------------|
| `shell` | the walls, in **maximal-line normal form**: collinear pieces of one thickness that overlap or touch merge into one segment, so splitting a wall into statements changes nothing | wall thickness only — a wall's category, material and hatch are not read (a hatch is laid on page axes and does not turn with the building) |
| `rooms` | each room's floor — a rectangle's or polygon's ring, a circle's centre and radius | the room's `uses`, never its label text; a room with no `uses` clause takes the uses `describe().rooms[].uses` reports for it, classified from its label (or its id when it has none) |
| `full` | everything drawn as building: the rooms, every opening (each handed choice its symbol draws: a hinged door's hinge side and swing, a non-hinged door's slide side, a sliding or glazed sliding door's track, a barn, bifold or garage panel's face, and how far a sliding, glazed sliding, barn, bifold or pocket panel is drawn `open`; a window's kind, a written window `hinge`, and a window's and a cased opening's jambs), the furniture (footprint, category, the back vector when the catalogue gives the symbol a back, and the handedness of a symbol that is drawn handed), the stairs, lifts and escalators (footprint, the way the arrow points, a stair's break-line hand, and a lift's conventional entry side: the bottom edge, or where a `place` carries it, even where a wall there makes the walk enter by another side), the columns, floor voids and roof outlines (footprints), the ground surfaces (outline and kind, and a balcony's railed edges) and the fences (each run's segments) — each read as a placed, mirrored instance really draws it | as `rooms`, plus kind and width, category, run kind and direction, surface kind or fence style |

Each layer reports:

| Field | Meaning |
|-------|---------|
| `group` | `C1` (none) · `C2` (half-turn) · `C4` (quarter-turns) · `D1` (one mirror) · `D2` (two mirrors and the half-turn) · `D4` (all eight) |
| `axis` (D1) / `axes` (D2) | the mirror line through `centre`: `x` is the `mirror x` reflection (the line is vertical, `x = centre.x`), `y` is `mirror y` (horizontal), `diag` runs top-left to bottom-right and `antidiag` bottom-left to top-right |
| `centre` | the fixed point every element turns or reflects about, in plan mm. **Absent on a `C1` layer**: nothing is fixed there, and the point would only be the midpoint of the layer's extent — a box position, not a fact of the shape |
| `elements` | every group element, identity first, in `place`'s spelling (`{ rotate, mirror? }`, reflect in x then turn) |
| `exact` | integer-exact comparison, or 4-decimal |

**Step budgets.** Symmetry, space syntax and stair headroom under a roof each have their
own budget of 5,000,000 steps. All storeys share each budget in level order, lowest first.
If an analysis runs out of steps, `describe` marks the missing results with `omitted: "budget"`
and continues with the other facts. With `--level N`, the selected storey gets the full
budget for each analysis, so it can return a figure the whole-plan report omitted.

When `symmetry.omitted` is `"budget"`, all three layers are `null` and `repeats` is empty.
Otherwise a `null` layer holds nothing (no walls, say). A furniture piece is compared on its
attributes rather than its drawn marks, so a symbol with more symmetry than they record
can only make the group smaller, never larger. Dimensions are in no layer: a dimension is
annotation about the building, not part of it.

**Repeats.** `repeats[]` lists the rooms that recur. A `translate` run is three or more
**congruent** rooms — the same floor, the same `uses`, the same furniture laid out the same
way, up to a translation — whose positions, sorted top to bottom then left to right, step
by a constant offset (`step`, mm). A `mirror` run is the terrace pattern A, mirror-A, A, …:
each room the exact reflection of the one before about an axis-parallel line (`axis`, as
above), with the lines (`lines`, their x for `x`, their y for `y`) evenly spaced; `step`
is the translation from each room to the one two along. Runs are cut **greedily**: in scan
order each run is extended as far as its step holds, and the next starts after it — so
runs are maximal-first and never overlap, and five congruent rooms at offsets 0, 1, 2, 4
and 6 m report the run `0, 1, 2` and not `2, 4, 6`.

For [`examples/museum-wing.arch`](../examples/museum-wing.arch), a symmetric example:

```json
"symmetry": {
  "layers": {
    "shell": { "group": "D1", "axis": "x", "centre": { "x": 9000, "y": 6000 },
               "elements": [{ "rotate": 0 }, { "rotate": 0, "mirror": "x" }], "exact": true },
    "rooms": { "group": "D1", "axis": "x", "centre": { "x": 9000, "y": 6000 },
               "elements": [{ "rotate": 0 }, { "rotate": 0, "mirror": "x" }], "exact": true },
    "full":  { "group": "C1", "elements": [{ "rotate": 0 }], "exact": true }
  },
  "repeats": [
    { "kind": "translate", "count": 3, "step": { "x": 6000, "y": 0 }, "ids": ["g1", "g2", "g3"] }
  ]
}
```

The walls and rooms mirror about `x = 9000`; the fit-out does not, because the one exit
door is on the west wall, so `full` is `C1` and reports no centre. The three galleries
are one room repeated at a 6 m step.

[`examples/terrace-row.arch`](../examples/terrace-row.arch) is four dwellings placed from
one component, alternately mirrored — and `--facts symmetry` reports that the row, as
drawn, has **no** symmetry and **no** exact repeat:

```bash
archlang describe examples/terrace-row.arch --facts symmetry,syntax --json
```

```json
"symmetry": {
  "layers": {
    "shell": { "group": "C1", "elements": [{ "rotate": 0 }], "exact": true },
    "rooms": { "group": "C1", "elements": [{ "rotate": 0 }], "exact": true },
    "full":  { "group": "C1", "elements": [{ "rotate": 0 }], "exact": true }
  },
  "repeats": []
}
```

That is the true answer, not a miss: the third unit is 6000 mm wide where the others are
5400, and alternate units step back 600 mm from the street, so no unit is an exact
translate or mirror image of its neighbour. Make the four widths equal and the setback `0`,
and the same row is `D1` about `x = 10800` on every layer, with a `translate` run of the
four halls and a `mirror` run each of the beds, baths and living rooms, reflected about
`x = 5400, 10800, 16200`.

Without `--json`, `--facts` adds one line per fact to the human summary, e.g.
`symmetry: shell D1 x · rooms D1 x · full C1; repeats 2` and `syntax: k=17 cycleRank=4`.
`--select symmetry` (or `syntax`) without the matching `--facts` is a usage error rather
than a silently missing key.

## Space syntax — integration on the access graph

`describe(src, { facts: ["syntax"] })` — `archlang describe plan.arch --facts syntax --json` —
adds `syntax`: the space-syntax measures of Hillier and Hanson (*The Social Logic of
Space*, 1984), computed on the [access graph](#the-access-graph) above. Opt-in like
`symmetry`.

The graph is `describe().access`'s own: one node per room plus `exterior` (the carrier),
one edge per pair of spaces a modelled connector joins, taken as a simple graph — two
doors between the same two rooms are one permeability, not a ring. The **system** is
everything `exterior` reaches; `k` is its node count, `exterior` included. A door onto
[ground closed off from the street](language-reference.md#it-is-not-a-room-and-it-obstructs-nothing)
joins nothing here: that ground is neither a room nor `exterior`, so a room reached only across it has `null`s. Step distances
are all-pairs shortest paths at unit cost.

| Field | Definition |
|-------|------------|
| `k` | nodes in the system |
| `cycleRank` | E − V + C over the whole graph (every room and `exterior`; C counts its connected pieces): the number of independent rings — `0` is tree-like |
| `rooms[].depth` | steps from `exterior`, the carrier, through every connector (a balcony door included) — `access.rooms[].depthFromEntrance` unless a balcony door or a stair-reached storey makes them differ |
| `rooms[].meanDepth` | MD = the sum of steps to the other k − 1 nodes, over k − 1 |
| `rooms[].ra` | relative asymmetry RA = 2(MD − 1) / (k − 2), from 0 (adjacent to everything) to 1 (the end of a corridor); `null` when k ≤ 2 |
| `rooms[].rra` | real relative asymmetry RRA = RA / D_k, where D_k = 2(k(log₂((k + 2) / 3) − 1) + 1) / ((k − 1)(k − 2)) is the RA of the root of a k-node **diamond**, the reference graph Hillier and Hanson normalise by (the definition depthmapX uses). It makes systems of different sizes comparable; `null` when RA is |
| `rooms[].integration` | Hillier and Hanson's integration value **1 / RRA** — higher is more integrated. `null` when RRA is `null`, or when RA is `0` (the reciprocal is unbounded; `ra: 0` beside it says which) |
| `rooms[].control` | Σ over the room's neighbours of 1 / (the neighbour's degree): how much of its neighbours' access it commands |

When `syntax.omitted` is `"budget"`, `k` and `cycleRank` are both `0` and `rooms` is empty.
These are placeholders. A measured system always has at least one node (`exterior`).
The step budget is shared across storeys in level order. Use `--level N` to give one
storey the full budget.

A room the system does not reach has every metric `null`, never `NaN`. Ratios are rounded
to 4 decimals. D_k is the one non-rational step (a base-2 logarithm); it is rounded with
everything else, so a last-bit difference between JavaScript engines could move a printed
digit only on an exact 4-decimal tie.

For the terrace row above, `k` is 17 (sixteen rooms and the outside) and `cycleRank` is 4:
each dwelling is one ring — street, living room, hall, bedroom, garden door, back to the
street. Every unit reads the same, so one suffices:

```json
"syntax": {
  "k": 17,
  "cycleRank": 4,
  "rooms": [
    { "id": "u1.bed",    "depth": 1, "meanDepth": 2.4375, "ra": 0.1917, "rra": 0.7858, "integration": 1.2726, "control": 0.4583 },
    { "id": "u1.bath",   "depth": 3, "meanDepth": 4.0625, "ra": 0.4083, "rra": 1.674,  "integration": 0.5974, "control": 0.3333 },
    { "id": "u1.hall",   "depth": 2, "meanDepth": 3.125,  "ra": 0.2833, "rra": 1.1616, "integration": 0.8609, "control": 2 },
    { "id": "u1.living", "depth": 1, "meanDepth": 2.4375, "ra": 0.1917, "rra": 0.7858, "integration": 1.2726, "control": 0.4583 }
  ]
}
```

The bath is the deepest and least integrated space, the hall has the most control. In
`museum-wing.arch` the corridor opens onto the outside and all three galleries, so its RA
is `0` and its `integration` is `null`: it is as integrated as a space can be.

## Dependencies — what each element derives from

`describe(src, { facts: ["depends"] })` — `archlang describe plan.arch --facts depends --json`
— adds `depends`: for every element, the ids its position was derived from and the names
its expressions read. It answers "if I change this, what follows?" before you change it.
Opt-in like `symmetry`; without `--facts` the key is absent.

`depends.elements[]` has one row per element (every element of the storey except the
`walls from rooms` statement itself, and except a plugin's element whose dependencies
nothing proves, which `depends.unknown` lists instead), sorted by `id`:

| Field | Meaning |
|-------|---------|
| `id`, `kind` | the element, as in the rest of the summary |
| `on` | the ids it derives from, sorted: a relational room's reference room; the room before it in its `strip`, which it starts from; the two rooms of `between A and B`; the room of `on <room>.<edge>`, `against <room>.<edge>` and `segment containing <room>.<edge>`; a `facing` target; the room of `in <room> anchor` or `centered` (and of `in <room>` on an `against wall` piece with no `side`, which picks the face from it); `swing into <room>`; a pairwise wall's rooms; the element `dim radius` or `diameter` measures; every room whose datum (`r.top`, `r.cx`, a compass alias, `from r.left`) it reads; and every authored wall it follows or backs onto. A roof lists its authored supports here in sorted order. `hostWallIds` preserves their traversal order for a list. A derived ring appears only in `hostWallId` |
| `params` | the bound names its own expressions read, sorted: a `let`, a module `let`, a component or function parameter, a `for` variable, and the user functions it calls (never a built-in). A room in a `strip` also reads the names in the strip's `at`, in its `gap` when a room comes before it, and in its shared `height` or `width` when it writes none of its own |
| `axes` | the positioning-axis labels it is placed at (`at axis 3`, `at axis B`) or reads (`axis.3`), sorted. Always present, like `on` and `params`, and empty when it reads none |
| `hostWallIds` | only for `roof overhang` with two or more walls, such as `wall (wn,we,ws,ww)`. The complete list of resolved ids in traversal order replaces `hostWallId` |
| `hostWallId` | the wall it is hosted on or backed onto, authored or derived: a door's, window's or cased opening's host (as in `access.edges[]`), an `against wall` piece's wall, the single ring a `roof overhang` follows (including `wall (ring)`). Absent when there is no single host |
| `contacts` | on an authored wall or a furniture piece only: the rectangular rooms' edges it lies ON, as `{ room, edge }` sorted by room then edge. A wall's straight segment lies on an edge when its centreline is on the edge's line and overlaps it by a positive length; a piece's back edge (the footprint side its `rotate` puts the back on) the same way. A piece drawn with `polygon` has no back: each of its own straight edges along x or y is read, never a side of its bounding box. "On the line" is equal on the 0.001 mm lattice, so even 0.001 mm off is not a contact; each value is put on the lattice by itself, not the difference rounded once as a `keep` residual is. A room already in `on` is left out (the element follows it), and so are a curved segment, a corner-only touch, and polygon or circle rooms (they have no named edges). The edge is spelled as the datum reads at the plan root (`top` is the smaller `y`), not as a turned component spells it, so in a turned instance it turns with the instance. At most 64 per element, taken as whole rooms in room-id order (so the room set does not depend on how the plan is turned). Absent when there is none; a derived wall never has one. When a contact was left out (an element past 64, or a storey past the search's budget), `depends.contacts_truncated` is `true` |

`depends.unknown[]`, present only when needed, lists elements whose dependencies
could not be established, as `{ id, kind, reason, span?, file? }` sorted by `id`.
`reason` is `reads-undeclared` (a required `reads` declaration is absent),
`reads-invalid` (the declaration is invalid or the built-in reader cannot validate
a plugin statement, even without a `reads` declaration) or `no-statement`
(the element carries no span that finds its statement, so `span` is absent). Such an element gets no row, so an empty list never means
"depends on nothing". A plugin's element with a row gets no `hostWallId`, `hostWallIds` or `contacts`
from the core: its resolved shape is its own. The language reference gives the details
(`reads`).

`depends.derived_walls[]` has one row per wall `walls from rooms` derived, sorted by
`name` (the name `derived_walls[]` and `heights.walls[]` use): `on` is the pair of rooms a
partition stands between, or the whole room set (less `except`) for a ring, plus any
authored wall that took a span of the run over; `params` are the names its thickness reads.

**A derived wall is never named in `on`.** It has no id an author can write, so an element
hosted on or backed onto one (a door, a window, a piece `against wall exterior …`, a roof
following the ring) names it only as `hostWallId`; join that to `depends.derived_walls[]`
for the rooms it came from. Those rooms are listed once there, never copied into each piece,
so 225 rooms and 2,400 pieces against the ring print about 0.5 MB, not 540,000 copied room ids.
A room can have the same name as the ring (`room id=exterior`): in `on` that name is the room, and as a
`hostWallId` it is the wall.

**The lists are bounded.** Lists can still repeat: each piece that authored walls cut a derived
run into lists the same rooms and the same walls, and each element of a loop the same names. Every
list, `contacts` included, is charged to a step budget before the row takes it, one step per
character it prints as compact JSON, and the storeys of a plan share 5,000,000 steps. The
[keeps'](language-reference.md#keep--declared-invariants-checked-and-never-solved) `constrains` are paid for last, from the same budget. A row whose lists do not fit says
`omitted: "budget"`: its `on`, `params` and `axes` are then empty and `contacts` is absent, which
says nothing about what it depends on. It keeps its `id` (or `name`) and `kind`. A `roof overhang` row keeps
its `hostWallId` or its complete `hostWallIds`, even when `on` is empty for budget. Other elements
keep `hostWallId` only when it fits. The storey's `depends.omitted` is `"budget"` when any of its
rows says so. No list is ever cut short.
`impact` lists these rows under `unknown` with the reason `budget`.

**An old roof on an old wall.** A `roof overhang … status demolish` can name a wall that is marked `demolish` too. That wall is in the roof's
`on` and in its `hostWallId` or `hostWallIds`, but has no row in `elements[]`, which lists the plan after the
demolition. Look its `id` up in `wall_status.walls[]` instead.

What it does not record, so you can tell an empty list from a missing one:

- **Direct reads only.** `let w = base * 2` read by a room puts `w` in its `params`, not
  `base`; a `place wing(W)` puts the component's own parameter name in its contents' rows.
- **The enclosing loop or condition** (`for i in 0..n`, `if`) decides whether an element
  exists, not where it stands, and is not listed; the loop variable it reads is.
- **Geometry found by search, not by name:** `dim faces`/`clear` projecting onto the wall
  they meet, `flush` measuring from the wall behind an edge, a door `at (x,y)` finding its
  nearest wall (that one is listed, as its host), `set` defaults.
- **Heights** are not dependencies of a position (they draw nothing); a `height`, `sill` or
  `head` clause's names are in that element's own `params` and nowhere else. `--view` never
  reaches `describe()`.

For `examples/relational.arch`, where only the living room is placed by number:

```json
{ "id": "bath", "kind": "room", "on": ["bed"], "params": [], "axes": [] },
{ "id": "counter_5", "kind": "furniture", "on": ["kitchen"], "params": [], "axes": [], "hostWallId": "exterior" },
{ "id": "door_2", "kind": "door", "on": ["bed", "hall"], "params": [], "axes": [], "hostWallId": "hall|bed" },
{ "id": "window_1", "kind": "window", "on": ["living"], "params": [], "axes": [], "hostWallId": "exterior" }
```

and among the derived walls, `{ "name": "hall|bed", "on": ["bed", "hall"], "params": [] }`.
Without `--json` the human summary gains one line, e.g.
`depends: 25 of 27 element(s) depend on another id, a name, an axis or a host wall; 7 derived wall(s) (--json for the lists)`
(the two that do not: the living room, placed `at (0,0)`, and the `dim`, whose points are numbers).

## Placement provenance — how each position was written

`describe(src, { facts: ["provenance"] })` — `archlang describe plan.arch --facts provenance --json`
— adds `provenance`: for every element, the form its position was written in. `depends` lists
what a whole statement reads. This fact reads only what positions the element. For a wall
written with `face`, that includes the thickness that offsets the centreline from the
measured points. The five forms are listed below.

| `how` | Meaning |
|---|---|
| `literal` | every positioning value is one written number (`at (0,0)`, a wall's points and the radius of each `arc` edge, or the thickness of a `face` wall) |
| `computed` | a coordinate is an expression: `params` are the names it reads (a `let`, a component or function parameter, a `for` variable), `on` the rooms whose edge it reads (`r.right`), `axes` the positioning-axis labels |
| `relative` | it stands from another element: `relation` is the clause's word and `to` the ids it names. What the clause's own values read (a `gap`, an `at <pos>`, an `offset`, an `inset`, a roof's `overhang` and `verge`) is listed as `params`, `on` and `axes`, and so is the room a piece `against wall … in <room>` takes its side from when no `side` is written; with none of them, they are written numbers or defaults |
| `derived` | no statement of its own positions it: a wall `walls from rooms` derived (in `derived_walls[]`) or the opening of an `open between` clause |
| `unknown` | nothing proves it: a plugin's element, or one whose statement is not found |

`relation` is one of `right-of`, `left-of`, `below`, `above` (a relational room, with its `align`
word when written), `strip` (a room of a `strip`, after the room before it; the first room of a
strip is `literal` or `computed`, at the strip's origin), `between` and `around` (a pairwise
wall, or an opening `between` two rooms), `on` (an opening on a wall or a room edge), `against`
and `in` (a furniture piece), `radius` and `diameter` (a curve `dim`), `overhang` (a roof
following a ring) and, on a `derived` row, `open-between`. `along` is how far along its host an
opening stands (`center`, `percent`, `mm`, `from`, `axis`, `corner`, `default`), or a piece's
anchor in its room. As in `depends`, `hostWallId` names a single host or backing wall.
A derived wall appears there only, never in `to`. A `roof overhang` listing two or more walls
has `hostWallIds` instead, in traversal order. Its `to` follows that same order.
Every id in `to` is an id of the storey as it resolved: a wall the statement names by its category (`door on exterior`) is listed
by the id it got (`exterior_1`). `on <a>.<word>` is `to` the room `<a>` when it was read as that
room's edge, and `to` the wall when `<a>` is a placed instance with a wall of that id
(`door on west.north`, where `north` is a wall of the instance `west`).

Where the statement stands is said beside it, each key present only when it applies:

| Field | Meaning |
|---|---|
| `loops` | the `for` variables around the statement, outermost first (`while` for a `while` loop): the row repeats once per iteration |
| `component` | the component whose body holds the statement: for an element of a placed instance, the name it was placed by (`import "wing.arch" as north` gives `north`, as `instances[].component` does); else the one name the component is bound by. A component bound by several names and called directly (`south()`, not `place`) has no `component`: nothing kept says which name was called |
| `instance` | the `place … as <name>` path it was born in. Its form is then in the component's own frame, and `provenance.instances[]` says how each `place` wrote the origin that carries it (`literal` or `computed`, with the same lists, its `rotate` and `mirror`). The `place` is found by where it stands in the source, so one alias written in both branches of an `if`, and a `place` inside a component called by name, are each read as written |
| `file` | the imported file the statement is in |

For `examples/relational.arch`:

```json
{ "id": "living", "kind": "room", "how": "literal" },
{ "id": "kitchen", "kind": "room", "how": "relative", "relation": "right-of", "to": ["living"], "align": "top" },
{ "id": "door_2", "kind": "door", "how": "relative", "relation": "between", "to": ["hall", "bed"], "along": "from", "hostWallId": "hall|bed" },
{ "id": "living|hall:open", "kind": "opening", "how": "derived", "relation": "open-between", "to": ["living", "hall"], "hostWallId": "living|hall" }
```

and among the derived walls,
`{ "name": "hall|bed", "how": "derived", "relation": "walls-from-rooms", "to": ["hall", "bed"] }`
(a ring has `ring: "outer"` or `"inner"` and no `to`; its rooms are in `depends.derived_walls[]`).

### Hints: a room a relation would place exactly

`provenance.hints[]`, present only when there is one, lists the rectangular rooms written
`at (x,y)` with two written numbers that stand exactly where `<dir> <room> align <edge>` with no
gap would put them. For `examples/two-bed.arch`:

```json
{ "id": "r_bed1", "relation": "right-of", "to": "r_living", "align": "top", "write": "right-of r_living align top", "replaces": [669, 680] }
```

`write` is the clause, and `replaces` the span of the `at (x,y)` it stands in for (in the units of
a diagnostic's `span`). A hint is given only when the room's corner equals what the relation
computes, to the bit: no tolerance, so a room one millimetre off gets none. Only a room in the
plan's own source, outside any loop and any component, is hinted, and only against a rectangular
room with a written id that was resolved before it, so a storey's hints can be applied one at a
time or all together. The room it is hinted against is written under no `if`, or in the same
`if` or `else` block as the room itself, so the reference is there whenever the room is. Applied, the room lands on the same coordinates and the drawing does not
move (every example's hints are applied in `test/describe-provenance.test.ts`). `describe()` then
counts the room under `freedom.rooms.relational`, and the hint is gone. It is advice, not a
warning: `lint` never reports it.

The fact is charged to a step budget of its own, shared by the storeys of a plan: one step per
expression node of a statement's position, paid before the node is read and once per statement
however many elements or instances it makes, and one step per character of a list. Building the index of the plan's statements is charged first, one step per statement, once for
each name a file is imported by. A row that does not fit says `omitted: "budget"`, as the
storey's `provenance.omitted` then does, and keeps only what was already paid for:

- an element row keeps `id`, `kind` and `how`. A roof listing two or more walls also keeps
  its complete `hostWallIds`. The row keeps `relation` when its statement was read and
  `hostWallId`, `loops`, `component`, `instance` and `file` when those fitted. It never has
  `to`, `align`, `along`, `params`, `on` or `axes`;
- a derived wall keeps `name`, `how` and `relation`; an instance keeps `name`, `component`, `how`,
  `rotate` and `mirror`;
- a statement the budget ran out before is not read at all: its rows say `how: "unknown"`;
- `hints` stops at the last one that fitted;
- when the index itself does not fit, the storey is `{ "omitted": "budget", "elements": [],
  "derived_walls": [] }`.

Without `--json` the human summary gains one line, counting every storey it describes (`34
element(s) on 2 storeys: …` when there are several). For `examples/two-bed.arch`:
`provenance: 34 element(s): 10 at written numbers, 0 computed, 23 relative, 1 derived; 8 derived wall(s); 3 room(s) a relation would place exactly (--json for the rows)`.

## Sources — where each element is written

`describe(src, { sources: true })` — `archlang describe plan.arch --sources --json` — adds
`sources`: for every element, the text that wrote it. A program that works out a better place for a
piece can then replace that text. It is asked for by its own option, not by `--facts`. Without it the key is absent and no other
byte changes. On a plan with storeys each `levels[]` entry has its own, and ids repeat across
storeys, so read the one beside the storey.

```sh
archlang describe examples/two-bed.arch --sources --select furniture --json
```

Two rows of `sources.elements` from that command, then the first from `examples/imports.arch`:

```json
{ "id": "bed_1", "kind": "furniture", "span": { "start": 1913, "end": 2000 }, "written_as": "statement", "placement": { "start": 1932, "end": 1973 } }
{ "id": "r_living|r_hall:open", "kind": "opening", "span": { "start": 1115, "end": 1147 }, "written_as": "open-between" }
{ "id": "bed_1", "kind": "furniture", "span": { "start": 886, "end": 924 }, "file": "lib/furniture.arch", "written_as": "statement", "repeats": true, "placement": { "start": 900, "end": 909 } }
```

| Field | Meaning |
|---|---|
| `span` | `start` and `end` in UTF-16 code units, as in a diagnostic: in JavaScript `source.slice(start, end)` is the text |
| `file` | the imported file the offsets are measured in, named as a diagnostic names it. **Absent: the source you gave.** Never use a span without reading `file` first |
| `written_as` | what the span covers: the element's own `statement`, its line of a `strip`, the `open between` clause that makes an opening, or `unknown` (a plugin's element whose statement is not found), which has no span |
| `repeats` | `true` when the statement stands in a loop or a component. The same text can make other elements, so a change to it changes them all. A row of `derived_walls[]` or `instances[]` says it too. To move one placed copy, see below |
| `placement` | the clause that places a door, window, opening or piece of furniture: `at (500,500)`, `on w1 at 900`, `in bath anchor top flush`, `against bath.top offset 600`. It is in the same file as `span`. A piece placed `against wall` or drawn with `polygon`, and every other kind, have none |

Elements that no statement of their own draws:

- **In a loop**, each copy has the span of the one statement in the loop's body.
- **In a component**, an element has the span of the statement in the component's body. For an
  element made by `place`, `sources.instances[]` gives the span of the `place` under the instance's
  name. A component called by name (`bed(3000, 300)`) has no such row: the call is not listed.
  Changing the `place` moves that copy alone when its row has no `repeats`. When it has, the `place` stands in a loop or in
  another component, and the change moves every copy made there: change the outermost `place` that has no `repeats` to move one
  whole group, or write the element out on its own.
- **A wall `walls from rooms` derives** is in `sources.derived_walls[]` by its name in
  `derived_walls[]`, with the span of the whole statement, and `repeats` when that stands in a component. Move the rooms to move it.

`--select` always keeps `sources`, and `--room` and `--zone` do not narrow it. `--level` gives that
storey's.

To write several changes back, apply them from the last span to the first, each to its own file.

The rows are charged to a step budget of their own, shared by the storeys: the plan's statements first,
then one step per row and per character of its `file`. A row that does not fit keeps its `id` and `kind` (a wall or an instance its
`name`) and says `omitted: "budget"`, as `sources.omitted` then does. When the statements
themselves do not fit, both lists are empty.

## Clearances — what each clearance rule measured

`describe(src, { facts: ["clearances"] })` — `archlang describe plan.arch --facts clearances --json`
— adds `clearances`: per storey, the figures the clearance rules measure, read through the
rules' own measures under the default ruleset, so a warning (or its absence) can be checked
from the CLI instead of re-measuring the geometry. The `furniture` rows are the exception: they
carry the catalogue's figures and no measured depth, so they cannot show whether a warning would
fire (only a missing number says it cannot). Opt-in like `symmetry`; without `--facts`
the key is absent. Lengths are whole millimetres, rounded as the messages round them. A piece drawn by its outline is
measured by that outline. It has no back, so it has no row in `wcs[]`, no `tall_unit_gap` and no `catalogue_front_mm`.
`outlines_unread: true` means the step budget left an outline out of a measure, which then says nothing of that piece.

| Key | Rule | What each row holds |
|-----|------|---------------------|
| `wcs[]` | `W_WC_SIDE_CLEARANCE` | `need_mm`; per side, `centreline_mm` to what stands there and `by` (a piece, wall or `column`; `null`: clear to the figure); `sides: null` with `unmeasured` (`wide`, `curved-wall`) when the rule does not measure the pan |
| `tall_units[]` | `W_FURNITURE_OVER_WINDOW` | per window the unit stands in front of: `covered_mm` along the span, `across_mm` into the band |
| `low_units[]` | `W_FURNITURE_OVER_WINDOW` | low units against a `sill 0` window, with the same fields as `tall_units[]`. For an outline, `covered_mm` adds the stretches within the window span that stand against the wall. A cooking surface goes in `hobs[]`. A long rectangular `island` is measured here by its body and in `hobs[]` by its plate. The key is absent when there are no low units against the glass |
| `hobs[]` | `W_HOB_UNDER_WINDOW`, `W_HOB_FRIDGE_GAP` | each cooking surface and each long `island` with a drawn hob plate. For each window band the hob reaches, `off_face_mm` measures from the wall face to the nearest solid part of the outline in that band, or to the supporting island for an inset plate. `under` says whether the hob stands against the window. For an outline, `covered_mm` and `across_mm` describe the contact when `under` is true and the part in the band otherwise. `tall_unit_gap` gives the nearest tall unit inside a side's landing |
| `doorways[]` | `W_DOORWAY_BLOCKED`, `W_PATH_TOO_NARROW` | `width_mm`, `clear_width_mm` (the connector estimate capped at a pedestrian door or cased opening on a straight, axis-aligned wall by the longest continuous span clear of columns at the threshold, within the half that opens of a `sliding` or `glazed_sliding` door, including those within 1 mm of either face. Each separately drawn leaf has its own row) and `approach` (`need_mm`, `blocked_by` with the depth left from the wall's face and `kind: "column"` for a column). `columns_unread: true` means the storey has too many columns to read or a plugin draws one with no size. For a measured cased opening wider than 1200 mm, `approach.blocked_by` is always `null`. Read `stretch.clear_mm` (longest clear gap) against `stretch.need_mm` (1200 mm), with `pieces` and any `columns` in the approach. An unread approach has `approach: null` with `unmeasured` (`garage`, `landing` for a door on a stair landing with no column in front of it, or `host`). |
| `furniture[]` | `W_FURN_CLEARANCE` | each piece of furniture (`id`, `category`, `room`) and `catalogue_front_mm`, the front clearance the catalogue lists for its category, read through the function the rule reads; the key is absent when the catalogue lists none, never `0`; the row list is absent when the storey has no furniture. It is what the catalogue lists: not a building standard, and not a finding that the piece fits. Nor does the rule say the space in front is free: `W_FURN_CLEARANCE` reports a freestanding piece standing in that depth and, in front of a kitchen sink, basin or WC, two kinds that need a wall: a washer, dryer, dishwasher, fridge or stove, and a sanitary fixture or worktop that leaves less than 330 mm at the middle of the front. It never reports a rug or other underlay, an overhead piece, a wall or a door leaf, so no warning does not mean the space is clear. A declared `clear front` at least as deep, with no `allow`, takes the number's place: `W_FURN_CLEAR_FRONT` judges that piece; with an `allow`, both rules judge it. Either way the declared depth is in `describe().furniture[].clear`. `sits` is there when the catalogue marks the piece as lying under others or off the floor: `underlay` (a rug: other pieces stand on it), `hung` (a `tv`: on the wall at the height the plan is cut at, with room for a low unit under it) or `overhead` (a wall cabinet, an extract hood). Without it, the piece is not marked, and the overlap check takes it as standing on the floor; that is no claim that it does (a `urinal` or a `whiteboard` hangs on a wall and has no `sits`). A word the catalogue does not have has none either; [`manifest --fixtures`](furniture.md#the-sizes-as-data) gives it for every word |
| `stairs[]` | `W_STAIR_NO_LANDING`, `W_STAIR_TOO_STEEP` | `run_mm`, `min_run_mm` (on a `dir up` flight of a plan that authors heights, but not on the last stop of its shaft; on a block stair whose flights cannot hold the goings whole, their run once lengthened to hold them), and per landing this storey owes, `end` (`foot`, `head`, or `turn` for a landing between a block stair's flights, its shorter leg, on the stop the climb starts from), `need_mm`, `clear_mm` and `by` (a wall, a void, `no-floor`, `own-piece`, or `landing-end` where a landing between the flights simply stops); `null` past the stair rules' work budget |

```bash
archlang describe plan.arch --facts clearances --json --select clearances
```

## Quantities — lengths, perimeters, areas and counts

`describe(src, { facts: ["quantities"], wastePct?, netFloorRings? })` — `archlang describe plan.arch --facts
quantities --json` — adds `quantities`: per storey (the top-level block is the lowest storey's,
and each `levels[]` entry carries its own), the geometric quantities an estimator reads off a
plan. They are geometry only: lengths, areas and counts measured from the shapes, never a
material, a price or a judgement of the construction. The convention of each figure is in its
field name. Opt-in like `clearances`; without `--facts` the key is absent and every other byte
of the summary is unchanged. Lengths are whole millimetres, areas m² to 2 decimals; the
coordinates in `net_floor_rings` are not rounded.

| Key | Holds |
|-----|-------|
| `walls[]` | per wall category, sorted by name: `count`, `length_centreline_mm`, `length_face_mm`, and `face_area_before_openings_m2` when the plan authors a height |
| `faces_omitted` | present only when the storey's face lengths are not measured: `too-many-edges` or `too-much-work` (the caps below), or `plan-budget` (the storey's net-area total was spent first; not the total of `lint()`'s [coverage reason](#coverage-what-lint-did-not-check) of that name) |
| `rooms[]` | per room, in source order: `perimeter_centreline_mm`, `perimeter_net_mm`, `area_net_m2` (the room's `net_area_m2`), and on request `net_floor_rings` or `net_floor_rings_omitted` (below) |
| `floor_area_net_m2` | the storey's `totals.net_floor_area_m2` |
| `waste_pct`, `floor_area_with_waste_m2` | only when a waste percentage is passed (`--waste <pct>`, 0 to 100); never a default |
| `doors[]` | `{ kind, width_mm, count }` per door kind (`hinged` when none is written) and width. Doors that write [`leaf` or `clear opening`](language-reference.md#door) have rows of their own, one for each pair of sizes, with `leaf_mm` and `clear_opening_mm` beside the width, each only where written |
| `windows[]` | `{ width_mm, count }` per window width |

The definitions:

- **`length_centreline_mm`** sums each wall's segment lengths along its centreline.
  An arc contributes its arc length. With at least three points, `close` adds the segment
  from the last point back to the first. A two-point arc has no such return.
- **`length_face_mm`** is the length of the outline of the storey's wall solid. The solid is the
  union of every wall's band, the band net area uses (ADR 0027): the centreline ± half the
  thickness, free ends and straight measured thickness changes flush at the written point,
  square caps at other junctions, a mitre at each joint of one run and
  where exactly two straight wall ends meet, true arcs on a curved run, before any opening is cut. So both faces of a wall count, an exposed end
  cap counts, and any stretch of face that lies inside another wall's solid does not: a partition
  that ends in an exterior wall stops at that wall's inner face, and two separate walls meeting at
  a corner have one outer corner, not two overlapping caps. Doors and windows do not shorten a
  face. Each piece of the outline is credited to the wall whose band edge it lies on; where two
  walls' edges coincide (a cap flush with another wall's face), to the wall written first.
- **`face_area_before_openings_m2`** is, per wall, its share of `length_face_mm` times its own
  resolved height, summed per category; no opening is deducted. Reported only when the plan
  writes a `height`, `sill` or `head` clause somewhere (the same rule as for opening heights), so a plan that
  authors none never reports an area from a default height.
- **`perimeter_centreline_mm`** is the perimeter of the room's own shape: a rectangle's four
  sides, a `room polygon`'s ring, a `room circle`'s circumference.
- **`perimeter_net_mm`** is the perimeter of the room's net floor, the region whose area is
  `net_area_m2`: the room less every wall band. A wall on the room's edge moves that edge to the
  wall's face; an edge with no wall stays where it is; a wall standing free on the floor adds its
  outline. A doorway does not break it.
- **`net_floor_rings`** gives that same floor boundary in `quantities.rooms[]` with
  `archlang describe plan.arch --facts quantities --json`. In the library, request
  `describe(source, { facts: ["quantities"], netFloorRings: true })`. Each ring is a closed
  list of directed edges in mm. A line has `t: "line"` and endpoints `a` and `b`. An arc has
  `t: "arc"` and an `arc` with those endpoints, `center`, radius `r`, and `start` and `sweep`
  in radians. On the page, clockwise rings enclose floor and counterclockwise rings enclose
  holes. Sum the signed areas of all rings, including circular segments, before converting
  mm² to m² and rounding. A full circle can be one arc whose endpoints coincide and whose
  sweep is 2π. A wall can leave a thin circular segment bounded by several short arcs and a chord.
  A wall crossing a room can leave several separate floors. Where a hole touches the outer
  boundary at a point, a single walk can visit that point twice. Keep walking to the end of the list.

  The walk joins endpoints up to and including 0.015 mm apart, using the first matching point.
  A line or short arc whose ends merge drops out. A straight side can still span several
  edges where wall bands meet it, so counting edges can overcount sides.

  An empty list means no floor remains. When the list is absent, check `net_floor_rings_omitted`.
  The value `net-area` means the net measurement is missing. With `budget`, a work limit
  stops the boundary calculation. The reader measures areas, perimeters and wall faces first.
  With `inconsistent`, the pieces fail to close or their signed area disagrees with the measured
  floor before rounding. Joining nearby endpoints can cause this even when both figures round
  to the same hundredth of a square metre. In both cases the measured net area remains available.
- **`floor_area_with_waste_m2`** is `floor_area_net_m2 × (1 + waste_pct / 100)`, taken on the
  printed hundredths, so `45.05` with `--waste 10` gives `49.56` (4505 × 110 / 100 = 4955.5,
  rounded half up).

A T-joint, as a fragment: the partition's band runs into the exterior wall's solid, so its faces
stop at the exterior wall's inner face, and the exterior wall's inner face is broken by the
partition's thickness.

```arch static
wall exterior  thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
wall partition thickness 100 { (3000,0) (3000,4000) }
```

Here `length_centreline_mm` is 20000 (exterior) and 4000 (partition). The outline is the outer
rectangle, 2 × (6200 + 4200) = 20800, and two holes, each 2 × (2850 + 3800) = 13300; the
partition's share is its two faces, 2 × 3800 = 7600, and the exterior wall's is
20800 + 2 × 13300 − 7600 = 39800.

Exact, or omitted, as net area is: the outline is measured by the same closed-form boundary
walk, every crossing computed exactly, no sampling and no bounding box in a figure. A storey
with more than 8,000 band edges, or whose walk would cost more than net area's work cap, reports
`faces_omitted` and no `length_face_mm`; a room whose net area would be omitted under ADR 0027's
caps has no `perimeter_net_mm`. Both are charged to the storey's net-area total (the one
`net_area_m2` is held to), after every room's area and the faces last: past it a room has no
`perimeter_net_mm` and the storey reports `faces_omitted: "plan-budget"`, so the walls never take
a room's share. (`lint()`'s coverage reason `plan-budget` is another total: the steps of its rules over all storeys.) No shipped plan comes near either.

`archlang takeoff plan.arch --format csv|md [--waste <pct>]` adds `area_centreline_m2` to each quantity room, from the same storey’s `rooms[].area_m2`, and writes the result as a table (Markdown by default). The CSV has one row per figure. Its first six columns are
`level,section,item,width_mm,field,value`. A multi-storey
plan is taken off storey by storey (`level` set, the top-level repeat left out). `--json`
reports the same room fields in `quantities.rooms[]` and in each `levels[].quantities.rooms[]`.
If any wall on any storey declares `status`, the CLI and the Playground's Takeoff tab split
each wall category on each storey into **existing, demolish, new**, in that order in Markdown
and JSON. Empty groups are skipped. Unmarked walls count as `existing`. The wall table and
CSV append `status` as the last column. CSV leaves it blank for other sections. Without any
status declaration the wall table and the CSV have no status column.

If any door writes `leaf` or `clear opening`, the doors with the same sizes are counted together, and the door table and the
CSV gain a `leaf_mm` or a `clear_opening_mm` column (in the CSV after `value`, before `status`), each only where a door
writes it. Without these, the CSV keeps its six columns.

A demolition row gives the count and original centreline length only. Existing and new walls
share one exposed outline before the faces are credited to each group. Demolished walls
contribute no faces or floor area. `describe --facts quantities` continues to report the
standing walls by category.

For a worked comparison of two revisions, see [Reconcile a remodel](https://github.com/ChanMeng666/archlang/tree/main/tools/remodel).
It checks CSV measurements against the room facts and individual wall runs, including the two demolished partitions.

Use `takeoffCsv(takeoffSummary(source))` for the CLI's CSV including any demolition rows.
The library’s `takeoffCsv` reads `rooms` alongside `quantities` for a single storey. Passing
only the quantity block as `{ quantities }` leaves the centreline value empty when the block lacks it.

```bash
archlang describe plan.arch --facts quantities --waste 10 --json --select quantities
archlang takeoff plan.arch --format csv > takeoff.csv
```

## Stairs — the treads and risers each stair draws

`describe(src, { facts: ["stairs"] })` — `archlang describe plan.arch --facts stairs --json` —
adds `stairs`: per storey (the top-level list is the lowest storey's, and each `levels[]` entry
carries its own), every stair in source order with the treads and risers its drawing climbs on.
These are the counts the plan already draws: one tread per 280 mm of a flight's run, rounded, at
least two, whatever the storey height, or one fewer than the [`risers` the flight writes](language-reference.md#vertical-circulation--stair-elevator-escalator-v121). The 3D preview builds its steps on the same counts, and
`W_STAIR_RISER_TOO_HIGH` judges the same riser, so a figure here is never a second count. Opt-in
like `quantities`; without `--facts` the key is absent and every other byte of the summary is
unchanged. A storey with no stair reports `[]`.

| Key | Holds |
|-----|-------|
| `id`, `dir` | the stair's id and its `dir` on this storey |
| `treads` | every flight's treads, summed |
| `risers` | every riser the stair draws: each flight's, plus those drawn across its winder landings |
| `riser_mm` | The height climbed divided by `risers`: the storey height, or the sum of the storey heights up to the next stop where the storeys between do not draw the stair. Given to 0.001 mm, equal on every flight. Present on a `dir up` stair when the plan states any height, including a wall height, door head or window sill anywhere in the plan. An unstated storey height defaults to 3000 mm. |
| `riser_omitted` | `no-stop-above`, in place of `riser_mm`: the stair comes up from a storey below and is drawn `dir up` here, but no storey above draws it (`W_STAIR_DIR_MISMATCH`) |
| `flights[]` | per flight, in climbing order: `treads`, and `risers`, one per tread plus one at its head onto the landing or the floor above |
| `landings[]` | Each landing in climbing order (none on a straight stair). `risers` counts the risers across it, 0 on a level landing or n − 1 for `winders n`. The preceding flight's head riser steps onto the landing. Winders at the end of a stair count n risers, including the last step onto the floor above. Winder landings also give `winders` and `walking_line_going_mm`. `after_riser` counts risers from the foot of the climb to the landing or its first winder. Where `riser_mm` is present, `level_mm` adds that many unrounded risers to the storey's `heights.elevation`, then rounds to 0.001 mm. Otherwise `level_omitted` is `"no-height"` for an upward stair in a plan with no stated heights, or `"dir-down"` for every downward stop, even on the lowest storey. It is `"no-stop-above"` where `riser_omitted` is, and `"skips-storey"` on a stair that passes a storey which does not draw it: `riser_mm` is there, but not which storey the landing belongs to. |
| `under_roof` | only on a stair that arrives on this storey under a roof with planes, its own storey's or [that of a storey below](#an-attic-under-a-lower-storeys-roof): the least clear height, to 0.001 mm, at its head (along the edge where its top step meets this floor, across the flight's width) and over its footprint, and `roof_level`, the storey the roof is written on (0 on a plan with no `level`); see below |
| `clear_height_omitted` | `slab-above-too-thick` in place of `under_roof` when the stair arrives under a roof but the slab above prevents measurement |
| `under_roof_omitted` | `roof-outline`, in place of `under_roof`: a roof with no planes (an eaves outline) keeps a lower storey's roof from the stair. `roof-not-carried`: a storey between the stair's and the roof's writes no `height`, so how far the roof is above this floor is not known |

A stair arrives on a storey when the stop of its id on the nearest storey below is `dir up`, or, with none,
when it is drawn `dir down` there. On the lowest storey, or on a plan with no `level`, that is a stair drawn
`dir down` that no storey above draws: it climbs from a storey you did not draw. The storey's own roof is read first, on the same
terms as one below, so a roof gives the same figure on whichever of the two storeys it is written. `under_roof` reads the record `describe --facts headroom` reads: floor past
the line where the roof meets this floor counts 0. Both the head and the flight are capped at the reported
`clear_height`. Under another floor, if that figure is missing, the storey's written `height` sets the
limit, including a height inherited from the plan. The 3000 mm default sets no limit. If the slab above
leaves no clear height and the storey writes no `clear`, an otherwise measurable stair has no
`under_roof`. The stair itself carries `"clear_height_omitted": "slab-above-too-thick"`, the same
reason as the storey's `heights.clear_height_omitted`. This key means there is a roof over the
stair but the clear height cannot be measured.
Under a roof that declares no lining above this floor the height is read to the
roof's outer surface, so it is an upper limit: the keys are `head_at_most_mm` and `flight_at_most_mm`, with
`unlined: true`, and the clear height is less by the roof's build-up. A declared lining gives `head_mm` and
`flight_mm`. `past_line: true` says the stair or the void over it goes more than 1 mm past that line
(`W_STAIR_PAST_ROOF`), and `past_mm` how far the farther of the two goes, to 0.001 mm (past two lines, the
greater distance). Where a [wing's roof](#a-wings-roof-against-the-main-roof) runs into the roof over the stair, the
height is of the higher of the two, as in the headroom fact. Where that wing's roof is read by a lining of its own beside a
main roof with none, the keys and `unlined` stay the main roof's, and under the wing the height is already to the
finished lining. A stair under a roof with no planes (an eaves outline), of its storey or one between, that
keeps a lower storey's roof from it has no `under_roof` but `"under_roof_omitted": "roof-outline"`, the reason
the headroom fact gives a room there. A stair two roofs stand over, or one some of which no single roof covers, reads
`{ "omitted": "overlapping-ceilings" }` or `{ "omitted": "partly-uncovered" }`.

A roof with hips (`edges`) or a `roof polygon` with planes is read by its faces, on the stair's own storey or a lower
one, though [a room under a lower one](#an-attic-under-a-lower-storeys-roof) is not. The faces must cover the whole stair
and the void over it (`partly-uncovered` where they do not: a hipped lining ends at the inner wall faces). `past_line: true` then says some of the stair or its
void is where the roof is below this floor, with no `past_mm`. A [wing's roof](#a-wings-roof-against-the-main-roof) that runs into this one is run in, the higher of the two read. Where a roof beside it may run in over the stair and is not worked out (its valleys cross a hip, a third roof is in the way, one of the two is a `polygon`), the reason is `partly-uncovered`. Where the roof is on a lower storey and one between writes no `height`, the reason is
`"under_roof_omitted": "roof-not-carried"`, whatever the roof's form.

When the step budget runs out, each unread arrival has `under_roof: { "omitted": "budget" }`.
The tread and riser counts remain available. Storeys share the roof measurement budget in
level order. With `--level N`, only that storey's arrivals are measured, still using the roofs
and stair stops below it. At the budget's edge `lint` and `describe` can differ. `lint` reads the roofs and the
stairs under a meter each, `describe` both under one, so one can finish where the other stops.
`W_STAIR_HEADROOM_LOW` judges the roof before applying the storey's cap (below). On the plan of issue #1878 the stair at y 5000 to 5900 under a 50° gable reads
`{ "roof_level": 2, "unlined": true, "head_at_most_mm": 229.28, "flight_at_most_mm": 229.28 }`. The playground's
`describe` (`describeWithoutClearHeights`) does not read the `stairs` fact.

`walking_line_going_mm` is a winder's going on the walking line: the quarter arc of radius
`width / 2` round the landing's inner corner, divided by its winders, to 0.001 mm. The winder lines fan
from that corner at equal angles, so every winder takes an equal share of the arc. It is the same
arc `W_STAIR_TOO_STEEP` credits a winder landing with. On `examples/turning-stair.arch` the stair
draws 6 + 5 treads, 7 + 6 risers and 13 risers of 211.538 mm up its 2750 mm storey. A 1000 mm
wide stair with a `winders 4` landing gives `walking_line_going_mm: 196.35`.

`after_riser` and `level_mm` say where a landing between storeys is. The rise is shared by the risers
drawn, and those follow from each flight's run where it writes no `risers`, so two flights of 1560 mm up a 2350 mm storey draw
7 + 7 risers and put the landing after riser 7, 1175 mm above the lower floor, whatever the building
has (issue #2261); with `datum level` on the storey above, that is −1175. `level_mm` is measured as
`heights.elevation` is, so on a raised storey it is not the height above that storey's floor. A
landing of winders a stair ends on has no flight after it: its last riser is the one onto the floor
above. On `examples/turning-stair.arch` the landing comes after riser 7 of 13, at 1480.769 mm.

For example, take a `dir down` stop on the lowest storey with flights of 1000 and 1400 mm in
climbing order. They draw 4 and 5 treads, hence 5 and 6 risers including each flight's head riser.
The landing still has `after_riser: 5` and `level_omitted: "dir-down"` even when the plan shows
no lower storey. On a `dir up` stair with the same runs and a 2750 mm rise, the landing stands
5 × 2750 / 11 = 1250 mm above its floor. A wall ending at that height leaves the landing clear.
A wall extending above it can obstruct the landing.

`W_FURNITURE_ON_STAIR` uses those same risers, including any written on a flight.
In this example 2000 mm of headroom starts at riser 8, halfway up the second flight.
Furniture can stand under the high end right up to that line.

`W_STAIR_SIDE_ENTRY` and `W_SWING_OVER_STAIR` count the same risers on a turning stair,
written or not, so a door and a piece of furniture meet the flight at one boundary.

`W_STAIR_TOO_STEEP` judges a run against the shortest run that climbs the storey and counts treads
only on a flight that writes `risers`, or one of a turning stair too short for the two treads any flight draws, so its verdict and these counts can disagree: a 2900 mm flight up a 2700 mm
storey passes it and draws 10 treads and 11 risers of about 245 mm. On a turning stair the
count of a flight can be written (`flight … risers <n>`); otherwise it follows from the drawing. The smallest going at a winder's inner stringer,
and the 2h + a rule, which needs a code's figures, stay with downstream checks such as
`stair_check.py` (§ Tools built on `describe`).

```bash
archlang describe house.arch --facts stairs --json --select stairs
```

## Headroom — floor by clear height under a sloped ceiling

`describe(src, { facts: ["headroom"] })` — `archlang describe attic.arch --facts headroom --json` —
adds `headroom`: per storey (the top-level object is the lowest storey's, and each `levels[]` entry
carries its own), every room in source order measured under the declared roof lining of that storey
(`roof overhang … ridge|rise|edges … pitch … ceiling <mm> [slope <rise/run>] [flat <mm>]`, § `roof` in the
[language reference](language-reference.md)), or, where that storey has no roof over the room, under
the roof of a storey below ([An attic under a lower storey's roof](#an-attic-under-a-lower-storeys-roof)).
Opt-in like `stairs`; without `--facts` the key is absent and every other byte of the summary is unchanged. It draws nothing; the drawing option
`--overlay headroom` (`compile(src, { overlays: ["headroom"] })`) draws its `lines[]` on each
storey's plan, each labelled with its height where a label fits. It also draws the roof's ridge, which
has no label: on the roof's own storey, and on each storey above that the roof covers, over the rooms
read under it. The overlay names omitted and `unlined` rooms with `W_HEADROOM_NOT_DRAWN` and changes no figure here.
For `no-lining`, the overlay skips rooms that read as open to the sky (a terrace, a deck, a “Roof garden”).
It names the others, including a “Winter garden”, if another room on the storey was measured under a
finished roof lining, even within a single height band. A hint quotes a known `clear_height` because
that figure alone cannot tell you whether the storey's flat ceiling covers the room.
`roof-demolished` is reported on the same terms, and no line is drawn from the old roof.

For `slab-above-too-thick`, the overlay also names a terrace, veranda or deck when a lining's
bounding box overlaps the room's box or a roof is carried up to the room from below. Without either,
the open-air room is skipped. The hint suggests raising this level's `height` or reducing the `slab`
on the level above. A known `clear` on this level restores the measurement but leaves `W_STOREY_TOO_LOW`.

If no room was measured under a finished lining, the overlay still warns when the storey has a standing
roof plane of its own or a roof carried up to a room from below. Bands under a carried roof's outer
surface give only upper limits, so this rule still applies. Even a pitched entrance canopy is enough
to warn that the hall is unmeasured. An eaves outline alone is insufficient. When an outline hides a
roof below, the warning still identifies the outline (`roof-outline`), even under a slab that leaves
no clear height. A lower roof that cannot be carried up keeps its `roof-not-carried` note too.
The slab check comes before the shape check. A round room or a room with an arc edge therefore
reads `slab-above-too-thick` when the slab prevents measurement. Otherwise, on a roofed storey with
no measured lining, the overlay names each indoor curved room for its shape (`curved-room`).
In other cases it names a curved room where a lining's box or a lower roof reaches it.

Once the measurement runs out of steps, the remaining rooms read `budget`. The overlay warns about the budget
where a lining's box or a lower roof may reach the room. It cannot tell which of those rooms lack a lining.
If the separate scan for measured rooms and roof planes runs out of steps, the overlay skips the
storey-wide warnings. Warnings based on a roof reaching an individual room still apply.
Like every storey fact, `headroom` is absent from a plan that does not resolve (any error).

On a hip roof, each sloping lining ends at its actual hips or flat collar. The room is clipped
to those edges and measured perpendicular to the contour lines. The headroom overlay and
WoFlV use the same measurement. For example, take a 9000 × 7000 mm centreline rectangle with
400 mm walls and one room. With `roof overhang 400 edges eave eave eave eave pitch 37 eaves 1250 ceiling 1340 flat 2240`,
the floor measures 56.76 m². The 2 m contour lies 875.85 mm inside each inner wall face,
enclosing 33.20 m². The remaining 23.56 m² count at half weight, giving 44.98 m².
These figures apply on the roof's own storey. An attic above a hip roof reads
`roof-not-carried` when the roof reaches that floor.

The clear height at a point is the lining's height there, vertical and above the storey's own
finished floor, so a `datum` moves none of it. Where another storey stands above, the lining is capped
flat at the `clear_height` that `heights` reports. If the floor above gives no `slab` and there is no
`clear_height`, the `height` written on this level or inherited from the plan caps the lining.
The default 3000 mm sets no cap. A slab that leaves no clear height prevents measurement unless
the storey writes its own `clear`. The thresholds are 1.00 m and 2.00 m
(`thresholds_mm: [1000, 2000]`). A point exactly at a threshold, including a flat cap there, is in the upper band. The floor
is measured between finished faces: the room's shape clipped to the lining (which stops at the
bearing walls' inner faces), less every wall's band and every `void` of the storey, overlaps taken
once. Two rooms either side of a 100 mm partition each lose 50 mm along it.

A chimney drawn with one closed `wall` statement also excludes the floor inside the ring. Its outside must lie wholly in one room. It may touch
another room, but must take no more than half of its own, and have no door, window, opening or room
inside. A wall that carries a roof with a lining (`ceiling`)
or surrounds that roof's bearing ring is never a flue. A roof with no lining on the ring, such as a chimney's cap,
changes nothing on its own storey. A cap that rises past the storey above still counts there as a roof the ring carries,
so a ring drawn on that storey round the same flue is not recognised. A recognised flue contributes no area
and no contour lines.
This area calculation accepts an `exterior` wall or an unwritten height, while the 3D preview opens a roof only for a non-exterior ring with a written height that clears the full roof thickness, standing free or built on an exterior wall and at most 1,200 mm wide.

The rule does not recognise a ring made of several walls, a chimney written only on the storey
below, or a solid ring whose inside closes up. A solid ring has no enclosed floor to distinguish
it from ordinary brickwork. Its wall band already removes its footprint, so it triggers no
separate WoFlV check.

`floor_m2` plus `uncovered_m2` and `no_headroom_m2` is `net_area_m2` less the union of any
voids and enclosed interiors on that floor. Areas are horizontal and exact (no sampling),
summed unrounded and each rounded once to 0.01 m². Each band is rounded on its
own, so the three printed bands can miss the printed `floor_m2` by 0.01 m²; a reader that totals or
weights them (a schedule, a counted area) works from the unrounded figures, not from these.

| Key | Holds |
|-----|-------|
| `id` | the room's id |
| `unlined` | `true` when the surface is the outer one of a lower storey's roof, not a lining: every height is then an upper limit |
| `floor_m2` | the covered floor between finished faces |
| `bands` | `from_2_m2`, `from_1_to_2_m2` and `under_1_m2`, which sum to `floor_m2` before rounding |
| `no_headroom_m2` | floor past the line where a lower storey's roof meets this floor, in no band; present only when it rounds to at least 0.01 m² |
| `uncovered_m2`, `uncovered_reason` | floor of the room no lining covers, and why: `no-lining`, or `roof-junction` (past that line, where another roof stands against the eaves), or an array of both; present only when it rounds to at least 0.01 m² |
| `uncovered_by_reason_m2` | only when `uncovered_reason` is an array, an object with the area in m² under each key, `no-lining` and `roof-junction`. Each figure rounds independently, so their sum can differ from `uncovered_m2` by 0.01 m² |
| `lines[]` | each boundary between two different bands, and at `threshold_mm: 0` the line where a lower storey's roof meets the floor: `threshold_mm`, `from` and `to` (mm, plan coordinates, to 0.01 mm), ordered by threshold, then `from.x`, then `from.y` |
| `omitted` | instead of every figure, why the room is not measured: `slab-above-too-thick` (the slab above leaves no clear height and the level writes no `clear`), `no-lining` (no lining over it), `roof-demolished` (no lining over it, and the only roof of its storey over it is marked `status demolish`), `roof-outline` (no lining over it, and a roof with no planes, of its storey or one between, keeps a lower storey's roof from it), `roof-not-carried` (a lower roof reaches this storey but has a nonrectangular patch), `curved-room` (a circle or an arc edge), `curved-wall` (a wall with an arc near it), `overlapping-ceilings` (two roofs' linings over the same floor), `out-of-range`, `floor-offset` (the room writes a `floor_offset` other than 0, and the headroom is measured from the storey floor), or `budget` |

A line is where the lining crosses a threshold inside a sloped patch, or a seam between two patches
whose sides fall in different bands (a flat collar at exactly 2.00 m beside its slope). A room's
own edge, a wall, a void and a seam between patches of one band carry none, so a ridge at exactly
2.00 m draws no line and a room wholly under a collar at 2.00 m has none. A room with no lining is
never reported as zeros. On the 6 m × 4 m test room of the sloped-ceiling design (45° from a
0.50 m kneewall) the bands are 12, 8 and 4 m² with lines 0.50 m and 1.50 m in from each long wall;
raising the lining 0.50 m gives 16, 8 and 0 m².

### Under a wall dormer

Between a `dormer`'s two sides the ceiling is the higher of its lining and the main one. Under the attic with a shed dormer of
the [language reference](language-reference.md#roof--the-eaves-projection-line-v129) the dormer moves about 2.4 m² to the
upper band, from 47.92 to 50.31 m², and the 2.00 m line runs along both sides of it. A dormer with no
`ceiling` leaves the floor from the inner face to where the two roofs meet in `uncovered_m2`, `no-lining`: 4.11 m²
there. The roof's own `ceiling` measures nothing in that part, since the main roof is not there.

### A wing's roof against the main roof

Where two `roof overhang`s of one storey declare their planes and the wing's wall ring shares more than
1 mm of centreline with the main one, the core works out the two valleys: the lines where the declared planes have the same
height. In the strip the wing's wall centrelines run on in, the ceiling is the higher of the two
linings, so floor near the main eaves can move to a higher band. The 2.00 m line then turns at the
strip's side, where the wing's lining stands above the main one. Each roof is read as declared when:

- the wing's ridge is as high as the main ridge or higher, or its eaves run under the main eaves;
- a valley would end outside the main roof's face, for example past its verge, or cross a courtyard in it;
- a third roof stands over the junction, or the parts two wings take from the main roof overlap;
- a wall dormer of the wing runs in over the main roof's eaves where the main roof comes up above the wing's beside it, or
  where a dormer of the main roof reaches under the wing as well. A room both linings would then cover reads
  `overlapping-ceilings`;
- (the linings only) either roof has no `ceiling`, or the wing's lining is still the
  higher one where the main lining ends, on any part of the strip: at that lining's own ridge, the far wall,
  or the wall of a recess or a courtyard.

A wall dormer of the main roof may end under the wing's roof, or run through the whole of it. Three planes then stand over
one floor and the highest is the roof: the wing's valley runs on along the dormer where their planes meet, and where the
dormer's side stands above the wing, or the wing's above the dormer, there is a step. The linings are read in the same way.
On a lined main roof a dormer with no `ceiling` leaves the floor `no-lining` where its own roof is the highest of the three;
where the wing's is, the ceiling is the wing's lining.

The last case can turn on one millimetre. A mono-pitch wing's lining rises toward the main roof, so its `ceiling`
decides where the two would meet. With a wing `rise down pitch 10 eaves 2000 ceiling 1254` beside a main lining `ceiling 1340 flat 2240`
at 37°, the wing's lining is 0.43 mm above that collar where the main slope reaches it, and it is still rising: the two never
meet, and the hall is measured under the main lining alone. At `ceiling 1253` they meet and the higher one counts,
which moves about 4.72 m² of the hall from the 1 to 2 m band to the band above it. A gable wing's lining does the same when its
highest point passes the top of the main lining. To join them, lower the wing's `ceiling` (a gable's `flat`) or raise the main
`flat`. Where an opening's head stands above the main lining there and a mono-pitch wing's lower lining would clear it,
the hint of `W_OPENING_ABOVE_LINING` gives the `ceiling` to write.

An attic above reads the two roofs joined in the same way ([An attic under a lower storey's roof](#an-attic-under-a-lower-storeys-roof)).
`roofValleys(ir)` gives the lines and both roofs'
surfaces for one storey of `resolvePlan()`; `RRoof.surfaces` stays as declared. If the storey runs out of steps, the
result has `budget: true` and no meeting.

### An attic under a lower storey's roof

A `roof overhang` whose roof and lining patches are all axis-aligned rectangles can also serve as
the ceiling of the storeys above it. The surface is lowered by the difference of the two floors' elevations, the sum of the
storey `height`s between them. It carries only when every storey from the roof's up to the one below
the room writes its `height` (its own, or the plan's). The default 3000 mm cannot establish how
high the roof stands above the room.

- **Hips and other nonrectangular patches.** If the lower roof covers the room and rises above
  this floor, but any patch fails the rectangle test, `headroom` omits the room with
  `roof-not-carried`. WoFlV withholds the count for `coverage` and gives the same reason in
  `withheld_by`. The headroom overlay points to the roof with `W_HEADROOM_NOT_DRAWN`.
  `carriedRoofs()` supplies no surface or floor line for this roof. Lint checks that use
  carried roofs, including `W_ROOM_PAST_ROOF` and `W_STAIR_PAST_ROOF`, have no such line to check.
  Their silence gives no assurance of headroom.
- **Wall dormers.** A roof with a [dormer](language-reference.md#roof--the-eaves-projection-line-v129) is
  carried as though it had none while the dormer's surface stays at or below this floor. Where it rises
  through it, a dormer's own `ceiling` above the floor gives the finished height between its sides,
  up to where it meets the main surface. This holds even when the main roof has no `ceiling`.
  Outside that lining, the bare roof gives an upper limit. A room or stair wholly under the dormer
  lining gets finished heights. One extending under the bare roof keeps the `unlined` flag.
  A garage door lift reads the surfaces over its panel.
  Along a side past the main roof's line, a line at 0.00 m parts the dormer's floor from the floor
  with no headroom. Where the main lining is read and the dormer declares no `ceiling`, the floor under the
  dormer is `uncovered_m2`: its height is not known, so the 0.00 m line has no stretch there and
  `W_ROOM_PAST_ROOF` offers no fix that would take it away.
- **Which surface.** The declared lining, where it rises above the upper floor. Otherwise the roof's
  outer planes. Where the room uses any of those planes it is `unlined`, since the roof thickness
  is unknown there. Its bands and the 1.00 m and 2.00 m lines are upper limits. When the lining does run on past the floor, end the lower
  storey's flat ceiling with `clear <mm>` on its `level` instead of the roof's `flat <mm>`.
- **Which rooms.** The search is per room: its own storey first, then each storey below, and the first
  with a roof over the room settles it. A roof marked `status demolish` does not count;
  where it is the only one of the room's storey over the room, and none is carried up, the room reads `roof-demolished`.
  A roof that stays over part of the room, or an old roof that is a storey lower, leaves `no-lining`. An `overhang` counts by its wall ring, not by its eaves, and a
  `polygon` only when it covers the whole room, by itself or together with others of its storey.
  A roof on the room's own storey with planes and no lining ordinarily gives `no-lining`.
  If an eaves outline hides a roof that would otherwise be carried up, `roof-outline` takes the place
  of `no-lining` or `slab-above-too-thick` and `W_HEADROOM_NOT_DRAWN` points to the outline.
  The outline leaves a `curved-room` result alone. When a slab prevents measurement, even a round
  room skips the shape check, so the blocking outline can replace the slab reason there too.
  Where an unwritten storey height prevents the carry, the outline hides no roof. A `polygon` roof does not carry.
- **The 0 m line.** Where the surface meets the floor, reported at its true position when the room
  reaches to within 1 mm of it. Floor past it is `no_headroom_m2`.
- **Another roof at the eaves.** Where another roof of the lower storey stands against part of the
  eaves wall and rises above the upper floor (or has no planes to tell), the space past the line may be
  open into it. That stretch has no line, and its floor is `uncovered_m2` with the reason
  `roof-junction`.
- **A wing's roof that runs into it.** Where that other roof is a wing's and the two
  [meet at valleys](#a-wings-roof-against-the-main-roof), the stretch is no junction: the ceiling is the higher of the
  two roofs, also further in, up to where the valleys end. The wing is read by its lining, between its wall centrelines,
  where that rises above this floor, and by its outer planes, between its outer wall faces, where the main roof is read by
  its own and the wing has no such lining. The 0 m line then follows the wing. Under the wing's overhang, outside those
  faces, the main roof is read, so the height given there can be too low and is never too high. `headroom`, `woflv` and the `under_roof` of a stair read this
  surface. The stretch stays a `roof-junction` in the cases listed there, and where the main roof is read by its lining
  and the wing's lining does not rise above this floor. The wing's outer roof may do so, but how high the ceiling under
  it is, nobody has said. `W_ROOM_PAST_ROOF` and `W_FLOOR_UNASSIGNED` read this surface too, and say nothing about a
  stretch that stays a junction. With `--overlay headroom` the wing's ridge is drawn on over the main roof's floor to
  where the valleys meet, as on its own storey. It can continue beyond a room or appear on a floor with no rooms.
  The overlay keeps the ridge over the rooms and uses the attic's standing exterior walls to extend it.
  The shoulders of a T leave the floor between them open. Two closed outlines sharing a wall along the
  wing's path form one continuous floor. A closed outline strictly inside another can leave a courtyard
  gap in the extension.

  With only two straight gables, the line can extend as far as both gables run. Wall fragments on opposite
  sides of a gap can limit the extension to the inner face of the thickest fragment on that line.
  An open wall or a wall along the ridge cannot by itself trim the ridge over a room.

  The overlay can shorten a room run at the exposed end of a wing. The wing must reach the
  end wall from one main roof. Every standing exterior wall on the attic floor must form a
  simple closed outline with sides parallel to the plan axes. The ridge line must cross each
  outline twice, clear of its parallel sides, with floor between the two inner faces. The
  stretches inside the outlines must meet end to end at shared wall centrelines and contain
  the main ridge between them. A gap or courtyard rules this out. Beyond the outer face of the
  end wall, the line must touch no standing wall of any kind, even beyond the end of the room.
  Openings leave the wall in place for this check.

  Where two roof patches divide a room, touching stretches of its ridge count as one run.
  Exactly one room run may extend outward past the inner face, and it must cross both faces.
  A room edge along the ridge on that outward stretch, or two rooms meeting in the wall,
  prevents the trim. Room boundaries farther indoors do not. The new end starts at the inner
  face and follows any crossing walls built against it to their far face. The usual gaps for
  text and stairs then apply. If less than 10 mm remains between the trimmed end and a
  text, that piece drops out even when it is the only part left in the room.

  There is no extension if the attic has its own roof (even an outline), a curved exterior wall or a
  sloping exterior corner. A slanting exterior wall also prevents the extension except for one straight
  front between open gables. It must cross the ridge clear of both ends and run at least as far across
  it as along it. When the wall reading is uncertain or exceeds its work budget, the room reading stands.
  If an extension would hide a short end between two labels, the overlay keeps the original room strokes.

  On a main house 10 m × 8 m with 300 mm walls, both roofs at 45°, `eaves 1500` for the main one and `eaves 2600` for
  a wing 5 m wide, the storey `height 2600`, the attic has 24.01 m² from 2 m, 21.70 m² from 1 to 2 m and 17.70 m²
  under 1 m.
- **The wall a room shares with the wing.** Where one room goes on from under the main roof to under the wing, the
  ceilings on the two sides of that wall may differ. Where one side has no headroom and the other has, the 0 m line runs
  along it, and with it each line the other side's height is at or over.

The receiving storey's `clear_height`, written or derived, caps the carried surface even on the top
storey. With another floor above, the same fallback to a written `height` and the same
`slab-above-too-thick` omission apply as for a lining on the room's own storey. On a
9 m × 7 m house with 400 mm walls, a 37° gable with `eaves 1250` and a storey `height 2570`, the attic
floor meets the roof at y 1551.70 and 5448.30: 1320 / tan 37° in from each outer wall face.
`carriedRoofs()` gives the surfaces, lines and junctions of each roof by itself for the storeys of `resolvePlan()`: a
wing's stretch is a junction there.
Pass an optional callback as `carriedRoofs(storeys, onBudget)` to distinguish a skipped storey from
one with no carried roof. For each storey that runs out of steps, the function returns no records
for that storey and calls `onBudget` once with its zero-based index in `storeys`, in ascending order.
If the callback throws, the walk stops and the exception propagates to the caller.

### The headroom over a sectional door

A `garage` door that writes [`lift`](language-reference.md#door-kinds-v125) reports how much room is above it
without asking for the `headroom` fact: `doors[].lift.headroom_mm` is from the head of the opening to the lowest
point of what is above, **over the whole area the open panel takes** (the door's width by `overhead_depth_mm`; for
`lift vertical`, the line of the inner wall face). Under a roof that falls into the room that point is at the far
end of the panel, not at the door.

```arch
plan "Sectional door in a gable" {
  units mm
  height 5775
  wall id=shell exterior thickness 240 { (120,120) (5430,120) (5430,8880) (120,8880) close }
  room id=hall at (120,120) size 5310x8760 label "Hall"
  door garage id=gate at (2775,120) width 3500 wall shell lift standard head 3500
  roof overhang 300 ridge y pitch 45 eaves 3000
}
```

The jambs stand 1025 in from the outer wall faces, where the roof is 3000 + 1025 = 4025 high, so
`headroom_mm` is 525, with `headroom_to: "roof"` and `unlined: true`.

`headroom_to` is what was measured to, the first of these that the plan states:

| `headroom_to` | |
| --- | --- |
| `ceiling` | a declared lining (`roof … ceiling`) |
| `roof` | the outer face of a pitched roof. Rafters and build-up are not in the plan, so `unlined: true` marks the figure as an upper limit. Also a flat roof's written top (`eaves`), where there is no `clear_height` and it is below the wall's written height, or no wall height is written |
| `clear` | the storey's `clear_height`; also before a roof whose `eaves` nobody wrote |
| `wall` | the height of the door's wall, where it or its storey's `height` is written |

- Where a lining covers only part of the area and the roof the rest, the lowest point of the two is taken, with
  `unlined: true`. A second roof that is lower than the lining is read the same way.
- The eaves of the building next door are not above the panel: past the walls it follows, and those of a wing that
  runs into it, a `roof overhang` is left out where another building's roof or outline covers the floor. Where none does,
  as over a garage drawn under the main roof's deep eaves, the eaves are what is above.
- Where a room on the storey above has floor left over any part of the panel after cutting out its `void`s,
  a roof or lining written on this storey is read no higher
  than the storey's `clear_height`, or its written `height` without one (`headroom_to: "wall"`). With neither
  written there is no figure (`no-height`). The same applies when the slab above leaves no clear height
  (`heights.clear_height_omitted` is `slab-above-too-thick`).
- On an upper storey with no pitched roof of its own over the area, the roof of a storey below is read where it is
  [carried up over it](#an-attic-under-a-lower-storeys-roof), to the outer faces of its walls. Here the storey's `clear_height` does not wait
  for the roof to be missing: the lower of the two is read, as the `headroom` fact reads them.
- The figure is negative where the lowest point is below the head.
- It is the bare distance. What the panel, its track and its springs need is the maker's; a door with
  `rises_mm` more than `headroom_mm` cannot open, and no lint rule says so.

`headroom_omitted` stands in place of the figure and says why there is none: `no-height` (the plan writes no height for
what is above, a roof's left-out `eaves` with no storey `height` among them, or a wing's roof where it runs over the main one with such eaves, or the door writes no `head`: the defaults
are never measured from), `partly-covered` (only part of the area is under a declared roof, or a storey below's roof over
it cannot be carried up, or meets another roof there) or `budget` (the doors and
roofs of the plan are more than one step budget reads; every later `lift` door then says so too).

### The step meter

The work is counted on the evaluator's step meter before it runs, one meter per storey, so no
storey's figures depend on another's; past the budget the room in progress and every later room of
that storey read `budget`, in source order. Under a roof with no planes over a room, the `headroom` and
`woflv` facts read on past it to the storeys further down, to tell `roof-outline` from `no-lining`, so such
a storey can reach `budget` a little earlier than it would without the outline.

```bash
archlang describe attic.arch --facts headroom --json --select headroom
```

## WoFlV — the counted floor area under a sloped ceiling

`describe(src, { facts: ["woflv"] })` — `archlang describe attic.arch --facts woflv --json` — adds
`woflv`: per storey (the top level is the lowest storey's, each `levels[]` entry its own), every room
in source order with the floor under each clear-height band, as `headroom` measures it, and the area
the German Wohnflächenverordnung counts of it (WoFlV §4 Nr. 1–2): the floor from 2 m in full, from
1 m to under 2 m half, under 1 m none. Opt-in like `headroom`, and the same measurement, so the two
never disagree; without it every other byte of the summary is unchanged.

A counted area is given only for an ordinary room whose floor is fully measured and whose
WoFlV §3 deductions are settled. For a closed ring excluded by `headroom`, the calculation applies
§3(3) no. 1 to the whole footprint when the wall exceeds 1.50 m everywhere and the area inside
the outer face exceeds 0.10 m². A written wall height stands even through the roof. Without one,
the lining and any ceiling cap limit the inherited height. At or below either limit, the counted
area is withheld as `deduction` with the wall id in `withheld_by` if the ring takes floor.

If the ring crosses two rooms, its outside reaches past the room boundary or it takes more than
half of the room (a lining or a kneewall), the bands still subtract only the wall body. Each room where the ring's **inside** takes floor has its counted
area withheld with the wall id. Both checks use the same 0.005 m² floor threshold as a column.
A ring entirely inside another sealed ring, in a `void` or past a carried roof's floor line takes
no floor.

The room keeps its bands whenever the counted area is withheld. The following table lists the
other reasons in `withheld` and what they rest on in `withheld_by`.

| `withheld` | When | `withheld_by` |
|-----|-------|-------|
| `coverage` | the room is not measured, some of its floor has no lining over it (where `headroom` prints `uncovered_m2`), or `headroom` marks it `unlined` | the `headroom` reason (`no-lining`, `roof-demolished`, `curved-room`, `floor-offset`, …), `uncovered`, `unlined`, or `budget` |
| `use` | the room is not known to be an ordinary room of the dwelling: no use is known (from `uses`, else the label or id), one is not `living`, `kitchen`, `dining`, `bedroom`, `bath`, `wc`, `hall`, `circulation`, `entry` or `office` (storage behind a kneewall counts only once its use is settled), or it is open to the sky (balconies and terraces have weights of their own) | the other uses, `open-air`, or nothing when no use is known |
| `deduction` | something WoFlV §3 may deduct before weighting stands on its floor: a stair (deducted with its landings when it has more than three risers), a `fireplace` (a chimney is deducted when over 1.50 m high and over 0.10 m²) or a `column`, and, though WoFlV does not name them, a lift or escalator. The plan does not settle which a surveyor deducts, so any of them withholds. A stair is its flights and landings, never the box round them, and floor the bands do not hold (inside a wall's band, or a `void` such as a stairwell) deducts nothing. An object stands on floor when what it covers of it, summed over its pieces, is 0.005 m² or more, the line `headroom` prints `uncovered_m2` by; on less it deducts nothing | their ids |

`totals` holds each column's total over the storey, summed unrounded and rounded once to 0.01 m²; a
total a missing room would change is absent (the band totals when a room has no bands or is `unlined`,
the counted total when a room's counted area is withheld), and `withheld_rooms` then names those rooms. Where
rooms of the storey overlap (as `W_ROOM_OVERLAP` finds them) their floor would be counted twice, so
every total is absent and `overlapping_rooms` names them; each room keeps its own figures. Whenever a
total is absent, `totals_withheld` says why: `overlap`, `rooms`, or `budget` when the step budget
stopped the overlap test before it named every overlapping room (no partial list is given). On the
6 m × 4 m test room of the sloped-ceiling design (45° from a 0.50 m kneewall) the bands are 12, 8 and
4 m² and the counted area 16 m²; raising the lining 0.50 m gives 16, 8, 0 and 20 m².

| Key | Holds |
|-----|-------|
| `profile` | `"WoFlV §4"` |
| `rooms[]` | `id`; `bands` (`from_2_m2`, `from_1_to_2_m2`, `under_1_m2`) unless the room is not measured; `counted_m2`, or `withheld` and `withheld_by` |
| `totals` | `from_2_m2`, `from_1_to_2_m2`, `under_1_m2` and `counted_m2`, each present only when every room it sums has its figure |
| `withheld_rooms` | the rooms a total leaves out, present only when a total is absent for them |
| `overlapping_rooms` | the rooms whose floors overlap, present only when some do and every one is named; every total is then absent |
| `totals_withheld` | why a total is absent, present exactly when one is: `overlap`, `rooms` or `budget` |

The overlap test and the deduction scan are counted on the step meter before they run, one meter per
storey; past the budget every later room of the storey is withheld as `coverage` with `budget`. Without
`--json`, `describe --facts woflv` prints the lowest storey's rooms a line each and its totals.

```bash
archlang describe attic.arch --facts woflv --json --select woflv
```

### The printed table

`compile(src, { overlays: ["woflv"] })` — `archlang compile attic.arch --overlay woflv` — prints these
figures on each storey's page as a separate table, **WoFlV AREAS (m²)**, at the end of the table row:
a row per room (named as the ROOM SCHEDULE names it), the columns **NAME**, **FROM 2 m**, **1–2 m**,
**UNDER 1 m** and **COUNTED (WoFlV)**, and the storey's **TOTAL**. The plan's
[`sheet text`](language-reference.md#sheet-text) can replace the caption, every heading, TOTAL and
the decimal mark. The figures come directly from the `woflv` fact.

Each withheld figure has a marker and a footnote. In a room row, `(u)` means use, `(d)` deduction,
`(c)` incomplete coverage and `(b)` the step budget. For `coverage` with reason `curved-wall`, the row
uses `(a)` because the headroom measurement cannot subtract a nearby curved wall from the height bands.
The room can still have a net area. In the TOTAL row, `(o)` means overlap, `(b)` the step budget and
`(t)` a withheld room.

A storey prints the table when a lining reaches one of its
rooms, a room the measurement leaves out (a round room, `(c)`) included; a storey with no lining over
any room prints none. An `unlined` room's row prints `(c)` in every column, and a storey with no room
under a lining but `unlined` ones prints no table.

The table stands a table gap after the last table of the row (after the ROOM SCHEDULE, the LEGEND, the
NOTES…) at the row's top, or, on a page with no table, where the row would stand, and moves down clear
of anything already there (a label pinned below the building). With it on, only the table, the page's
size, its background and the area-basis footer at the page's foot change (owner ruling RM-D251); the
ROOM SCHEDULE, every other table and everything else is byte-identical. A table that would reach past
the model range (±33,554,432 mm) is an `E_OUT_OF_RANGE` error, and nothing is drawn: move the plan nearer the origin,
or compile it without the overlay. In DXF the table sits on the layer `A-AREA-WOFL`, its
entities and layer row numbered after every other, and in PDF it is drawn last (owner ruling RM-D241,
as for the headroom lines). `describe()` and `lint()` never learn the option, and without it every
output is byte-identical.

## Walls — every wall as drawn, one row a wall

`describe(src, { facts: ["walls"] })` — `archlang describe plan.arch --facts walls --json` — adds
`walls`: per storey (the top-level list is the lowest storey's, and each `levels[]` entry carries
its own), every wall the storey draws, with its centreline. It is the one place the walls that
`walls from rooms` derives are listed with their geometry: an authored wall is also in Plan JSON's
`walls[]`, a derived one is not. Opt-in; without `--facts` the key is absent and every other byte
of the summary is unchanged. Asked for, the list is on every summary that is `ok`, and it is empty on a storey that draws no
wall. A plan with an error (`ok: false`) has no `walls` key, as it has none of the other lists'
rows.

The rows are the walls of `heights.walls[]`, in the same order: authored walls and derived pieces,
a `status demolish` wall among them. So a row's `id` joins it to that block's row of the same `id`.

| Key | Present | Holds |
|-----|---------|-------|
| `id` | always | an authored wall's id; a derived piece's name (`exterior`, `A\|B`, `A\|B~2`) |
| `source` | always | `authored`, `rooms` (derived by `walls from rooms`), or `between` / `around` (an authored wall written between or around rooms) |
| `category` | always | the wall's category |
| `thickness` | always | mm |
| `points[]` | always | the centreline's vertices `{ x, y }` in mm, as resolved and not rounded; a curved edge puts `arc: { radius, dir, major? }` on the point it arrives at, as in Plan JSON |
| `closed` | always | whether the wall requests a closing segment. Even when true, it adds a segment from the last point to the first only with at least three points |
| `status` | when written | `existing`, `demolish` or `new`, as `wall_status` reports it |
| `height` | when the plan authors a height | mm, the figure of `heights.walls[].height`. Absent when the plan writes no `height` on the plan, a storey or a wall, no window `sill` or `head` and no `head` on a door or cased opening. When only a `sill` or `head` is written, this is the default storey height. Absent too when the `heights` block is there for another reason (a `slab`, a `clear`, a datum, a ground level or a terrain), where `heights.walls[]` prints the default storey height |
| `material` | on an authored wall with a hatch material of its own | the material's name |
| `spec` | on a derived piece | the `derived_walls[].name` it is a piece of |
| `ring` | on a derived ring | `outer`, or `inner` for a courtyard's |
| `between` | on a derived partition, and on an authored `between` wall | the two rooms |
| `around` | on an authored `around` wall | its rooms, as written |
| `open` | on a derived partition an `open between` clause voids | `{ whole: true }` when it is voided over its whole clear span, else `{}` (a `width` narrower than the span); the opening itself is listed with the storey's openings |
| `instance`, `component` | on a wall born inside a `place` | the instance's dotted name and its component, as on the other rows of the summary |

How it stands beside the facts that were already there:

- **`derived_walls[]`** (in the default summary) has one row per derived wall *before* an authored
  wall is laid over it, and the spans an authored wall took are in its `dropped`. What is left of
  that wall is drawn as pieces, and `walls` lists the pieces: the first keeps the name, the rest
  are `<name>~2`, `<name>~3`. There may be none: an authored wall that covers the whole run leaves
  a `derived_walls[]` row with no piece (in `examples/showcase/studio-office.arch`, `r_wc_m|r_corr`
  under the concrete wall written `between r_corr and r_wc_m`). Each piece's `spec` is the
  `derived_walls[].name` it came from, so there is no need to take a name apart.
- A `walls from rooms … status demolish` statement has no row in `derived_walls[]`. Its pieces are
  drawn, so `walls` lists them, with `status: "demolish"`.
- **`quantities.walls[]`** is a total per category, not a row per wall. The standing rows of
  `walls` (those without `status: "demolish"`) of one category are the walls that category's
  `count` counts and its `length_centreline_mm` measures.
- **A row is a wall the drawing carries, not a statement that one is built.** A run that
  `open between` voids over its whole clear span is still a row, with `open: { whole: true }`:
  it is the boundary the opening stands on (`r_living|r_hall` in `examples/two-bed.arch`). Leave
  those rows out to count what stands. `quantities.walls[]` counts them, as it always has.
- **`retaining[]`** carries a wall's `retaining` side; it is not repeated on the row. Join by `id`.

Join by `id` within one summary. A derived piece's name is not a key to keep across edits or
versions: an authored wall laid on a derived run splits it and the pieces are renamed.

The rows give the centreline and the thickness. How two walls meet at a corner or a tee is the
drawing's work and is not in them.

## Egress — the doors between each room and the outside

`describe(src, { facts: ["egress"] })` — `archlang describe plan.arch --facts egress --json` — adds
`egress`: for every room of the building, what a person must pass to get outside by the drawn
doors, and whether two routes share no door, opening or flight with each other (`second_route`).
`shortest_route` may share a connector with each of them. Since a route can cross storeys,
`egress` appears only on the top-level summary for the whole building, never
on a `levels[]` entry, and `--level` and `--room` leave it whole. These are facts about the drawn
door graph. Nothing is measured against a building code, and no row says whether a plan complies
with one.

What it does not read:

- anything inside a room. A room is one place, crossed from any of its doors to any other:
  furniture, partitions drawn inside a room, a `void` in its floor and the clear width of a door
  are not looked at;
- a room's open sides. A room with no wall on a side (a loggia, a porch) is joined to what is
  beside it only by a door or an `opening` drawn there, as in `access`: it is not taken for the
  outside, nor for a way to it;
- stairs outside. A stair is walked between the rooms its stops stand in. A stop that stands in
  no room (a stair on a deck, or down a bank) is joined to nothing there: not to the deck, the
  balcony or the ground it stands on. So an outside stair is no route in this fact, and its stop
  is listed (`stop-in-no-room`);
- distance. `hops` counts the doors, openings and flights on the shortest route outside;
- windows. A window is never a way out;
- how far apart two routes are. Two doors side by side into the same hall can give
  `second_route: true` with `next_must_pass` pointing to that hall.

The graph has a place for each room of each storey, for each `outdoor balcony`, roof deck and
enclosed courtyard, and one for the outside. Its links are the connectors `access.edges` reports
on each storey (doors, pairs of leaves, cased openings, the openings a demolished wall leaves) and
one link per pair of adjacent stops of every stair and escalator, from the room it is boarded in
to the room a person steps off in. An escalator that carries one way is walked that way only.

The outside here is out of doors, not the street. A door onto a garden that fences shut in on every side
is a way out in this fact, although `access.entrances` and the walks of `circulation` do not take it for a way
in, since nobody comes in from the street that way.

A courtyard is a way in for `access.entrances`, and no way out here, in these cases: a stair, lift or escalator
stands in it; it is drawn as `paving`, `gravel` or a `driveway`, or has no surface drawn on a storey that draws a
street or path; it lies over a room or a walled-in region of a storey below; a room lies open to it with no
wall between; it has a door into a room that lies open to the outside; or people may come into the rooms round it
where no door is drawn, and the storey's own doors to the outside do not reach them all. A storey with too many walls or rooms to read is the same.

A door or cased opening to the outside is a way out, with these exceptions:

- one onto a balcony leads to that balcony, which a person can cross to another door onto it, and
  no further. This holds on every storey, so a balcony door beside a front door is no way out
  here, though `access.entrances` lists it. A balcony the drawing joins to the ground is ground.
  It is joined where it, or a deck or balcony it touches in turn, meets a surface a person walks on
  (`paving`, `patio`, `lawn`, `gravel`, `driveway`, `sand` or `soil`; not `planting` or `water`), or
  where such a deck writes `steps`. On a storey not entered from below, touching any deck is enough.
  A balcony itself cannot write `steps` (`E_OUTDOOR_STEPS`);
- one into a courtyard leads to the courtyard: open air that the storey's walls close in on every
  side, whichever walls they are (one ring, or the walls of the rooms around it), and on no room.
  A door in a wall does not open the region; a gap with no wall does. A courtyard leads out only
  by a connector of its own, a gate or an opening in a wall around it. It is named by the
  `outdoor` surface drawn in it, else `@` and the first door into it. A door whose outside
  cannot be told (the point outside it is on a wall's body) is left out (`enclosure-not-read`);
- on an upper storey a door is a way out only where that storey draws ground outside it: an
  `outdoor` surface a person walks on that is no planting bed and no balcony, and a deck only
  when the drawing joins it to the ground. Onto a deck that nothing joins to the ground it leads
  to the deck; with nothing drawn outside it, it leads nowhere (`no-ground-drawn`). An upper
  storey is one that a stair, lift or escalator joins to a lower storey that has a door in an
  outer wall (a garage door counts), or that is an upper storey itself, so two stairs in a row
  climb as one does;
- one over the roof of a storey below leads nowhere (`W_EXTERIOR_DOOR_ONTO_ROOF`), or to the roof
  deck drawn there;
- one onto ground no one walks on (`outdoor water`) leads nowhere.

Ground that a fence closes off from the street is the outside here: a door onto a garden with no
gate is a way out, though `access.entrances` does not name it as a way in.

**A house on a bank.** Where the lowest storey walks out at the back and the street door is one
storey up, that street door is on an upper storey by the rule above. It is a way out here only
when its storey draws the ground it opens onto (`outdoor paving`, `lawn`, `driveway`); otherwise
it is listed as `no-ground-drawn`, though `access.entrances` names it. The fact cannot tell a
street door on a bank from a door into the air one storey up, and it does not guess. The one-line
text says how many doors were left out for this reason.

On a storey that is no upper storey, a deck is ground. Two rooms drawn side by side with no
door or opening between them are not joined, as in `access`. A wall taken down between two rooms
is one opening however many vertices cut its line and however many walls it was drawn as (it is
named by the first); a second opening of the same wall, into another room or past a standing
piece, is `<wall>#2`.

| Key | Meaning |
|---|---|
| `exits[]` | Each way out: `door`, `kind` (`door` or `opening`), `door_kind` on a door (`hinged` when it writes none; `garage`, `sliding`, ...), `room` (or the courtyard a gate lets out of), and `level` on a plan with levels. |
| `rooms[].uses` | The room's `uses`, else what its label says: filter on it for the rooms you ask about. |
| `rooms[].hops` | Doors, openings and flights on the shortest route outside: a count, not a distance. `null` with no route. |
| `rooms[].shortest_route` | Index into `steps` for a route of length `hops`, or `null` with no route. |
| `rooms[].next_must_pass` and `nodes[].next_must_pass` | Index of the nearest compulsory node in `nodes`. Follow its own `next_must_pass` to continue. `null` ends the chain and is also used for a room with no route. |
| `nodes[]` | Each place and connector on a reported route, excluding the outside itself. A node has a `kind` and an `id`. A plan with storeys gives it a `level`, or `levels` for the two ends of one stair or escalator flight. |
| `rooms[].second_route` | A reachable room has two routes that share no door, opening or flight exactly when the **whole** compulsory chain contains no such link. The routes can still share a place, such as a hall. |
| `rooms[].routes` | Indices into `steps` for two such routes, or one shortest route, or `[]` if there is no route. A room with two direct exits uses them as its pair. In general, neither route of a pair has to be shortest. |
| `steps[]` | `via` indexes the connector in `nodes`, `to` indexes the destination in `nodes`, and `next` indexes the remaining route in `steps`. At the exit both `to` and `next` are `null`. |
| `rooms[].no_route` | With no route: `"lift-only"` when a lift would lead out, else `"no-way-out"`. |
| `not_walked[]` | What the graph leaves out, with a `reason`: `lift`; `on-one-storey` (a stair, lift or escalator drawn on one storey only); `ambiguous` (the wall probes could not resolve a junction or a gap between two rooms on one face of a thick wall, as in `edges[].ambiguous`); `onto-roof`; `no-ground-drawn`; `enclosure-not-read`; `onto-unwalkable-ground`; `joins-nothing`; and `stop-in-no-room` (a stair's stop that stands in no room: the stair is walked between its stops, and the stop is joined to nothing it stands on). Absent when empty. |

Balconies and decks that touch are one place. It is named by the first of them in source order
and carries that slab's kind (`balcony` or `deck`), so `to` can name another slab of the group
than the one the door opens onto.

Turning or mirroring a plan preserves the fact, including the chosen routes. Links are read
storey by storey, doors first, then openings, then runs left by demolished walls. Shaft
flights follow all storeys. The search for `shortest_route` starts outside and visits links
in that order. In `routes` the shorter route comes first. On a tie, `shortest_route` comes
first if it belongs to the pair. Any remaining tie is settled by the order of the two
routes' first connectors in the link list.

Here are the first room, first two nodes and first step from `examples/two-storey.arch`.
The hall must pass door `front` (node 0) and reaches the outside in one step (step 0).

```json
{
  "rooms": [
    { "id": "hall", "level": 1, "uses": ["hall"], "hops": 1,
      "shortest_route": 0, "next_must_pass": 0, "second_route": false, "routes": [0] }
  ],
  "nodes": [
    { "kind": "door", "id": "front", "level": 1, "next_must_pass": null },
    { "kind": "room", "id": "hall", "level": 1, "next_must_pass": 0 }
  ],
  "steps": [{ "via": 0, "to": null, "next": null }]
}
```

**Reading a complete list.** Indices start at zero and belong to this one result. Use the
index even when two storeys have rooms with the same name. The compulsory chain follows
the immediate dominators in the reversed graph rooted at the outside. Each points to the
next thing that every way out must pass, which may be several doors away. A route follows
actual steps and can include optional crossings.

In `examples/two-storey.arch`, bedroom `bed2` on level 2 has `next_must_pass: 12`,
`shortest_route: 6` and `routes: [6]`. The chain visits nodes 12, 7, 6, 1 and 0 in order,
giving door `d_bed2`, room `landing`, the flight of `stair` between levels 1 and 2, room `hall`
and door `front`. The route visits steps 6, 3 and 0. Both bedrooms reuse the steps from the landing.

Save this as `read-egress.mjs` to recover the full lists for one room from the CLI's JSON.

```js
import { readFileSync } from "node:fs";

function expand({ nodes, steps }, room) {
  const must_pass = [];
  let ref = room.next_must_pass;
  while (ref !== null) {
    const { next_must_pass: next, ...node } = nodes[ref];
    must_pass.push(node);
    ref = next;
  }

  function routeOf(head) {
    const route = [];
    for (let i = head; i !== null; i = steps[i].next) {
      const { via, to } = steps[i];
      const link = nodes[via];
      const dest = to === null ? null : nodes[to];
      const step = { via: link.id, kind: link.kind, to_kind: dest?.kind ?? "outside" };
      if (dest) step.to = dest.id;
      if (dest?.level !== undefined) step.level = dest.level;
      route.push(step);
    }
    return route;
  }
  const shortest_route = room.shortest_route === null ? null : routeOf(room.shortest_route);
  return { ...room, must_pass, shortest_route, routes: room.routes.map(routeOf) };
}

const { egress } = JSON.parse(readFileSync(0, "utf8"));
if (egress.omitted) throw new Error(egress.omitted);
const bedroom = egress.rooms.find(r => r.id === "bed2" && r.level === 2);
console.log(JSON.stringify(expand(egress, bedroom), null, 2));
```

```sh
archlang describe examples/two-storey.arch --facts egress --json --select egress | node read-egress.mjs
```

Without `--json` the CLI gives a one-line count of rooms, exits and routes.
Two independent spanning trees supply the route pairs. Their paths from a room meet only
at compulsory nodes and outside. A third tree supplies shortest routes. Each tree contributes
at most one step per place, and identical tails are stored once. Expanding every room at once
can still take quadratic space on a long chain. Expand just the rooms you need.

Graph walks and output share the building's step budget. Each list item is charged before
allocation, including space for names and indices. Past the budget `egress` is
`{ "omitted": "budget", "exits": [], "rooms": [], "nodes": [], "steps": [] }`
and the rest of the summary is unchanged. A storey with more walls than its walled regions are
read for (more than 2,000 wall segments, 1,600 places where walls meet or 400 closed regions)
gives `"omitted": "enclosure"` the same way: what is outside cannot be told there, so no row is
given. A storey whose demolished walls were too many to read (`access.open_runs_omitted`) gives
`"omitted": "budget"`: a room there may have a way out that was not read.

## Impact — change one number, see what follows

`impact(before, after)` — `archlang impact plan.arch --set W=4500` or
`archlang impact plan.arch --against old.arch`, `--json` for the object — compiles two versions
of a plan through the one pipeline and answers "change one number: what changes, what must
not". `--set NAME=value` makes the second version from the first by replacing the expression of
the root plan's top-level `let NAME` with a numeric literal (`4500`, which is millimetres since a
plan's units are always mm, or `4.5m`); any other name, a
value-function, a `let` declared twice or reassigned, or a value that is not one number is
refused with `E_SET_OVERRIDE` (exit 2). `--against` compares the input (the new version) with an
older file. By default the report exits 0 even when the edit breaks a check.
With `--lock shell`, a change to the named wall's line, thickness, height, material, hatch scale,
hatch angle, category, `status` or `retaining` side exits 2, even one that leaves no wall row in
`changed[]`, such as a move of 10 mm or less. A wall with no `status` reads as `existing`.

It is built on two existing facts: `diffPlans`' room, opening and wall deltas, and the `depends`
rows above. The main sections are listed below.

| Part | Meaning |
|------|---------|
| `lets` | the bound names whose binding changed (a `let` anywhere, a `for` variable's range, the argument a component parameter is given), and those whose binding reads one (`reads`); `before`/`after` are the `let`'s text as written when there is one. A step of a chain quotes that text only while the two together have at most 160 characters; past that it says `changed; its text is in lets`. One that only reads changed names is quoted while those names have at most 160 characters; past that it says `reads changed names; they are in lets` |
| `changed[]` | every element that changed: rooms, openings and walls as `diffPlans` classifies them (`moved`, `resized`, `reshaped`, `rehosted`, `rethickened`, `relabeled`, `added`, `removed`); other kinds, and doors, windows and cased openings whose centres or jambs moved on the same wall, from their resolved position (`moved`, `resized`, `changed`). Reversing a wall can change the hinge, swing or overhead projection side even when the jambs stay put. A vertical-lift garage door has no such projection and stays put. A moved or resized room whose label also changed ends with `; relabeled "Studio"`. Rooms follow the pairs in `diffPlans`, including a unique label when an automatic id shifts. A wall from `walls from rooms` whose rooms were renamed pairs by its centreline, and an unnamed `open between` by the two rooms it joins, else by its place. Walls with no `id=` pair by their line when one was added or taken away and all the others stand where they stood. Doors, windows and cased openings with no written id pair as `id_deltas` says (below). Furniture with no written id pairs by its call, statement or geometry (see the limits below). A piece's `mirror`, `clear` and `facing`, the end a stair, lift or escalator is entered by, a written `sill` or `head` and a `show route` count as changes, also where the figure or the turn comes out the same, and the row says which when nothing else changed (`mirrored`, `clear front 600 mm → 1500 mm`, `entry bottom → top`, `sill written (900 mm)`). Coordinate differences below 0.000001 mm on each axis count as zero for paired elements. A door that slides as it widens gives both changes in its `resized` row. On the same wall between the same spaces, switching from `on w at 2000` to `on a.top at center` gives `changed` with “placement rule changed” and still fails a lock. So does any other rule that leaves an element where it was: `at center` → `at 2000 from start`, or a room `at (4000,0)` → `right-of a`. So does a name the clause reads that is defined another way: `root` is then `let` and `why` names it. Furniture with no written id has no such row: `lets` shows the definition. `diffPlans()` has rows for the clauses alone. Spaces, comments, arithmetic on written numbers, `50%` for `center` and a default written out are the same rule. Each axis that moved, was added or removed has a row of kind `axis`, named by its label (an axis put in the middle renames those after it). Each zone that was added, removed or given another label or `fill` has one of kind `zone`, named by its path. An axis is the whole plan's, so its row is in `changed[]` and never in `other_storeys`. Axis and zone rows have no `id`, and a lock cannot name them. A different wall or different joined spaces counts as `rehosted` when the width stays the same. `show route <kind>` is one statement of the plan, and every route of that kind gets a row (`now shown`). A piece that is `facing` an element whose id is renamed gets a row too (`facing t1 → t2`), and fails its lock. Roofs and roof windows pair by their geometry, so one written ahead of the others is the only row. `id` is the after side's, and a `removed` row's is the before side's |
| `changed[].why` | the chain from the element back to what changed first: each step names the dependency it followed (`on`, `host`, `axis`, `param` (a name the element or its `place … at` reads), and `joins` for a re-hosted opening only: a room whose change moved the spaces it joins) and how that dependency changed. Where several dependencies changed, the chain takes the first, in that edge order and then by id in code-unit order, that leads to a root, else the first that changed: an order, not a judgement of which cause mattered most. `root` says how the chain ends: `let` (a binding's text changed), `edited` (that element's own statement changed; for a wall `walls from rooms` derives, what that statement says of it, and for an opening, its `open between` clause), `axis`, or `unexplained` (no recorded dependency reaches a change). A long chain is cut, as described below. The steps of every row of a report share 5,000,000 characters: a row whose steps do not fit has `why: []` with `truncated: true` and `why_omitted: "budget"`, and keeps its `root`. Each text of yours that a row repeats counts too: the walls and rooms or the new label in `detail`, the `changed` names of a keep, and a row's own name or a keep's text where the report's text repeats it. One that does not fit reads `(not listed: step budget exhausted)`, with `detail_omitted: "budget"` or, on a keep with `changed: []`, `changed_omitted: "budget"`. One shorter than those words is always given |
| `held[]` | elements that did not change although a dependency did (`because`): the "should it have followed?" signal. A relabel alone never makes a dependant held; a room that also changed otherwise does, and its `changed[]` row then reads `relabeled "Studio"; its other fields changed`. An element that moved at all, even within `diffPlans`' 10 mm tolerance, is not held. A wall or piece that lay on a room edge (its before-side `contacts`) is held when that edge's line moved and the element still stands exactly on the line it lay on: the step is `via: "contact"`, named as the datum (`a.right`), with `contact: { room, edge, axis, stayed_mm, moved_to_mm, gap_mm }`. An edge that only grew or shrank along its own line has not moved; a wall `diffPlans` calls `moved` or `resized` is under `changed`, so it is never held. A derived wall whose own name changed is not listed here either, even when it stayed while a room beside it was resized. Steps that do not fit the report's budget leave `because: []` with `because_omitted: "budget"`. One line per held row; edges that moved to the same line share it (`a.right / b.left`). When the before side's contacts were truncated, `contacts_truncated: true` and a note under Held say `held` may be incomplete |
| `unknown[]` | present only when there is one: the elements of the lowest storey whose dependencies were not read, so they may be missing from `held` and their `why` may be empty. A `changed[]` row has `unread: "budget"` when one the budget left out is where its chain stops, or is behind any changed element it depends on, so the chain given may not be the only one. `reason` is one of `depends.unknown`'s, or `budget` for a row [`depends` omits](#dependencies--what-each-element-derives-from); `side` is where it was read (one unknown on both sides is listed once, as `after`; one the budget left out before the edit only is not listed). When that left out the `contacts` of a wall or piece on the before side, `contacts_omitted: "budget"` says `held` may be incomplete. A derived wall has `derived: true`, and its `id` is its phrase, not an id you can write |
| `diagnostics` | `broke` (only after), `healed` (only before) and `unchanged_count`, over the compile and lint diagnostics of both sides. When a side does not resolve, they hold errors only: no warning is compared or counted, because that side was never checked for it. `element` is read among the elements of the diagnostic's own storey and file. When its statement made several (a component placed more than once, a `for` body) it is the one in the diagnostic's instance, else the one whose id a hint quotes (or the message, for a compile diagnostic: a lint message quotes labels), else the one room nearest the door or opening a hint quotes; when nothing picks one, `element` is absent and `among` lists the first 4 of them with `among_count`, so no copy is named by guess. On a `walls from rooms` grid warning, the optional `clause` names the thickness that moved (`exterior` or `partition`). A snap on one cannot cancel a snap on the other. Two diagnostics otherwise match when they have the same code and storey and are about the same element (unnamed furniture, doors, windows and cased openings that `id_deltas` matched follow their piece, on every storey compared with the one of its own number). A plan without `level` blocks is the other plan's lowest storey, so wrapping it in `level 0 { }` heals and breaks nothing and keeps every `keep`. With a basement added in the same edit, the lowest storey is the basement, and the plan is compared with that: wrap it first, then add the basement. One that does not say its element is paired, on its own statement, with another that does not, or with one about an element it could be about. Neither pairing is made between two that quote different labels, counting only a label both sides have on that storey (one the edit wrote or took away is the same finding in other words). A finding on a wall with no `id=` follows the wall when the walls were renumbered. The names in `among` count toward the report's 5,000,000 characters: where they do not fit, `among` is `[]` with `among_omitted: "budget"`, and `among_count` stays. When the edit changed no element of a storey, only how it is written, a furniture finding is also paired with one of the same message on any statement that took one of its statement's pieces. Two diagnostics that name different elements are never paired: one is `healed` and the other `broke` |
| `keeps` | When both plans resolve and either declares a `keep`, each reported row gives the grade, the residual and, if the evaluated requirement changed, `limit_mm: { before, after }`. A keep that starts holding is `healed`. A keep that still fails after a change from `hard` to `soft` or `advisory` goes under `broke` with both grades. The row accounts for `W_KEEP_VIOLATED` once, outside `diagnostics` |
| `id_deltas` | optional translation of automatic ids on every storey, described below |
| `roofs`, `roof_windows` | the roofs and roof windows that changed on **every storey**, each present only when it has a row: `diffPlans`' `roofs` and `roofWindows` entries as they are ([language reference](language-reference.md#comparing-two-plans--diffplans)), with the `level`. The report's text lists those above the lowest storey under `Roofs on other storeys`. `roofs_omitted: "budget"` means they were not compared |
| `other_storeys[]` | on a plan of several storeys, one entry for each storey other than the lowest with a `changed`, `held`, `unknown` or `net_areas` row, or whose contacts were truncated or omitted: its `level`, and `changed`, `held`, `unknown`, `contacts_truncated`, `contacts_omitted`, `totals` and `net_areas` as above. `changed`, `held`, `unknown` and `totals` at the top of the report are the lowest storey's. Storeys pair by their number. Absent when none of them has one; `coverage.other_storeys` tells a storey that is the same from one that was not compared |
| `net_areas[]` | the lowest storey's rooms with no row in `changed[]` whose net area changed, because a wall on or in them did and their outline did not: each `name`, `id` and `net_area_m2: { before, after, delta }`, as `describe` gives the figures. An entry of `other_storeys[]` has its own. Absent when there is none. The text lists them under `Net area changed, outline the same` |
| `coverage` | on every report, the storeys each part above compared, described below |

For example, suppose a room has 2800 mm of clear space and `keep min clear main w hard`
reads `let w = 2900`. Changing only `w` to 2800 meets the new minimum. The `--against`
summary under `Keeps healed` reads `residual -100 → 0 mm; limit 2900 → 2800 mm`.
Gaining the same 100 mm by widening the room leaves the limit unchanged, so the line ends
at `residual -100 → 0 mm` and the JSON omits `limit_mm`. If the room also narrows to 2700 mm,
the row goes under `Keeps broke` with the same −100 mm on both sides and both limits. A changed
limit also appears under `Keeps held` when both versions pass with equal margins. Changing a
literal directly in the `keep` instead changes its text and gives a removal and an addition.
For a site ratio the limit uses the residual's `unit: "ratio"`. For several setbacks, read each
change under `sides`.

`coverage.storeys` gives each side's `level` numbers, lowest first (`[null]` for a plan without
`level` blocks, `null` for a side that does not resolve). Each part then has a `status`:

| `status` | What a storey with no row means |
|---|---|
| `compared` | on a storey in the part's `before` and `after`: compared, and the same as that part reads it (`not_read` names what it does not). On a storey in its `not_compared`: nothing is known |
| `not_compared` | nothing is known: the comparison ran out of its step budget, or could not read whole what bound the names of a side (`reason: "budget"`), or it pairs storeys by number and both plans have `level` blocks with no number in common (`"no_common_storey"`) |
| `unresolved` | a side does not resolve, so nothing was compared. `diagnostics` lists no warning. It still lists the errors only one side has, under `broke` for the after side and `healed` for the before side; one both share is in `unchanged_errors` |

The parts are `elements` (the report's own `changed`, `held` and `unknown`, and `lock`; the lowest storey of
each side), `totals` (the same storey), `other_storeys` (the entries of that name; present when a side has
several storeys, and its `not_compared` lists the storeys neither it nor `elements` read), `roofs` (with `roof_windows`), `diagnostics` and `keeps` (every storey), and
`id_deltas` (every storey both sides have; a plan without `level` blocks is the other's lowest storey). When the two lowest storeys have different numbers,
`elements` names both: they were compared with each other, and `other_storeys` compares each number both
sides have. A side that does not parse returns only its
diagnostics, with no `coverage`.

An edit of only what `not_read` names has no row, though the storey was compared:

| `not_read` | What an edit there leaves out |
|---|---|
| `other_storeys` | `section`, when a side has one: a `section` mark is the whole plan's, and its row is in `changed[]` |
| `elements`, `other_storeys` | of a wall, everything but its line, closure and thickness: `wall.category`, `wall.height`, `wall.material` (with its scale and angle), `wall.retaining`, `wall.load_bearing` (the annotation; no structural reading), `wall.status` (`existing` against `new`); `wall.demolished`, all of a wall marked `status demolish` (marking one is a `removed`); `wall.within_tolerance`, a line that moved 10 mm or less |
| `elements`, `other_storeys` | the storey's own `height`, `clear` and `slab`: `level.height`, `level.clear`, `level.slab`. An element one of them moves has its row; compare the figures in `describe().heights` |
| `roofs` | of a roof, everything but its outline, the directions its planes fall, its pitch and eaves (each side's where a gable's sides differ), its highest point and its wall dormers' place, pitch and eaves, and of a roof window everything but its host, place and size: `roof.ceiling`, `roof.edges` (the `edges` words, and how the planes they give divide the outline), `roof.overhang` (the outline written out as a `polygon` instead of taken from the wall it follows), `roof.status`; `roof.demolished`, all of one marked `status demolish`; `roof.within_tolerance`, 10 mm or 0.05° |

`changed[]` also reads the roofs of the lowest storey, and shows those edits where it pairs a roof with
itself. So when each side has one storey, with the same number, `roofs.not_read` is only
`roof.demolished_one_side`: a roof or roof window already marked that only one side has.

The text carries the section after `Changed` when a side has several storeys, when the two sides' storeys
have different numbers, or when a budget ran out:

```text
Changed (0): none
Changed on level 2 (1):
  room bed1 resized (20.9 m² → 19.8 m²; right edge -300 mm)
    why: its own statement was edited
Storeys compared:
  levels 1, 2: rooms, walls (line and thickness of those not demolished), openings, furniture and all other elements but roofs, held, floor area totals, roofs and roof windows (outline, planes, place and size of those not demolished), diagnostics, keeps, automatic ids
  level 1 (NOT level 2): locks
```

Every element is named as `describe()` names it; a wall `walls from rooms` derived is named by its
rooms (`the partition between "a" and "b"`), an `open between` opening by its clause, never by an
internal name. Chains never revisit a node.

A `why` chain lists at most 32 steps. When the chains of one report come to more than 4,096 steps
together, as in a row of a hundred and fifty rooms each `right-of` the last, each lists at most 4. A cut
chain says so: the row has `truncated: true` and `omitted`, with the number of `steps` left out and the
`last` one, what changed first. `root` is still how the whole chain ends. To read across the gap, go on
from the row of the last listed step that is an element (a `let` or an axis has none). The text prints the same:

```text
  room r9 moved 200 mm right
    why: on r8 (moved 200 mm right) ← on r7 (moved 200 mm right) ← on r6 (moved 200 mm right) ← on r5 (moved 200 mm right) ← 4 more steps ← on r0 (resized); that statement was edited (truncated)
```

For the widening drill (`test/plans/plan-soundness/repro/widen-before.arch`, `let AW` 4000 → 4500):

```text
AW: 4000 → 4500
Lets (1):
  AW: 4000 → 4500
Changed (3):
  room a resized (20 m² → 22.5 m²; right edge +500 mm)
    why: reads AW (4000 → 4500)
  room b moved 500 mm right
    why: on a (resized) ← reads AW (4000 → 4500)
  door door_2 re-hosted: joins a and b → nothing
    why: joins a (resized) ← reads AW (4000 → 4500)
Held (2):
  wall p stayed at x 4000 while a.right / b.left moved to x 4500 (500 mm)
  wall shell stayed at x 8000 while b.right moved to x 8500 (500 mm)
Broke (3):
  W_BOUNDARY_NO_WALL on b: "Living" and "Bed" have no wall between them: they meet along 4800 mm …
  W_ROOM_DISCONNECTED on b: Room "Bed" has no door or opening — it can't be entered.
  W_ROOM_OUTSIDE_SHELL on b: Room "Bed" has 2 m² of its floor outside the building's walls, …
Healed (0): none
Unchanged diagnostics: 2
```

**What a lock lets pass.** A lock (`--lock`, `lock`) holds an element's place, size, host, swing and
kind, a wall's category, `status` and `retaining` side, and a piece's written `clear`
zones, with what they `allow`. It holds the rule that places it too: the clause as written, the `at` of
each `place` round it, and how each name they read is defined. One that stays where it is by another
rule breaks the lock, and its row says which clause or which name (`reads HALF (2000 → W / 2)`). A
top-level `let` that was only renamed is the same rule. A component's parameter, a `for` variable or a
`let` inside a body under another name is reported, though nothing else changed: put the old name back, or
drop the id from `--lock`. **A new label alone passes**, on a room, a piece of furniture, an `outdoor` or a `route`: the
report still lists it under `changed`. To hold a name as well, look for a row of the locked id there.

### `diff`: the same comparison, grouped

`archlang diff old.arch new.arch` (`--json` for the object) prints what differs between two plans by
what a reader looks for: rooms; doors, windows and openings; furniture; walls; everything else. Each
group lists its changed rows and counts the after side's elements with no row (`unchanged`).

```
old.arch → new.arch
Rooms (0 changed, 4 unchanged)
Doors, windows and openings (1 changed, 6 unchanged):
  door d_main moved 300 mm left
Furniture (0 changed, 10 unchanged)
Walls (0 changed, 4 unchanged)
```

It is a view of `impact --against`, not a second comparison: each row is a `changed[]` row with the
same `name`, `kind`, `change` and `detail` and without `why`, so the two commands cannot disagree.
`impact` adds why a row changed, what was held, and the diagnostics, keeps and locks. `diff` carries
`totals`, `net_areas`, `id_deltas`, `roofs`, `roof_windows` and the part of `coverage` that bounds its rows;
`other_storeys[]` groups each upper storey with a changed row or a `net_areas` entry the same way. `unchanged` means "no row
as this comparison reads the element": `coverage.elements.not_read` lists what it does not read (a
wall's material), and a change it does not locate further reads `changed` (a door's hinge side) with
no direction guessed. Two walls with no `id=` written in the other order are a change of numbers
(`id_deltas`), not two moves.

The text says `No differences` only of two equal sources that read the same imported files, with
every storey compared. For any other
pair with no row it says `No differences in what is compared` and ends with what is not read, since an
edit of only those fields has no row: `coverage`'s `not_read` (a wall's material, a storey's
`height`, `clear` and `slab`), the plan's own settings, the zone an element is in and the `keep`
statements (`level.height`, `level.clear`, `level.slab`, `plan.settings` but for its `axes`, `element.zone`, `keep`;
`impact` reports keeps under `keeps`). A storey whose number only one plan has is named first (`storeys_only[]` in the
JSON), the lowest one too. The lowest storeys are compared with each other whatever their numbers, so
such a line reads `Level 1 only in the before plan: compared with level 2 of the after plan, the
lowest of each`; any other reads `Level 2 only in the after plan: not compared`.

It exits 0 on a report whether or not the plans differ, and 2 when a plan does not parse or resolve:
`{ ok: false, side, diagnostics }`, `side` being `before`, `after` or `both` and each diagnostic
carrying its own `side`; the text names each file.

### Following an automatic id across drafts

Suppose two doors stand at x = 3000 and 5000 mm. Insert a door at x = 1000 mm before
them in the source. The old `door_2` at 5000 mm is now `door_3`. The new `door_2` stands
at 3000 mm. The `Automatic ids` section and `id_deltas` give the translation.

```json
[
  { "level": null, "kind": "door", "before": "door_1", "status": "matched", "after": "door_2", "reused": true },
  { "level": null, "kind": "door", "before": "door_2", "status": "matched", "after": "door_3", "reused": true }
]
```

First check `ok`. If false, neither a translation nor the section is available.
Otherwise read each old id **once** against the original list. Following the arrows in
sequence would send both doors to the last one. `reused: true` flags another occupant
of the old spelling. `changed[]` pairs doors, windows and cased openings the same way:
here its one door row is `door_1`, added. Two rows can carry one id: a `removed` one
gives the old number, which another door can have now. Those `id_deltas` leaves `undecided`
pair in the order they are written, by number where it matched no other of that kind. Such a
row has `by_number: true`, because it may compare two different doors, and the text says so
after `Changed`; where just one is left on each side there is nothing to mistake it for, and no mark. The same holds when `id_deltas` ran out of steps, when the lowest storeys
have different numbers, for a kind whose definition a plugin replaced, and when a door's new
number is the old id of another kind of element. In the first three cases only the kinds whose numbers differ between the versions are marked.
Locks still require written ids. `diffPlans` pairs and marks its `openings` the same way. A finding in
`diagnostics` follows its door, window or piece of furniture too, on every storey both plans have.

Check for `{"status":"undecided","reason":"budget"}` first. It refuses **every**
id. Otherwise **no row** for an old address means the comparison kept the same
id on the same storey. It may still have moved or changed. With no rows the field
and section are absent.

- `matched` gives the successor's new id. A roof or roof window given another outline
  is matched as `roofs` and `roof_windows` pair it. **A match does not prove the geometry
  is unchanged.** Recheck the intended edit before carrying permission forward.
- `removed` means the comparison ruled out every successor.
- `undecided` means refuse the translation. Both refusals have `after: null`.
  `candidates` is an array of possible ids or the zero-based index of an earlier
  row in the **whole** `id_deltas` list holding that array. Resolve those references
  **before filtering or sorting**, even by storey. One candidate can still be
  uncertain. A missing storey or instance leaves an empty list.

Each `level` (`null` without levels) is separate. A `section` mark is the whole plan's and, when both sides
have `level` blocks, is compared once, whatever number the lowest storey has on each side. A plan
without them is compared with the other's lowest storey, and its rows keep the `level` of the plan before. Compare resolved elements, including
plugins and standing walls, within one instance and kind. Derived walls, `walls from
rooms` and unnamed `open between` openings have no usable address here. Retained
written ids are reserved. An automatic id can become a written one. Removing a
written id requires review even when an automatic id takes its spelling.

A pitch, offset or coordinate edit can keep the same declaration at every slot.
The comparison checks the call sites, nesting, id authorship and inputs to loops,
conditions and indexing. A change that can affect selection leaves automatic ids
undecided, even on other storeys or when the count and positions happen to agree.
Shared variable names can cause the same caution. An unchanged, unique literal
declaration at plan level can still stand on its own. Editing a `place` leaves its
automatic ids undecided, even for a simple translation or turn.

A flat list of distinct coordinates can supply separate evidence. For a single
correction in a named list, the old and new numbers must occur in the respective
resolved points of just one changed piece. Its neighbours must stay in place and
neither body may have a duplicate. A permutation needs unique equal
bodies. For renumbering, a conflicting declaration, label or parameter change can
block a match. Wall cutouts and opening hosts are ignored. Anonymous furniture
must also agree with the pairing below. Identical recreation cannot be distinguished
from continuity using two drafts alone. A labelled room moved past another, a
partial list replacement or several coordinates edited together can stay undecided.

### Limits of the change and dependency lists

- **A wall written in numbers is held only through a contact.** In the drill the shell and the
  partition lay on the edges that moved, so they are held. A wall a room has outgrown without
  ever touching it, a polygon room's side, or a piece whose back stood off the edge records no
  contact, so the report names only what that broke (`W_ROOM_OUTSIDE_SHELL`,
  `W_BOUNDARY_NO_WALL`). Derive walls from rooms (`walls from rooms`) and they follow instead.
- **Elements pair by id.** Under `--against`, a statement inserted ahead of elements with
  positional ids (`partition_2`) can shift them, as in `diffPlans`. Doors, windows and cased openings that
  `id_deltas` matches are exceptions. Rooms follow the pairs from `diffPlans`, including
  matches by unique label. Other built-in elements without a special pairing rule, such as columns,
  follow definite matches in `id_deltas`. Furniture with no written id has its own rule. Its
  pairing works like this. For a component called without `place`, the comparison follows the
  call and its argument expressions, including enclosing calls and scalar loop values.
  For example, given `wing(0)` and `wing(w)`, delete the first call and change `w` from 5000
  to 5200. The first bed is removed. The second moves 200 mm right and takes the first
  bed's number. Only furniture from a call without an instance name gets a
  `previously bed_2` note when its number changes. The separate `id_deltas` check
  can still decline to translate that number.

  In contrast, replace `seat(3000)` and `seat(5000)` with just `seat(5200)`.
  Neither earlier call survives as written. The new seat could be either of the
  old seats or a new one. In the bed example, `wing(w)` survives in both drafts,
  even though the value of `w` changes. A single numeric correction among otherwise
  matching calls in the same scope can also identify a piece if neither draft
  duplicates that call. The number can be one term of a sum (`wing(W+300)` to
  `wing(W+500)`). A factor, a subscript or a function's argument is not followed,
  since it can pick another piece.

  For `wing(X[i]+D)`, changing only `D` keeps the same list and index. So it does for
  `X[i+1]` and for a column of a table, `X[i][0]`. A changed
  list can make the same index point to a different item, even through a `let`.
  For `for x in XS { wing(x) }`, a single corrected entry in a list of distinct
  numbers can be followed when all other entries stay in place. Another loop in the same
  scope over a list written in place and with the same variable name must not have changed
  or have that number. Loops with another variable name, and lists with a name of their own,
  are not compared with it. When a loop makes another number of turns and what places each turn
  was rewritten as well, its pieces stay undecided: the turn taken away may have been the
  first. That is a number of the call (`wing(i*3000+300)`), a function or a `let` it
  reads (`pos(i)`), or the furniture statement in the component.
  For a loop over a range it is also what a name from outside the loop held
  (`wing(i*3000+W)`): a number, a switch, a word or a list, however the call comes to read
  it. The exception is two drafts that differ in one word only and import the same text, as
  when `N` gives both the range `0..N` and the pitch `W/N`. Turns over a list written out,
  in the loop or behind a name or parameter that passes it on, are known by their entries,
  so they follow such a name. Two named or computed entries that give the same number are
  told apart by how they are written.
  A `while` loop
  does not identify which iteration made the piece. Different nonempty labels
  rule out pairing two remaining pieces by their shared call alone.

  `transform --scale` compares the two plans before it reports: once every element is
  the old one times the factor, each piece is the one with its own number, and the report
  gives its move. Comparing the same two files with `impact --against` has no such proof.

  Equal pieces cancel. The report lists remaining possible moves separately as
  `removed` and `added` with the note `cannot determine whether this piece moved`.
  If call comparison reaches its bounded work limit, the affected rows say so.
  Furniture outside those calls still follows the ordinary rules. Use `place`
  with a different name for each instance to keep them distinct. An id written
  inside a repeated bare call would repeat too (`E_DUP_ID`).

  Outside bare calls, an unchanged statement gives expansion order only when it
  identifies one source location in each draft. To tell loops apart, the comparison tries their
  headers with local bindings and assignments first, then the headers alone. Remaining pieces
  pair by equal geometry, then by looks and position. When a labelled piece stands where one with
  another label was taken away, and nothing else about it but its place changed, it `moved` and the
  other is `removed`; not when every place still has a piece and no place is new, which reads as labels
  edited in place. Indistinguishable pieces are `removed` and `added`,
  so write an id on furniture you want followed through a larger edit.
- **The top-level `changed[]` and `held[]` are the lowest storey's**, as the top-level facts of
  `describe()` are. Read `other_storeys[]` as well on a plan of several. A storey whose number only one
  side has is not compared, and `coverage.other_storeys.not_compared` names it. When the other storeys
  together run out of the step budget, none of them is given (`reason: "budget"`, and a line of the text
  says so). A lock reads the lowest storey only.
- **A storey's own height, slab, clear height, name and floor level are not compared**, on any storey, nor is the
  plan's `datum`. Compare `heights` in `describe()`.
- **A binding is one variable of one scope**, and what counts is the value an element read. A
  component's `let` is one per placed instance, a block's `let W` is not the plan's `W`, and a loop's
  `let x = 0 * W` or `i * W` on its first turn did not change with `W`, so nothing is held for it.
  `lets` lists each place of the source that binds a changed name, so two entries can share a name.
  Two imports of one file can each contribute a row. Repeated calls through the same alias share
  that row. On each storey, equal numbers of calls pair in execution order even if an alias changes.
  With more calls on one side, calls through the same alias pair first and the rest pair in order.
  A `let` written another way for the same value (`3000`, `2 * 1500`) is listed and reaches nothing;
  a function counts as changed when its text did, or something it reads. An element that did not
  follow a changed value it reads (`min(W, 2000)`) is still held.
- **`unexplained`** remains where a position is found by search rather than read from a name:
  a piece placed `flush` measures from the wall behind it, so a thicker wall moves it with no
  recorded dependency (`--set T=300` on `examples/two-storey.arch`, `--set T=400` on `examples/townhouse.arch`). An element of a `place` whose `at` was edited to a literal is
  `unexplained` too: its own statement did not change.
- **A wall `walls from rooms` derives stands where its rooms do**, so a room that changed is its cause
  before `except` or `status` is. Of a partition, only `except` of one of its two rooms counts. The
  thickness is the cause of a new thickness, and of the size of a room written `clear` beside the wall:
  that room's `why` names the wall.
- **A wall changes only in its own geometry** (points, arcs, closure, thickness); a door widened
  in it changes the door, not the wall.
- **A diagnostic is keyed by the element it was raised on**, one copy of a loop's or a component's
  statement included. `W_FLOOR_UNASSIGNED` follows the region enclosed by the walls. When those
  walls enclose the same region, a room moving inside it does not by itself make a new warning.
  Otherwise, the regions must share at least half the larger region. On a split or join, pieces
  wholly inside the original region count together toward half, including pieces a room fills.
  Only one warning carries over, preferring the largest matching piece. That piece must also have
  enough unassigned floor with the original rooms. It needs at least 0.5 m² outside rooms and other
  cover. If at least 95% is covered, one connected piece of at least 0.5 m² must fit a circle
  600 mm across. A thin strip alone can therefore fall short even if its area exceeds 0.5 m².
  If the comparison cannot trace the outline of the empty floor, it leaves that storey's floor
  warnings out of the broken, healed and unchanged counts. Other storeys are still compared.
  If the shared step budget runs out, it leaves out floor warnings on every storey.
  In both cases, `coverage.diagnostics.not_read` names `W_FLOOR_UNASSIGNED` and the summary says why.
  The same list names any warning codes withheld for an incomplete transfer search.
  If either side skipped a code on a storey, the comparison leaves it out on that storey
  on both sides. A missing check cannot count as a new or fixed warning.
  A side that does not resolve keys its errors by no element. The errors both sides have
  are listed in `diagnostics.unchanged_errors` (`Errors both sides have` in the text) and counted in
  `unchanged_count`.

## `lint` — architectural soundness

`archlang lint plan.arch --json` returns advisory `W_*` diagnostics. A warning tied to
the input can include a `span`, `line` and `col`. The CLI's `fix` gives advice. Suggested
edits, when available, appear in `fixes`. For example, `W_NO_ENTRANCE` concerns the whole
plan. It has `hints` and a `fix` but no position or edits. Warnings never block rendering — they flag
*habitability*, not *validity*. The rules, grouped by what they watch:

| Family | Example codes |
|--------|---------------|
| Room | `W_ROOM_TOO_SMALL`, `W_ROOM_DISCONNECTED`, `W_BEDROOM_NO_WINDOW`, `W_HABITABLE_NO_WINDOW`, `W_ROOM_MISSING_DEFINING`, `W_LABEL_PIECE_MISSING`, `W_TABLE_NO_SEAT`, `W_ROOM_OVERLAP`, `W_ROOM_NOT_EQUATOR_FACING` |
| Placement | `W_DOOR_OFF_WALL`, `W_WINDOW_OFF_WALL`, `W_OPENING_OFF_WALL`, `W_OPENING_LONGER_THAN_WALL`, `W_OPENING_PAST_WALL_END`, `W_OPENING_ABOVE_LINING`, `W_OPENING_ABOVE_ROOF` |
| Door / circulation | `W_DOOR_CLEARANCE`, `W_DOOR_ONTO_VOID`, `W_SWING_OBSTRUCTED`, `W_DOORWAY_BLOCKED`, `W_LEAF_ACROSS_DOORWAY`, `W_LEAF_TOO_WIDE`, `W_NO_ENTRANCE` |
| Reachability | `W_ROOM_UNREACHABLE`, `W_BATH_VIA_BEDROOM`, `W_EXTERIOR_DOOR_ONTO_ROOF` |
| Wet rooms | `W_ROOM_NOT_ENCLOSED`, `W_ROOM_NO_FIXTURE` |
| Garage | `W_GARAGE_TOO_NARROW` |
| Stairs | `W_STAIR_DIR_MISMATCH`, `W_STAIR_TOO_STEEP`, `W_STAIR_RISER_TOO_HIGH`, `W_STAIR_NO_LANDING`, `W_STAIR_NO_VOID`, `W_STAIR_PAST_ROOF`, `W_STAIR_HEADROOM_LOW`, `W_SWING_OVER_STAIR` |
| Furniture / fixtures | `W_FIXTURE_FLOATING`, `W_FIXTURE_BACK_TO_ROOM`, `W_FIXTURE_WRONG_ROOM`, `W_FURNITURE_OVERLAP`, `W_FURN_CLEARANCE`, `W_WC_SIDE_CLEARANCE`, `W_ACCESSIBLE_WC_SIDE_WALL`, `W_ACCESSIBLE_WC_NO_SEAT`, `W_FURNITURE_OVER_WINDOW`, `W_HOB_UNDER_WINDOW`, `W_HOB_FRIDGE_GAP`, `W_HOB_NO_LANDING`, `W_FOOTPRINT_TRANSPOSED`, `W_BED_UNDERSIZED`, `W_BED_HEAD_AT_WINDOW`, `W_FURNITURE_ON_STAIR`, `W_FURNITURE_ON_VOID`, `W_SEAT_FACING_WALL`, `W_SEAT_DRAWN_TWICE`, `W_SEAT_SPACING` |
| Circulation quality | `W_ROOM_NO_CLEAR_PATH`, `W_PATH_TOO_NARROW`, `W_CIRCUITOUS_PATH` |
| Circulation and privacy | `W_ROOM_VIA_PRIVATE`, `W_WET_ROOM_DOOR`, `W_ENTRANCE_INTO_PRIVATE`, `W_CORRIDOR_DRAWN_INSIDE` |
| Enclosure | `W_BOUNDARY_NO_WALL`, `W_FLOOR_UNASSIGNED`, `W_ROOF_CONFLICT`, `W_ROOM_OUTSIDE_SHELL`, `W_ROOM_PAST_ROOF`, `W_WALL_OUTSIDE_SHELL` |
| Annotation | `W_DIM_INSIDE`, `W_DIM_OVERLAP`, `W_DIM_TEXT_MISMATCH`, `W_OPENING_NOT_DIMENSIONED`, `W_OVERALL_NOT_DIMENSIONED`, `W_DIM_THICKNESS_UNPLACED`, `W_SCALE_WITHOUT_PAPER`, `W_EXPECT_UNFULFILLED` |

Standalone `lint()` reports `W_DOOR_OFF_WALL`, `W_WINDOW_OFF_WALL` and `W_OPENING_OFF_WALL`
when the door, window or cased opening has no host. A distant point can still have a host.
In that case only the compiler reports the placement warning. A sketch without walls gets
no placement warning. When combining both reports, keep the compiler's copy of each warning.
Use `[...compile(src).diagnostics, ...lintAfterCompile(src)]` to do this in the library.

Every code is documented — with cause, fix, and example — in the
[error catalog](error-codes.md), or run `archlang explain W_SWING_OBSTRUCTED`. (In human
mode each diagnostic already prints its catalogued `= fix:` line, so the lookup is
usually unnecessary.)

`W_BATH_VIA_BEDROOM` is about a storey's bathroom provision, not one room: it fires on
every bathroom or WC reachable only through a bedroom when **no** bathroom or WC on that
storey is reachable from the entrance without passing through one. An en-suite beside a
family bathroom — or just a WC — that is reached without crossing a bedroom (off the hall,
say) is the conventional case and is not flagged. The check runs per storey, so a WC on
the ground floor does not excuse a first floor whose only bathroom is an en-suite. A room that is
also a living, dining, kitchen, hall, circulation or entry space is no bedroom here, so a studio
(`uses living bedroom`) may hold the only door to its bathroom.

`W_ROOM_VIA_PRIVATE` is the general case. Take one bedroom, bathroom or WC out of the access
graph: any room that is then cut off from the entrance is reached only through it, and the
warning names the private rooms on that route in order and the room's access depth. An
en-suite, a WC behind a bathroom and a storage room are exempt. `W_WET_ROOM_DOOR` reads a
bathroom's or WC's connectors (no door, a door straight onto a kitchen or dining room, or two
doors that make it a passage), and `W_ENTRANCE_INTO_PRIVATE` fires when every door from
outside opens into a bedroom, bathroom or WC. All three read `uses` (authored, or from the label
vocabulary) and skip a room with no classified use. Their hints offer only doors on edges two
rooms really share, measured, and never suggest shrinking or deleting a room.
`W_CORRIDOR_DRAWN_INSIDE` fires when every door to the outside opens onto an `outdoor balcony`
and a room that is only entry, hall or circulation (its label naming no store, utility room or
place of work), holds no stair or lift and has no door to the outside opens only into one other
room, by a hinged door: the building's corridor is drawn inside
the dwelling (or the dwelling's entrance lacks its door out), so the front door reads as an inside
door and the only way in reads as the balcony. It reports; it does not read the room as the way in.

The enclosure rules compare the rooms with the walls. `W_BOUNDARY_NO_WALL` fires when two
rooms share an edge and more than a doorway's width of it (900 mm) has no wall, door, cased
opening or fixed counter on it. The clear width ends at the wall face, including where
a partition turns along the shared edge or meets a curved end wall. A wall that
meets the shared line square and ends on it closes its thickness of it, as it would 10 mm past it. Where
the two rooms are drawn to a partition's faces, that line is midway between them. With only end walls,
the rooms still have no wall between them. The suggested partition reaches the wall
centreline so rounding cannot leave a sliver open. Two rooms that are each kitchen,
dining or living are an open-plan pair and are exempt. An outlined counter closes only
the stretches where it crosses the shared edge. The pairs are compared in source order under a count of the
storey's own (the evaluator's 5,000,000 steps); past it, which hundreds of rooms that overlap
one another reach, or a storey whose walls, openings and furniture cost that much to index, the
warnings already found stand and the pairs left are not judged: the coverage report records
`enclosure-budget` with the cap `room-pairs` when the count ran out comparing the pairs, and
`wall-index` when it ran out building the index of the walls, openings and furniture those
comparisons read, or when building and querying that index had spent more than half of the count. A plan
of two storeys or more has a total as well, 16,041,000 steps for one `lint()` run, which every
rule counted in these steps draws on, the lowest storey first. Past it a rule keeps what it has
found and the coverage report records `plan-budget`, with the rule's `codes` and the storeys it did
not finish. A 24-storey tower of 200 flats a floor spends a tenth of it. `W_WALL_END_SHORT` and
`W_FLOOR_UNASSIGNED` count what they read near each wall end and each walled region against the same two limits, past
a free part an ordinary storey stays within. Past the storey's own, the slits and regions already found stand, the
wall ends and regions not yet reached are not judged, and the coverage report records `enclosure-budget` with the cap
`point-tests`. Thousands of walls a few millimetres apart reach it. `W_FLOOR_UNASSIGNED` fires when a closed region of floor the
walls enclose is less than 95 % covered by rooms (an `outdoor` surface, a `void`, a stair and the
floor past a [lower storey's roof](#an-attic-under-a-lower-storeys-roof) also count as cover; round a lift in a shaft with no room, only a gap a person could stand in is reported), or, whatever the share, when one connected piece of the empty floor holds
a circle 600 mm across and 0.5 m² of floor, so a person could stand in it (a bay beyond a room's
straight edge, an alcove); it names the rooms beside the empty floor. A walled pocket with no
door or window into it and no room on it, such as a duct, is not reported. A wall counts as
the boundary between two rooms when its body stands on their shared edge, not merely near
it. `W_ROOM_OUTSIDE_SHELL` fires when part of a room lies outside every wall, and only for a
room most of whose floor is inside walls: with no closed shell around it, it says nothing. All three measure the shapes themselves, so curved walls and circular rooms are
measured exactly.

`W_DOOR_ONTO_VOID` reads the floor in front of each door and cased `opening`, on both sides: a strip as wide as
the opening and 300 mm deep from the wall's face. It fires when 50 mm or more of that strip, each way, lies on a
`void` of the same storey. The message gives how much of the width has no floor. A wall that stands in the strip is
not read. A hole that begins 300 mm or
more from the wall is not reported. In a void that a stair, lift or escalator of the storey stands in, the floor
is read only 300 mm or more from that run (from each flight and landing of a turning stair).

`W_STAIR_DIR_MISMATCH` fires when a storey draws a stair `dir up` on the last stop of its `id`, above another
stop: no storey above draws it, so the `UP` arrow leads nowhere and the climb is not judged. It also fires when a
storey draws a stair `dir down` and the next stop of its `id` is on a storey above. No storey then draws the climb between the two, and `W_STAIR_TOO_STEEP`, `W_STAIR_RISER_TOO_HIGH` and
`W_STAIR_NO_VOID`, which read the `dir up` run, do not judge it. An escalator is not reported by `W_STAIR_DIR_MISMATCH`.

`W_STAIR_NO_VOID` also checks escalators in either direction. It reports the upper stop if a strip
of floor covers the run from end to end. A `void` or the edge of the floor can open the way.
A gallery that ends at the upper landing needs no hole. When the lower arrow points down and
the upper one up, neither stop draws the climb toward the other. Both possible footprints must
be covered for a warning.

On a storey between stops, the warning points to the lower stop. If every storey from the lower
stop through the one just below the upper stop has a written height, the check reads only the part
of the run where the incline can meet the floor. It allows landings of any length and an incline
of at most 35°, the steepest that GB 16899-2011 permits. For example, a 15400 mm run that climbs
6000 mm meets a floor 4500 mm up somewhere between 6427 mm and 13258 mm from its foot. The warning
needs a strip of floor over that whole part, with no `void` in it. A run too short for any landing
at 35° is read at one line, the floor's share of the rise. If any of those heights is missing, the
check requires a strip of floor along the entire run, as at the upper stop. A window sill or a door
head cannot supply a storey height.

The rectangle can include level landings, as in the ferry terminal. Their lengths are unknown, so
some covered inclines get no warning. Where the check reads the whole run, a full-width opening just
at the foot is enough to silence it. For example, a run at `(1500,1500) size 1000x4000` has its foot
at the bottom. A `void at (1500,5400) size 1000x500` silences the warning, and so does an upper floor
that stops at y = 5000 and leaves only the last 500 mm open. Check that the opening
actually covers the incline.

No rule checks an escalator's pitch or headroom. The headroom depends on where the incline starts
and how thick the floor is, and the plan gives neither.

`W_STAIR_PAST_ROOF` fires when a stair that arrives on the storey, or the `void` over it, goes more than
1 mm past that same line: one finding for the stair and its void, which says how far past, and no fix. Otherwise `W_STAIR_HEADROOM_LOW`
fires when the roof itself is below the ruleset's `stairHeadroomMm` at the stair's head: 2000 mm by default
(Approved Document K (2013) 1.11 and Diagram 1.3), 2032 mm under `us-residential-advisory` (IRC (2021)
R311.7.2), `null` to turn it off. Only a library call sets another figure,
`lint(source, { ruleset: { stairHeadroomMm: 1800 } })`: `archlang lint` takes a profile's figure and no other. Where
the roof is below the limit everywhere inside the wall centrelines, no move under it helps: the message gives its
greatest height there (a mono-pitch roof is higher still at its outer edge) and the hint asks for a higher roof
instead. For a move or a turn, the roof must be high enough across the whole top step, with every flight and
landing under the roof and between the inside faces of the supporting walls. Where a landing at one
of its ends then lies along the slope, the landing at each end must fit there too, as deep as `W_STAIR_NO_LANDING` asks; the hint
gives that depth, and the floor may have to be extended to it. If a move alone cannot give that clearance, the hint may suggest turning the stair so its top step runs along the slope's level lines. It checks
the direction of the climb after the turn (a stair written straight in the plan climbs up the page or to its left).
A stair can move within a larger `void`. Check the opening at the new position and move or resize it if needed.
The rule still checks the opening as drawn for `W_STAIR_PAST_ROOF`.

Where neither move nor turn fits, the hint names the clauses that can raise the surface it measured.
With no declared lining those are the roof's `pitch`
and `eaves`. A lining is shaped by its `ceiling`, its `slope` (the roof's `pitch` where it writes none) and its `flat`
where it has one, never by `eaves`. One of them alone may not be enough: a `flat` must stay below the lining's peak, and
a higher one does nothing for a head whose edge is under the slope. A lining must also stay under the roof's outer
planes. One that does not reach above the floor is not read until it does. The warning gives the headroom at the
head with the same clear or written height cap as `under_roof` (`describe --facts stairs`). When the slab
prevents measurement, the rule still checks the roof and gives the height to that surface.
The warning writes it in hundredths of a millimetre, always as a
figure under the limit, or only as less than the limit where no hundredth says it truly; the fact is to the
nearest 0.001 mm, so an `at_most` figure can be up to 0.0005 mm under the height read. The rule judges the roof before the cap, so a
low ceiling alone is the clear-height rules' to report. A roof written on the stair's own storey is judged as one written below. Under a roof with hips or a `roof polygon` both rules judge the faces, and the hint does not work out where the stair would fit. It says whether the roof is high enough anywhere inside the walls. Under a roof 2553.20 mm over a stair's head, an attic
2100 mm high under a 220 mm slab reads 1880 mm in `under_roof`, and no warning is given. Under a roof with no declared lining
the height is an upper limit, so a figure under the limit is under it for certain; a figure over it says
nothing, and nothing is said. The headroom over the flight on the storey it climbs from is not read here.

`W_ROOF_CONFLICT` points to the second of two roofs on the same storey that follow the same
wall, or two walls drawn on one ring, or trace the same outline, and give different outer heights
somewhere over their shared area. A later roof is reported once: the warning is on the first earlier roof
it contradicts and says how many it contradicts in all. It compares roofs with matching `status`; a roof
without one counts as `existing`. An `existing` roof beside a `new` one is not reported, on purpose. If the
new roof takes the old one's place, mark the old one `demolish`: left `existing`, both stand when the work is
done. A different
starting corner, winding or extra point on a straight edge makes no difference. Two roofs
can share a wall and have different overhangs. A wing that overlaps only part of the main
roof is outside this check. The warning says which roof supplies a ceiling lining for
clear heights on this storey. A room where two linings overlap is omitted.

`W_ROOM_PAST_ROOF` fires when a room has floor more than 1 mm past the 0 m line of
[a lower storey's roof](#an-attic-under-a-lower-storeys-roof) that no other roof covers. It reports the
room once and gives the coordinate of every such line that the room reaches. It reads the same roof as `describe --facts headroom`.
A roof of the room's own storey over the whole room settles it. So does a roof of a storey between, even one
wholly below this floor: the room then stands on that roof, as a top storey set back on a flat roof does, and the
roof further down is not its ceiling. Two or more roofs of one storey that cover the room only together settle it
too. Where a [wing's roof runs into the main one](#a-wings-roof-against-the-main-roof) the lines are those of the higher of the
two, as in that fact: the main roof's goes on to where the wing stands over it, and the wing's own are named with it. A
room that crosses only the wing's is told of that one. Beside any other roof at the eaves there is no line. Where the
joined roofs do not fit in the storey's steps, only the main roof's own lines are read, as beside any other roof, and both
floor rules file `roof-line-budget` (`plan-budget` when it was the total).

Beyond the line, `W_FLOOR_UNASSIGNED` counts the strip as assigned except where another roof covers it. It also counts the
floor beside a mono-pitch wing whose roof, run on to that line, stays less than 1000 mm above the floor; every other
reader has that floor as a roof junction where the wing does not run in, and says nothing about it.
Where the roofs of the room's own storey or of a storey between cover the whole strip, they settle it as they
settle a room, however low they are. A roof over only part of it covers the floor it stands above and no more:
where a dormer on the lower storey is itself below
this floor, that floor has no headroom either, and both rules read it so. A roof on a wall ring is read inside the
wall centrelines, so one that rises above this floor only over its overhang covers none of the strip. A `roof polygon` is read by its outer
planes there; an outline with no planes covers all it is drawn over.
For example, a dormer's `roof polygon` can be on the room's storey, on a storey between, or beside the
main roof on the lower storey. The floor under the dormer still needs a room. Extend the attic over it
or draw the bay as a separate room. Either clears both warnings for that floor, even when two roofs
together cover the bay. Where only part of the room beyond the line is covered, keep that part and
trim the rest.

The fix ends the room at the next whole millimetre inside the line, or the next multiple of the plan's
`grid`. A dormer at one edge still lets the fix trim the opposite edge. There is no fix when:

- the room is not written as `at (x,y) size <w>x<h>` or a `polygon` in plain numbers with square edges, or is
  placed against another room, imported, drawn by a component, or inside a `for` or an `if`;
- the cut would take floor under another roof, beyond the roof's walls or under a wing's roof, or two roofs
  stand over the room side by side;
- cutting it would leave nothing, two pieces, less than `minPathClearWidthMm` (700 mm) between its own edges,
  less than its use's least area, or its pinned label outside, or a coarse `grid` would leave floor a person
  could stand on in no room;
- the cuts offered on one walled face of the storey would together, with the floor already in no room, raise
  `W_FLOOR_UNASSIGNED` there, by the share the rooms cover or by a piece a person could stand in: then none of
  them is offered, since fixes are applied together. Nor is any where the storey's step budget, or what is left of the
  [plan's total](#coverage-what-lint-did-not-check), has no room for measuring that face; the warnings stay, and no room goes unread for it;
- it is a bath or WC, whose new edge would have no wall;
- a door, window, opening, stair (with its landing), void or piece of furniture stands on the removed floor or
  on its edge;
- anything else on the storey takes its position from the room, including in a component called without `place` (one nothing calls is
  not read);
- a plugin statement, there or on the storey, has no declared `reads`, so it may use the room's position without naming the room.

Walls, columns, outdoor surfaces and written `dim`s stay where they are. The fix does not measure the way
left between the new edge and a piece of furniture, nor the areas and widths a residential-advisory profile
asks for. A room with a curved edge is a
`curved-room-under-roof` skip, one under two roofs of the same storey `overlapping-roofs`, and the rooms left
when the step budget runs out `roof-line-budget` (`plan-budget` when it was the total of the whole plan); on a
storey whose roofs alone pass either, `W_FLOOR_UNASSIGNED` files that skip too, since it does not know which floor has headroom.
Where only a wing's roof run into the main one does not fit, both rules file it and go on by the main roof's own lines.

**A roof closes the exterior ring.** `W_EXTERIOR_RING_OPEN` names the gaps between exterior walls that stand
on a room and close nothing. An attic's gables end at the eaves with no wall to meet, because the roof comes
down to the floor there, so the 0 m line of [a lower storey's roof](#an-attic-under-a-lower-storeys-roof) counts
as a piece of exterior wall between the outermost wall ends that reach it:

- An end reaches the line when it is past it, or when the wall as drawn (half its thickness beyond its last
  point) stops no more than 100 mm inside it. Along the line it may stand up to half the lower wall's thickness
  beyond the roof's ring. The 100 mm are the rule's own, for eaves and a pitch measured on site: `wallGapMm`
  does not change them.
- The walls and those lines must leave no room of the storey outside. A hole in a gable can keep the storey
  open even when the roof closes both eaves. The check tries bridging the reported holes between straight ends
  that face each other along a gable perpendicular to the eaves. It keeps the warnings for those holes. If the
  bridges leave the gables at the eaves whole and close the storey, it drops the warnings for gaps spanned by
  one uninterrupted stretch of the roof line. A slit reported by `W_WALL_END_SHORT` is never bridged.
  A separate exterior wall farther along the same gable line on that storey can keep the eave warnings too.
  A room that still runs past the line keeps the warnings. The roof also closes a gap from the end of a straight
  wall along the eaves to the face of another wall, as between a gable and an open annex, only as far as the roof
  goes. The roof never makes the count higher. It can change which end a warning names. A gap that runs to the eaves, whose far side
  the walls alone leave to a gap beside it, is named by its one free end once the line stops it there.
- Each gap is one warning, read off the outlines of the rooms left open: a stretch no exterior wall stands along,
  followed round corners, from room to room and across floor that is in no room, such as a hall left without a `room`.
  Ground is taken as such floor where rooms stand round it with no exterior wall along it and no open-air surface on
  it. What stands across a court or a porch, seen through a gap, does not count against it. A court with rooms open to
  it on every side reads as such floor too, unless a surface is drawn there: the plan holds nothing that tells the two
  apart. A cross wall that ends on an open side does not cut it in two, and is named as the end of a gap only where it
  stops short inside. Where a gap continues along the room outline past the pair of ends, the same warning
  can name the adjacent free ends, whether the outline is straight, bent or curved. Where the far side of a gap
  is another wall's face, the one free end is named alone.
- A line is read only where its roof is the ceiling of the rooms over its ring, and not where another roof stands
  over the floor at the line (a dormer may be open there), or where a storey's `height` is not written. A
  [wall dormer](language-reference.md#roof--the-eaves-projection-line-v129) of that same roof does not stop it:
  round the floor the dormer gives, its front and its two sides count as the wall.
- The line is broken where open-air ground, an `outdoor` surface or a room open to the sky, reaches it or comes
  within 100 mm of it. Over a balcony cut into the roof there, no warning is dropped until exterior walls round it run
  out to the line. One set further back does not break the line, so its sides are not checked.
- A gap in a cross wall between two rooms the walls and the roof enclose is inside the house, and is not reported.
  Open-air ground on that wall's line keeps the warning, wherever along it the ground lies, unless one room on each
  side covers the whole gap. Then ground further along does not, so the corner terrace of an L-shaped attic keeps no
  warning, when it reaches the roof's line, no other gap on that wall's line is open, and the exterior walls do not
  close round the terrace, as a wall written along the eaves in front of it does. A gap that runs on to the
  eaves is open.

So gables may be written to the line or full width, as on the storey below. A warning that stays because an
end stops short of its nearest line gives the distance when the wall as drawn stops no more than 1000 mm inside it:
"the end at (0, 2552) stops 1000.3 mm inside it", measured from the wall's last point. An end further in is given
none, and neither is the edge of a hole where the wall runs away from the line. Only this warning reads the line as a wall:
`describe()` still says `no-closed-exterior-ring`, and no area changes. A budget that runs out
(`roof-line-budget`, `enclosure-budget`) is a coverage skip, and then no warning is dropped. Where the total of
the whole plan ran out first (`plan-budget`), the storey's gaps are not reported, since the roof may close them.
Nor are they where so many walls crowd together that the search for the slits `W_WALL_END_SHORT` reports stopped
(`enclosure-budget` with the cap `point-tests`, or `plan-budget`) before it reached every free end of those exterior
walls: a gap could be one of those slits.

**No warning does not mean the storey is closed.** The check pairs the free ends of exterior walls that could
make a ring. Exterior walls that all lie on one straight line could not, as a lean-to's wall or a boundary wall
could not, so when a whole gable is missing and the other, a straight one, is the only exterior wall left, there is no gap to
report, with the roof or without it. With an exterior cross wall beside it, or short returns at its ends, the walls are not on
one line, and the check warns, with two exceptions: a cross wall that lies along no room's edge stands for no
storey's wall and is not read, and where the roof closes the ring the warning is dropped like any other. A wall that is not written leaves nothing behind that tells it from one left out on purpose. The
attic of issue #1733 beside a wing, its gables 3940 mm long:

| Exterior walls written | Warnings without the roof | With the roof |
|---|---|---|
| both gables | 2 | 0: the roof closes the two gaps |
| one straight gable, the other missing | 0: no gap to pair | 0: nothing for the roof to drop |
| both, with a 900 mm hole in one | 3 | 1 for the hole in the gable |
| both, one end 1000 mm shorter | 2 | 2: that end is 1258.3 mm inside the line, too far for a distance to be given |

`describe()` reads `no-closed-exterior-ring` in every row, since it counts written walls alone. Where a gable
could be missing, look at the drawing or list the storey's exterior walls.

`W_WALL_OUTSIDE_SHELL` measures a partition or interior wall against the outer face of the
closed exterior shell on its storey. If either drawn end of any exterior wall with a
thickness meets no wall, the rule skips the whole storey with the public `LintSkipReason`
value `open-exterior-run`. Any height counts, a parapet-high exterior wall as well as a
storey-high one; a `status demolish` wall is not read. This includes an open carport
attached to a closed house and a detached exterior wall. A wall of any category can close
an end. Sections on explicit outdoor surfaces and fully enclosed room floors are exempt. If
the rule needs to check the supporting floor and cannot measure it, it records
`unmeasured-floor`; a counted work limit records `enclosure-budget`.
`W_OPENING_LONGER_THAN_WALL` compares the width of a door, window or cased opening with
its continuous straight wall run, or the length along its host arc. The run carries on over
the wall's in-line vertices and over another wall of the same thickness drawn on along the
same line, and reads the same from every wall on it. It gives the maximum width at the drawn
centre, allowing for the jamb clearance `E_OPENING_NIB` requires at meeting walls. An opening
can reach a free end. When it passes an end where no wall meets it, `W_OPENING_PAST_WALL_END`
reports how far the outer jamb goes past. This includes a door, window or cased opening whose
centre or even both jambs lie beyond the end of the straight run or arc. If the centre is on
the run and the opening is wider than the run, only `W_OPENING_LONGER_THAN_WALL` reports the
overrun. On a straight run, when the opening overlaps a meeting wall or leaves too short
a nib at the end, `W_OPENING_AT_JUNCTION` reports that junction instead (or
`W_DOOR_NEAR_CORNER` for a door at a corner). If the whole opening lies past the end and
clears the junction, `W_OPENING_PAST_WALL_END` names the end and says whether another wall
meets it, the wall itself turns there, or it stops at an `open between` boundary. On an arc,
the junction rule cannot measure an opening whose centre lies beyond the sweep, so
`W_OPENING_PAST_WALL_END` reports it whatever meets the arc there. An opening
far from its wall can also receive a placement warning such as `W_WINDOW_OFF_WALL` at
compile time.
`W_OPENING_AT_JUNCTION`, `W_OPENING_OVERLAP` and `W_DOOR_NEAR_CORNER` read the same whole run,
so a wall, an opening or a corner just past an in-line vertex or a joint counts too.
`W_OPENING_AT_JUNCTION` also counts a wall whose square end reaches a straight host although its
last point stops short of the host's face, and a curved wall that crosses the host part-way along
itself. A curve that only touches the side of the host is not counted.

Two rules compare an opening's written `head` with the [planes a roof declares](language-reference.md#roof--the-eaves-projection-line-v129)
over it, jamb to jamb: `W_OPENING_ABOVE_LINING` fires where the room-side ceiling lining is lower
than the head, and `W_OPENING_ABOVE_ROOF` where the outer roof plane is. Each message gives the head,
how much of the width is too high and the lowest height there; a head through both planes raises both.
The head is compared as written, so an opening that writes none is not judged. Where no plane settles
the width, the [coverage report](#coverage-what-lint-did-not-check) says so instead: `no-roof-plane`
(part of the width is under no declared plane), `roof-junction` (two roofs disagree over the opening,
or it leads into a wing, or stands in the wing's own wall under the roof's eaves, and the junction is
not declared), `curved-opening-host` and `slope-budget`. An opening off every wall is not judged:
`W_DOOR_OFF_WALL` and its siblings report it. A gutter inside the wall's thickness counts, and so do two
`roof polygon`s that meet over the wall between the two rooms a door joins: a head above both is reported.
A roof that only comes up to the wall's face is not over it, so a door towards it stays a `roof-junction`.
Under a `roof polygon`, a wing is told from the rooms drawn. Without them a door in a block's own wall is
judged under that block's roof, even where it leads into a link.

On a storey whose own roofs declare no planes, and for an opening none of its own storey's roofs stands over, both rules read the roof of the storeys below instead, the
surface [`headroom` reads there](#an-attic-under-a-lower-storeys-roof), and the message names its level.
One warning is given for each roof: `W_OPENING_ABOVE_LINING` where the declared lining rises above this floor,
else `W_OPENING_ABOVE_ROOF`, read to the roof's outer surface. The roof must stand over the room the opening
belongs to: a window that looks out over a wing's roof is not under it. Between a room under the roof and one
that is not, or with no room drawn and the roof on one side only, a head above it is a `roof-junction`. A roof
with planes that is not carried up, over the opening or its room, is `roof-not-carried`, whatever other roof is read there. On a storey with declared planes of its own, only those are read.

Two clearance rules read furniture against its surroundings, from the drawn shapes.
`W_WC_SIDE_CLEARANCE` fires when a WC's centreline is nearer than the ruleset's
`wcSideClearanceMm` (400 mm by default) to a wall face, a `column` or a piece standing beside the pan, measured
square to the centreline over the pan's depth; a mirror above it, a rug under it and a door's
swing do not count. `W_FURNITURE_OVER_WINDOW` fires when a tall unit (a fridge, wardrobe,
bookcase or locker) stands against a window's wall across part of its span, on either side of
the wall; a window whose sill is at or above 2100 mm is a high window over the unit and is not
judged. Against a `sill 0` window it reads every other piece at the cut plane too, when it stands
on the wall's face: nothing stands lower than a sill at the floor, so no height is needed, and a
window with no `sill` clause takes the 900 mm default and is not read this way. Both rules give the
measured figure in the hint, with a slide that clears it when one fits along the wall, and neither
offers a machine fix.

`W_BED_HEAD_AT_WINDOW` warns once per `bed` or `double_bed` whose headboard runs along a window
in an `exterior` wall on the same storey. It follows the pillow edge through turns and mirrors.
That edge must be parallel to the wall, within 30 mm of its face and overlap the opening by a
length greater than 100 mm. ArchLang sets that allowance and the default `bedHeadSillMm` of
1500 mm. A sill at or above that height is clear. Set `bedHeadSillMm` to `null` to turn off
this advice. The message gives the overlap and window width. When a checked slide fits, the
hint gives the distance and direction. Correct a `W_FOOTPRINT_TRANSPOSED` bed first.
Lint coverage records curved and oblique hosts that the check cannot measure. A floor-length window can also raise `W_FURNITURE_OVER_WINDOW`.

`W_ACCESSIBLE_WC_SIDE_WALL` reads the other end of the same band, in a room whose label says
"accessible", "wheelchair", "disabled" or 「无障碍」 (not "Non-accessible", "not wheelchair accessible" or 「非无障碍」): it fires when the pan's centreline stands farther than
`wcAccessibleSideWallMaxMm` (500 mm) from the face of the wall on either side, so no grab rail can
be fixed within reach (Approved Document M4(2) Diagram 2.5 and M4(3) Diagrams 3.11, 3.16: 400–500
mm; the ADA 2010 Standards 604.2's 16–18 in lies inside it). Only a straight wall counts; a basin
beside the pan holds no rail. Measured as the side-clearance rule measures, hint only.

`W_ACCESSIBLE_WC_NO_SEAT` reads the same labels: it fires once for a room that holds a `squat_wc` and no `wc`, since
there is no seat to transfer onto. It measures nothing. Neither WC figure above was read for a squat pan, so neither rule
judges one; lint coverage files `squat-pan` where one stands.

Three more read a cooking surface (`stove`, `hob`, `cooktop`; the first two also the hob plate a
long `island` draws, measured where it is drawn). `W_HOB_UNDER_WINDOW` fires when one
stands against a window's wall, no more than 30 mm off its face, across part of its span: a
curtain over the flames, and the reach across the burners to open it. `W_HOB_FRIDGE_GAP` fires when
a fridge or other tall unit stands inside `hobLandingMm` (305 mm) of the hob's side, the worktop a
cook lands a pan on. Both read every plan, a café's kitchen as a dwelling's. `W_HOB_NO_LANDING`
fires when the worktop itself is missing: a side's landing is the run of `counter` or `worktop`
pieces abutting the hob with no gap, and the NKBA guidelines (guideline 17) ask for 305 mm on one
side and 381 mm (`hobLandingLongMm`) on the other. A hob `W_HOB_FRIDGE_GAP` reports is judged here too, so both
warnings come at once. One whose side walls leave no room for the pair is not judged, and neither is a plan that reads as non-residential
or an island's hob plate (the island draws it on its own worktop, and how much is left beside it is not checked).
Its hint quotes the `counter` statements that land the hob where they fit; `finish` never leaves a
kitchen empty for it, and names it in `unresolved` where no layout it tries lands both sides (owner
ruling RM-D150).

`W_DOORWAY_BLOCKED` keeps a doorway's approach clear: the span, jamb to jamb, `doorwayLandingMm`
(300 mm) past each face of the wall, for a door and for a leaf-less `opening` alike (a counter
across an opening is a servery hatch and does not count). Of a `sliding` or `glazed_sliding` door
the span is the half that opens, not jamb to jamb, here and in `W_EXIT_APPROACH_BLOCKED`. For a cased opening wider than
1200 mm, the rule needs one continuous 1200 mm stretch clear to that depth.
Where a furniture outline changes depth, only the stretches reaching more than 1 mm into
the approach count. `W_EXIT_APPROACH_BLOCKED` measures the distance to the nearest part of
the named piece in the exit strip, even when a different part comes first along the wall.
The landing and the inside exit strip follow the wall at the door. Straight walls must be
horizontal or vertical. On a curve, the check uses the nearer axis if the tangent at the door
drifts at most 30 mm from it over half the opening width and the normal drifts at most 30 mm
over the distance from the wall centre to the far edge of the strip. This approximates the
curved face, especially for a wide door on a tight bend: on the side the wall curves round, the
face at the jambs stands nearer the room than the face at the middle. Where that is more than
30 mm and something stands within the depth of a jamb but not of the middle, the check says
neither clear nor blocked and reports `curved-approach`. A greater slant is reported as
`unsupported-host-geometry`. The exit check also reports this skip when it cannot tell which
side of a curved wall is inside the room. Suggested positions, `finish` and `repair` still keep
new pieces off the clear floor in front of a doorway in a slanting wall. For an unmeasured landing, `describe --facts clearances` reports
`approach: null` and `unmeasured: "host"`.
A `column` counts where it stands clear of the walls. A door on a stair landing is read against
columns only, and a move it is offered keeps it on the landing. What stands in a **reach-in closet**
does not count, since it is reached from the room outside, not walked in to: a rectangular room whose only use is `storage`, with straight walls at least 2100 mm high on all four
sides, at most 700 mm deep between them whatever the ruleset, whose doors and openings are all in one long side and
lead to one room. `W_PATH_TOO_NARROW` measures the walk to the closet itself as if it were empty, and the walk to every
other room with its contents in place, so no route runs through it, to another closet either. `repair` does not move its
contents away from the doorway. What stands beside the doorway is not judged: no warning says that a long cabinet runs
on behind the solid wall next to the door, out of reach. Floor in the closet that no doorway leads to is still reported,
by `W_ROOM_NO_CLEAR_PATH`. A bed in front of its door, or a `column` in it, is read as anywhere else. `describe().circulation` still measures the closet with its contents. `W_LEAF_ACROSS_DOORWAY` reads the same
zone from the same face for another door's parked leaf. `W_LEAF_TOO_WIDE` fires on a swinging leaf
over 1219 mm: a wide doorway is a `door double`, two leaves of half its width.

Narrow a noisy report with `--code` or `--severity` — on `lint` and on `validate`:

```
archlang lint plan.arch --code W_ROOM_UNREACHABLE,W_NO_ENTRANCE --json   # only these codes
archlang validate plan.arch --severity error --json                      # only the blocking errors
```

> **A display filter never changes gating.** `--code` and `--severity` (like `describe`'s
> `--select` / `--room`) filter what is *shown*; `ok` and the exit code are always computed
> from the **unfiltered** diagnostic set. A result narrowed by `--code` or `--severity` carries
> `filtered: true` and a `total_diagnostics` count, one narrowed by `--room`, `--zone` or `--level` carries
> `filtered: true`, and `--select` prints the keys you named with `ok`, `plan`, `units` and `diagnostics`, with no mark. Reading less can never make a broken
> plan look sound.

### The summary line

`lint` and `validate` open with the count and the codes: a `summary` string is the first key of
`--json` (`"7 warnings in 2 codes: W_SWING_OBSTRUCTED ×4, W_ANNOTATION_OVERLAP ×3"`, or `"no warnings"`;
`score --taste --json` on a plan that does not compile carries it too), and in the text report the
same line comes first on stderr (a clean plan prints none; `✓ ok` says it, and `--quiet` drops it).
Errors lead (`2 errors, 3 warnings in 4 codes: …`), codes run by descending count, then
alphabetically. When `validate --graph` or `--intent` fails with no diagnostics at all, the line says
`no diagnostics; validate failed on a later tier (see next)`. It is a function of the diagnostics
alone, of the whole set like `ok` (a display filter does not narrow it), and it lives in the CLI:
`lint()` returns what it always did. Read it first: output cut short (`head -c 200`) still tells you
how many warnings stand, in how many distinct codes, and the leading codes.

### Expected warnings

A deliberate exception belongs directly before the element that triggers the warning.
For example, this meter room is smaller than the default minimum.

```arch
plan "Meter room" {
  expect W_ROOM_TOO_SMALL reason "Only the meter and fuse box go here"
  room id=meters at (0,0) size 1500x2000
  walls from rooms exterior 100 partition 100
  door on meters.bottom at center width 800
}
```

A room whose use reads as storage, from `uses storage` or a name such as `store`, has no default
minimum and raises no such warning.

Give each prefix a quoted, nonblank reason. If an element has several warnings and all are
meant, write one prefix for each code, up to four:

```arch static
expect W_OPENING_AT_JUNCTION reason "Existing house, the door stays"
expect W_LEAF_ACROSS_DOORWAY reason "Existing house, the door stays"
door id=front on w at 2000 width 1010 hinge near end
```

Their order does not matter. Each one marks its own warning, and one that no longer
applies is reported alone. The same code twice or a fifth prefix is an error. Errors, compile warnings,
`correctness` findings and warnings about the whole plan cannot be expected.
The prefix belongs on a standalone element. A `room` inside a `strip` and an `open`
or `between` clause inside `walls from rooms` cannot take one.
Each loop iteration and component instance answers separately. `W_DIM_INSIDE` and
`W_DIM_OVERLAP` answer once per dimension statement, storey and named placement.

Put the prefix on the element that receives the warning. For two pieces of furniture
(`W_FURNITURE_OVERLAP`), two openings (`W_OPENING_OVERLAP`), two hand-written
dimensions (`W_DIM_OVERLAP`) or two rooms sharing an unwalled boundary
(`W_BOUNDARY_NO_WALL`), the later element in declaration order receives the warning.
A prefix on the earlier one cannot match that pair. A miss points to the prefix
and names its target by label or description. If the pair was reported, the hint
gives the id of the element that received the warning. For a piece of furniture
overlapping a column, the furniture receives the warning.
For two colliding door swings, `W_SWING_OBSTRUCTED` belongs to the **first**
door in declaration order. For `W_LEAF_ACROSS_DOORWAY`, put the prefix on the
door whose open leaf blocks the other doorway, whichever door was written first.

The first matching warning stays in the report by default. Its `expectation.span` points back
to the prefix. Strict checks and `next` skip it. Scores and evaluation still count it.

For the first listed warning on a standalone element that can still take an `expect`
prefix for it, `archlang lint` prints one example at the end. If the warning is intentional,
paste the example just before the element, on the same line or the line above it,
and replace the sample reason with your own.
Check `archlang explain W_ROOM_TOO_SMALL` or the [error catalogue](error-codes.md)
to see which statements can take a particular code.

Add `--hide-expected` to `lint`, `validate` or `compile` to replace matched warnings with a
count. The command still uses the full report for totals, `--strict` and the exit status.
A stale prefix still raises `W_EXPECT_UNFULFILLED`. Only `compile --strict` runs lint
during export.

For an editor reading standard input, run `archlang validate - --json --quiet --hide-expected`.
The `diagnostics` list omits matches. Only with this flag does `hidden_expected`
count the omitted warnings, including zero, after any stage, code or severity filter.
The `summary` and `next` fields stay the same.

`archlang preview --review --json` keeps the warning text in `marks[].message`.
Only a match adds `expectation` to the mark. Its `span` locates the prefix in the
warning's file and its `reason` preserves the decoded characters, including controls.
Reasons longer than 200 UTF-16 units are cut at a character boundary and end in
`…`. Use the span to read the full reason. The
[review mark schema](https://github.com/ChanMeng666/archlang/blob/main/schemas/review-mark.schema.json)
describes one mark.

The review legend, the playground's Checks lists and Lint panel, and VS Code label
the warning **Expected**. VS Code shows it as a hint with the reason and offers no
quick fix for it. These views and the terminal strip control characters, including
bidirectional controls, from displayed reasons. If no text remains, the label stays.
For a custom view, request `lint(source, { includeExpectationReason: true })` and call
`displayExpectationReason(d.expectation?.reason)` before escaping the text for the view.
The default result, `lint --json` and MCP lint diagnostics keep only the prefix span.

A code on the wrong kind of element gives a parse error. If the kind is eligible
but the checks finish without finding that warning, `W_EXPECT_UNFULFILLED` points
to the prefix. Both hints name the code and list the eligible kinds.
A work limit that prevents a conclusion is reported in
`coverage` under `annotation` with `reason: "plan-budget"` and the affected codes.
`validate` also shows these skips on stderr. Its JSON result and the MCP `validate`
result include the corresponding `coverage.families` entry only when expectations
could not be judged. A skip alone does not fail strict validation.
`validate --strict --json`, and the MCP `validate` with `strict: true`, also list, in `skipped_checks`, every rule family that did not fully run:
its `status` (`skipped` or `partial`) and each `reason` once, with its `why`. The list is empty when every family
ran, and absent when the plan has errors. With `--profile` it is that ruleset's list. The rooms, storeys and codes behind a reason are in `lint --json`'s
[`coverage`](#coverage-what-lint-did-not-check).
Delete a stale prefix after changing the design, including after `finish`.
Plan JSON v1 omits these prefixes and reports them in
[`dropped[]`](language-reference.md) with `annotation: "expect"`.

### The figures of a warning

`lint --json` and `validate --json` give the clearance and opening warnings a `values` key, so a
reader need not take numbers out of the sentence:

```json
{
  "subject": { "kind": "furniture", "id": "pan", "authored": true },
  "measured_mm": 300,
  "limit_mm": 400,
  "residual_mm": 100,
  "other": { "kind": "furniture", "id": "basin_2", "authored": false }
}
```

Each number is the one the sentence prints, rounded as there. So a measured figure can equal its
limit (99.6 mm is printed as 100). Take the warning itself as the verdict and do not compare the two.
A figure the sentence does not state has no field. `part: "swing"` means the floor a door's leaf
opens over and not the door. An `open-boundary` has no `id`. `authored: false` marks an id the compiler assigned. It names the element in this run
and can change when a statement is inserted, so do not edit by it. [Error codes](error-codes.md)
lists the fields of each code. In the library, pass
`{ values: diagnosticValues }` as the third argument of `diagnosticToJson`, where `lint()` ran.

### Coverage: what lint did not check

A clean lint is only as good as what the rules could see. `lint --json` appends a
`coverage` block after `diagnostics` that says which rule families ran, which skipped and
why, and which rooms no use-reading rule could judge. It is additive: the keys before it,
and the `diagnostics` array, are exactly what they would be without it, and a filter
(`--code`, `--severity`) narrows only the diagnostics. The block is absent when the plan has
errors, because no rule ran. In the library it is `lintCoverage(src)` (or
`lintWithCoverage(src)` for both at once); `lint()` itself returns only the diagnostics, and
`describe()` never reads any of it.

```json
"coverage": {
  "families": [
    { "family": "rooms", "status": "ran" },
    { "family": "orientation", "status": "skipped",
      "skipped": [{ "reason": "no-site", "why": "the plan declares no site" }] },
    { "family": "daylight", "status": "partial",
      "skipped": [{ "reason": "arc-window-unattributed",
                    "why": "a window on a curved wall is attributed to no room",
                    "rooms": ["Living"], "roomIds": ["r_living"], "level": 1 }] }
  ],
  "unclassifiedRooms": [{ "name": "Terrace", "id": "r_terrace", "level": 1 }]
}
```

Every family is listed once, in the order its first rule runs. `status` is `ran` (nothing
skipped), `skipped` (every rule of the family declined the whole plan, on every storey) or
`partial` (some rooms, or some of its rules).

The `stairs` family can read `partial` even when every other stair rule skipped the plan.
If no stair arrives under a lower storey's roof, the roof rule has nothing to measure and
files no skip. Coverage counts that rule as having run. The listed reasons say why
the other checks were skipped.

An entry gives its `reason` and `why`, and what it applies to: `rooms`, `roomIds` and `level` for
rooms, `levels` for whole storeys, `cap` for the limit an `enclosure-budget` skip met, and `codes` for
the warnings a `plan-budget` or `arrival-budget` skip left unfinished on those `levels`, or those a
`caller-skipped` one left out.

A skip names its rooms the way a message does,
by label, with the ids in `roomIds`; an id appears in the names only where a room has no
label, as in every lint message. The reasons:

| `reason` | Filed by | When |
|---|---|---|
| `caller-skipped` | any family | the program calling the library left the codes out with `skip` ([Leaving checks out](#leaving-checks-out)); `codes` lists them |
| `no-uses` | room, reachability, privacy, daylight, contents and orientation checks | a room with no `uses` whose label classifies to no use |
| `no-site` | orientation | the plan declares no `site` and has a bedroom, living or dining room with a window, so no window has a compass facing |
| `no-orientation` | orientation | the plan's `site` writes neither a `street` nor a `hemisphere` (only a `boundary`, a `ground` or a `datum`), so it names no equator side, and the plan has a bedroom, living or dining room with a window |
| `single-storey` | storey matching | a `stair`, `elevator` or `escalator` on a plan with one storey |
| `arc-window-unattributed` | daylight | a room bounded by a curved wall edge whose window the shape attributes to no room (neither face probe finds a floor, and no bay opens into a room through the chord) |
| `window-onto-open-porch` | room, daylight and orientation checks | a room whose only window or glazed door looks onto another room with a side left open, such as a roofed porch with no wall along its front. Daylight comes in there, but ArchLang does not work out how far it reaches, so the room is neither called lit nor dark. A side is open when more than 300 mm of one edge has no wall at least as high as a door's head, no other indoor room stands against it, and the gap is outside every closed ring of exterior walls |
| `enclosure-budget` | enclosure, room and daylight checks | a counted limit stopped the reading of the storey's walls and regions; `cap`, where it is given, names it. What a rule had found stands |
| `enclosure-pieces` | enclosure checks | the empty floor of a walled region could not be split into pieces, so `W_FLOOR_UNASSIGNED` judged that region only by the share the rooms cover |
| `open-exterior-run` | enclosure checks | an exterior wall has a free end, so `W_WALL_OUTSIDE_SHELL` does not judge the storey |
| `unmeasured-floor` | enclosure checks | `W_WALL_OUTSIDE_SHELL` needs the floor that carries a wall outside the shell, and it could not be measured |
| `net-area-cap` | room checks | under a profile that reads net areas, a room's own net area could not be measured, so `W_ROOM_TOO_SMALL` judged its drawn area |
| `net-area-budget` | room checks | the same, because the rooms before it had spent the storey's limit for net areas |
| `outdoor-budget` | outdoor checks | some ground surfaces and the rooms have too many vertices to compare: `W_OUTDOOR_OVERLAPS_ROOM` does not judge those surfaces |
| `annotation-budget` | annotation checks | the drawing, or its texts and symbols, would pass a counted limit: `W_ANNOTATION_OVERLAP` or `W_DIM_THICKNESS_UNPLACED` does not finish the storey |
| `chain-line-budget` | annotation checks | the lines and ticks of the `dims auto` chains are too many to read against the symbols, section marks and ground labels: `W_ANNOTATION_OVERLAP` reports none of those lines. Its other reports stand |
| `curved-wc-wall` | furniture checks | a curved wall stands beside a WC: `W_WC_SIDE_CLEARANCE` and `W_ACCESSIBLE_WC_SIDE_WALL` do not judge that WC |
| `wide-wc-pan` | furniture checks | a WC in a room whose label says it is accessible is so wide that no side wall can stand within the profile's distance of its centreline: `W_ACCESSIBLE_WC_SIDE_WALL` does not judge it |
| `squat-pan` | furniture checks | a squat WC stands on the storey: the figure of `W_WC_SIDE_CLEARANCE` was read for a seated WC, so its sides are not measured |
| `block-stair` | stair checks, furniture checks | a turning stair is read in part: the head of the flight from below is not read where that stair and the one on this storey differ, or `W_STAIR_TOO_STEEP` has more riser counts to try than it tries |
| `curved-landing-wall` | stair checks | a curved wall stands near a stair's landing: `W_STAIR_NO_LANDING` does not judge that landing |
| `non-rectangular-room` | room and furniture checks | a polygon room: the garage-width and garage-depth checks decline a `uses garage` one (the depth check a circle one too), the fixture-orientation check (`W_FIXTURE_BACK_TO_ROOM`) any one, and under a residential-advisory profile `W_ROOM_TOO_NARROW` a polygon or circle room it would ask a width |
| `no-entrance` | reachability, circulation walk, privacy checks | a storey with rooms and no way in (`W_NO_ENTRANCE` still runs) |
| `arrival-budget` | reachability, circulation walk, privacy and stair checks | the search for transfers ran out of steps on this storey. Only direct arrivals are known. See `vertical.transfers_omitted` for the affected levels |
| `arrival-no-floor` | circulation walk | people arrive on the storey by stairs, lifts or escalators alone, and none has floor in front of the side it is stepped off on (a lift: on any side), so no walk is measured there |
| `balcony-only-entrance` | privacy checks | every door to the outside opens onto a balcony or terrace, which these rules do not count as a way in (the access graph and the walk do) |
| `unsupported-host-geometry` | door checks | the wall at the door is too slanted for the landing or exit strip (up to 30 mm of drift on a curve is allowed), the inside face of a curved exit is unclear, or the pocket run has no horizontal or vertical straight wall |
| `curved-approach` | door checks | a piece stands just past the clear floor of a wide doorway or exit in a tightly curved wall, or a column or an open leaf just past that of a doorway. In the deeper floor inside an exit only pieces count. The face there is nearer at the jambs than at the middle, where the depth is measured from, so the doorway is not said to be clear |
| `no-kitchen-fixtures` | privacy checks | a bath or WC door onto a room that is a kitchen and also the living room, which holds no sink, hob, oven, fridge, worktop, island or dishwasher, so `W_WET_ROOM_DOOR` cannot tell whether the door opens onto the kitchen |
| `no-main-entrance` | circulation walk, privacy checks | a storey with more than one way in whose `access.mainEntrance` names no door (`tie`, `no-candidate`, `upper-storey`), so `W_PATH_TOO_NARROW`, `W_ROOM_VIA_PRIVATE` and `W_WET_ROOM_DOOR` judge a route from every exterior door |
| `non-dwelling` | daylight, privacy checks | the plan reads as non-residential: a room label with "Cafe", "Restaurant", "Retail", "Clinic", "Consulting", "Servery", "Staff room" or "Classroom"; or, on a plan with no bedroom and no living room, a room whose use is `office` or a label with "Lobby", "Reception", "Waiting", "Shop" or "Meeting" (a house's "Reception room" or "Entrance Lobby" stays a dwelling). `W_HABITABLE_NO_WINDOW` does not ask a kitchen for daylight there, and `W_WET_ROOM_DOOR` (all but a door onto a kitchen) and `W_ENTRANCE_INTO_PRIVATE` do not judge: they describe a home. `residential-basic` judges every plan as a dwelling and files none |
| `no-bed` | room checks | under a profile with a double-bedroom figure (`cn-`, `uk-residential-advisory`), a bedroom with no `bed` or `double_bed`: whether it is a single or a double is not known, so it is held to the single figure only |
| `no-dwelling` | room checks | under `uk-residential-advisory`, a multi-storey plan with double bedrooms: "one double bedroom of every home 2.75 m wide" needs to know which bedrooms share a home (declared dwellings are still to come) |
| `no-vehicle-door` | room checks | a rectangular garage with no `door garage` on its perimeter: `W_GARAGE_TOO_NARROW` has no vehicle door to measure its depth from, so only its width is judged |
| `no-roof-plane` | opening checks | part or all of the width of an opening that writes a `head` stands under no declared roof plane, on a storey whose roofs declare some or onto which a lower storey's roof is carried; the rest of its width is still compared |
| `roof-junction` | opening checks | an opening's `head` is above one roof's plane but not settled by it: another roof stands over the opening and disagrees or declares no plane, or the opening leads into a wing, or stands in the wing's own wall, whose junction with that roof is not declared |
| `curved-opening-host` | opening checks | an opening that writes a `head` stands on a curved wall, under roofs that declare planes, its storey's own or those of a storey below |
| `slope-budget` | opening checks | comparing the storey's written heads with the roof planes over them would pass the step budget, so the openings not yet compared are not judged |
| `no-storey-height` | stair checks | the plan writes no height anywhere, so `W_STAIR_TOO_STEEP` and `W_STAIR_RISER_TOO_HIGH` do not judge a stair against a storey height nobody stated (an `outdoor` surface's `steps` are judged on their own height) |
| `stair-budget` | stair checks | measuring the storey's stairs against its doors, walls and furniture, or the walk between two flights, would pass the counted work limit, so the stair rule that asked does not judge them; or reading a room's doorways for `W_ROOM_NO_CLEAR_PATH` would, so that room is not judged |
| `roof-outline` | stair checks | a stair arrives under a roof with no planes (an eaves outline), of its storey or one between, that keeps a lower storey's roof from it: `W_STAIR_PAST_ROOF` and `W_STAIR_HEADROOM_LOW` do not judge it. `describe --facts stairs` and `--facts headroom` give the same reason |
| `roof-conflict-budget` | enclosure checks | the step budget ran out while comparing roofs on this storey. Warnings already proved stand and the remaining pairs are unchecked |
| `oblique-window-host` | furniture checks | a low exterior window sits on an angled wall. The bed-head check measures only straight walls parallel to a plan axis. |
| `curved-window-host` | furniture checks | a window sits on a curved wall. The checks for a bed head, furniture or a hob against a window cannot measure its curved span. |
| `curved-front-wall` | furniture checks | a curved wall crosses the space in front of a sink, basin or WC, so a sanitary fixture or worktop near that front is not judged, nor an appliance or a column whose whole width the wall could hide. Under a deeper figure of your own, this also covers a free-standing piece and any other fixture |
| `unsized-column` | furniture checks, door checks, circulation walk | a plugin draws a `column` with no `size`, so neither a door's swing, a walk, a piece drawn into it, the front of a sink, basin or WC, the sides of a WC nor a declared `clear` zone is measured to it; `describe().furniture[].clear` then gives the depth to everything else |
| `front-budget` | furniture checks | the storey has too many fixtures, columns and walls to read within the step budget. A declared `clear` zone or a fixture's front not yet read is measured to no column, and an appliance is reported as if no wall hid it. In `describe()`, such a zone carries `columns_omitted` in `furniture[].clear` |
| `furniture-budget` | furniture, doorway and walk checks | reading which rooms are reach-in closets passed the step budget (`W_DOORWAY_BLOCKED` and `W_PATH_TOO_NARROW` then take no room for one, so every warning stays), or comparing the storey's pieces with one another, or with its walls, columns and polygon rooms, passed the step budget. What `W_FURNITURE_OVERLAP`, `W_FURN_CLEARANCE`, `W_FIXTURE_FLOATING`, `W_FIXTURE_BACK_TO_ROOM`, `W_FIXTURE_WRONG_ROOM`, `W_SEAT_FACING_AWAY`, `W_SEAT_DRAWN_TWICE` or a declared `clear` check had found stands. The pieces it had not reached are not judged. A piece drawn by its outline that a doorway, exit, window, hob, walk or privacy check had no steps left to read is left out of that check. About 250,000 overlap warnings on one storey reach it |
| `curved-room-under-roof` | enclosure checks | a round room, or one with a curved edge, stands under the roof of a storey below that meets its floor: `W_ROOM_PAST_ROOF` does not measure how far past the line it goes |
| `overlapping-roofs` | enclosure checks | two roofs of one storey below stand over the same floor of a room, so which of them is its ceiling is not known and `W_ROOM_PAST_ROOF` judges neither |
| `roof-line-budget` | enclosure checks | reading the roofs of the storeys below against this floor, or the rooms against their lines, passed the step budget: `W_ROOM_PAST_ROOF` does not judge the rooms not yet read, `W_FLOOR_UNASSIGNED` nothing on the storey when the roofs themselves passed it, and where only the wings' roofs run into a main one did not fit, both go on by the main roof's own lines; `W_EXTERIOR_RING_OPEN` drops no warning; filed by the stair and opening checks too, when the stairs or the opening heads under those roofs were not read |
| `hint-budget` | fixture, door, opening, stair, annotation and circulation checks | the run exhausted the allowance for checking what a hint proposes: a placement, a move along a wall, a change to a door's `hinge`, `swing` or kind, a longer stair, a new offset for a hand-written dimension, a wider door on a walk through a hall, or the furniture that pinches a walk. The warning still stands. An unfinished search cannot say that no position works, and a door change that was not checked is not named |
| `plan-budget` | room, daylight, orientation, reachability, circulation, privacy, enclosure, furniture, door, opening, outdoor, annotation and stair checks | the storeys of the plan together took the steps one `lint()` run may spend, or the run's bounded work at the doors from outside, so the rule that raises the listed `codes` did not finish the listed `levels`. `W_DIM_OVERLAP` still reports collisions but offers no offset it could not check. What it had found stands, except that `W_WC_SIDE_CLEARANCE` and `W_FURNITURE_WALL_COLLISION` report nothing on a storey they did not finish, and `W_FURN_CLEARANCE` and the declared `clear` checks go on without the columns and walls they could not read, as under `front-budget`, until the pieces themselves are too many (`furniture-budget`); these and the overlap, floating and back-to-room checks still judge a storey of few pieces whatever the storeys below spent. A storey that a lower storey's roof could close gets no `W_EXTERIOR_RING_OPEN` when that roof was not read, nor does one whose exterior walls have a free end that `W_WALL_END_SHORT` had not reached. On a storey whose share of the steps ran out on its demolished walls, the listed `codes` report nothing, as under `open-run-budget`. Not the `plan-budget` of `faces_omitted`, which is a storey's net-area total |
| `landing-door` | stair checks, door checks | a [door on a stair landing](language-reference.md#a-door-on-a-stair-landing) shares its storey with another stair, whose height against the landing is not worked out: `W_SWING_OVER_STAIR` and `W_STAIR_SIDE_ENTRY` do not compare the two. Or its leaf meets that of a door at another level on the plan, or one of the two parks across the other's doorway: `W_SWING_OBSTRUCTED` and `W_LEAF_ACROSS_DOORWAY` do not compare them |
| `column-budget` | door checks, furniture checks, circulation walk | the storey has too many doors, walls and columns to read within the step budget. `W_FURNITURE_OVERLAP` then compares no piece with a column. Every walk is then measured as if no column stood on the storey. What `W_SWING_OBSTRUCTED` had found stands; the leaves not yet read are compared with no column, and no hinge flip, narrower leaf or slid door is offered as clear of them. A column and a collision with another leaf can both be reported for the same door. This skip also covers an unfinished search for that second obstruction or an unchecked move for `W_DOORWAY_BLOCKED` |
| `open-run-budget` | room, reachability, circulation, privacy and enclosure checks | the storey has too many demolished walls to read which rooms they leave joined (`access.open_runs_omitted`): no warning on how a room is reached, on the walk to it or on a boundary without a wall is reported there. The rest of those checks still run |
| `walled-courts-budget` | reachability | the check could not tell whether a door opens into a closed courtyard (`access.walled_courts_omitted`). The door may count as an entrance |
| `closed-ground-budget` | reachability | the check for ground cut off from the street or path ran out of steps (`access.closed_ground_omitted`). Doors onto walkable ground can count as entrances even behind a fence |
| `way-around-budget` | circulation walk | a wider way around the passages the storey's demolished walls leave was not looked for (`circulation.ways_around_omitted`): `W_PATH_TOO_NARROW` judges the walk at the width of the doors and passages on it |
| `stair-roof-unclear` | stair checks | a stair arrives where two roofs (of its own storey, or of one below) stand over it, or some of it has no single roof over it (outside the roof's ring, by another roof's eaves, or under another roof): `W_STAIR_PAST_ROOF` and `W_STAIR_HEADROOM_LOW` do not judge it |
| `door-void-budget` | door checks | the doors, voids and stairs of the storey take more steps than the check allows: `W_DOOR_ONTO_VOID` does not judge it |
| `stair-roof-height` | stair checks | a stair arrives over the roof of a storey below, and a storey between writes no `height`, so how far that roof is above this floor is not known: `W_STAIR_PAST_ROOF` and `W_STAIR_HEADROOM_LOW` do not judge it |
| `roof-not-carried` | opening checks | an opening that writes a `head` stands under, or in a room under, a roof with planes of a storey below that the storey does not read: a roof with hips, a `roof polygon`, one with no written `height` on a storey between, or one that a roof outline with no planes keeps from the room. Its head is not compared with that roof |
| `opening-budget` | opening checks | the opening-overlap, wall-end or wall-junction check stopped early on this storey. Each keeps its findings. The last two name their warnings in `codes` |

Two more reasons are reserved for families that do not exist yet: `no-brief` and
`no-operable-window-data`. In human mode `lint` prints one line on stderr
when anything was skipped, and nothing when nothing was:

```
  lint coverage: skipped orientation (the plan declares no site).
```

### Leaving checks out

A program that lints after every edit can leave out the codes it doesn't use, and save the time they take:

```js
const { diagnostics, coverage } = lintWithCoverage(src, { skip: ["W_ROOM_MISSING_DEFINING"] });
```

- A rule runs only while one of its codes is wanted. When some are, it runs and the skipped ones are left out.
- Every other finding stays. A hint or a fix may differ where it took account of a change a skipped rule
  offers: with `W_SWING_OBSTRUCTED` skipped, `W_LEAF_TOO_WIDE` can offer a pair of leaves that didn't go with
  the change offered for the door beside it. It may also differ where the rules share a limit
  (`hint-budget`).
- A finding that one rule leaves to another is still left to it, so after a skip neither may say it: `W_LABEL_PIECE_MISSING` leaves a missing
  bed to `W_ROOM_MISSING_DEFINING`. On a plan too large to check in full (`plan-budget`), the steps a
  skipped rule leaves go to the others, which may then report more.
- `coverage` names the codes left out (`caller-skipped`). `lint()` returns only the findings, so read
  `lintWithCoverage()` where silence could be taken for a pass.
- An `expect` for a skipped code is not judged, so it is never `W_EXPECT_UNFULFILLED`.
- `skip` takes the codes a lint rule declares (the keys of `LINT_CODE_LAYERS`). Anything else is refused
  with `E_UNKNOWN_LINT_CODE`, and no rule runs. That includes three compile warnings that `lint()` repeats:
  `W_DOOR_OFF_WALL`, `W_WINDOW_OFF_WALL` and `W_OPENING_OFF_WALL`.

`skip` is an option of the library alone. The CLI and the MCP server don't take it, so `--strict` can't be
passed by skipping. To mark one finding as meant, write `expect` in the plan.

### Profiles

A **profile** is a named bundle of thresholds, applied with `--profile` (CLI) or
`lint(src, { profile })`. The names come from `LINT_PROFILES` (`src/lint.ts`). Any other name runs no
rule: the CLI exits `3`, and `lint()` returns the error `E_UNKNOWN_PROFILE`, with any bad `ruleset` number
reported beside it:

| Profile | Thresholds |
|---------|-----------|
| *(default, no profile)* | doors ≥ 700 mm, rooms ≥ 4 m², walk clear ≥ 700 mm, detour ≤ 3.0×, no swing-clearance buffer; the home-only checks skip a plan that reads as non-residential (`non-dwelling`) |
| `residential-basic` | the default's thresholds, with every plan judged as a dwelling |
| `accessibility-advisory` | doors ≥ 850 mm, rooms ≥ 5 m², walk clear ≥ 900 mm, detour ≤ 3.0×, 150 mm swing clearance, WC centreline ≥ 450 mm from a side wall or fixture |
| `cn-residential-advisory` | the default's, plus room areas, bedroom widths and passage widths from the Chinese residential standards (table below) |
| `uk-residential-advisory` | the default's, plus bedroom areas and widths from England's space standard, hall widths and a garage's depth (table below) |
| `us-residential-advisory` | the default's, plus habitable-room areas and widths and hallway widths from the US model residential code (table below) |

The three residential profiles give room sizes by use. Their thresholds are advisory, never compliance.
[V] marks an official text. [S] marks a third-party copy or a secondary source. The CLI gives the
verification grade for each lint threshold in `archlang lint --rules --json`.

| Check | `cn-residential-advisory` | `uk-residential-advisory` | `us-residential-advisory` |
|---|---|---|---|
| Bedroom area (`W_ROOM_TOO_SMALL`) | 5 m² (GB 55038-2025 §4.1.1(1) [V]), double 9 m² (GB 50096-2011 §5.2.1(1) [S]) | single 7.5 m², double 11.5 m² (NDSS 10(c), 10(d) [V]) | 6.5 m² (IRC R304.1 [S]) |
| Living / dining area | living 10 m² (GB 50096-2011 §5.2.2 [S]) | — | 6.5 m² each (IRC R304.1 [S]) |
| Kitchen area | 3.5 m² (GB 55038-2025 §4.1.4 [V]) | — | excepted: the default 4 m² |
| Room width (`W_ROOM_TOO_NARROW`) | bedroom 1800 mm clear (GB 55038-2025 §4.1.1(3) [V]) | bedroom 2150 mm (NDSS 10(c) [V]); double 2550 mm, one double per home 2750 mm (NDSS 10(e) [V]) | living, dining, bedroom 2134 mm (IRC R304.2 [S]) |
| Passage width (`W_ROOM_TOO_NARROW`) | entry passage 1200 mm (宜, should); to a bedroom or living room 1000 mm; to a kitchen, bath, WC or store 900 mm (GB 50096-2011 §5.7.1 [S]) | hall, circulation, entry 900 mm (Approved Document M4(2) [S]) | hall, circulation, entry 914 mm (IRC R311.6 [S]) |
| Daylight target (taste R7) | 1/7 ([GB 50096-2011 §7.1.5][gb50096-daylight] [V]) | 8 %, the generic target (no English figure read) | 8 % (IRC R303.1 [S]) |
| WC centreline to a side wall or fixture (`W_WC_SIDE_CLEARANCE`) | 400 mm, the default (GB 50096-2011 gives none) | 400 mm (Approved Document M4(2) Diagram 2.5, 400–500 mm [V]) | 381 mm, 15 in (IRC P2705.1 [S]) |
| Garage clear depth along its vehicle door (`W_GARAGE_TOO_NARROW`) | 5000 mm, the default (a parking bay: Buckinghamshire Table 9 [V]) | 6000 mm (Monmouthshire SPG Domestic Garages 2013 ¶12, citing Manual for Streets; Buckinghamshire Table 11 [V]) | 5000 mm, the default (no figure read) |

[gb50096-daylight]: https://jncc.jinan.gov.cn/cms_files/jcms1/web19/site/attach/0/e4bd3cadbc3e4f608adead73c619c55d.pdf?fileName=e4bd3cadbc3e4f608adead73c619c55d.pdf

How they measure:

- **Areas** are net floor, inside the walls (`describe`'s `net_area_m2`), as the clauses measure
  a room: under these profiles every per-use floor of `W_ROOM_TOO_SMALL` (the WC's and bathroom's
  too) reads the net area and says "of net floor". Where the net area is omitted the drawn area
  stands in and the hint says `gross-area`. The generic 4 m² floor is still read as drawn.
  `W_ROOM_TOO_SMALL` checks the measured area to the nearest whole mm², with
  halves up. Equality passes. A 3.995 m² room prints 4 m² and still falls
  short of 4 m², so the warning gives the measured 3.995 m². The same precision
  applies to [floor-area limits in a brief](intent.md#floor-area-limits).
- **Widths** are clear: a rectangular room's short side between the inner faces of the walls
  along it (the drawn edge where no wall backs it). A polygon or circle room is not measured
  (`non-rectangular-room`). A passage (a room used as hall, circulation or entry) is held to the
  highest width the rooms it opens onto ask, and to the entry width when a door from outside
  opens into it or it is used as `entry` (a door onto a balcony counts too for now, which
  overstates a passage entered only from a balcony; the hint says so). This is the passage's own
  width, not the walk's bottleneck (`W_PATH_TOO_NARROW`), which runs through doors.
- `finish` and `furnish` do not hold their never-worse law under these profiles: a furnished
  bedroom's 1500 mm bed can make it a double here, and `lint --profile` then reports it.
- **Single or double** comes from the bedroom's bed, never its label: a `double_bed`, a `bed`
  wider than 1200 mm, or two beds (a twin room, held to the double's figures) make a double. A
  bedroom with no bed is held to the single figure and files `no-bed`.
- Not yet: the WC's front clearance (IRC R307.1) and the bedroom escape window (IRC R310;
  Approved Document B 2.10) wait for their rules. A program can set the clear depth asked of the furniture
  in front of a WC ([below](#the-clear-depth-in-front-of-a-piece)), which is less than R307.1 asks. Their numbers are kept, unused, with their
  sources (`DEFERRED_PROFILE_NUMBERS` in `src/lint/ruleset.ts`; noted 2026-10-24). The WC's side
  clearance landed with `W_WC_SIDE_CLEARANCE` (2026-10-25).

```
archlang lint plan.arch                                  # the default ruleset
archlang lint plan.arch --profile residential-basic     # the same, judged as a dwelling
archlang lint plan.arch --profile accessibility-advisory
archlang lint plan.arch --profile cn-residential-advisory  # room sizes and passage widths as advice
```

Under the default profile the flagship studio reports one drafting warning,
`W_SCALE_WITHOUT_PAPER` (it declares `scale 1:50` with no `paper`;
[find and repair a disconnected room](repair-a-room.md) adds the paper). The stricter profile
surfaces advisory notes as well — its 800 mm internal doors and ~4–5 m² hall and bath fall
under the accessibility thresholds (two of its seven warnings):

```json
{
  "ok": true,
  "diagnostics": [
    {
      "code": "W_DOOR_CLEARANCE",
      "message": "Door is 800 mm wide (under the 850 mm minimum nominal width).",
      "line": 30, "col": 3,
      "fix": "Widen the door to at least the minimum clear width.",
      "hints": ["Widen it to at least 850 mm."]
    },
    {
      "code": "W_ROOM_TOO_SMALL",
      "message": "Room \"Hall\" is only 4.2 m² (under 5 m²).",
      "line": 22, "col": 3,
      "fix": "Increase its `size`, or merge it into an adjacent space."
    }
  ]
}
```

> Profiles are **advisory soundness checks, never a building-code compliance
> guarantee.** Real accessibility and code review depend on jurisdiction; treat these
> as a helpful nudge, not a sign-off.

#### The clear depth in front of a piece

`W_FURN_CLEARANCE` holds a piece to the clearance the [catalogue](furniture.md) lists for its category, such as
450 mm for a `wc`. A program that calls the library can give its own figures, deeper or shallower:

```js
lint(source, { ruleset: { frontClearanceByCategoryMm: { wc: 533, chest_of_drawers: 500 } } });
```

- A category left out keeps the catalogue's figure. An entry covers the other names of the same piece, so `wc`
  covers a `toilet`. An entry under a piece's own name comes first, then the deepest of the others.
  A `sink` counts as a `kitchen_sink` even in a bathroom, so `{ basin: 700 }` leaves it alone: set `sink` too.
- Only a category that has a figure in the catalogue can be set, to a number above 0. Any other name or value is
  `E_RULESET_VALUE`, and no rule runs. So is a table that is not a plain object, such as a `Map`.
- The figure is a floor, as the catalogue's is: a shallower `clear front` in the plan doesn't silence the warning.
- Every position a lint hint offers is checked against the same figures.
- The depth is asked of furniture, and of columns as described below. A wall or a door in front is never measured,
  so a WC that faces a wall 300 mm away raises nothing here. Under a figure deeper than the
  catalogue's, a piece that walls hide completely is in another room and doesn't count.
- It sets how deep the space is, not what counts as standing in it. Another sanitary fixture, a worktop or a
  column in front of a sink, basin or WC still counts only when it leaves less than `frontBodyDepthMm` (330 mm). To
  hold those to 533 mm too, set that key as well; it applies to all three.
- `furnish` and `finish` take no ruleset, so they place pieces by the catalogue's figures. Under a deeper figure,
  `lint()` can warn about a room they furnished.
- `describe --facts clearances` also gives the catalogue's figure (`catalogue_front_mm`).

It is an option of the library alone: the CLI and the MCP server take only named profiles, and none of those sets it.

## Outdoor room names

A room whose name has one outdoor meaning is open to the sky for every check that asks:
`Courtyard`, `Terrace`, `Balcony`, `Patio`, `Deck`, `Garden`, `Yard`, `Light well`, `Lightwell`,
`庭院`, `天井`, `采光井` and `露台`, among others. A room with a `uses` clause is indoors, whatever its name.

| Where | What an open-air room does |
|---|---|
| `keep site coverage` and `keep site far` | a ring of exterior wall standing free inside a building, with only open-air rooms in it, is a court: its area is taken out and listed in `courts_left_out` |
| `W_EXTERIOR_RING_OPEN` | the room needs no closed shell, and it is open ground where the check looks along a gap |
| `totals.gross_internal_area_leaves_out` | the room is not listed |
| `--facts woflv` | the room has no counted area: `withheld_by: ["open-air"]` |
| `--overlay headroom` | the room is not reported for a missing roof lining |
| Daylight | glazing that faces the room lights the one behind it |

`Court`, `Porch` and `阳台` can also mean a room under a roof, so they act in the daylight row
alone. `未封阳台`, `没有封阳台` and `未封闭阳台` say the balcony is open and act in every row.

`封闭露台`, `封露台`, `封顶露台` and `室内天井` are indoors in every row. Walls round a courtyard or a light
well can leave it open to the sky, so `封闭庭院`, `封天井` and `封闭天井` are outdoors in every
row. In a name with `带` ("with") or `连` ("joined to") the room stands before that
word, so `主卧带露台` and `客厅连露台` are indoors. With `的` it stands after: `带泳池的露台` is a
terrace, and `带露台的主卧` a bedroom. `热带庭院` is a tropical courtyard, where `热带` is one word, as
`绿化带` is in `绿化带庭院`.
An English name with `with`, `without`, `w/` or `w/o` in it is outdoors only when it is so both as a whole and up
to that word: `Bedroom with balcony` is a bedroom, `Terrace with garden` a terrace, and `Garden with shed` and
`Terrace with glass roof` are indoors. `with no roof` and `without roof` leave the rest of the name to be read.
A roof in the name, as in `带顶的露台` or `天井带玻璃顶`, makes the place indoors.
An English name from the list keeps its reading in the other rows when it is qualified: `Enclosed terrace`, `Glazed balcony` and `Indoor pool` are open air there and indoors
for daylight.

A `uses` clause only ever makes a room indoors. Write one on a garden or terrace that has a roof.
To have a `阳台`, `Court` or `Porch` count as open air in every row, give it a name from the list,
or draw it as an `outdoor` surface.

The name never moves a room's own area. `totals.floor_area_m2` and `net_floor_area_m2` add up
every `room`, a `Courtyard` like a `庭院`, and `gross_internal_area_m2` reads the walls alone. To
keep a court out of the floor totals, draw it as an `outdoor` surface.

## Taste — a separate score that never gates

`lint` reports plain defects. Whether a plan is *good* — the living room at the heart, the
bedrooms deeper than the public rooms, enough daylight — depends on the culture and the brief,
so it is not a lint rule. It is a separate, sourced score:

```
archlang score plan.arch --taste generic          # one summary line, one line per criterion
archlang score plan.arch --taste generic --json   # the report as data
```

`taste(source, { profile })` returns the same report from the library. **Taste never gates.**
A measurement exits `0` whatever the score; only a plan with compile errors (exit `2`) or bad
usage (exit `3`: an unknown profile, or `--taste` together with `--brief`) fails. Neither
`describe()` nor `lint()` reads it, and it draws nothing. The decision is
[ADR 0032](adr/0032-taste-separate-score.md).

A courtyard or light well can be a gap between rooms or a room drawn on the plan.
A window or a `door glazed_sliding` facing it admits daylight even on a `partition`.
A window or a glazed door between two rooms indoors admits none, to either room, whichever
check asks: `lint`, a design brief, `suggest` or taste. `describe` still lists the window
with its room. Where part of its clear width faces ground no room is drawn on, such as an undrawn court, it still does.
A plain `door sliding` has a solid panel. The daylight check does not turn a door into
an entrance.

When a glazed door spans two rooms on the same side of a partition, the check looks
across the full opening. The door lights each room that a window there would serve
if the opposite side is empty or if an outdoor room covers any part of it. Beside an indoor
room, an empty stretch also counts when it is longer than 200 mm, so the gap a partition
leaves between two rooms does not.

A narrow cavity between two rooms lights neither. A stretch is not empty when another wall stands in front of it
with at most 300 mm of air between the two walls, and an indoor room starts within 300 mm of that wall's far
face. Wider air is a court and admits daylight. On a sloping wall 1.4 mm is added to both, for coordinates
rounded to whole millimetres. The facing wall hides the glass only if it is as high as the door's head (2100 mm
by default, 1200 mm above a window's usual sill); light comes over a lower one, such as a planter. Only a
straight wall is read as the facing wall, never a curved one.

Both rooms can receive daylight for R7. The shared pane counts once for R12.

If you draw the court as a room, leave out `uses` and give it an outdoor name.
The daylight checks read the end of the label, or the id if the label is absent
or empty. They recognise `Courtyard`, `Terrace`, `Balcony`, `Court`, `Porch`,
`Light well`, `Lightwell`, `天井`, `采光井`, `庭院`, `阳台` and `露台`, among others.
A number can follow with or without a space, as in `Court 1`, `porch2` and `阳台1`.
A Chinese name can also include a prefix or a number, as in `南阳台`, `主卧阳台`,
`2号阳台`, `2楼露台` and `天井二`.

Walls around a courtyard, garden or yard can leave it open to the sky.
`Enclosed courtyard` still admits daylight. The words `enclosed`, `closed` and
`封` or `封闭` indicate an indoor space only with `porch`, `balcony`, `terrace`, `veranda`, `verandah`,
`loggia`, `deck`, `阳台` or `露台`. The words `indoor` and `室内` apply to every name,
including `Indoor pool` and `室内天井`.

A room labelled `主卧带阳台` or `Bedroom with balcony` is the bedroom, but `热带庭院` is a courtyard: there `带` is part of the
word. `未封阳台` and `未封闭阳台` are outdoors. Glass round a
porch, balcony or court closes it, so `Glazed court` counts as indoors. `中庭` does too, because
an atrium usually has a roof. Label an open one `天井` or `庭院`.

`Glazed porch`, `封阳台`, `Food court`, `Squash court`, `Courtney`, `阳台门厅` and a
winter garden count as indoors. To state a room's use explicitly, write a clause
such as `uses entry` for an enclosed porch.

Which rooms the windows light is counted in steps. Past the limit, `lint()` judges no daylight on that
storey, except for rooms lit from the roof, and its [coverage](#coverage-what-lint-did-not-check) lists
the rooms under `enclosure-budget` or `plan-budget`. The taste criteria R7 and R12 then report
`taste-budget`, and a brief's `windows` reports `E_INTENT_UNMEASURED`.

A room whose only window or `glazed_sliding` door looks onto another room with a side left open, such as a
roofed porch, is not called dark either. Light comes in there, and how far it reaches is not worked out. The
coverage lists the room under `window-onto-open-porch`, R7 and R12 give the same reason, and a brief's `windows`
reports `E_INTENT_UNMEASURED`. Where a room has an open side of its own, the walls round it are not all drawn, so
a missing wall is not read as a porch. Floor inside the shell that no room is drawn on is not outdoors either.
`W_ROOM_NOT_EQUATOR_FACING` does not judge a room that looks to the equator side only across a porch.

What the same names mean for areas and enclosure is in [outdoor room names](#outdoor-room-names).

Each criterion reads the facts `describe` reports (room uses, access depths, windows, net
areas) and, where `describe` rounds, the exact room rings, door positions and wall
centrelines; each cites its source. A ramp `a → b` scores 0 at `a` and 1 at `b`, linear between.
Marks: [V] read in the source, [S] second-hand, [prior] a ResPlan dataset prior used only as a
ramp anchor.

| Criterion | Subscore | Reads | Ramp | Source |
|---|---|---|---|---|
| R3 intimacy gradient | zoning | the share of (living/dining/kitchen, bedroom) pairs where the public room is no deeper from the entrance | 0 → 1 | Alexander, *A Pattern Language*, 127 [V] |
| R6 furniture–use match | furnishing | the share of plumbing fixtures, kitchen fittings and beds standing in a room of their use (a counter or worktop is not judged; homes only) | 0 → 1 | the fixture catalogue's zones and a bedroom's defining piece |
| R7 daylight ratio | light | glazing (width × (head − sill); a roof window's width × length) over net floor area, per habitable room, a glazed door to the outside and a roof window over the room included, a window into another room indoors left out; target 8 % (`generic`, `uk-` and `us-residential-advisory`), 1/7 (`cn-residential-advisory`) | 0 → the target | IRC R303.1 [S]; [GB 50096-2011 §7.1.5][gb50096-daylight] [V] for `cn` |
| R9 proportion | geometry | per habitable, bath or WC room, long ÷ short side of the minimum-area rectangle enclosing its floor (from the shape, never the bounding box; a circle reads 1) | habitable 3 → 2, bath or WC 3.5 → 2.5 | Palladio, *I Quattro Libri* I.xxi (preferred room shapes, the longest 2:1), as read in Mitrović, "Andrea Palladio's Villa Cornaro in Piombino Dese", *Nexus Network Journal* 6(2), 2004 [S]; ResPlan aspect p95 [prior] |
| R11 kitchen–dining link | zoning | the share of kitchens with a living or dining use, or a door or opening to such a room (homes only) | 0 → 1 | Alexander 139 [V]; ResPlan 99 % [prior] |
| R12 dwelling aspect | light | the number of compass sides that habitable rooms face through windows or glazed doors to the outside. A court counts as outside as described above. A window between two indoor rooms gives no aspect. If the rooms on either side are unclear, the window still counts. A shared pane counts once, taking the first facing in N, E, S, W order among the habitable rooms it serves. Roof windows add no side. Homes score 0 for none, 0.5 for one (0 if it is the pole side of a `site`) and 1 for two or more | — | London Plan D6, LPG C4.1 [S] |
| R14 common area at the heart | circulation | the best rank, by total depth on the access graph, of a living or dining room | rank n → ⌈n/3⌉ | Alexander 129; Hanson 1998 |
| R15 night-zone contiguity | zoning | the share of bedroom pairs (joined without going outside) that open onto a common hall or corridor | 0 → 1 | 动静分区; Alexander 136 [V] |
| R16 corner doors | circulation | per door between two rooms, into one under 15 m² (not a hall), whether the nearer jamb is within max(wall thickness, 600 mm) of the room's corner; rectilinear rooms only | 0 → 1 | Alexander 196 [V]; ResPlan jamb-to-corner p50 [prior] |
| R17 axis economy | geometry | distinct x and y lines of room and wall edges (lines within 100 mm are one) per room that is not circulation; four rooms or more | 2.5 → 1.5 | Brandão 2008 [S] |
| R18 shape regularity | geometry | per bedroom, bath or kitchen, floor area ÷ the area of its minimum enclosing rectangle (a circle is skipped, including a full turn of arcs with the same centre and radius) | 0.75 → 0.9 | Alexander 191 [V]; ResPlan rectangularity p10 [prior] |
| R20 wet stacking | zoning | on two or more storeys with a bath or WC, the share of those rooms whose floor overlaps, in plan, by more than 1 mm across, one on the nearest storey above or below that has one (touching never counts, utility rooms are excluded and one storey is not judged) | 0 → 1 | Scottish Government, *Conversion of traditional buildings: guidance*, 3.12.4 [V] |
| R38 entrance room | circulation | the room the main entrance opens into, one door in: 0 when it is a living, dining or kitchen room with no entry, hall or circulation use, else 1 (which doors are read: see below; a room written `uses living entry` is an entrance room; a plan with no living, dining or kitchen room, and a studio whose one habitable room on any storey is the room entered, are not judged; homes only) | — | Alexander, *A Pattern Language*, 130 [V] |
| R39 bedroom hierarchy | geometry | per home of two bedrooms or more (the rooms reached from one another without going outside), 1 when its largest bedroom, by net floor area, is larger than each other one, 0 when another has the same net area as printed, to 0.01 m², or is a rectangle drawn alike (the same width and depth, either way round); no ratio and no bedroom size is used; bedrooms kept the same size by `keep equal width` and `keep equal depth` that hold are not judged; a plan whose bedrooms stand on more than one storey, or where a bedroom's home has no living, dining or kitchen room or has two kitchens, is not judged, but for a sleeping floor (see below); a home with a room that is a bedroom and a day room at once, as large as its largest bedroom, is not judged; homes only | 0 → 1 | Technical housing standards – nationally described space standard, 10(e) [V]: one double bedroom at least 2.75 m wide, every other double at least 2.55 m; that the plan draws one larger is ArchLang's own reading |

A criterion that cannot judge (no entrance, nothing to compare, an upper storey, a building that
reads as non-residential for R6, R11, R12, R38 and R39, a plan of one storey for R20, a front door
that cannot be named for R38, bedrooms on more than one storey for R39) says so with
`assessable: false` and a `reason`, and is left out of the total, never counted as a pass;
`coverage.weight` says how much of the profile was judged. A criterion below 1 carries an
`A_*` advice code. Rooms are named by label in `message`; ids appear only in
`evidence[].ids`. Scores are computed in integers and printed exactly. R7, R9 and R18 count
rooms that meet their targets before rounding the score. A score can round to 1 even if a room
falls just short.

R20 (`A_WET_UNSTACKED`) is advice about plumbing runs, not a defect: baths and WCs that do not
stack are legal, `lint` never reports them, and the language has no fact for a pipe wall or a duct.
For two circular rooms, including complete circles drawn with arcs, R20 checks whether
a disc more than 1 mm across fits inside both floors. It compares the radii and the distance
between centres on the 0.001 mm grid. Other pairs use the floor outlines with curved edges
approximated by chords spanning at most 7.5°. Each chord can miss the curve by about
1/467 of its radius, so a narrow overlap can be missed. At an inside corner of a polygon,
an overlap of 1 mm or less can count either way.

To make a stack a checked statement of the plan, write `keep stacked` on the room
([Edit one room](edit-one-room.md#keep-a-wet-room-over-the-one-below)).

R38 (`A_NO_ENTRANCE_ROOM`) is advice about arrival, not a defect: a front door straight into
the living room is legal, and `lint` never reports it (a front door into a bedroom, bath or WC
is `W_ENTRANCE_INTO_PRIVATE`'s). Which doors it reads: (a) when `describe().access.mainEntrance`
names a door on any storey (the door `preview --review` marks), that door alone, on the lowest
storey that names one; (b) otherwise the entrance candidates, and the doors of a tie, on every
storey whose access basis is not `upper-storey`, so a front door above a basement with no door
out, or above a garage storey whose only door is a garage door, is the one read; (c) never a door
onto the roof of a storey below that is no way in (`W_EXTERIOR_DOOR_ONTO_ROOF`'s reading), nor a
door onto an `outdoor balcony`; (d) when nothing is left, or a storey read in (b) is entered by a
cased opening (a doorway with no leaf, which the main-entrance choice never names), it is not
judged. When more than one door is read, every one is, and doors that read differently are not
judged. It reads one door in because a plan's rooms are its only areas:
the source, pattern 130, gives no depth for the indoor part of the entrance room, and no
foyer size is assumed for any country. So any room with an entry, hall or circulation use passes
whatever its size: a 1 m² vestibule or a stub of corridor is read as an entrance space. A living
room that is meant to be the entrance room says so with `uses living entry`, and the message says
it "also serves as an entry". The uses decide: a room labelled "Entry / Living" but written
`uses living` is a living room, because the author's `uses` wins over the label. Writing
`entry` beside `living` can also change which door is the main entrance (the choice's
`entry-room` step), as it always has. Known limits, not read: an alcove of the living room by the
door, which is part of that room; and outdoor ground in front of the door, such as a porch deck or
a courtyard, which is not a room.

R39 (`A_BEDROOMS_EQUAL_SIZE`) is advice about a home's bedrooms, not a defect: two bedrooms of
one size are legal, and `lint` never reports them. Its source is the nationally described space
standard, 10(e): one double bedroom must be at least 2.75 m wide and every other double at least
2.55 m. That the standard so recognises a principal bedroom, and that the plan should draw one
bedroom larger than the rest, is ArchLang's own reading: the standard sets least widths only, and a home
whose doubles are all 2.75 m wide meets it. So R39 judges only whether the largest bedroom is
larger than the others. The standard gives no ratio, and its least areas (10(c) and (d): 7.5 m²
for a single bedroom, 11.5 m² for a double) need the bedspaces, which a plan does not say; so no
size is used, a main bedroom 1 m² larger passes, and the advice never names an area to make any
bedroom. "The same size" is the same net area as `describe()` prints it, to 0.01 m² (two areas
that print alike are equal), or two rectangles drawn alike, of the same width and depth either way
round, whose net areas differ only by the walls round them (a corner room has a second outside
wall). A home is read from the storey as the rooms reached from one another without going outside,
so the houses of a terrace are judged apart. The plan is not judged (`home-unclear`) when a
bedroom's home has no living, dining or kitchen room (a bedroom wing entered from the garden or by
its own stair, a bedroom with no door) or has two kitchens (two flats off a common corridor drawn
inside the building). The one exception is a sleeping floor, read as the bedrooms of the house
below when all of these hold: the storey has no living, dining or kitchen room at all; its bedrooms
are one home; a stair or lift stops in a room of that home (`describe().verticals[].room` on that
storey, so the stair arrives inside it); the plan has a living, dining or kitchen room on another
storey; and those other storeys have at most one kitchen. A home that has a room which is a bedroom
and a day room at once (`uses bedroom living`, a suite with its sitting room), as large as its largest
bedroom or larger, is not judged either (`mixed-bedroom`): that room may be the main bedroom. Bedrooms that are meant to match (a house share,
two main bedrooms) say so with `keep equal width` and `keep equal depth` naming them, by one
statement or a chain; only keeps that hold are read, so a broken keep of any grade does not
silence the advice. That home is then not judged (`kept-equal`). A plan whose bedrooms stand on
more than one storey is not judged (`no-dwelling`) until dwellings are declared.

R3, R11, R14, R15 and R39 read which rooms are joined. On a storey with too many `status demolish`
walls to read which rooms they leave joined (`access.open_runs_omitted`), they skip what they could not
read with the reason `open-runs-unread`, never judging the rooms as parted. R11 still counts a kitchen
with a door or opening of its own to a living or dining room.

**The validity cap.** While default-profile `lint` reports a warning from a *validity* rule,
the total is capped at 0.5 (`capped: true`, the value before the cap in `uncapped`), so a plan
with a defect never scores above 0.5. Every lint rule declares its layer: the annotation rules
(`W_DIM_INSIDE`, `W_DIM_OVERLAP`, `W_OPENING_NOT_DIMENSIONED`) are *drafting* and never cap;
they are listed under `validity.drafting`. Compile-channel warnings such as `W_ROOM_OVERLAP`
never cap.

A hall → bath → bedroom → living chain, abridged to its first criterion:

```json
{
  "profile": "generic",
  "ok": true,
  "score": 0.5,
  "uncapped": 0.7483,
  "capped": true,
  "validity": { "pass": false, "warnings": 6,
                "codes": ["W_ROOM_NO_FIXTURE", "W_CIRCUITOUS_PATH", "W_ROOM_VIA_PRIVATE"],
                "drafting": { "warnings": 0, "codes": [] } },
  "advisory": [],
  "coverage": { "rooms": 5, "classified": 5, "unclassified": [],
                "weight": { "assessable": 12, "total": 14 },
                "skipped": [{ "criterion": "R6", "reason": "too-few-items" },
                            { "criterion": "R20", "reason": "too-few-items" }] },
  "subscores": { "circulation": 0.5556, "zoning": 0.5, "light": 1,
                 "geometry": 0.9375, "furnishing": null, "facade": null },
  "criteria": [
    { "id": "R3", "name": "intimacy-gradient", "subscore": "zoning", "kind": "taste",
      "weight": 1, "assessable": true, "measured": { "num": 1, "den": 2 }, "score": 0.5,
      "source": "Alexander, A Pattern Language, 127 (intimacy gradient)", "verified": "V",
      "advice": "A_INTIMACY_INVERSION",
      "message": "\"Kitchen / Living\" is 4 doors in from the entrance and \"Master Bedroom\" 3: 1 of 2 living-to-bedroom pairs puts the public room deeper than the bedroom.",
      "evidence": [{ "ids": ["r_living", "r_master"], "fact": "depth 4 > depth 3" }] }
  ]
}
```

### Deviations from design §3 (PS5.1b)

Each was ruled by the plan-soundness lead on the measured reason given.

- **R6 and R11 skip a non-residential plan** (`non-dwelling`), read plan-wide by lint's
  `dwellingReading`. Measured: on `clinic` R6 read 10 of 12 consulting-room basins as bath
  fittings out of place, and on `corner-cafe` R11 read the café kitchen, which serves seating
  that no use names, as unlinked.
- **R6 does not judge a `counter` or `worktop`.** The catalogue zones them as kitchen only so a
  kitchen's worktop counts as its fixture; measured, R6 read the laundry bench on `bungalow`,
  the workshop benches on `materials` and a desk written as a counter on `hexagon-pavilion` as
  kitchen fittings in the wrong room.
- **R16 does not judge the hall or corridor side of a door**: a corridor's doors cannot all sit
  at corners (measured: `bungalow`'s hall side read a 4,100 mm nib).
  The 15 m² cutoff uses the centreline `area_m2` printed by `describe()` to two decimal places,
  so a room of 14.997 m² reads as 15.00 m² and is left out.
- **R17 needs at least four classified rooms.** `n` rectangles need at least `a + b + 2` axes
  for an `a × b` grid, so one room reaches 4 axes per room at best, two 2.5 and three 2: a
  3-room plan would be capped at 0.5 whatever its order, and smaller plans at 0, so the
  criterion would score the room count. The design's line "a 3-room strip reads 6/3" is replaced
  by a four-room grid.

**Gaps.** A use-scoped R6 and R11 (card PS5.5, "use-scoped R6/R11") would judge a
non-residential plan's rooms by their own uses instead of skipping the plan, and would judge a
counter that stands in a bathroom or a bedroom, which goes unjudged today. Relabelling a small
room as circulation removes its doors from R16 (the coverage-weight caveat of design §6 Q9
applies: `uses` is the author's claim).

**Calibration notes for PS5.2.** The separation ledger is empty, but one order is the cap's,
not a criterion's: `openings-ignore-walls/door-window-overlap-chamfer`'s fixed twin out-scores
its case (0.7303 > 0.5) because R9 lifts the twin's geometry subscore, while R7 still prefers the
case's window (0.7677 against the twin's 0.4606).

Read taste after `lint` is clean: it is advice for a sound plan, not a substitute for fixing
one.

**Profiles.** `generic` and the three residential-advisory profiles (`cn-`, `uk-`,
`us-residential-advisory`, the same names `lint --profile` takes). A profile sets the criteria's
targets (today R7's, in the criteria table above) and, for a residential-advisory one, lists the
warnings its lint profile raises that default `lint` does not under `advisory` as
`{ code, warnings }`. They are advice from an advisory code and never cap the score: only
default-profile validity warnings do. `archlang score plan.arch --taste cn-residential-advisory`
prints them on one `advisory … (does not cap)` line; `lint --profile` shows each.

## Tools built on `describe`

[`gerontec/archlang-section`](https://github.com/gerontec/archlang-section) reads
`archlang describe --json`. Its author describes it as "Rudimentary building sections (Schnitte) for
ArchLang floor plans: SVG/PNG/DXF". It is maintained by its author, not in this repository. The same
repository includes [`stair_check.py`](https://github.com/gerontec/archlang-section/blob/main/stair_check.py),
a downstream stair-builder check that validates walking line, tapered inner stringer, winding zone
dimensions, and smallest inner going. This check stays downstream because it requires a stated minimum
inner going (a building code figure) and validates gradual taper over several steps, while ArchLang's
core fans winders only inside the corner square.

What a section tool can read from the plan itself, rather than from comments in the source. On a
plan with `level` blocks, the top-level `describe --json` keys hold the lowest storey only: read each
storey from `levels[]` (each entry has its own `heights` and `verticals`), and `compile -f json`
writes one Plan JSON file per storey (`plan.L1.json`, `plan.L2.json`, …).

| In the source | Where it is reported |
|---|---|
| `section A (x,y)->(x,y) look east` | `describe --json` `sections[]`: `id`, `from`, `to`, `look`, and `toward` (the page direction) |
| `height`, and `level … height … slab … clear` | `describe --json` `heights` (per storey in `levels[]`): `storey_height`, `elevation` (the sum of the storeys between it and the datum storey, negative below it), `slab`, `clear_height` (or `clear_height_omitted` with the reason), and the height of each wall |
| `room … floor_offset <mm>` | `describe --json` `heights.rooms[]`, on a storey where a room writes it: every room's `floor_offset`, its `elevation` (the finished floor from the datum) and, where the storey reports a `clear_height`, that less the offset. It opens the `heights` block, draws nothing, and the [`sill` and `head`](./language-reference.md#room) of the openings beside the room are counted from its floor |
| `datum level <n>` and `site { … ground <mm> }` | `describe --json` `heights`: the storey `datum` names reports `elevation` `0` (without a `datum`, the lowest storey does), and every storey reports the same `ground`, the outdoor ground level relative to that floor (up is positive). Both open the `heights` block and draw nothing |
| `site { … datum <mm> "<system>" }` | `describe --json` `heights`: every storey reports `datum_absolute` (±0's absolute elevation, mm) and `datum_system` (the vertical datum's name, as written), right after `elevation`. A label added to no other number; it opens the `heights` block and draws nothing |
| `site { … terrain { tri … } }` | `describe --json` `heights.walls[]`: each wall's `ground_at` (the ground at each of its points), `ground_max` (the highest ground along it, crossings of the triangles' edges included) and `embedment` (`max(0, ground_max − elevation)`, per storey), mm relative to ±0, exact and rounded to 0.001 mm; or `ground_omitted` (`outside-terrain`, `arc`: a curved wall has `ground_at` only; `interior`: rooms, or the bodies of standing wall edges that do not run alongside the edge (the wall's own other edges included), on both faces along the whole wall, no ground key, never on a `retaining` wall). It opens the `heights` block and draws nothing; `W_TERRAIN_MISSES_PLAN` when no wall stands on it, `W_DATUM_LOWEST_STOREY` when a storey is below level 0, one is at or above it, and no `datum level` is written (±0 is then the lowest storey's floor; also for a `site` `datum`, and for a `ground` on a plan with outside `steps`) |
| `sill` and `head` on doors and windows | the openings in `describe --json`, once any height clause is written |
| `wall` statements | `compile -f json` (Plan JSON) `walls[]`: `id`, `category`, `points`, `thickness`, `closed`, and `height` once any height clause is written |
| `walls from rooms` | Plan JSON keeps the statement (`walls_from_rooms`), not the walls it derives; `describe --json` `derived_walls[]` names each derived wall, for example `exterior`, or `a\|b` between two rooms (a later run adds `#2`, a split run `~2`) |
| `stair` and `landing … winders <n>` | `describe --json` gives `verticals[]` (per storey in `levels[]`), with `winders` on each landing that has them. With `--facts stairs`, `stairs[]` adds each flight's treads and risers, the riser height where available, a winder's going on the walking line and each landing's `after_riser` and `level_mm` or `level_omitted`. For a stair arriving under a roof, see § Stairs for `under_roof` and the reasons a measurement may be omitted. |

**Note on winder stairs:** Carpenters commonly follow a rule of thumb of one winder per three risers
when designing winding stairs. This is a practical guideline, not a code default in ArchLang.

## The agent loop

Together, `describe` and `lint` close the author → render → **verify** loop for an AI
agent with no eyes on the drawing — see
[Use ArchLang from an agent](https://archlang.uk/agents):

1. `archlang compile` — render and get errors as data.
2. `archlang describe --json` — confirm the room count, labels, areas, and access match
   the brief.
3. `archlang lint --json` — clear the habitability warnings (each carries a `fix`).

### `next`: the one thing to fix first

`validate --json` ends with a `next` key: the one item to fix before anything else, or `null`
when nothing is left. It is chosen by a fixed precedence, and within a tier the first in
emission order wins:

| Tier | What | Present when |
|---|---|---|
| `error` | a compile error | always |
| `warning` | a compile-channel warning (`W_DOOR_OFF_WALL`, `W_ROOM_OVERLAP`, a deprecation) | always |
| `validity` | a default `lint()` warning from a validity-layer rule | always |
| `drafting` | a default `lint()` warning from a drafting-layer rule (the annotation family) | always |
| `intent` | a failing gating assertion, then a `--graph` mismatch, then an advisory assertion | `--intent`, `--graph` |
| `profile` | a warning only the named lint profile raises | `--profile <name>` |
| `info` | the north hint: the plan writes no `north` (code `null`, see Stages below); it ranks after `profile`, above `taste` and the `info` warning below | `--stage drafting` |
| `taste` | the lowest-scoring assessable taste criterion below 1 | `--taste <profile>` |
| `info` | an informational compile-channel warning (`W_GRID_SNAPPED`: the drawing already is what it draws) | always |

A warning marked by [an expectation](#expected-warnings) is skipped before ranking.
A missed expectation enters the `drafting` tier.

One exception holds inside the `validity` tier: a door-swing shortfall that comes first yields to the first stair-safety warning or to a finding of an earlier authoring stage (`validate --stage`), so a WC door 85 mm short is not named before a stair with no landing.

```
archlang validate plan.arch --json --taste generic
```

```json
"next": {
  "tier": "validity",
  "code": "W_ROOM_VIA_PRIVATE",
  "message": "\"Bedroom 4\" is reached only through \"Bedroom 3\" (access depth 3). A route through a bedroom takes away that room's privacy (…).",
  "span": [735, 810],
  "hint": "\"Living Room\" (r_living) shares a straight 3000 mm of edge with \"Bedroom 4\" (r_bed4), on centrelines: a door at least 900 mm wide there, with 100 mm of wall left at each jamb, reaches it at depth 2 without passing a bedroom, bathroom or WC."
}
```

(`test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch`; the message is shortened.)

`hint` is the diagnostic's first hint, else its catalogued `fix`; for an intent violation it is
the correction prompt `--feedback` prints; for taste it names the criterion, its score and its
source. `code` is the taste criterion's `A_*` advice code in the taste tier, and `null` for a
`--graph` mismatch and for the north hint. `level` and `file` appear when the diagnostic carries them.

Compile-channel warnings come right after errors because they are upstream causes: a door that
did not land on its wall (`W_DOOR_OFF_WALL`) reads to lint as a room with no door, and the fix
is the door, not the extra door lint would suggest. The cosmetic ones (fonts, hatch scale,
unknown keys, deprecations) share the tier; they are quick to clear. `W_GRID_SNAPPED` does not:
it only says the drawing differs from what was written, so it is the `info` tier, last. With `--profile`, a lint
warning is quoted as the profile run words it, the text the diagnostics show.

`next` adds a key and changes nothing else: every byte before it, `ok` and the exit code are
what they were, and a display filter (`--code`, `--severity`) never moves it. `--profile`
reports the diagnostics `lint --profile` reports (so `--strict` gates on them); `--taste` only
feeds the `taste` tier and never gates. In human mode one `next (<tier>):` line goes to stderr,
followed by its `= help:` line; `--quiet` drops it. In the library it is
`nextDiagnostic({ diagnostics, lint, intent?, graph?, profileLint?, taste? })`, pure: it reads
the results it is handed and measures nothing itself.

### Stages: author low-frequency decisions first

A plan is decided in stages, the rarely-changed things first, because an early error of
proportion spreads through everything drawn after it:

| Stage | What is decided | Findings that belong to it (examples) |
|---|---|---|
| `brief` | the "does it parse" stage: the frame (`plan`, units, `site`, `level`s, `let`s, `keep`s) | the language's own errors and warnings; no lint code |
| `rooms` | rooms placed and sized (the room graph and its zoning are one act in ArchLang), stairs, voids, outdoor surfaces | `W_ROOM_TOO_SMALL`, `W_ROOM_OVERLAP`, `W_STAIR_UNMATCHED`; intent room count, areas, sizes |
| `walls` | the walls, derived (`walls from rooms`) or written | `W_BOUNDARY_NO_WALL`, `W_ROOM_NOT_ENCLOSED`, `W_ROOM_TOO_NARROW` (clear width); intent gross internal area, clear span |
| `openings` | doors, windows, cased openings: everything that reads the door graph | `W_NO_ENTRANCE`, `W_ROOM_UNREACHABLE`, `W_FLOOR_UNASSIGNED`; intent adjacency, windows; `--graph` |
| `fixtures` | fixtures and furniture | `W_FIXTURE_FLOATING`, `W_DOORWAY_BLOCKED`, `W_ROOM_NO_CLEAR_PATH` |
| `drafting` | the sheet | the drafting layer; everything else; taste |

`validate --stage <s>` shows only the findings of stage `s` and earlier. Errors are always shown,
since a plan that does not resolve has no stage that is clean. `ok`, `--strict`, the intent block,
and `next` all read the shown set. Within the intent block, `violations` and `measures` follow the
stage; `satisfied`, `total` and `subscores` stay the whole brief's meter, and `at_stage.intent`
gives the staged `{ satisfied, total }`. Taste is a `next` tier only at `drafting`, and a `--graph`
check only from `openings` on. `summary` starts with the stage and ends with how many later-stage
findings are held back (`stage rooms: 1 warning in 1 code: W_ROOM_TOO_SMALL ×1 (10 later-stage
findings held back)`). An `at_stage` block (`{ stage, held_back, clean }`) comes before `keeps`
and `next`. `clean` is true when no tier of `next` but taste has an item left and the north hint
is not outstanding: that is the moment to advance (or advance with the remaining findings accepted, and say so). A finding's stage is the
earliest stage at which its check can be judged, whether it reads elements or their absence:
`W_NO_ENTRANCE` reports a missing door, so it belongs to `openings`. A later stage can still add
or re-raise an earlier stage's finding: walls take the clear width a room's size was drawn to, a
bed makes a bedroom a double, furniture pinches a walk. So clean at a stage is not permanent, and
each later stage's view shows the earlier stages' codes again. Lint codes take their stage from their rule (`LintRule.stage`, required).
Compile warnings take theirs from their family, an intent assertion from its predicate, and a
`keep` from what it measures.

At `drafting`, a plan that writes no `north` statement still draws a north arrow, pointing up the
page, so `next` says what the sheet assumes: an `info` item with code `null`, "The plan writes no
`north`, so the sheet's north arrow assumes the top of the page is north." Its hint is to write
`north <dir>` (or a bearing) or `north hidden`. It is no diagnostic: `compile()`, `lint()`, plain
`validate`, `ok`, the exit code and the summary never see it. It ranks after the tiers from
`error` to `profile` (some of whose items gate only under `--strict`, or never) and above `taste` and the `info` warnings, so `next` names it for as long
as it is outstanding, and the stage is not clean until it is answered. On this last stage the
stderr stage line calls it informational rather than asking to fix it before advancing. Any
written `north`, `north hidden` included, answers it. `archlang fmt` prints `north` only when the
plan writes one, so formatting a plan never answers it for you.

Without `--stage`, nothing changes but one key: every `validate --json` diagnostic and intent
violation ends with its `stage`. `lint --json` and `lint()` are untouched. In the library:
`atStage(stage, diagnostics, nextInput, kindsOf(plans))` returns the stage's view, and
`LINT_CODE_STAGES`, `codeStage`, `predicateStage` and `keepStage` return the stage of a finding.

### Diagnostics as data, and seeing a failure

The two feedback channels an agent relies on are both public, structured API:

- **`diagnosticToJson(source, d)`** (exported; type `DiagnosticJson`) is the canonical
  projection the CLI's `--json` output already uses for every diagnostic. It resolves the
  `span` to 1-based `line`/`col` (via `offsetToLineCol`) and attaches the catalogued
  `fix` for the code, so a self-correcting agent has the location and the remedy without a
  docs lookup:

  ```ts
  import { compile, diagnosticToJson } from "@chanmeng666/archlang";
  const { diagnostics } = compile(src);
  const asJson = diagnostics.map((d) => diagnosticToJson(src, d));
  // → { code, severity, message, line, col, span: [start,end], fix?, hints?, …, instance?, component?, related?, cause? }
  ```

- **The opt-in error card.** By default a plan that fails to compile produces **no image** —
  correct for a pipeline, but blind for an agent watching the drawing. `compile(src, { onError:
  "svg" })` / `--error-svg` (on `archlang compile`, `archlang preview`, and `archlang md`) instead renders
  a deterministic, self-describing SVG card — severity, code, `line:col`, message, and the
  catalogued fix — so the failure is visible, not just returned. Errors, diagnostics, and exit
  codes are unchanged; without the opt-in the failing plan still yields no bytes. The renderer
  is exported as `renderErrorSvg`. See
  [ADR 0009](adr/0009-ai-first-context-and-distribution.md).

For a full cold start, `archlang context` (and the shipped `llms-full.txt`) bundle this loop —
the language spec, the `SKILL.md` workflow, the CLI reference, and the whole error catalog — into
one system-prompt-ready document.
