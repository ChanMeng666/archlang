<script setup>
// Use the gallery's viewport-aware preview on direct loads and in-site navigation alike.
import ArchLive from "./.vitepress/theme/components/ArchLive.vue";
import PagePictures from "./.vitepress/theme/components/PagePictures.vue";
import { EXAMPLES } from "./.vitepress/theme/examples-sources.js";
</script>

# Examples

These plans from the repository's
[`examples/`](https://github.com/chanmeng666/archlang/tree/main/examples) directory are
**live and editable**. Edit the source on the left and the SVG on the right updates in
your browser. Hit **Open in Playground** to keep going with the full editor.

Three plans have no live editor here. Read
[`imports.arch`](https://github.com/chanmeng666/archlang/blob/main/examples/imports.arch),
[`museum-wing.arch`](https://github.com/chanmeng666/archlang/blob/main/examples/museum-wing.arch)
and [`museum-wings.arch`](https://github.com/chanmeng666/archlang/blob/main/examples/museum-wings.arch)
in the repository.

<PagePictures id="examples/three" />

They are ordered as a tour rather than an inventory: a plan you can read in one screen
first, then houses, then the large public buildings, then the drawings that exist to
prove one language feature. Every figure quoted below comes from
[`archlang describe --json`](/analysis) on the file itself — and every warning from
`archlang lint` / `archlang validate` on the same file — so the prose and the drawing cannot
disagree.

Two things worth knowing before you start. A plan written as
[`level` blocks](/reference#levels-—-a-multi-storey-building-v1-21) compiles to **one
drawing per storey**, and a live widget shows **page 1** — the lowest storey, which is
what `compile().svg` returns; the whole set is in `compile().pages`, and
`archlang describe --level 2 --json` reads a specific floor. And the playground's **theme
selector restyles any plan** — blueprint, dark, mono, presentation, rendered — without touching a
line of its source, because a theme changes inks, fills and hatches, never geometry.

## The showcase set

Fifteen plans drawn for these pages, in
[`examples/showcase/`](https://github.com/chanmeng666/archlang/tree/main/examples/showcase).
Between them they use nearly every word the language has (its elements, furniture and fixture
families, door, window and ground kinds, fence styles, materials and themes), and each one passes
`archlang validate --strict` with nothing to report.

### First Room

_Your first plan: one furnished bedroom whose walls are derived from the room._

<ArchLive :src="EXAMPLES['first-room']" page="first-room" :rows="18" />

### Riverside House

_A two-storey family house on a riverside lot, every living room and bedroom on the river side._

The widget shows page 1, the ground floor: a double-height living room under the landing, a
turning stair with winders, and the terraces and pool that step down to the river.

<ArchLive :src="EXAMPLES['riverside-house']" page="riverside-house" :rows="20" />

### City Apartment

_A one-bedroom flat on the fourth floor of a city block, opening onto a long south balcony._

<ArchLive :src="EXAMPLES['city-apartment']" page="city-apartment" :rows="20" />

### Courtyard Home

_A single-storey family house wrapped round a paved courtyard with a rill pool and a bamboo bed._

<ArchLive :src="EXAMPLES['courtyard-home']" page="courtyard-home" :rows="20" />

### Garden Cottage

_A country cottage on a deep lot where the garden is the subject._

A greenhouse, raised beds and a vegetable plot, a gazebo at the end of a gravel walk, an orchard
and a workshop, drawn as ground and furniture round a short bar of rooms.

<ArchLive :src="EXAMPLES['garden-cottage']" page="garden-cottage" :rows="20" />

### Garden Courtyard House

_A family house wrapped round a garden courtyard that is open ground, not a room._

<ArchLive :src="EXAMPLES['garden-courtyard']" page="garden-courtyard" :rows="20" />

### Flat Renovation

_A 1960s two-bedroom flat drawn for its works on one sheet, the way a building-control drawing is._

Walls drawn dashed (`status demolish`) come out, walls hatched in brick (`status new`) go in,
and the rooms, doors and furniture are the flat as it will be lived in.

<ArchLive :src="EXAMPLES['renovation']" page="renovation" :rows="20" />

### Studio Office

_A small architecture practice on one floor of a city building, on a column grid._

<ArchLive :src="EXAMPLES['studio-office']" page="studio-office" :rows="20" />

### Corner Café & Bakery

_A street-corner café with an artisan bakery on show behind the service bar._

<ArchLive :src="EXAMPLES['cafe-bakery']" page="cafe-bakery" :rows="20" />

### Health Centre

_A community health centre whose eight consulting rooms are one component placed eight times._

<ArchLive :src="EXAMPLES['health-centre']" page="health-centre" :rows="20" />

### Library Pavilion

_A two-storey public library round a double-height reading drum ringed by columns._

<ArchLive :src="EXAMPLES['library-pavilion']" page="library-pavilion" :rows="20" />

### Ferry Terminal

_A two-storey ferry terminal whose concourse rises to the departures hall on a pair of escalators._

The ground storey is 5 m floor to floor, so each escalator is 13.6 m long. Along the quay a
paved loggia runs under a timber viewing deck, and the edge of the deck is a glass
balustrade, a wall drawn plain, with no hatch. An open stair at the deck's west end leads
down to the quay. The widget shows page 1, the ground floor.

<ArchLive :src="EXAMPLES['ferry-terminal']" page="ferry-terminal" :rows="20" />

### Row Houses

_A terrace of two-storey houses written once and placed along the street, alternate ones mirrored._

Three numbers at the top of the file drive the row: change one and the rooms, walls, stairs,
openings, furniture, gardens and dimensions follow.

<ArchLive :src="EXAMPLES['row-houses']" page="row-houses" :rows="20" />

### Kit of Parts

_A three-bedroom flat assembled from a library of parts._

In the repository the plan imports its bathrooms, kitchen and furniture sets by name from
[`examples/showcase/lib/`](https://github.com/chanmeng666/archlang/tree/main/examples/showcase/lib).
This page compiles without a file system, so its widget opens `kit-of-parts.inline.arch`, the
same plan with those components pasted in, which draws the same sheet. The playground opens
`kit-of-parts.arch` itself: it carries its own copy of `lib/`, and any plan opened there,
a shared link included, that imports `lib/bathrooms.arch`, `lib/kitchens.arch` or
`lib/furniture-sets.arch` reads that copy.

<ArchLive :src="EXAMPLES['kit-of-parts']" page="kit-of-parts" :rows="20" />

### Drafting Sheets

_A three-bedroom bungalow issued as a full A3 sheet, then restyled._

Eight variant files beside it differ from it only in their `theme` line, or in their wall
materials:
[blueprint](https://github.com/chanmeng666/archlang/blob/main/examples/showcase/drafting-sheets.blueprint.arch),
[mono](https://github.com/chanmeng666/archlang/blob/main/examples/showcase/drafting-sheets.mono.arch),
[dark](https://github.com/chanmeng666/archlang/blob/main/examples/showcase/drafting-sheets.dark.arch),
[presentation](https://github.com/chanmeng666/archlang/blob/main/examples/showcase/drafting-sheets.presentation.arch),
[rendered](https://github.com/chanmeng666/archlang/blob/main/examples/showcase/drafting-sheets.rendered.arch),
[`theme from` a colour](https://github.com/chanmeng666/archlang/blob/main/examples/showcase/drafting-sheets.theme-from.arch),
[a `theme` with its own overrides](https://github.com/chanmeng666/archlang/blob/main/examples/showcase/drafting-sheets.theme-override.arch) and
[wall materials](https://github.com/chanmeng666/archlang/blob/main/examples/showcase/drafting-sheets.materials.arch).

<ArchLive :src="EXAMPLES['drafting-sheets']" page="drafting-sheets" :rows="20" />

## The whole language on one sheet

### Hillside Villa

_A two-storey villa with a garage: nearly the whole language on one sheet._

The showpiece: a two-storey villa with an attached garage, drawn on one A1 sheet at
1:50. The widget below shows **page 1 — the ground floor**, **11 rooms, 196.54 m²**
(`archlang describe --json`). The upper floor adds eleven more rooms over 140.76 m²
(`archlang describe --level 2 --json`).

It is the plan to read when you want to see how the surfaces above fit together rather
than in isolation: `site { street north }` names the facades a plot orientation lint
rule can reason about; a `room … polygon` chamfers a reading nook off the study; an `arc` wall edge bows a bay window off the
living room; all six door kinds ship somewhere a builder would actually put one — hinged,
sliding, pocket, bifold, barn and the `garage` door on the wing; a `stair` carries the
same id on both `level` blocks, so it is one shaft, not two symbols that happen to line
up; a `void` opens a double-height gap over the living room; `roof overhang` draws the
eaves on the upper storey; and a `component` authored once — `ensuite() { … }` — is
`place`d three times: once off the landing as the family bathroom, and as the two
bedrooms' ensuites, back to back on one wet wall, the second with `mirror x` so the pair
face opposite ways.

`archlang lint` raises no warnings and `archlang validate` is clean. Both bedrooms take the garden (equator) side, the
street side upstairs is a study and a studio, the garage's 4800 mm sectional door takes the
two cars it holds, and every room is reachable through a door at least 800 mm wide.

<ArchLive :src="EXAMPLES['hillside-villa']" page="hillside-villa" :rows="20" />

### Garden House

_A family house on its lot: terraces, lawn, fences and a roof around the walls._

The other half of the language, and the one every plan above leaves out: **everything
outside the wall line**. A two-storey family house on a 22 × 22 m suburban lot, A0 at
1:100 — **6 rooms and 136.5 m² of floor**, beside **220.7 m² of ground**
(`archlang describe --json`'s `totals.outdoor_area_m2`) and a **484 m² lot**
(`site.lot_area_m2`). Those are three different numbers and the release exists to keep
them apart: a terrace is not floor area, so a ground surface appears in no `rooms[]`, no
`schedule rooms` row and no access graph.

Fifteen [`outdoor`](/reference#outdoor-—-ground-outside-the-building-v1-31) surfaces cover
nine of the eleven kinds — the driveway that runs to the garage door, paving to the front door and
again between the patio and the deck, a patio behind the living room and a deck off the
kitchen, a `water` pool, lawns front and back, gravel for the bin and shed yard, planting
on two front beds and three boundaries, and — on the upper storey — a `balcony` off the
main bedroom whose railing is derived on the three edges with no wall behind them. Each
draws a **scale-aware** material hatch, so the pattern is the same size on the sheet here
as it would be at 1:50. Two
[`fence`](/reference#fence-—-a-boundary-line-on-the-ground-v1-31) runs post the lot: a
`panel` enclosure round the pool — which is the drawing saying what the model does not,
since ground obstructs nothing, water included — and a `picket` street frontage that
stops short of the path and the drive.

The garage is the other track meeting the first. `room … uses garage` classifies it and
`W_GARAGE_TOO_NARROW` measures it (5.5 m across, against the 2.7 m one parked `car`
needs), and its door is [`door garage`](/reference#door-kinds-v1-25) — the sixth kind,
which takes no clause but its own `lift` and puts a **dashed** overhead projection inside the garage.
Which side that is is derived rather than written: the resolver asks which face has
*floor*, and the driveway on the other face is ground, not floor. Fourteen of the
twenty-one outdoor fixture families furnish the garden, all at their catalogued
footprints and none of them labelled.

`archlang lint` raises no warnings: the street-side room upstairs is a study, so both
bedrooms take the garden aspect.

<ArchLive :src="EXAMPLES['garden-house']" page="garden-house" :rows="20" />

## Start here

### One room

_The smallest complete plan: one room, one door, one window._

The smallest complete ArchLang plan, and the one the [guide](/guide) opens with: a
200 mm shell, one room that says what it is for, a door and a window, and a single
overall dimension chain. **1 room, 20 m²**, fourteen lines including its comment.

Neither opening carries a coordinate. `door … on shell at 60%` walks 60 % of the way
around the shell wall's own run and puts the door there, so the door cannot be reported
off-wall and cannot drift when the room resizes. Change `5000x4000` to something else and
the wall, both openings and the dimension text all follow.

<ArchLive :src="EXAMPLES['one-room']" page="one-room" :rows="18" />

### Laneway House

_A one-bedroom laneway cottage, furnished room by room._

The signature example: a one-bedroom laneway cottage of **3 rooms and 48.75 m²**
(Living / Kitchen 27.3, Bedroom 13.2, Bath 8.25) with **4 doors and 4 windows**, on a
7.5 × 6.5 m footprint. It is the plan the home page's hero types out.

Nothing in it is positioned by hand. Every opening is pinned to a run distance along a
named wall (`on w_lane at 2100`), every fixture resolves against a room or the wall behind
it (`in r_live centered`, `against wall w_west offset 400`), and the bath/bedroom pair is
laid out by a [`strip`](/reference#strip-v1-13) that assigns each room its depth and
derives the rest. `site { street north }`
([site and orientation](/reference#site-and-orientation)) names the two facades the plan
turns on — the front door faces the lane, the glazing faces the garden — and it draws
nothing at all; it only gives those directions names an intent or a lint rule can assert
against. Two of the four doors are not hinged: a **sliding** garden door, and a
**pocket** door to the bath whose `slide right` aims the panel down the solid length of
the hall partition rather than at the 500 mm that would trip `W_POCKET_RUN`.

<ArchLive :src="EXAMPLES['laneway-house']" page="laneway-house" :rows="17" />

### Garden Loft

_A small loft whose room schedule the home page reads back as facts._

**3 rooms, 35 m²**, at `scale 1:50` — deliberately the smallest plan still worth
*describing*. It is the plan the home page reads its own room schedule from, which is the
constraint that shaped it: three rooms, so the derived table fits in a band beside the
drawing, but a real fit-out behind each one — a kitchen run with a wall behind it, a bath
with three fixtures, a door into every room.

There is no `paper` block here. The title block says `NOT TO SCALE`, and the SVG scales
to whatever box it is dropped into. That is what a web page wants; a
building issued to a builder wants the [sheet](/reference#paper-and-scale-the-sheet)
instead, which several examples below declare.

<ArchLive :src="EXAMPLES['garden-loft']" page="garden-loft" :rows="16" />

### Tiny House

_A micro-home where every millimetre counts: door kinds, how far each opens, and clearance._

A 7.2 × 3.0 m micro-home — **2 rooms, 19.6 m², 3 doors, 5 windows** — and the example for
the three language forms that are about *fit* rather than shape.

The wet room is 1.55 m wide, so a hinged leaf swinging in fouls the WC and swinging out
sweeps the only walkway in the house; it gets a **barn** door instead, which sweeps
nothing at all (`doorSwing()` returns `null` for every non-hinged
[kind](/reference#door-kinds-v1-25), so `W_SWING_OBSTRUCTED` cannot even apply) and parks
on the wall it came from. The wardrobe recess — 1.9 × 0.65 m, far under the 4 m² of floor
`lint` expects of a room, so it is deliberately *not* declared as one — closes with a
**bifold**: two leaves, each half of the 1600 opening, folding out of the way instead of
swinging 800 mm into a 1.85 m galley. That 1.85 m is not typed anywhere: `dim clear`
pulls each endpoint onto the inner *face* of the wall the measurement runs into, so the
number on the drawing is the built clear width, derived. `open 0.6` on the barn door is
drawing-only — nothing measured reads it — and is written because a leaf drawn shut is
indistinguishable from a hinged one on paper.

<ArchLive :src="EXAMPLES['tiny-house']" page="tiny-house" :rows="30" />

### Studio (1BR)

_A compact one-bedroom flat, and a tour of the everyday statements._

The long-standing flagship: **4 rooms, 42 m², 3 doors, 3 windows**, `scale 1:50`. A tour
of rooms tagged with **`uses`**, a cased [`opening`](/reference#opening-v1-3) linking the
living space to the hall, real [fixture symbols](/furniture) (sink, counter, stove,
fridge, shower, basin, WC), and doors whose swings stay clear of the furniture.
`archlang lint` raises one warning, `W_SCALE_WITHOUT_PAPER`, because the plan declares a
scale without a sheet size. This single file compiles without imports. Run `archlang describe` / `archlang lint` on it to see the
[analysis](/analysis) layer in action.

<ArchLive :src="EXAMPLES['studio']" page="studio" :rows="24" />

## Homes

### Two-bedroom flat

_A two-bedroom flat written rooms first, with the walls derived from them._

**5 rooms, 80 m², 4 doors, 4 windows** on a 10 × 8 m footprint at `scale 1:100` — a
larger plan with every room off a central corridor, written rooms first: `walls from rooms`
derives every wall, the corridor opens to the living room by `open between`, and each door
and window is hosted by the rooms it joins. `north` is reoriented.

<ArchLive :src="EXAMPLES['two-bed']" page="two-bed" :rows="15" />

### Attached (placement sugar)

_A one-bedroom flat placed without one hand-computed coordinate._

A one-bedroom flat — **2 rooms, 28 m²** — with **no hand-computed coordinates** for its
openings or furniture. It exercises the placement sugar together: a
[`strip`](/reference#strip-v1-13) laying rooms out end to end, doors and windows attached
to a wall by position (`on <wall> at <pos>`, so they can never be reported "off wall"), a
door that opens toward a named room (`swing into`), and furniture anchored inside a room
(`in <room> anchor … inset …`).

<ArchLive :src="EXAMPLES['attached']" page="attached" :rows="13" />

### Furnished Flat (the drawn symbol catalogue)

_A two-bedroom flat furnished with dozens of drawn fixture symbols._

**7 rooms, 90.72 m², 6 doors, 6 windows** on an 8.4 × 10.8 m footprint — and **41 pieces
across 38 of the 119 catalogued furniture families**, which is what it is here for. Every
other example draws a fixture or two in passing; this one exercises all five *indoor*
symbol domains at once: a fitted kitchen run with an island and a dashed
[overhead cabinet](/furniture#how-a-symbol-is-drawn), a plumbed bathroom, two furnished
bedrooms, a lounge and dining zone, and a utility room with a washer beside a dryer (the
same box, told apart by the chords across its drum).

Two things to read in the source rather than the drawing. **Not one piece carries a
`label`** — a drawn symbol ignores it, so the only text here comes from the rooms. And
**most carry no `size`** either: `against wall <id> … in <room>` takes the
[catalogued footprint](/furniture#the-symbol-catalogue) and derives the rotation from the
wall, so the whole kitchen, bathroom and both beds are written without a hand-computed
number. `offset` is where a piece's **centre** lands along the wall run, which is why a
fitted run reads as a sequence of centres rather than corners. `archlang validate --strict`
reports no warnings.

<ArchLive :src="EXAMPLES['furnished-flat']" page="furnished-flat" :rows="30" />

### Issued Sheet (drawing number, notes, door and window tags)

_A small flat issued as a sheet: drawing number, notes, door and window tags._

A three-room flat — **3 rooms, 54 m², 3 doors, 3 windows**, 9.2 × 6.2 m to the outer
faces — drawn the way a sheet leaves the office, on A3 at `scale 1:50`. The title block
carries a drawing **number** and **revision** (`title { … number "A-101" revision "B" }`),
the general notes sit in a numbered **NOTES** table (`notes "…"`), and
`schedule openings` puts a tag beside every door (`D01`…) and window (`W01`…) keyed to a
**DOOR & WINDOW SCHEDULE**: the room(s) each opening serves, its width, its kind and, for
a hinged leaf, its hand, read from the side it opens into (the EN/DIN convention). All of it is derived from the
plan and all of it draws only — `archlang describe` and `archlang lint` report exactly what
they would without those lines. A window's tag sits inside the room it serves; a door's
sits beside the doorway past the hinge jamb, clear of the swing and out of the passage.

<ArchLive :src="EXAMPLES['sheet-notes']" page="sheet-notes" :rows="30" />

### Apartment Remodel (walls that come out, a wall that goes in)

_A flat drawn for building work: walls to remove, a wall to build._

A flat drawn for its works — **6 rooms, 83.6 m², 5 doors, 6 windows**, 11.3 × 7.9 m to the
outer faces. Two partitions are `status demolish`: each is drawn as a dashed outline with no
poché, beneath the walls that stay, and no fact reads it, so the old kitchen, dining room and
living room are measured as the one space they become. The study's wall is `status new`,
drawn solid in the wall pen against the existing walls' lighter hatched poché. The room
schedule's net areas are the flat after the works, the legend explains the dashed and the
solid swatch, and in the DXF the two kinds of wall land on `A-WALL-DEMO` and
`A-WALL-NEWW`. See [wall status](/reference#wall).

<ArchLive :src="EXAMPLES['remodel']" page="remodel" :rows="30" />

### Turning Stair (one stair of flights and a landing)

_A two-storey house with a stair that turns at a landing._

A small house on two storeys, **4 rooms, 2 doors between them and a front door**, 8.2 × 4.0 m to
the outer faces. Its quarter-turn is one `stair`, written as a block of flights and a landing in
climbing order, and the upper level copies the block and changes only `dir`. The floor the stair
wraps round stays floor. At a 2750 mm storey it owes 11 goings and a landing, 2420 mm of flights,
not the 2640 mm a straight flight owes, and its two 1530 mm flights hold 6 goings each, so no
residential lint profile warns. `describe` reports the flights, the landing and the turn. See
[vertical circulation](/reference#vertical-circulation-—-stair-elevator-escalator-v1-21).

<ArchLive :src="EXAMPLES['turning-stair']" page="turning-stair" :rows="30" />

### Suburban Bungalow (orientation, and doors that are not hinged)

_A single-storey house set to its street and sun, with sliding and pocket doors._

A single-storey house — **8 rooms, 102 m², 6 doors, 7 windows** at `scale 1:100` — on a
plot that fronts the street on the **south**, in the southern hemisphere, and the whole
layout follows from that one declared fact. `site { street south hemisphere south }`
([site and orientation](/reference#site-and-orientation)) draws nothing; it names five
directions on `archlang describe --json --select site` — `street` (S), `back` (N),
`equator_side` (N), `sunrise_side` (E), `sunset_side` (W). Here `back` and `equator_side`
are the *same* side, which is why the house turns away from the road: the living room and
both bedrooms take the north facade, and the service band — entry, hall, bath, laundry,
kitchen — is stacked along the street. Delete Bedroom 2's north window and `archlang lint`
says so, through the one advisory rule that reads a site,
`W_ROOM_NOT_EQUATOR_FACING`. These are **drafting heuristics for an aspect, not a daylight
measurement**: there is no sun model, no latitude and no date anywhere in ArchLang.

The other half is the [door kinds](/reference#door-kinds-v1-25). Three of the six doors
are not hinged, each where a builder would actually put one: a **sliding** garden door
onto the deck, a **pocket** door to the bath so no leaf lands in a 1500 mm corridor, and a
**bifold** to the laundry. `slide right` on the pocket is load-bearing, not cosmetic — it
aims the panel at the 2200 mm of solid wall between its jamb and the laundry door, where
`slide left` would give it 500 mm against the 850 mm it needs and raise `W_POCKET_RUN`. A
non-hinged leaf sweeps nothing, so only the two bedroom doors carry a swing arc, and
`describe().doors[].kind` appears on exactly the three that are not the default.

<ArchLive :src="EXAMPLES['bungalow']" page="bungalow" :rows="30" />

### Courtyard House

_A single-storey house whose rooms ring an open courtyard._

A 16 × 11.5 m single-storey house whose rooms ring an open middle — **11 rooms, 163 m²,
10 doors, 15 windows** at `scale 1:100`.

The first thing to understand about the courtyard is that **it is not a room**. Nothing is
declared inside it: it is the hole the building wraps around, open to the sky, and calling
it a `room` would put 21 m² of weather into the floor schedule. It is enclosed by a single
three-segment partition and paved with an `outdoor patio` surface, which says what that
walled ground is without making it floor (walled ground with neither a room nor a surface is
`W_FLOOR_UNASSIGNED`), and everything that reads the plan — the schedule,
`describe().totals`, the circulation flood-fill — simply sees no floor there. The courtyard
is also the shape that breaks the naive way of answering *which way does this window look?*
The window on the courtyard's west wall has the gallery's floor to its west and open air to
its east, so it looks **east**, not west; ArchLang answers by probing one wall thickness off
each face of the window's own host segment and taking the side no room occupies, which is
exact here and on a sloped facade alike. Read it back with
`archlang describe --json --select windows`.

The wings are [`zone`s](/reference#zones-—-wings-and-departments-v1-22) — living 67.75 m²
over 4 rooms, private 65.5 m² over 4, service 29.75 m² over 3. The room schedule shows
a subtotal for each wing. Removing the zone wrappers leaves the geometry and room ids
unchanged and removes those subtotals. The gallery
is one [polygon room](/reference#polygonal-rooms-v1-23) — a U wrapping three sides of the
courtyard, so the schedule lists one corridor rather than three — and because a U's
centroid falls outside it, its name is pinned by hand in the south arm.

<ArchLive :src="EXAMPLES['courtyard-house']" page="courtyard-house" :rows="30" />

### Courtyard Family House

_A family house round a courtyard, furnished with pieces no other example draws._

A 20 × 16 m single-storey house wrapped round an open courtyard, with a garden to the south —
**11 rooms, 296 m², 14 doors, 15 windows** at `scale 1:100`. It exists to furnish a whole
family with the words the rest of the gallery never uses: bunk beds and a crib, a games room
with a pool table, a gym with a treadmill, a fireplace and a TV the seats face, a garage with
a motorcycle, a hot tub in the courtyard, and a swing, a sandpit and a fire pit in the garden.

Every room is a rectangle except the hall, one [polygon room](/reference#polygonal-rooms-v1-23)
that rings the courtyard on three sides, and `walls from rooms` derives every wall. Rooms
round a hole do not tile one floor, so the hole is covered exactly by an `outdoor patio`: that
tells the compiler the courtyard is open ground, and its ring becomes a second exterior wall,
which the courtyard's windows and sliding doors stand in.

<ArchLive :src="EXAMPLES['courtyard-family']" page="courtyard-family" :rows="30" />

### Split-level House

_A house on a contoured site, with the kitchen floor 300 mm above the living room._

**2 rooms, 31.5 m², 1 door, 2 windows.** The kitchen writes `floor_offset 300`. The passage
between the two rooms writes `steps risers 2 going 300`, so the two 150 mm risers stand in the
living room. `describe().heights.rooms[]` reports each floor. The default drawing marks the
change of level with a thin line and prints no number; `--overlay floor-levels` prints the tags.

<ArchLive :src="EXAMPLES['split-level-house']" page="split-level-house" :rows="22" />

### Townhouse (three storeys)

_A narrow terrace house on three storeys, one drawing per storey._

A 5.5 × 11 m terrace house written as three
[`level` blocks](/reference#levels-—-a-multi-storey-building-v1-21), `paper A3 portrait` at
`scale 1:50`. Each storey is **4 rooms and 55.64 m²** and becomes its own page — ground
(Hall, Living, Cloakroom, Kitchen/Dining), first (Landing, Bedroom 1, Bathroom, Bedroom 2),
second (Landing, Study, Shower room, Main bedroom). `archlang compile` writes
`townhouse.L1.svg`, `townhouse.L2.svg` and `townhouse.L3.svg`; the widget below shows page
1. Everything outside the blocks — `units`, `grid`, `paper`, `scale`, `dims auto` — is
stated once, because one building is issued on one sheet at one scale.

**The stair is one object written three times.** Ids are unique *within* a level, so the
same `id=st` on all three storeys is not a clash — it is the declaration that these are one
shaft, and it is what makes the upper floors legal: they have no front door of their own,
and `lint` still reads the first-floor landing as reached from outside because
[`describe().vertical`](/reference#vertical-circulation-—-stair-elevator-escalator-v1-21)
connects it to the storey below. Change one storey's id and you get `W_STAIR_UNMATCHED`
rather than a silently disconnected floor. `dir` is not decoration either: the flight runs
along its footprint's long axis and `dir up` is entered at that axis's larger-coordinate
end, which is also what the navigation grid reads — a stair obstructs circulation
everywhere except its entry edge, and that is why the ground-floor flight stops 1.15 m
short of the back wall. One flight-length further south, the only route from the front door
to the kitchen measured 300 mm on the nav grid against a 700 minimum, and `lint` refused the
plan with `W_PATH_TOO_NARROW`.

<ArchLive :src="EXAMPLES['townhouse']" page="townhouse" :rows="30" />

### Two-storey house

_A compact house on two storeys, one drawing per storey._

A compact house written as two
[`level` blocks](/reference#levels-—-a-multi-storey-building-v1-21) — **3 rooms and 56 m² on
the ground floor**, on `paper A3 landscape`. No `scale` is written: the sheet auto-fits,
and the title block reports the 1:50 it chose. It compiles to two sheets
(`two-storey.L1.svg`, `two-storey.L2.svg`), each with its own dimension chains and a title
block stamped `LEVEL 1 — Ground floor` / `LEVEL 2 — First floor`. The settings and the
`let`s sit *outside* the levels and apply to both: one building, one sheet spec, one scale.
It is the smaller sibling of the townhouse above — the two-page version of the same idea,
without the stack of wet rooms.

<ArchLive :src="EXAMPLES['two-storey']" page="two-storey" :rows="26" />

## Public buildings

### Museum (a real sheet, at a real scale)

_A large single-level museum drawn on a real sheet at a real scale._

A ~100 × 60 m single-level museum — **15 rooms, 6000 m², 9 doors, 9 windows** — and the
large-building flagship. Everything above is a dwelling, where sizing every annotation as
a fraction of the drawing happens to look right; at 100 m it does not, and room labels come
out metres tall. So this plan declares a **sheet**:
[`paper A1 landscape`](/reference#paper-and-scale-the-sheet) +
[`scale 1:200`](/reference#paper-and-scale-the-sheet), which makes every annotation a fixed
size **on that sheet** — 3.5 mm room labels and 0.5 mm wall lines whatever the building
measures. It also drives `dims auto all` (the GB/T three-chain exterior dimensioning), a
column grid written with `for`, and fixture rows placed by `against wall <id> offset …` so
no coordinate is hand-computed.

<ArchLive :src="EXAMPLES['museum']" page="museum" :rows="30" />

### Harbour Aquarium (curves)

_A public aquarium built from curved walls and circular rooms._

A 60 × 40 m public aquarium — **8 rooms, 2365.59 m², 4 doors, 6 windows**, A2 at 1:200 —
and the [curved-geometry](/reference#curved-walls-—-arc-edges-v1-24) flagship. Everything
above is rectilinear; an aquarium is the building type that is not. Its centrepiece is a
cylindrical tank you walk around, written as a
[circular room](/reference#circular-rooms-v1-24) (`room circle at (cx,cy) radius R`, an
exact 201.06 m² = πR²) inside a drum wall made of two `arc` edges, and its public frontage
turns the south-east corner as a quarter circle of R12000 instead of mitring it.

Two things to read off the drawing. The curved faces are **true arcs** — SVG `A` commands,
native DXF `ARC` entities — so the rotunda never looks faceted however far you zoom in. And
because a linear dimension chain cannot describe an arc,
[`dims auto` dimensions the round things](/reference#dimensioning-a-curve-v1-24) the way
GB/T 50104 does: an `R` leader per distinct arc and a `φ` call-out across the circular room,
while the three exterior chains stay on the straight facades. Both rotunda doors sit **on**
the curve — `on rotunda at 25%` walks the wall by run length, so an arc contributes its arc
length rather than its chord — and each leaf hangs on a jamb of the curved opening.

<ArchLive :src="EXAMPLES['aquarium']" page="aquarium" :rows="30" />

### Reading Room Library (sheet tables)

_A public library around a round reading room, with schedule and legend._

A 50 × 32 m public library around a circular reading room — **14 rooms, 1545.06 m², 9 doors,
16 windows**, `paper A2 landscape` at `scale 1:200`, split into three
[zones](/reference#zones-—-wings-and-departments-v1-22): public (10 rooms, 973.06 m²), stacks
(2 rooms, 374.5 m²) and staff (2 rooms, 197.5 m²).

The reading room is a drum inscribed in the 16 × 16 m central bay — a
[`room circle`](/reference#circular-rooms-v1-24) of exactly 201.06 m² inside a wall of
`arc` edges — so it is tangent to all four bay walls and every tangent point is a
threshold; the four corner spandrels it leaves belong to no room and carry no schedule row.
The circle is written as **eight** arcs rather than the two semicircles the shape needs,
deliberately: the analysis grid behind `describe --json`'s `circulation` rasterises a wall
between its *vertices*, so two semicircles lay a phantom chord straight across the room and
report the walk to it at five times its true length. Eight keeps every chord inside the
face it stands for, and the drawing is identical either way — every face is a true arc, at
any zoom.

The sheet is the other half. `schedule rooms` and `legend` fill the margin and are **fully
derived**, nothing to configure: the legend lists one row per wall hatch material actually
used (the fixtures' symbols read unaided; `legend all` lists them too), and the schedule's rows
and total are the same numbers `archlang describe --json` reports. At the foot of the file,
`dim radius <wallId> segment <n>` and `dim diameter <roomId>` take both geometry and text
from the element they name, so R8000 and the centre are never retyped.

<ArchLive :src="EXAMPLES['library']" page="library" :rows="30" />

### Transit Hall

_A metro concourse split by its gate line._

A 90 × 40 m metro concourse — **12 rooms, 3600 m², 7 doors, 19 windows**, A2 at 1:200 — and
the big-public-building example. One fact organises the whole plan: a transit hall is two
buildings that share a roof. The unpaid side is street, and anyone may stand in it; the paid
side is platform, and the only way across is the gate line. So the drawing is a single
300 mm partition running the full 90 m width, with nine `opening`s punched in it — eight
800 mm gates from a `for` loop, and one 1200 mm wide aisle written beside them. Nothing
else joins the two halves.

That split is [declared](/reference#zones-—-wings-and-departments-v1-22), never inferred from
position: `paid` is 1260 m² over 1 room, `unpaid` 1948 m² over 5, and back-of-house 80 m²
over 2. Removing the zone wrappers keeps the geometry and room ids intact. The room
schedule loses its zone subtotals. The four retail units are one
[`strip`](/reference#strip-v1-13), not four hand-placed rooms: each unit's offset is the
running sum of the ones before it, so changing a shop's depth moves every unit below it and
nothing else. Escalators and a lift are
[vertical shafts](/reference#vertical-circulation-—-stair-elevator-escalator-v1-21) drawn with
their chevrons and UP/DN arrows; on a single-storey plan they still obstruct circulation,
and `W_STAIR_UNMATCHED` is a multi-storey question that never fires here.

<ArchLive :src="EXAMPLES['transit-hall']" page="transit-hall" :rows="30" />

### Clinic Wing

_An outpatient wing whose consulting rooms are one component, placed six times._

An outpatient clinic — **13 rooms, 294.12 m², 11 doors, 13 windows** at `scale 1:100` —
whose six consulting rooms are **one [component](/reference#components) placed six times**.
Every consulting room in a clinic is the same room; drawn the usual way that is twenty-four
statements to keep in step by hand. Here it is written once and
[instantiated](/reference#placing-instances-—-place-v1-22): each `place consult(…) as c1 …` is
an addressable instance of exactly 16.2 m².

Three things follow. **Namespacing** — ids inside the component become
`<instance>.<id>`, so the six rooms are `c1.main` … `c6.main` and the plan can address
exactly one of them: `furniture … in c2.main` puts an ECG trolley in the second room and
nowhere else, and `archlang describe --room c2.main` reads it back. **Mirroring** — the north row
is placed as drawn and the south row with `mirror y`, a real reflection about the instance's
own origin, so the corridor wall lands on the corridor for both rows and all six doors face
the same way; because a reflection moves the origin to the far edge, a mirrored 4500-deep
unit is placed at the far y. **One side wall** — each instance carries its left wall and its
corridor wall only, an L rather than a box, so at 3600 centres no two partitions ever
coincide. The rest of the wing is ordinary: a 2400 corridor with a `dim clear` proving
2300 mm of it is actually clear floor, pocket doors on the consulting rooms so no leaf ever
sweeps into a corridor patients queue in, and a sliding door wide enough for a trolley into
treatment. The plan is clean under `archlang lint --profile accessibility-advisory` as well as
the default ruleset.

<ArchLive :src="EXAMPLES['clinic']" page="clinic" :rows="30" />

### Practice Office

_A small office: open workspace, meeting rooms and reception on a corridor._

A small professional-services office — **9 rooms, 225 m², 9 doors, 10 windows**, 18.2 × 12.7 m
to the outer faces, issued on `paper A2 landscape` at `scale 1:100`. An open workspace, a
manager's room and two meeting rooms hang off a 1800 mm spine corridor that is a real room
(`uses circulation`), so every door lands on a space the reachability and path-width lint can
measure; reception, a break room, an accessible WC and a comms room line the
service side. This is the workplace counterpart of the dwellings above — no bedrooms, no
kitchen triangle — and it carries the sheet statements a contractor reads first:
`schedule rooms` totals the floor by zone (129.15 m² of workspace, 95.85 m² of support),
`schedule openings` tags every door and window and keys them to the
**DOOR & WINDOW SCHEDULE**, and three `notes` fill the numbered **NOTES** table. The
accessible WC takes a 1000 mm door that swings out into the corridor, a second exit closes the east end of the spine so no room is a dead end, and the plan is clean under
`archlang lint --profile accessibility-advisory` as well as the default ruleset.

<ArchLive :src="EXAMPLES['practice-office']" page="practice-office" :rows="30" />

### Corner Cafe

_A neighbourhood cafe: dining room, servery, kitchen, store and WC._

A neighbourhood cafe — **6 rooms, 150 m², 7 doors, 8 windows** at `scale 1:100` on
`paper A3 landscape`, 15.2 × 10.2 m to the outer faces. A cafe is two buildings in one plan:
a front of house the public walks and a back of house they never see. Two
[zones](/reference#zones-—-wings-and-departments-v1-22), `front` (101.1 m²) and `back` (48.9 m²),
split the schedule's subtotals at no cost in geometry; the public enters the 90 m² dining
room by a 1200 mm leaf, staff reach the kitchen only through the servery, a cased opening in the servery wall lets the dining room order across the counter, the
customer WC opens off its own lobby rather than the dining room, and a goods door on
the east wall opens onto the kitchen alone. The nine two-tops are a pair of nested `for`
loops over the catalogue `table` and `chair`, and the kitchen line (sink, stove, fridge) is
`against wall` so each piece derives its own footprint. `legend` lists the wall hatch it draws
(`legend all` would add the fixture categories placed). Clean under both lint profiles.

<ArchLive :src="EXAMPLES['corner-cafe']" page="corner-cafe" :rows="30" />

### Classroom Block

_A school block of classrooms along one corridor._

A single-storey school block — **10 rooms, 315 m², 10 doors, 7 windows** at `scale 1:100` on
`paper A2 landscape`, 22.75 × 14.25 m to the outer faces. Three 60 m² classrooms open off a
2000 mm corridor; the lobby, a staff prep room, a store, pupil WCs, an accessible WC and a
plant room line the service side. The three teaching rooms are the same room, so their
furniture is written once as a loop over the classroom width (`let X = i * CW`): a teacher's
desk, twelve tables in three columns and a bookshelf run, with each door at the east end of
the corridor wall so the leaf swings away from the tables. A second exit closes the east
end of the 22.5 m corridor, so no classroom is a dead end. The zones split the floor into
180 m² of `teaching` and 135 m² of `service`, `schedule openings` tags every door and window,
and the plan is written to pass `archlang lint --profile accessibility-advisory` as well as
the default ruleset.

<ArchLive :src="EXAMPLES['classroom-block']" page="classroom-block" :rows="30" />

## Geometry & experiments

### Gallery L (rooms that are not rectangles)

_Two rooms drawn as polygons, because neither is a rectangle._

Two [polygonal rooms](/reference#polygonal-rooms-v1-23) — **2 rooms, 153 m²** on
`paper A3 landscape`, which auto-fits to 1:100: an **L**-shaped gallery wrapping a
**trapezoid** lobby, so the building has an angled south-west facade.
`room polygon (x,y) …` replaces `at` + `size` with the room's
own ring, and everything downstream follows the ring rather than a bounding box — the
gallery reports its exact **132 m²** (its box would claim 168), the two rooms read as
adjacent across the boundary they actually share, and the label sits at the polygon's
centroid (the lobby pins its own with `label "…" at (x,y)`). The entrance door is hosted on
the *angled* wall the ordinary way, and `dims auto all` measures the chain off the rooms'
vertex coordinates.

<ArchLive :src="EXAMPLES['gallery-l']" page="gallery-l" :rows="13" />

### Hexagon Pavilion

_Six angled galleries around a round rotunda: nothing here is rectangular._

Six trapezoidal galleries ringing a circular rotunda — **7 rooms, 122.79 m²** on a
15 × 12 m hexagonal footprint. Every other example is built from rectangles, because that is
what a floor plan usually is; this one is not rectangular anywhere, and it exists to show
that [polygon rooms](/reference#polygonal-rooms-v1-23),
[circular rooms](/reference#circular-rooms-v1-24) and
[`arc` wall edges](/reference#curved-walls-—-arc-edges-v1-24) compose.

**The hexagon is not regular, and that is the point.** A regular hexagon of circumradius R
carries four of its vertices at an irrational offset no grid can express, so its sloped
facades never measure a round anything — set one out at R = 7500 on a 50 mm grid and each
nominal 7500 edge comes back 7504. A drawing that calls that 7500 is lying, and one that
calls it 7504 looks like a mistake. So this shell is built on a 3-4-5 triangle instead:
every sloped facade steps 4500 across and 6000 down, which is exactly 7500, and every vertex
lands on the grid. The drum in the middle is one wall of two semicircular arcs on a
centreline of radius 3000 — the inner hexagon's inradius, so it is tangent to all six
galleries' inner edges, which is what lets the rotunda be `room circle … radius 3000`
(exactly 28.27 m² = πR²) and counts each gallery as adjacent to it. The six cased openings
are positioned `on drum at <pct>`, which walks the wall by **arc length**, so 8.333 % is 30°
— square onto the middle of a gallery. Its palette comes from a single colour with
`theme from "#2f6f4e"`.

<ArchLive :src="EXAMPLES['hexagon-pavilion']" page="hexagon-pavilion" :rows="30" />

### Terrace Row

_Four terrace houses from one component, placed and mirrored._

Four terrace dwellings generated from **one component, placed and mirrored** — **16 rooms,
199.8 m², 16 doors, 18 windows** across 22.2 × 9.6 m. A terrace is the same plan four times,
so it is written once: `component unit(w, d, gable)` in its own coordinates from (0,0), then
four [`place`](/reference#placing-instances-—-place-v1-22) statements, alternating `mirror x`.

`mirror x` reflects about the *instance's* own origin, so a mirrored unit is placed at its
far x edge. Alternating it is what makes a terrace a terrace: u1 and u2 meet local-x=w to
local-x=w, so their bathrooms and kitchen runs back onto one shared party wall, and u2 and u3
meet local-x=0 to local-x=0. The consequence is that the row's two free gables are both the
local x=0 wall — which is why `gable` is 1 for the end units and 0 for the middle two, and why
the `if` inside the component puts a side window on that wall and nowhere else. The offsets
are arithmetic rather than typing (`widths` is an array and the placements are a running sum
of it), the 600 mm stagger is one coordinate, and three of the four room names are pinned with
`label "…" at (x,y)` written in the **component's** coordinates — a pinned label is a point
like any other, so `place` carries it through the frame and the mirrored units get the
mirrored position for free. `theme blueprint` is a named theme base: a whole cyanotype palette
from one word.

<ArchLive :src="EXAMPLES['terrace-row']" page="terrace-row" :rows="30" />

## Scripting & composition

### Relational (right-of / below)

_Rooms placed beside and below one another instead of at coordinates._

**5 rooms, 60 m²** at `scale 1:100`, positioned relative to one another with `right-of` /
`below`, `align` and `gap` — resolved to absolute coordinates by deterministic arithmetic in
topological order, not an optimizer (see [relational placement](/relational)). The walls and
openings are derived from the rooms, so they reflow with them.

<ArchLive :src="EXAMPLES['relational']" page="relational" :rows="11" />

### Parametric (let + for)

_A row of units generated by a variable and a loop._

**3 rooms, 60 m², 3 doors, 3 windows** — a row of repeated units generated from `let`
bindings, a value-function, an array, a scoped `set`, a `for` loop and string interpolation.
It is the demonstration that [scripting](/reference#control-flow) expands **at compile time**
into a fixed, deterministic drawing: there is no runtime, no clock and no randomness, so the
row you see is exactly what the loop produced.

<ArchLive :src="EXAMPLES['parametric']" page="parametric" :rows="16" />

### Resizable Flat (three `let`s)

_A one-bedroom flat whose whole size is three numbers at the top._

**4 rooms, 58.5 m², 3 doors, 3 windows**, a one-bedroom flat whose size is three numbers at the
top: the living room's width, the bedroom's width and their depth. The rooms read those
numbers and are placed by relation, `walls from rooms` derives the walls from them, every
opening is hosted by the rooms it joins and every fixture is anchored to its room, so a change
to one number moves the walls, the doors, the furniture and the dimensions with it. In the
playground each of the three is a slider.

<ArchLive :src="EXAMPLES['knob-flat']" page="knob-flat" :rows="16" />

### Accessible metadata

_A small plan that carries a title and description for screen readers._

**2 rooms, 24 m²** — the smallest plan that carries
[`accTitle` and `accDescr`](/reference#accessible-metadata-acctitle-accdescr), which supply
the SVG `<title>`/`<desc>` emitted by `archlang compile --accessible`. They are **metadata
only**: the default output is byte-identical without the flag. Omit them and the description
is derived from [`describe()`](/analysis)'s caption instead.

<ArchLive :src="EXAMPLES['accessible']" page="accessible" :rows="8" />

## Style

### Themed (blueprint + brick)

_The same geometry restyled: a blueprint theme and a brick wall._

**2 rooms, 24 m²** with a custom `theme { … }` block and a brick wall **material** (hatch) —
the same geometry, restyled. Nothing about a theme touches geometry, which is why the
playground's theme selector can restyle any plan on this page. See
[theming](/reference#theming) and [materials](/reference#wall).

<ArchLive :src="EXAMPLES['themed']" page="themed" :rows="14" />

### Materials (the whole hatch palette)

_A workshop whose walls show every wall material's hatch._

A 16 × 8 m maker-space — **4 rooms, 128 m², 5 doors, 6 windows**, `paper A2 landscape` at
`scale 1:50` — whose walls carry the entire wall-material palette, one per side. Poché is not
decoration: on a real drawing the hatch inside a wall **is** the specification, and ArchLang
spells that as one optional clause on `wall`:
`material poche|concrete|brick|insulation|tile|none [scale <n>] [angle <deg>]`.

All six appear here, each on the element a builder would actually detail that way and each on
a wall long enough to read: 300 mm **concrete** on the two long facades (the thickest thing in
the building, because that is what carries the roof), 230 mm **brick** on the east gable with
`scale 1.5 angle 90` so the courses run along the wall instead of across it, a 200 mm
**insulation** leaf drawn as its own wall so the leaf rather than the assembly carries the
hatch, **tile** on the two WC partitions, **none** on the glazed office screen (deliberately
empty rather than defaulted), and the default poché on the two service partitions. The sheet
is what makes it readable, and it is the second thing this file is for: at 1:50 a 100 mm
partition draws 2 mm wide and a 300 mm facade 6 mm; halve that to 1:100 and they become 1 mm
and 3 mm — the walls still look right and the hatch inside them is gone. A material sampler
has to be issued at a scale where the poché survives, so the scale is written down rather
than left to the auto-fit. The `legend` beside it is derived: one swatch per material
actually used, growing a row on its own if you add a seventh (`legend all` would also list the
fixture categories placed).

<ArchLive :src="EXAMPLES['materials']" page="materials" :rows="30" />

<SheetGrid />
