# Where a window or a door stands in the thickness of its wall (RM9.1109)

For [issue #2859](https://github.com/ChanMeng666/archlang/issues/2859). A design note only: it changes no source byte.

**"Today"** is the published `@chanmeng666/archlang@1.92.0`, run on the plans below. **"Prototype"** is a throwaway patch in no branch, on the head of #2856 (`e158b3ea`): the clauses, the two errors, the plan drawing of windows and doors, and the swing. It has no `describe`, Plan JSON, `fmt` or 3D part. What no run showed is written as a rule, not as a result.

## The form

```text
window|door <placement> width <mm> … [reveal outside|inside|<room> <mm>] [frame <mm>]
```

```arch static
window id=w1 on w_n at 2500 width 1200 reveal outside 100 frame 70
window id=w3 on w_e at 2360 width 1000 reveal inside 480 frame 80
door id=front on w_s at 7000 width 1000 swing inward reveal outside 100 frame 70
window id=inner on p at 1000 width 800 reveal kammer 150
```

- **`reveal <face> <mm>`** is the distance from that face of the wall to the **nearest side of the frame**. The reporter confirmed that this is what he measures. So *outside distance + frame + inside distance = wall thickness*, and either distance gives the same place.
- **`frame <mm>`** is the frame's depth across the wall, and draws the frame. Left out, the depth is taken as **60** (the 3D preview's `FRAME_DEPTH_MM` today), no frame is drawn, and `describe` says it was assumed. Alone, `frame 70` draws a frame in the middle of the wall.
- **One `reveal` per opening.** A second is `E_DUP_CLAUSE`, as for every clause. Three written lengths could disagree.
- **Lengths** are expressions, with the suffixes of any length: `10cm`, `4in`, `t / 2 - 35`. They are not moved to `grid`. 0 is legal: flush with the face.

"Reveal" is the building word for the side of an opening between the frame and the wall face, and the 3D package uses it already.

| Considered | Why not |
|---|---|
| **B.** `inset 100 from outside` | `from` already measures **along** the wall (`600 from start to jamb`, `from a.top`). `inset` is furniture's word, for a distance into a room |
| **C.** `outside 100` / `inside 480` as clauses | Short, but names no thing, stands beside `swing inward\|outward`, and has no place for a room |

**Not confused with today's words.** `reveal` is followed by a face and then a length. Nothing in it is `from`, `in`, `out`, `inward` or `start`. `swing` says where the leaf goes, `reveal` where the frame stands, and neither sets the other.

**Lines.** Both are clauses only on the line of the word before them, with their values on that line, and never before `=` or `(` (`isClause`, as for `lift`). Today `let reveal = 100`, a component `reveal(x)` on the next line and a component `frame(x)` called on the window's own line all compile; the prototype draws all three the same. So `frame (70)` is a call: write `frame 70`. A plugin's element of either name keeps its statement. `reveal 100` with no face is `E_PARSE`, naming the three choices.

## Which face is outside

**The side without floor, by the test that places the sill today**: `openingSides` over every room and `void` of the storey, one wall thickness from the centreline, and on walls of 400 mm or more also 1 mm past the face. One reading serves both, so `reveal outside` and the sill can never name different faces.

| The wall | `outside` / `inside` | Write |
|---|---|---|
| floor on one side | the two faces | either |
| a room on each side | **`E_REVEAL_SIDE`** | `reveal <room> <mm>`, from the face on that room's side |
| a `void` on one side, nothing on the other | the void is inside, as for the sill | either |
| a free-standing wall | **`E_REVEAL_SIDE`** | `frame` alone, in the middle |
| one room on both sides (a wing wall) | **`E_REVEAL_SIDE`**, also for that room's name | `frame` alone, in the middle |

- The hint quotes the rooms that border the opening, each as a clause that compiles. It converts nothing, because it cannot know which face was measured.
- A `<room>` that does not exist is `E_UNKNOWN_REF`. One that borders neither face is `E_REVEAL_SIDE`, not a warning with a fallback as `swing into` has: a measured distance must not land on another face. The words `outside` and `inside` win over a room of that id.
- After either error the opening is drawn in the middle, as today.
- **When it is read:** once for the storey, after every component is placed and every opening is on its wall's line (beside `settleOnLine`, `src/ir.ts`), never inside a component alone. A flat placed against another can so turn `outside` into `E_REVEAL_SIDE`. That is right: the sill goes there too.

