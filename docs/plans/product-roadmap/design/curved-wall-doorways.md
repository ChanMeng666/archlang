# Doorways on curved walls: parallel or radial jambs (RM9.625, #2500)

**Status:** measured; the owner decides. Nothing in the default drawing, ADR 0018 or a locked value has changed.

ADR 0018 cuts an opening on a curve between two **radial** jambs, and `width` is an arc length on the
centreline. So a `width 900` door at radius 2900 in a 300 wall is 850 wide at the narrow face (the one nearer
the arc's centre), and a straight 900 frame does not fit. The question is whether a doorway should be cut with
**parallel** jambs, `width` apart.

Every figure here comes from a throwaway draft of the compiler, with its scripts and pictures, at
[`dcfb056a`](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625). It is a spike and is not for merging. "Narrow" and "wide" are the chords between the jambs on
the two faces. All lengths are mm.

## The three forms side by side

| Case | Today: narrow / wide, leaf | Parallel | Radial, `width` at the narrow face |
|---|---|---|---|
| [900 door, r 2900, wall 300](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pictures/1-r2900-t300.png) | 850.0 / 942.8, 896.4 | 900 / 900, 900 | 900.0 / 998.2, 949.1 |
| [900 door, r 5000, wall 100](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pictures/2-r5000-t100.png) | 889.8 / 907.8, 898.8 | 900 / 900, 900 | 900.0 / 918.2, 909.1 |
| [`courtyard-home`, 1400 double door, r 2100, wall 300](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pictures/3-courtyard-home.png) | 1276.1 / 1472.4, 2 × 687.1 | 1400 / 1400, 2 × 700 | 1400.0 / 1615.4, 2 × 753.8 |
| [900 door 500 from the arc's end, at a corner](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pictures/4-near-arc-end.png) | 850.0 / 942.8, 896.4 | 900 / 900, 900 | 900.0 / 998.2, 949.1 |
| [`hexagon-pavilion`, 1400 cased opening, r 3000, wall 1200](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pictures/5-cased-hexagon.png) | 1109.9 / 1664.8 | 1400 / 1400 | 1400.0 / 2100.0 |
| [`library-pavilion`, 1500 cased opening, r 4500, wall 300](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pictures/6-cased-r4500.png) | 1443.3 / 1542.8 | 1500 / 1500 | 1500.0 / 1603.4 |

Only the parallel form makes the hole, the leaf, the `width` in the source and the `WIDTH` cell of the schedule
one number. The third form makes the frame fit with a wedge gap each side, and its leaf is wider than `width`.

## What would move

The census resolved 112 plans that mention an arc: `.arch` files, documentation examples and plans written whole
inside tests. 14 more fragments did not resolve, and 46 test templates with substituted parts were skipped; the
locked-value run below covers those that a digest test reads. 32 plans have an opening on a curve: 20 doors, 13
cased openings and 23 windows. Windows stay radial, so the 11 plans with windows alone do not move.

| | Hinged and double doors only | Cased openings too |
|---|---|---|
| Plans whose drawing moves | 18 | 21 |
| Shipped examples among them | `aquarium`, `courtyard-home`, `library-pavilion` | also `hexagon-pavilion`, `library` |
| `describe()`, every `--facts` over the `.arch` files included | none | none |
| `lint()` | one plan, one figure (below) | the same one |
| Locked lines that move ([old and new values](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pins-parallel.md)) | 30 | 61 |
| 3D model, of the 11 `.arch` plans | 9 | 11 |
| Elevations | 7 | 7 |
| DXF | not run alone | 11 of 11 |

- **How far.** A jamb's corner moves 8 to 37 at the narrow face and 7 to 24 at the wide one, except at
  `courtyard-home` (66 and 38) and `hexagon-pavilion` (150 and 136). A leaf grows by 1 to 6, and by 13 at
  `courtyard-home`. No text and no page size moves on
  any sheet of the 11 `.arch` plans: the label passes read the tangent rectangle.
- **`describe()`** prints the written `width`, which does not change. One test outside the corpus pins the
  symmetry centre of a door at radius 1300; it moves by 4.
- **`lint()`.** In the plan of `test/door-change-hints.test.ts` the swing "needs 899 mm" becomes 900. With `width`
  taken at the narrow face, `hexagon-pavilion` instead gains four `W_OPENING_AT_JUNCTION`.
- **Schedule.** `WIDTH` reads 900 in all three forms; today it overstates the narrow face by 50.
- **3D.** The package recognises a curved cut by finding where its two jambs meet, and parallel jambs do not. In seven of
  the nine plans the door then gets the lining and part of the casing it lacks today, but `hexagon-pavilion`'s six openings lose their
  lining. The package needs its own change, told the form instead of reading it back.
- **Elevations** move only where the doorway shows from outside: `courtyard-home`, `s5-door-on-arc` (two copies)
  and the four `radius-over-*` plans.
- **Not measured:** the picture and text snapshots, which the locked-value run does not read. The five examples'
  pictures would move with their drawings.
- **Laws that state the radial rule** and would be rewritten, not re-pinned: `test/arc-openings.test.ts` (the leaf hangs
  at half the arc length) and `test/joinery-pipeline.test.ts` (every line at the drum's face is radial).

## Edges

- **Width near the radius.** Straight sides reach the narrow face only while `width / 2 < radius − thickness / 2`.
  At radius 1000 in a 200 wall, [1700 still cuts](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pictures/9-near-limit.png) and 1800 cannot; the radial cut has no
  such limit. The widest shipped doorway is at 0.36 of its limit. Past it a doorway needs a diagnostic.
- **Over the arc's end, or over two arcs.** Both forms cut along the host arc's own circle. Where two arcs of one circle
  meet, the hole is clean. Where a radius 2900 arc meets a radius 6000 one,
  [a skin of wall stays across part of the doorway](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pictures/8-two-arcs.png), today as in the draft. That is a separate defect.
- **Two doorways side by side.** Parallel jambs lean towards each other, so the wall between them is thinnest at the
  narrow face. Two 900 doors 1000 apart at radius 2900 in a 300 wall keep 95 there today and 44 with parallel jambs; from 953 down
  [the holes run into one another](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pictures/7-neighbours-930.png), while the centreline still shows about 50.
- **The nib at a wall's end** has the same trap: with the door 750 from a corner the centreline says 298 and the narrow
  face has 259. `W_DOOR_NEAR_CORNER`, `W_OPENING_AT_JUNCTION` and `W_OPENING_OVERLAP` would have to measure the
  narrow face for a parallel doorway. The draft still measures the centreline.
- **`at` keeps its meaning.** `on <wall> at <pos>` still walks the arc length to the doorway's centre, and the jambs stand
  equally far either side of it (450.0 and 450.0).

## Ways that leave ADR 0018 alone

- **[A clause on the door](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pictures/10-option-clause.png)**, drafted as `jambs parallel`. No plan already written moves. It costs a new
  word in the grammar, Plan JSON, the printer, the fixes and the language card (whose word cap is full); the `expected`
  list of a refusal that follows a door gains the word, which alone moves 16 locked lines; and every author who does not know the word still gets 850. The
  draft clause also fails the wrapped `wall <id>` law, so it would need its own parser care.
- **[A warning](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pictures/11-option-warning.png)**, the drawing as it is. The hint is `width 954`, which gives 900.6 at the narrow face, but the schedule then
  prints 954 and the leaf is 950. At a 10 mm threshold it fires on all 22 doorways in the `.arch` files, at 5 % of
  the width on 7.

## NEED-DECISION

1. **Should hinged and double doors on a curve be cut with parallel jambs, `width` apart?** (a) Yes, by default. (b) Radial, with
   `width` at the narrow face. (c) By a clause. (d) A warning only. (e) Leave it. **Recommended: (a).** It is the only form in which
   the source, the hole, the leaf and the schedule agree, and it leaves `describe()` still.
2. **Cased openings too?** **Recommended: yes.** Nothing in the source says whether one takes a frame, so a rule that
   depends on it cannot be applied; and one sentence then covers everything one walks through. It costs 31 more locked lines and
   the largest single change, `hexagon-pavilion`. Leaving them radial is workable.
3. **A doorway too wide for straight sides?** **Recommended: an error that quotes the widest that fits,** instead of
   falling back to radial jambs, which would change the meaning of `width` at a threshold. A plan that compiles today could
   then stop compiling; no plan in the census does.

If 1 and 2 are yes, ADR 0018's sentence in § Decision

> `openingCut` produces the volume an opening removes: a rotated rectangle on a straight host, an annular sector with
> **radial** jambs on a curve.

would become

> `openingCut` produces the volume an opening removes: a rotated rectangle on a straight host; on a curve, for a window,
> an annular sector with **radial** jambs, its width an arc length on the centreline, and for a door or a cased opening the
> part of the wall between two **parallel** jambs, its width apart, square to the wall at the opening's centre.

If 2 is no, "a door or a cased opening" becomes "a door", and "for a window" becomes "for a window or a cased opening".
`docs/language-reference.md` ("the jambs run radially, as an architect draws them", and the nib "between the radial jambs")
changes with it. The build then needs the jamb form on `Scene.walls` as well, or a DXF joined again from it is drawn radial.
