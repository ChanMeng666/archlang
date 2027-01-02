# A shower that drains to a channel

**Where it stands.** Steps 1 and 2 of the [order of work](#order-of-work-after-the-note) are built.
[The language reference](../../../language-reference.md#furniture) describes the clause as it works today. Written with
`back`, it is refused under that form's own code, `E_FURN_BACK`. The 3D preview still shows a tray and says so.

**Status:** reviewed on 2027-01-02 in [#2855](https://github.com/ChanMeng666/archlang/pull/2855); the answers are under [Settled in review](#settled-in-review). A design note only: it changes no source byte. Baseline `main` `d6a88989`. Written after planning a real bathroom; the same need had to be met outside the language, see [What works outside the core](#what-works-outside-the-core).

**Recommended:** one clause on the piece that is already there, `furniture shower … drain channel <edge>`. The plan then shows the channel where it is, instead of a waste in the middle of a tray.

## The problem

A level-access shower has no tray. The floor is tiled and falls to a channel, often close to a wall, and the channel itself lies level. In the bathroom behind this note the shower is 1000 × 1400: 100 mm of tiles fall from the wall to an 800 × 70 channel, and the far side is 1230 mm, of which 1200 mm fall to it and the last 30 mm are level.

ArchLang draws every `shower` as a tray with its waste in the centre. For this bathroom that is wrong in three ways:

1. **The drawing shows another shower.** It has a rim to step over, which is the one thing a level-access shower does not have.
2. **The waste is in the wrong place.** The symbol puts it at (600, 800); it is at (600, 235), 565 mm away. The waste pipe and the opening in the slab are set out from that point.
3. **Nothing can correct it.** No clause moves the waste, and `describe()` does not say where it is, so a downstream tool has to guess.

![Left: the shower as `main` draws it, a tray with its waste in the centre. Right: the same plan with a channel near the wall.](shower-channel/today-and-proposed.svg)

## Today, measured

| Written | Result |
|---|---|
| `furniture shower at (100,100) size 1000x1400` | a tray, four falls to a waste at its centre |
| the same with `drain channel top`, `channel top` or `fall 2` | `E_PARSE`, unknown statement |
| `furniture shower polygon …` | no symbol at all |
| `room … floor_offset -20` (#2852) | lowers a whole room; no fall, nothing drawn |

I found no issue, pull request or card on shower channels, linear drains or floor drains.

## What is being installed

The language needs only the channel's place and size. The drawing shows why those are fixed early: below the 70 mm wide grate sits a trap with a side outlet, 80 mm from the grate to the trap's underside, and the floor's build-up has to take it.

![Workshop drawing of an 800 × 70 channel: top view, long section and cross-section with dimensions](shower-channel/workshop-drawing.svg)

It is a general drawing, not a maker's product. In the real bathroom the build-up is 140 mm: the channel lies 24 mm below the finished floor, the trap ends 36 mm above the slab, and nothing has to be cut.

## The form

```arch static
furniture shower at (100,100) size 1000x1400 drain channel top offset 100
```

```text
furniture shower … [drain channel top|right|bottom|left [offset <mm>] [length <mm>]]
```

1. **The edge** is the one the channel runs along: the piece's own side at `rotate 0`, read before turning or mirroring, as `seating` reads an island's.
2. **`offset`** is from that edge to the near side of the **grate**, not to the flange for the waterproofing (30 mm all round in the drawing above), which lies under the tiles. Default 0, a grate against the wall. With an `offset` above 0 the floor falls to the channel **from both sides**, the strip between edge and grate too; with 0, from the far side only.
3. **`length`** is the grate's, along the edge and centred on it. Default: the edge less 100 mm at each end. A written `size` is measured on the page, so the edge is measured there too: with `size 1000x1400 rotate 90` the edge called `top` is the right-hand side, 1400 long, and the default length is 1200.
4. **The width is fixed at 70** in this first version. A `width` can be added later without changing a plan.
5. **Errors**, one code, at the clause: on a category other than `shower`, on a `polygon`, a value that is not a positive length (an `offset` may be 0), a channel that does not fit inside the piece, or no written `length` on an edge of 200 mm or less, where the default would be zero or below.
6. **Not written:** the tray as today. A plan without the clause stays byte-identical in SVG, `describe()` and `lint()`.
7. `drain` is read only inside a `furniture shower` statement, so the word stays free as a name.

### Three spellings

| | A. clause on `shower` | B. a category `walk_in_shower` | C. a separate `floor_drain` piece |
|---|---|---|---|
| The shower counts as the bathroom's wet fixture | yes, unchanged | needs each table that lists `shower` | yes, unchanged |
| Place of the channel | follows the piece | needs the same clause | typed, can miss the shower |
| The tray symbol | replaced | replaced | still there underneath |
| Also serves a laundry or plant room | no | no | yes |

**A** is the smallest that solves the problem. C is a sensible later card for rooms without a shower.

## The plan

The outline without a rim, the channel with a line along its middle, and two thin strokes that run to its ends, the way the tray's strokes run to its waste. With an `offset` above 0, two short strokes do the same across the strip behind the channel, so the plan does not read as a fall from one side only. No number and no arrow. The fall is a height, and heights draw nothing on the plan, so **the amount of fall is left out of this proposal**.

### Which way the piece faces

`shower` is catalogued as symmetric, which is true of the tray only. **A shower with the clause counts as a piece with a direction**, and its own top side is its back, as a `wc`'s is:

| Written | Without the clause, on this baseline | With the clause |
|---|---|---|
| `in r anchor bottom` | no turn | the turn a `wc` gets there, `rotate` 180, so `drain channel top` lies at the wall |
| `facing <id>` | `E_FACING_SYMMETRIC` | accepted |
| `rotate`, `mirror` | nothing to see | the channel turns with the piece |

The flag sits on the category today, so the code has to ask the piece instead of the catalogue. An island with `seating` is the nearest precedent for a clause that gives a piece a side, but it does not settle the anchor: with `seating`, `in … anchor` is refused (`E_FURN_SEATING`).

## `describe()`

```json
{ "id": "shower_1", "category": "shower",
  "drain": { "kind": "channel", "at": { "x": 600, "y": 235 }, "along": "x", "length": 800, "width": 70 } }
```

`at` is the channel's centre in plan coordinates, after `rotate`, `mirror` and `place`. Present only when the clause is written.

### Enough for an IFC4 exporter downstream

IFC stays outside the core (RM-D300), and this note asks for none there. But the facts should be complete enough that a downstream exporter does not have to guess. Each one has a place in IFC4:

| Fact | IFC4 |
|---|---|
| `category: shower` | `IfcSanitaryTerminal`, `SHOWER` |
| `drain.kind: channel` | `IfcWasteTerminal`, `FLOORWASTE`, a product of its own |
| the shower's `id` | the exporter derives the channel's key from it, for a stable `GlobalId` |
| `drain.at`, `drain.along` | `ObjectPlacement` |
| `drain.length`, `drain.width` | `NominalBodyLength`, `NominalBodyWidth` in `Pset_WasteTerminalTypeFloorWaste` |
| *not in the plan:* depth, outlet size and height | `NominalBodyDepth`, `OutletConnectionSize`, an `IfcDistributionPort`; they come from a plumbing tool |

I tried the last step with the plumbing plugin's record of this channel and a pipe: `archlang-ifc` wrote both as IFC4, and IfcOpenShell's validator, with its rules switched on, reported nothing.

## Eight cases, by hand

The shower is at (100,100), 1000 × 1400, unless a case says otherwise.

| Case | Written | Channel |
|---|---|---|
| 1. this bathroom | `top offset 100` | x 200 to 1000, y 200 to 270, centre (600, 235) |
| 2. against the wall | `top` | x 200 to 1000, y 100 to 170, centre (600, 135) |
| 3. along the long side | `left offset 50` | x 150 to 220, y 200 to 1400, centre (185, 800) |
| 4. case 1 with `rotate 180` | `top offset 100` | at the other end: y 1330 to 1400, centre (600, 1365) |
| 5. too long | `top length 1100` | error: 1100 does not fit a 1000 mm edge |
| 6. a quarter turn, same `size 1000x1400` | `rotate 90`, `top offset 100` | on the right, 1200 long: x 930 to 1000, y 200 to 1400, centre (965, 800) |
| 7. mirrored: the shower in a component, `place … at (2600,0) mirror x` | `left offset 50` | the shower is at x 1500 to 2500, the channel on its right: x 2380 to 2450, y 200 to 1400, centre (2415, 800) |
| 8. a small edge, `size 200x900` | `top` | error: no default length on a 200 mm edge; `top length 150` is accepted |

For cases 6 and 7 I checked on this baseline where `seating top` and `seating left` put an island's edge under the same turn and mirror; the channel follows the same edges.

## Cost, and what could be left out

The clause adds bytes to the compiler, which has little room. I have not written it, so I give no figure. `width` is already left out. In `spec.llm.md` (29,727 bytes on this baseline) the clause on the `furniture` line is:

```text
[drain channel top|right|bottom|left [offset <mm>] [length <mm>]]
```

## What works outside the core

An open pull request to the plumbing plugin, [archlang-mep#3](https://github.com/bytesCaleb/archlang-mep/pull/3), adds a `mepchannel` element, checks the heights against the floor's build-up, draws the workshop drawing above and hands the channel on as a record with IFC4 names. So falls, traps and heights can stay downstream.

What a plugin cannot do is change the built-in symbol. It has to paint over the tray, and whoever opens the plan without the plugin gets an error for an unknown statement.

## Settled in review

1. **The clause belongs in the core.** It corrects a built-in symbol that a plugin can only paint over. Pipes, falls, traps and heights stay with plugins.
2. **The wording is `drain channel <edge>`.**
3. **The 3D preview leaves out the tray, as a later step**, without a sloping floor. Until then the docs say that it still shows one.
4. **A shower with the clause has a direction**; see [Which way the piece faces](#which-way-the-piece-faces).
5. **The first version is edge, `offset` and `length`**, with the width fixed at 70.

## Order of work, after the note

1. The clause, its error, the symbol and the direction, `describe()`, `fmt`, Plan JSON and the docs, with the byte-identity test. The docs say that the 3D preview still shows a tray.
2. In the same step, the places that read a piece or its symbol:
   - `transform` leaves a piece's `size` as written, so `offset` and `length` stay too.
   - `repair` moves the shower with its clause, and a move must not leave the channel on another side.
   - `legend all` shows the channel symbol for such a shower, and the tray for one without the clause.
3. The 3D preview without a tray.