| Case | Rule | Checked in the prototype |
|---|---|---|
| Sloping wall | measured square to the wall | yes: glass moves from 90 each side of the centreline to 207.5 and 242.5 outside it, 720 wall |
| Curved wall | measured along the radius; the glass is an arc | yes: 720 wall, R 3360, glass on 3567.5 and 3602.5 |
| Mirrored, turned | the face is found after placement, so nothing flips; a `<room>` takes the instance's prefix | yes: `mirror x`, `rotate 90` |
| By relation, `to jamb`, `between` | these place the opening along the wall and say nothing across it | by rule; the clauses come after `width` |
| Corner window | the two must share `reveal` and `frame`, as they share `sill` and `head`, and their walls one thickness, or the glass lines do not meet: else `E_WINDOW_CORNER` | 720 walls: both panes meet at (5242.5, −242.5) |
| Wall marked `demolish`, opening re-hosted on a new wall | read again against the new wall's thickness | by rule |

## When it does not fit

**`E_REVEAL_DEPTH`**, on the clause: the distance is below 0, the frame is 0 or less, or distance + frame is more than the wall's thickness at that opening. Exactly equal is legal. The message gives the three numbers and the hint the largest distance that fits:

```text
Window "w1" does not fit its wall: a distance of 100 mm and a frame of 700 mm, in a wall 720 mm thick
  = help: Write a distance from 0 to 20.
```

A frame deeper than the wall gets "write a `frame` of at most <t>" instead. A `barn` door hangs on the face and a `garage` panel behind it, so both clauses there are `E_DOOR_KIND_CLAUSE` with the fix that deletes them. A cased `opening` has no frame and keeps today's `E_PARSE`. An unhosted opening has its own error, and these say nothing.

## What is drawn

The reporter's two thicknesses, one plan: rooms 5000 × 4000 and 4000 × 4000, north and south walls 720, east wall 660, partition 400. North is up; the north wall runs from y −720 (outside) to 0.

| | Today | Prototype |
|---|---|---|
| `w1`, 720 wall: glass at y | −450 and −270 | `reveal outside 100 frame 70`: −602.5 and −567.5; frame −620 to −550 |
| `w3`, 660 wall: glass at x (outside is 9660) | 9412.5 and 9247.5 | `reveal inside 480 frame 80`: 9540 and 9500; frame 9560 to 9480, so 100 is left outside |
| `inner`, 400 partition: glass at x | 4950 and 5050 | `reveal kammer 150`: 5005 and 5035 |
| `w2 casement`: chevron's spread | 270 each way | 101.25 each way |
| exterior sill of `w1` | y −720 to −864 | the same |
| `front`, width 1000, inner face y 4000: hinge and leaf's tip | 4360 and 3360 | `reveal outside 100 frame 70`: 4585 and 3585 |
| `reveal outside 100` | `E_PARSE` Unknown statement "reveal" | compiles |

