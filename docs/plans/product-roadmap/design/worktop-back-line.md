# L-shaped and U-shaped furniture, drawn from its back line

**Proposal for [#2836](https://github.com/ChanMeng666/archlang/issues/2836), from
[LB-Mike's sketch](https://github.com/ChanMeng666/archlang/issues/2836#issuecomment-8302978589).**
The idea and the four examples are LB-Mike's.

**Where it stands.** Steps 2, 3 and 4 of [section 7](#7-building-it-in-steps) are built: `worktop`, `counter` and words
the catalogue doesn't know, with their fronts and `clear front`, and a sink or a hob set into the worktop. [docs/furniture.md](../../../furniture.md#drawn-from-the-back-line)
describes the form as it works today. In 3D a `worktop` or a `counter` is built along its line, and any other word is a
block of its outline. Sofas are still to come.

You write where the back of the worktop runs and how deep it is. ArchLang works out the front.

```arch static
furniture worktop back (100,2700) (100,100) (3700,100) depth 600 clear front 1000
```

![Six pieces drawn from their back line: an L worktop, a corner sofa, two U-shaped kitchens, a U whose arms stand too close, and a run of five segments](worktop-back-line.svg)

**Settled in the issue**

- The form is `back (x,y) (x,y) … depth <mm> [side left|right]`, with one to five segments.
- `side` means what it means after `against wall`, and `left` is the default.
- Right angles come first. Any other angle is refused, with a message that says so.
- Every edge opposite the back line is a front. The two open ends have no clear zone.
- In an inner corner the floor counts once, and the next segment is not in the way.
- A segment too short for its fronts to meet is refused, and the message says how long it needs to be.

**What this note adds, and would like checked**

1. A sink or a hob stays a piece of its own, standing on the worktop ([section 2](#2-what-is-drawn)).
2. `clear left` and `clear right` are refused for now, but which end each one names is fixed here
   ([section 3](#3-what-clear-left-and-clear-right-mean)).
3. A check that asks for "the front" asks every front, and a warning names the worst one
   ([section 4](#4-how-other-things-find-the-front)).
4. `worktop`, `counter`, `sofa`, `couch` and words the catalogue doesn't know come first
   ([section 6](#6-kinds-and-other-clauses)).

## 1. The four examples, worked out

Examples 1 to 3 already have right angles and are unchanged. In example 4 the leaning arm is 2,400 mm
long, to the nearest millimetre. Here it stands square to the back with that length.

Coordinates are in millimetres, x to the right and y down the page. A script worked out each outline
from the corners. A second method, counting 50 mm squares, gave the same areas and free depths.
Today's `polygon` takes all four outlines without a warning in a 6000 × 5000 room.

### Example 1: an L worktop

```arch static
furniture worktop back (100,2700) (100,100) (3700,100) depth 600 clear front 1000
```

Outline: `(100,2700) (100,100) (3700,100) (3700,700) (700,700) (700,2700)`, 3.36 m².

| Front | From | To | Faces | Length | Clear strip | Free |
|---|---|---|---|---|---|---|
| 1 | (700,2700) | (700,700) | right | 2000 | x 700 to 1700, y 700 to 2700 | 1000 |
| 2 | (700,700) | (3700,700) | down | 3000 | x 700 to 3700, y 700 to 1700 | 1000 |

The strips share a 1000 × 1000 square in the corner. Together they cover 4.00 m², not 5.00.

### Example 2: a corner sofa

```arch static
furniture sofa back (100,1700) (100,100) (2700,100) depth 900 clear front 400
```

Outline: `(100,1700) (100,100) (2700,100) (2700,1000) (1000,1000) (1000,1700)`, 2.97 m².

| Front | From | To | Faces | Length | Clear strip | Free |
|---|---|---|---|---|---|---|
| 1 | (1000,1700) | (1000,1000) | right | 700 | x 1000 to 1400, y 1000 to 1700 | 400 |
| 2 | (1000,1000) | (2700,1000) | down | 1700 | x 1000 to 2700, y 1000 to 1400 | 400 |

The strips share 400 × 400 and cover 0.80 m².

### Example 3: a U-shaped kitchen

```arch static
furniture worktop back (100,2500) (100,100) (3700,100) (3700,2500) depth 600 clear front 1000
```

Outline: `(100,2500) (100,100) (3700,100) (3700,2500) (3100,2500) (3100,700) (700,700) (700,2500)`, 4.32 m².

| Front | From | To | Faces | Length | Clear strip | Free |
|---|---|---|---|---|---|---|
| 1 | (700,2500) | (700,700) | right | 1800 | x 700 to 1700, y 700 to 2500 | 1000 |
| 2 | (700,700) | (3100,700) | down | 2400 | x 700 to 3100, y 700 to 1700 | 1000 |
| 3 | (3100,700) | (3100,2500) | left | 1800 | x 2100 to 3100, y 700 to 2500 | 1000 |

There are 2,400 mm between the arms, so neither arm reaches the other's strip. The strips cover 4.00 m².

### Example 4: the narrower U, with its arm squared

```arch static
furniture worktop back (100,2500) (100,100) (3100,100) (3100,2500) depth 600 clear front 1000
```

Outline: `(100,2500) (100,100) (3100,100) (3100,2500) (2500,2500) (2500,700) (700,700) (700,2500)`, 3.96 m².

| Front | From | To | Faces | Length | Clear strip | Free |
|---|---|---|---|---|---|---|
| 1 | (700,2500) | (700,700) | right | 1800 | x 700 to 1700, y 700 to 2500 | 1000 |
| 2 | (700,700) | (2500,700) | down | 1800 | x 700 to 2500, y 700 to 1700 | 1000 |
| 3 | (2500,700) | (2500,2500) | left | 1800 | x 1500 to 2500, y 700 to 2500 | 1000 |

There are 1,800 mm between the arms. Strips 1 and 3 overlap by 200 mm, which is fine: they are floor,
not obstacles. Together the three cover everything inside the U, 3.24 m².

As you first wrote it, with (3921,2355) as the last point, this plan would be refused:

> The third segment of this back line leans by 20 degrees. For now each segment runs straight across
> or straight down the page. Write its last point as (3100,2355), or draw the piece with `polygon`.

### When the arms stand too close

```arch static
furniture worktop back (100,2500) (100,100) (2200,100) (2200,2500) depth 600 clear front 1000
```

That leaves 900 mm between the arms. Fronts 1 and 3 each have 900 free, and front 2 has its full 1000.
One `W_FURN_CLEAR_FRONT` reports the piece:

> The worktop needs 1000 mm clear in front, but its own opposite arm leaves 900 mm (100 mm short).

Moving the last two points 100 mm to the right clears it. Three separate boxes of these sizes already
give 900 and "100 mm short" today. They warn twice, once for each arm.

### When a segment is too short

Each inner bend makes the front one `depth` shorter than its segment, on both sides of the bend. An
outer bend makes it one `depth` longer. So only inner bends ask for length:

| Segment | Must be longer than | At depth 600 |
|---|---|---|
| An end segment, its one bend inner | `depth` | 600 |
| A middle segment between two inner bends | 2 × `depth` | 1200 |
| A middle segment between an inner and an outer bend | 0 | any length |

A U whose back is exactly 1,200 mm long has no front left there, so it is refused. At 1,250 mm the front
is 50 mm long and the piece is accepted. The message reads:

> The second segment is 1200 mm long. With a depth of 600 mm and a bend inward at both ends, it has to
> be longer than 1200 mm.

These lines are refused too, each with its own message:

- segments that lie over each other, or that touch again away from their shared corner, as in a spiral
  or a closed ring;
- a line that turns straight back on itself;
- more than five segments.

An extra point in the middle of a straight run is not a corner. It is dropped, as `polygon` drops it,
and doesn't count as a segment.

## 2. What is drawn

**Recommendation.** Draw each kind from the same parts as its rectangle, laid along the back line.

| Kind | Along each segment | At a bend | At the two open ends |
|---|---|---|---|
| `worktop`, `counter` | The splashback line behind, the worktop's edge line in front, and a cabinet joint every 600 mm, counted from the inner corner | The lines turn with the corner. No cabinet joint inside the corner square | The plain edge |
| `sofa`, `couch` | A row of seats along the front with back cushions behind, one seat for each 0.62 × `depth`, one to four | Inner: a square corner seat with cushions on both backs, as `sofa_l` draws. Outer: a square seat with no cushion | An arm across the end, 0.18 × `depth` wide |
| A word the catalogue doesn't know | The outline and its label, as now | The outline | The outline |

- **Example 2** gets three seats along the top, one on the left arm and one in the corner.
- **One segment** is an ordinary rectangle. `back (100,100) (2500,100) depth 600` gives the same piece as
  `at (100,100) size 2400x600`: same symbol, same turn, same checks. A test should hold the two together.
- **A very short front** draws no seat where there is no room for one beside the arm.

### A sink or a hob in the worktop

**Recommendation.** Keep them as pieces of their own, as in panel 3 of the picture.

```arch static
furniture worktop back (100,2500) (100,100) (3700,100) (3700,2500) depth 600 clear front 1000
furniture kitchen_sink at (1500,100) size 800x600
furniture hob at (3100,1200) size 600x600 rotate 90
```

Today those two lines give two `W_FURNITURE_OVERLAP` warnings, on a `polygon` worktop and on a plain
rectangle alike. People avoid it by cutting the worktop into pieces around the sink, which an L drawn
in one line can't do. So for a `counter` or `worktop` drawn with `back`:

- A `kitchen_sink` or a `stove`, by any of their names, is **set into** the worktop when its whole
  footprint lies on one segment and it faces the way that segment's front faces. That pair doesn't overlap.
- Anything else still warns: a hob turned the wrong way, one that hangs over the edge, or a fridge.
- The worktop is drawn first, whichever line comes first, so it never hides the sink.
- The sink and hob keep their own checks. The run beside the hob already counts as landing space.
- A dishwasher or an oven under the worktop can follow later, by the same rule.

**Alternative.** A `sink at <mm>` clause inside the worktop. It is shorter, but it would repeat what
`kitchen_sink` already has: its size, its front, its checks and its id.

## 3. What `clear left` and `clear right` mean

You proposed no zone at the open ends for now, and that is settled. The words still need a meaning, so
that allowing them later can't surprise anyone.

**Recommendation.** Stand each end segment the way a symbol is drawn, with its back at the top of the
page. Its own left is then `left`, as it is [for a rectangle](../../../furniture.md).

| Line | `left` is the open end at | `right` is the open end at |
|---|---|---|
| `side left` (the default) | the first point | the last point |
| `side right` | the last point | the first point |

In example 1, `left` is the end at the bottom of the page and `right` is the end on the right. Writing
the points backwards with `side right` gives the same piece with the same left and right.

Until someone needs them, `clear left`, `clear right`, `clear sides` and `clear corners` on a back line
are `E_FURN_CLEAR`. The message names the end and says it has no zone yet. That holds for one segment
too, so that adding a bend to a straight worktop never changes which clauses it may have.

`clear corners` would one day be the gap on the outside of a bend (panel 6). `clear back`, when it
arrives, would need one strip for each segment. Neither is part of this proposal.

**Alternative.** Allow `clear left` and `clear right` at once. They would be useful at the end of a
peninsula, and the measure is ready. They can be added without changing any plan.

## 4. How other things find the front

**Recommendation.** One shared list, in the order of the back line, holds each front's two ends and the
direction it faces. A rectangle has one entry and a back line has one to five. Code that now asks a
piece for its front asks for this list instead. Nothing picks a "main" front.

| Who asks | What it reads |
|---|---|
| `clear front` | Every front. Each strip is measured alone, and the least free depth is the piece's. One warning, which names the nearest obstacle and, in its hint, the front |
| The catalogue's own depth (`W_FURN_CLEARANCE`, 550 mm for a worktop) | Every front. Opposite arms stay quiet here, as two facing worktops do today. Only a written `clear front` measures them |
| A door, its swing and the way through it | The outline, as for `polygon`. A door may open into the empty corner of an L. Its swing counts as an obstacle in a strip, on any front |
| A window | The outline. It can stand behind any segment, and a back against it is no obstacle |
| Another piece with `facing <id>` | The outline, as for `polygon`. A chair in the empty corner of an L turns to the nearer arm |
| A sofa with its front on a wall (`W_SEAT_FACING_WALL`) | Every front. One blocked front is enough to warn, as for `sofa_l` today |
| "Not against a wall" and "back to the room" | Each segment of the back line. One segment on a wall is enough, so a peninsula arm is fine |
| Another piece in the way | The outline. The empty corner is free floor |

**Inner corners.** A chair in the shared square stands in two strips. It is measured in both, and the
shorter depth is reported once. With right angles the next segment never reaches into a strip, because
each front stops where the next one starts. Any segment further along the line can, and is measured.

**Outer corners.** The gap outside a bend has no zone. A piece that stands only there is not reported.

**Alternative.** Name one front as the main one, for instance the longest. Example 4 has three of equal
length, and a small edit could change which one is checked.

## 5. What each output reads

| Output | Recommendation |
|---|---|
| `describe()` | One `furniture` row, as now, with the worked-out outline under the existing `polygon`. New beside it: `back` (points, depth, side) and `fronts`. `clear.front` keeps its shape, with the least depth |
| Plan JSON | `back`, `depth` and `side` are what was written, and what is read back. `x`, `y`, `width`, `height` and `polygon` are exported too, for programs that only draw. If an edited `polygon` no longer agrees with `back`, `back` wins and a warning says so |
| A placed component | The points move with it. A reflection also swaps `side`, so the piece needs no `mirror` |
| SVG and PDF | The drawing in section 2 |
| DXF | Plain lines on the furniture layer, as for `polygon`. One segment is a block, as a rectangle is |
| 3D | Each piece follows its outline: a worktop on its cabinets, a sofa with seat, back and arms. Built for `worktop` and `counter`: cabinets, doors, a plinth and a worktop along each segment. A word the catalogue doesn't know is a grey block of its outline, as a `polygon` is, and the model's list of assumptions says so. The sofa is still to come |
| `plainFurniture` ([#2849](https://github.com/ChanMeng666/archlang/pull/2849)) | The outline alone. It starts with the points of the back line, in the order written, so a program can find the back in the drawing. That extends the promise #2849 makes for a rectangle |
| Legend | One row for the kind, with its usual symbol. Nothing new |
| `fix` | No automatic edit of the points. The hints give a distance and a direction |
| `repair` | Leaves the piece where it is, as it does a `polygon`, and says to rewrite the points of `back`. It may move other pieces out of a strip |
| `transform --scale` | Scales the points. `depth` stays as written, as `size` does. A segment that becomes too short is reported |

For the U with its arms too close, `describe()` would hold:

```json
{
  "id": "worktop_1",
  "category": "worktop",
  "polygon": [
    { "x": 100, "y": 2500 }, { "x": 100, "y": 100 }, { "x": 2200, "y": 100 }, { "x": 2200, "y": 2500 },
    { "x": 1600, "y": 2500 }, { "x": 1600, "y": 700 }, { "x": 700, "y": 700 }, { "x": 700, "y": 2500 }
  ],
  "back": {
    "points": [{ "x": 100, "y": 2500 }, { "x": 100, "y": 100 }, { "x": 2200, "y": 100 }, { "x": 2200, "y": 2500 }],
    "depth": 600,
    "side": "left"
  },
  "fronts": [
    { "from": { "x": 700, "y": 2500 }, "to": { "x": 700, "y": 700 }, "facing": { "x": 1, "y": 0 }, "measured": 900 },
    { "from": { "x": 700, "y": 700 }, "to": { "x": 1600, "y": 700 }, "facing": { "x": 0, "y": 1 }, "measured": 1000 },
    { "from": { "x": 1600, "y": 700 }, "to": { "x": 1600, "y": 2500 }, "facing": { "x": -1, "y": 0 }, "measured": 900 }
  ],
  "clear": { "front": { "declared": 1000, "measured": 900 } }
}
```

`measured` is there only when `clear front` is written. Nothing changes in the row of any other piece.

## 6. Kinds and other clauses

**Recommendation.** Start with `worktop`, `counter`, `sofa`, `couch` and words the catalogue doesn't know.

- Each has a drawing in section 2, and together they cover your examples.
- **Next, as LB-Mike asked:** `upper_cabinet` first, then `bookshelf`. Each needs its own look at a bend first.
  `desk`, `bench` and `wardrobe` can follow.
- A `bed`, a `wc` or a `dining_table` has one shape and never gets this form.
- A refused kind gets a message that lists the kinds that work. For `sofa_l` it says to write `sofa`. Until step 5
  brings sofas, `sofa` and `couch` are refused too, and the message points at `sofa_l at … size …`, which works
  today. Telling someone to write a `sofa` that is refused would send them round in a circle.
- `sofa_l` with a `size` stays as it is.

**Alternative.** Accept every kind and draw a plain outline. A plan written that way would change its
drawing when the real symbol arrives.

| Written with `back` | What happens |
|---|---|
| `id`, `label`, `in <room>` | Accepted, as on `polygon` |
| `clear front <mm> [allow <kind>]` | Accepted, and applies to every front |
| `side` | Part of the form. It follows `depth` |
| `at`, `polygon`, `against`, `in <room> centered`, `in <room> anchor …` | Refused. They place the piece a second time |
| `size` | Refused. The points and `depth` say it |
| `rotate`, `facing`, `mirror` | Refused. The points and `side` say it. A component that holds the piece can still be turned and mirrored |
| `seating` | Refused. It is for an `island` |
| `clear left`, `right`, `sides`, `corners` | Refused for now (section 3) |

Each refusal points at the clause, says why in one sentence and leaves the rest of the plan readable. The
geometry refusals share one new code, `E_FURN_BACK`. Points and `depth` follow `grid`, as `polygon` and
`size` do, and the angles are judged after that.

`back` is a new word only in this position, where a plan is refused today. A variable named `back`
keeps working, and no plan that compiles now changes.

## 7. Building it in steps

**Room comes first.** The page that shows a plan inside another site loads the parser and the drawing code.
On `main` at `dc4a7fdf`, `npm run size:embed` leaves it **220 bytes** of 318,000 (gzip). The main page
has 554 of 339,000. Two things make this fit:

- **Free some space.** [`src/elements/furniture.ts`](../../../../src/elements/furniture.ts) carries
  `besideRoom` and `wallIn`, which only work out the `offset` suggested by one refusal. Loading them with
  the editor's other suggestions saved about 920 bytes in a trial build.
- **Load the new code only for a plan that uses it.** An island's `seating` clause already works this
  way. In the same trial, the hooks left in the parser and the drawing cost about 150 bytes. The small
  forwarding functions come on top of that, which is why space has to be freed first.

The limits themselves stay as they are. #2849 draws on the same space, so measure again after it merges.

| Step | Files | Tests | Size |
|---|---|---|---|
| **1. Make room.** No change anyone can see | `src/elements/furniture.ts`, a new file for the suggestion, `src/edit-advice-path.ts`, `playground/scripts/core-files.mjs` | The refusal and its hint, word for word, in the library, the command line and the editor | About −920 |
| **2. The form and its outline**, for worktops and unknown words | New `src/elements/back-line.ts` (read, resolve, outline, fronts, draw), loaded beside `src/elements/seating.ts`; hooks in `furniture.ts`; `src/ast.ts`, `src/ir/types.ts`, `src/format.ts`, `src/describe/`, `src/plan-json/`, `src/repair.ts`, `src/cli/transform.ts`, `src/error-catalog/`, `playground/src/opening-reader.ts` and `opening-preflight.ts`, the generated grammars, `docs/furniture.md` | The outlines above; all eight turns and reflections; points reversed with `side right`; each refusal and its suggested edit; one segment against its rectangle; `fmt` and Plan JSON there and back | About +150 and the forwarders. The rest loads on demand |
| **3. Fronts and `clear front`** | `src/furniture-relation.ts`, `src/lint/rules/furniture-relations.ts`, `src/lint/rules/furniture.ts`, `src/lint/fixture-paste.ts`, `src/describe/furniture.ts`, an amendment to [ADR 0029](../../../adr/0029-furniture-relations.md) | The tables above; 900 and 1000 between the arms; a chair in the shared corner, in the outer gap and touching a strip; a door swing; a column | None: no compile loads these |
| **4. A sink and a hob set into the worktop** | `src/lint/rules/furniture.ts`, `src/repair.ts`, `src/scene-build.ts` (drawing order) | Each segment; the corner square; turned wrong; over the edge; both orders of the two lines | A few bytes, for the order |
| **5. Sofas** | `src/elements/back-line.ts`, `src/lint/rules/furniture-relations.ts` | Seats on short and long fronts; inner and outer bends; `W_SEAT_FACING_WALL` on each front | Loads on demand |
| **6. 3D** | `packages/archlang-3d` | Closed solids; the empty corner stays empty; placed and mirrored | None on these pages |

- **Release steps 2 and 3 together.** Until step 3 is in, `clear front` on a back line is refused
  rather than accepted and not measured.
- **Other angles are a later feature**, as LB-Mike asked. Until then a segment that leans is refused, and the message
  says that segments run straight across or straight down the page for now, and where the point would go.
- **Later, each on its own:** more kinds, `clear back`, `clear left` and `clear right`.

**Limits on work.** At most five segments give at most five fronts, five strips and a fixed number of lines
to draw. Points are counted against the step budget before they are read, so a very long list is
refused early. Each strip is charged for what it compares, as the two strips of `clear sides` are, plus
at most five segments of the piece itself.

**What must not move.** For every plan without `back`, the drawing, `describe()`, `lint()`, Plan JSON and
`fmt` stay the same byte for byte.

## Questions for LB-Mike

1. Do the four outlines and their strips match what you had in mind?
2. Does your editor need `clear left` or `clear right` at an open end soon?
3. Would a sink and a hob as separate pieces on the worktop suit you?
4. Which kind would you want next: `desk`, `wardrobe`, `bookshelf` or `upper_cabinet`?