- **Everything that stands on the wall's centreline today stands on the frame's centre.** The opening's own point, its cut and its jambs do not move.
- **Glass:** two lines, apart by a quarter of the wall as today but never more than half the frame. `fixed`: one line.
- **Frame:** one block at each jamb, as deep as `frame`, 40 along the wall (the 3D preview's `FRAME_WIDTH_MM`) and at most a tenth of the width. `drawCost` grows by 2. At a mitred corner there is no block.
- **Marks** (chevron, circle, arrow) take their size from the thickness of a wall centred on the frame, `2 × (distance from the frame's centre to the nearer face)`, so they still never leave the wall. Flush with a face they get small: look at them at 1:50 and 1:100 in card 1.
- **Sills:** the outside sill keeps its place and size, so the sheet, the labels and the page size do not move. There is no inside board in the plan today and none is added. The deep inside ledge is the empty part of the opening.

### Doors

- **Hinge, leaf and arc** move to the frame's centre, in `doorSwing` and `doorLeaves`, the one place every reader takes them from. The true pivot is up to half a frame nearer the face; 35 mm here.
- **The floor swept is smaller where the door is set back.** With `r` from the frame's centre to the face on the swing side and a leaf of `W`, the leaf reaches `W − r` into the room: 640 today, 415 with the clause. `r ≥ W` reaches none.
- **The side of the opening does not stop the leaf at 90°.** ArchLang hangs it on the line of the jamb, so an open leaf lies along that side. It would stop a real door from going further, and no drawing or check here opens one past 90°, so there is no new error. The leaf's thickness in the passage is part of the 60 mm already taken off the width. Handles are not modelled; the docs say so.
- **`sliding`, `glazed_sliding`, `pocket`, `bifold`** move with the frame, their panels scaled to fit its depth.
- **With `leaf` and `clear opening`** (#2857, open): those are sizes along the wall, these across it. Both change `DoorLike`, so card 2 comes after it.

| Reads | Effect |
|---|---|
| `W_SWING_OBSTRUCTED`, `W_SWING_OVER_STAIR`, door against door, `repair`'s and `furnish`'s swings | the moved leaf. A chair 540 mm in front of a door in a 720 wall: reported today, not with `reveal outside 100 frame 70`, and again with `reveal inside 0` |
| `W_DOOR_CLEARANCE`, `W_LEAF_TOO_WIDE`, `W_DOOR_NEAR_CORNER`, `W_OPENING_*` | unchanged: widths and jambs do not move |
| `W_DOORWAY_BLOCKED`, `W_EXIT_APPROACH_BLOCKED`, `W_PATH_TOO_NARROW`, the walks | unchanged: they measure from the wall's face, and the opening is as wide |
| accessibility profile | the same rules with larger numbers. It has no rule on how deep a door may be set back, and this adds none; the docs say it is not checked |

## The other readers

| Reader | Effect, only where a clause is written |
|---|---|
| `describe --json` | `doors[]`/`windows[]` gain `reveal: { from, mm, frame_mm, far_mm }`, and `frame_default: true` for the assumed 60. `mm + frame_mm + far_mm` is the thickness |
| Plan JSON | `reveal: { from, mm }` and `frame`, as written. Read back, they are checked as in the source; `barn`, `garage` and cased openings refuse them. Schema, `unknown-keys.ts` and `impact` too |
| `fmt`, every quoted fix | `openingText` prints both. Missing there, a fix for the width would put the window back in the middle |
| `repair` | never changes them. It moves openings along the wall only |
| `diff` | the row says "reveal outside 100 → 150"; the opening is not "moved" |
| `transform --scale` | scales both. With no `frame`, it writes the scaled 60, or the glass would move |
| Schedule | no new column. Its TYPE, WIDTH and tags do not read depth |
| DXF, PDF, PNG, `-f txt` | follow the drawing. DXF names a block by its content, so two depths of one width are two blocks, the second with `-2` |
| 3D, section, elevation | card 3. Until then the preview builds the opening in the middle and its ledger says so. The swing comes from `doorLeaves`, so cards 1 and 2 must hand the 3D adapter the door without its depth, or the leaf would leave its lining |

**3D, when built:** Scene3D's opening gains `frame: { offset, depth }`; jambs and cut stay. Glass, frame and leaf stand at the offset. The outer sill runs from the frame to its nose and the inner board from the frame inwards, so a deep inside ledge appears. A door's lining is as deep as the frame, and a casing is built only on a face the frame is flush with. A section cuts all this; an elevation shows no new line, because it looks along the depth.

## No clause, no change

- **`test/opening-reveal-byte-identity.test.ts`** (new, like `door-lift-byte-identity`): SHA-256 of SVG, `describe()`, `lint()` and compile diagnostics, and of Plan JSON and `fmt`, over the whole corpus, taken from `main` before the change. With it, plans that use `reveal` and `frame` as bindings and components: the corpus alone would miss those.
- The prototype draws the plan above without clauses, a corner window, and a plan with a window and a door byte for byte as 1.92.0. That is three plans, not the law.
- 3D: the pinned mesh and GLB digests stay.
- Relations that catch a wrong side: `outside a` and `inside t − a − f` draw the same; so do a wall drawn in the other direction, a mirrored and a turned copy, each mapped back; and a window with a legal `reveal outside` always has a sill.
- **Work:** the side is read once per opening that writes `reveal`, over the storey's rooms, and charged to the step meter first. Plans without the clause pay one look at each element.

## Size

`npm run size:embed`, gzip:

| Path | `main` today | with #2856 | + windows and doors (prototype) | Limit |
|---|---:|---:|---:|---:|
| embed | 317,780 | 304,999 | 307,205 (**+2,206**) | 318,000 |
| compiler | 338,446 | 325,631 | 327,837 (+2,206) | 339,000 |
| first use | 411,212 | 398,457 | 400,661 (+2,204) | 423,000 |

**On `main` today it does not fit:** 220 B are left on the embed path and 554 B on the compiler's. Cards 1 and 2 need #2856 first. The prototype lacks the corner check, the room-naming hints, the kind refusals and the span checks, so allow **about 2,800 B** in all: 2,200 for card 1 and 600 for card 2. `npm run size:estimate` gives windows alone as 1,137 of 1,381 B. #2857 states +933 B of its own, and both fit together.

**Loaded on demand** (none of it is in the figure): `describe`, Plan JSON, `fmt`, `repair`, `diff`, the error pages, and the 3D part. **Must be at hand:** the grammar, the side, the drawing. The two errors' wording can move to the chunk that #2856 made for refused openings; that is card 1's first saving if it is needed.

**`spec.llm.md`** is capped below 30,000 characters. It has 29,727 today and 29,935 with #2857. The window line needs about 155 and the door line 19, so about 110 must be cut elsewhere in the same PR (`scripts/gen-llm-spec.ts`). The cap is not raised.

## Cards

**1. Windows** (after #2856). `src/elements/reveal.ts` (new: clauses, side, fit), `window.ts`, `src/ir.ts`, `src/ir/types.ts`, `src/ast.ts`, `src/grammar/tokens.ts`, `src/statement-print-placed.ts`, `src/cursor.ts`, `src/cli/transform.ts`, `src/describe/`, `src/plan-json/`, `src/diff.ts`, `src/impact-geometry.ts`, `src/error-catalog/openings.ts`, the 3D ledger row, the language reference, generated files. Done when:
- the table's figures for `w1`, `w2`, `w3` and `inner` come out, and every case in the table of cases has a test;
- the byte-identity law and the relations above hold; each hint, pasted back, compiles and clears its error;
- Plan JSON, `fmt` and `transform --scale` round-trip both clauses; `to jamb`, `between` and `at corner` too.

**2. Doors** (after card 1 and #2857). `door.ts`, `door-panels.ts`, `src/geometry.ts`, `src/plan-json/`, `src/describe/openings.ts`, the 3D adapter's neutral hand-over, docs. Done when:
- `front` comes out as in the table, for `hinged`, `double` and a curved wall, with both `swing` sides;
- the chair case gives its three answers, and `repair` clears the third;
- the rules listed as unchanged are proved unchanged by running each with and without the clause;
- `barn` and `garage` refuse, the fix deletes the clauses, and the 3D pins stay.

**3. 3D and sections** (after card 2). `packages/archlang-3d/src/`: `scene3d/build.ts`, `types.ts`, the schema, `mesh/build.ts`, `openings.ts`, `door-slide.ts`, `replay/leaves.ts`, `adapter/adapt.ts`. Done when:
- in a section through `w1` the frame is 100 from the outer face and 550 from the inner; `front` opens in the preview without crossing its lining;
- sill and board meet the frame on both sides at reveal 0, in the middle and flush inside; no two parts share a face;
- the ledger row from card 1 is gone, and plans without clauses keep their pins.

## Left out

Splayed sides, a rebate, shutters, a frame across the whole head, a written sill depth, and `set` defaults for these clauses (a `let` holds the number for now). None is blocked by this form.
