# What the `lb-build` branch adds, and what can come upstream

**Two wall fixes can come upstream under a ruling we already have, and one area fix after a small
decision.** [LB-Mike](https://github.com/LB-Mike)'s public branch
[`lb-build`](https://github.com/LB-Mike/archlang/tree/lb-build) draws measured buildings, and its wall
ends are carefully worked out. Much of it is already in ArchLang through his pull requests. This study
sorts the rest. It changes no code and decides nothing.

Read on 2027-01-02: `lb-build` at `8ad48943f`, `main` at `dc4a7fdfd`, and
[#2837](https://github.com/ChanMeng666/archlang/pull/2837) at `013884590`. Card:
[RM9.976](../cards.md#rm9-976).

## Result

| | Topic | Ruling | Proposal |
|---|---|---|---|
| A | A straight wall ends part-way along a straight wall | [RM-D143](../rulings.md#rm-d143): fix it. Open as [FS.1](../../../backlog.md) | First PR, after #2837 |
| B | The same where either wall is curved | RM-D143 names it | Second PR |
| C | Gross internal area of a shell that an exterior wall divides | None; today it is refused on purpose | Third PR, after a decision |
| D | Steps in line, corners with a bend, other angles, curved ends, overlaid walls | Conflicts with [RM-D390](../rulings.md#rm-d390), [RM-D479](../rulings.md#rm-d479) and [ADR 0027](../../../adr/0027-net-internal-area.md) | Ask again one by one |
| E | A curve's outer face at a bent corner | None found | Small drawing choice, later |
| F | Every end stops as written, so small gaps show | Conflicts with ADR 0027, "Free ends" | Keep on his branch |

**RM-D479 covers only what #2837 already does.** None of A to F is inside it.

## How it was measured

Only the core was bundled, with this repository's own tools. None of the branch's scripts ran.
The areas are the joined solid of the standing walls, before openings are cut.

To count plans, the branch's `src/` was merged with `main` in a scratch checkout (no conflict there) and
each kind of junction was switched on alone. All 760 `.arch` files in the repository were read; 749 gave a
plan to compare, and the other 11, most of them broken on purpose, are not covered. Two checks held:

- With every switch off, all 749 outlines equal `main`'s.
- The square three-end junction alone changes the same 8 files as #2837 and takes off the same
  72,206.5 mm². On the example in [#2822](https://github.com/ChanMeng666/archlang/issues/2822) the two
  outlines are equal (2,190,000 mm²).

These counts are of changed outlines, not of stored test results. `digest:preview` has to list those
in each PR.

## A. A straight wall that ends part-way along another

```arch
plan "T" {
  units mm
  wall id=run exterior thickness 100 { (0,3000) (6000,3000) }
  wall id=stem exterior thickness 300 { (3000,0) (3000,3000) }
}
```

| Case | `main` | `lb-build` | By hand |
|---|--:|--:|--:|
| The plan above | 1,515,000 | 1,485,000 | 6000 × 100 + 300 × 2950 = 1,485,000 |
| `run` (0,0) to (6000,0), a 100 mm `stem` (2000,0) to (5000,3000) | 1,017,621.9 | 1,017,193.0 | 600,000 + 424,264.1 − 7,071.1 = 1,017,193.0 |
| The plan above with a 100 mm `stem` ending at (3000,3040) | 899,000 | 895,000 | 600,000 + 100 × 2950 = 895,000 |

Areas are in mm². On `main` the stem comes out of the far side: 100 mm in the first case.

**Plans that change: 12.**

- Square (11): `examples/townhouse`; `test/title-block/h15-215-west-gwinnett`;
  `test/defect-corpus/circulation-privacy/wc-utility-passage` and
  `test/defect-corpus/openings-ignore-walls/door-notches-tee-wall`, each with its `.clean` twin;
  `test/keep-corpus/min-clear-thick2face`, `-thick2full` and `-thick4b`; and `s1-t-junction` in its two copies.
- At an angle (1): `test/keep-corpus/min-clear-t45`.

`townhouse` loses 30,000 mm²: 50 × 200 mm on each of three storeys, as FS.1 says.

**To settle in the PR:**

- **The areas must follow the drawing.** RM-D143 asks for one solid everywhere. On the branch the cut is made where
  walls are joined, and `net_area_m2` does not read it. With a 300 mm stem under a 100 mm partition, the room above
  measures 5800 × 2850 = 16.53 m². Both versions print 16.50, though the branch no longer draws the stub.
  The rule belongs beside the two-wall corners in `src/geometry/corners.ts`, where #2837 puts its own.
- **A stem wider than what is left of the run.** With `run` (0,3000) to (3000,3000) at 100 mm and a 300 mm `stem`
  from (2960,0) to (2960,3000), the branch draws a slanted edge from (3110,2950) to (3000,2986.67). Cutting at the far
  face, as RM-D143 words it, leaves a square end.
- **A stem written to the near face** (`stem` ending at y = 2950) also comes out at the far side on `main`.
  RM-D143 speaks of an end inside the run, so the PR should say whether this counts.

## B. The same with a curve

```arch
plan "T on a curve" {
  units mm
  wall id=run exterior thickness 100 { (0,0) arc (4000,0) radius 2500 cw }
  wall id=stem exterior thickness 300 { (2000,-1000) (2000,2000) }
}
```

| Case | `main` | `lb-build` | By hand |
|---|--:|--:|--:|
| The plan above | 1,378,629.6 | 1,348,188.2 | 463,647.6 (curve) + 884,540.5 (stem to the inner face) = 1,348,188.2 |

No plan in the repository has this junction, so the PR needs its own tests. Keep it apart from A, which
is easier to review without arcs.

## C. Gross internal area of a divided shell

```arch
plan "Two flats" {
  units mm
  wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=mid exterior thickness 200 { (4000,0) (4000,5000) }
  room id=a at (0,0) size 4000x5000 label "Flat A"
  room id=b at (4000,0) size 4000x5000 label "Flat B"
}
```

| Case | `main` | `lb-build` | By hand |
|---|---|---|---|
| The plan above | no figure, `exterior-ring-subdivided` | 35.25 m² | 2 × 3.75 × 4.70 = 35.25 m² |
| A 5 × 5 m house with a room, and an empty 3 × 3 m exterior ring beside it | 29.38 m² | 22.09 m² | 22.09 m² for the house, 7.29 m² for the ring |

**Plans that change: 15.** All of them go from no figure to a figure on at least one storey. No figure that
`main` prints today moves, and nothing else in `describe()` does.

- `examples/`: `hillside-villa`, `museum-wings`, `parametric`, `terrace-row`, `showcase/courtyard-home`, `showcase/row-houses`
- `test/recovery-corpus/`: `parametric`, `terrace-row`
- `packages/archlang-3d/test/fixtures/roofs/`: `main-and-wing`, `polygon-wing`
- `eval/goldens/scripting-units`, `test/fixtures/off-path-bypass`, `test/keep-corpus/min-clear`,
  `test/title-block/h15-215-west-gwinnett`, and `1-apartment` in the first-contact walls-first audit

**The two rows are two changes.** The first fills in a refused figure: the rooms say which sides are floor. The
second redefines a figure that exists. [The analysis reference](../../../analysis.md) says the area
counts floor no room covers and sums separate buildings. We propose the first alone, as an exception to
"reads no room", and leaving the second out. It does not settle party walls: those stay with PS2.14
([#2823](https://github.com/ChanMeng666/archlang/issues/2823)).

## D. Junctions that need a new ruling

RM-D390 and ADR 0027 leave these as they are. That was a choice of scope, not a finding that the
branch is wrong: its areas match the hand figures in every case below.

| Junction | Smallest case (thickness in mm) | `main` | `lb-build` and by hand | Plans |
|---|---|--:|--:|--:|
| Two thicknesses in line | 300: (0,0) (3000,0); 100: (3000,0) (6000,0) | 1,230,000 | 1,200,000 | 5 |
| A wall ending on another wall's bend | 100: (−3000,0) (0,0) (0,4000); 300: (0,0) (5000,0) | 2,215,000 | 2,190,000 | 1 |
| Three ends at 120° | 300: (0,0) (4000,0); two of 100, 4000 long | 2,010,359.0 | 1,995,669.9 | 0 |
| Four ends | 300: (0,0) (3000,0); three of 100, 3000 long | 1,800,000 | 1,780,000 | 0 |
| A straight wall running on into a curve | 100: (−2000,0) (0,0); 100: (0,0) arc (1000,1000) radius 1000 cw | 357,099.5 | 357,079.6 | 0 |
| The same, with a step in thickness | 50: (0,1160) (0,0); 100: (0,0) arc (616.25,0) radius 308.125 cw | 157,300.3 | 154,800.3 | 0 |
| A wall drawn over the corner | 600: (0,0) (5000,0); 100: (0,4000) (0,0); 100: (−700,0) (200,0) | 3,590,000 | 3,452,500 | 2 |

One more plan, `test/keep-corpus/min-clear`, changes where a curve ends on a corner of a ring (6,824.8 mm²).

Three are worth asking about first:

- **In line.** It is the plainest case, and RM-D479 already stops the thicker wall on the point once a third
  wall is there. The plans are `min-clear-thick2face`, `-thick2full`, `-thick4b` and two copies of
  `s7-collinear-diff-thickness`.
- **On a bend.** This is the junction of #2837 with two of its three walls written as one. After #2837 the two ways
  of writing it would draw differently. The plan is `h15-215-west-gwinnett`.
- **Into a curve.** `main` gives 357,079.6 when the two are written as one wall, and 357,099.5 when they are two.

For other angles, [the earlier study](wall-junction-of-three.md) found that ends cut at the point leave notches. The
branch cuts where the faces meet instead, and at 120° it leaves none. That is a good starting point if the
question is opened again. Short walls and sharp angles would still need their own tests.

## E. A curve's outer face at a corner

For a wall `(0,2000) (0,0) arc (1000,1000) radius 1000 cw`, 100 mm thick, `main` carries the outer face on round its
circle to the corner. The branch runs it straight on along the tangent: 357,037.8 against 357,057.7 mm². By hand the
tangent gives 357,057.7. Past the end of the curve either reading is possible, so this is a choice, not an error.

**Plans that change: 9**, by 221 mm² at most: `hillside-villa`, `courtyard-home`, `living-bay-no-window` and its
`.clean` twin, `bow-strip-unassigned`, `bay-bungalow`, `bay-bungalow-arc-living`, `gallery-bench-pinch` and
`tools/plan-to-geojson/example/plan`. That is little gain for redrawing them, so it can wait.

## F. Small gaps shown as gaps

Two 300 mm walls in line, 200 mm apart, are 1,800,000 mm² on `main` and 1,740,000 mm² on the branch, which is
the written length. ADR 0027 keeps the caps of two ends a small gap apart so that they close, and the branch's own
commit says that it differs there on purpose. On top of the cuts above, 16 plans would change, and the six in
`test/plans/haus/` would gain a `W_FLOOR_UNASSIGNED` warning. We suggest no PR.

## Proposed pull requests

| Order | PR | Who | Before it starts |
|---|---|---|---|
| 0 | #2837, then our follow-up [RM9.1018](../cards.md#rm9-1018) | LB-Mike; us | In review |
| 1 | A: a straight wall ending on a straight wall | A good fit for LB-Mike, if he would like it; otherwise us | #2837 merged |
| 2 | B: the same with curves | Whoever does 1 | 1 merged |
| 3 | C, first row only | A good fit for LB-Mike: the code and tests exist on his branch | A yes to reading rooms there |
| 4 | D: in line, on a bend, into a curve, one PR each | Decide after the ruling | An amendment of RM-D390 and ADR 0027 |

Stored results stay ours to update in all of them, as in #2837. 1 and 2 amend ADR 0027; 3 changes
the analysis reference. E, F and the rest of D get no PR now.

## Every commit

50 commits are on the branch and not on `main`: 13 merges and these 37.

**Already upstream (11)**

| Commit | What | Where |
|---|---|---|
| `f8b6be8a0` `1c46d593f` | `keep align` and `offset` on oblique walls | #2207 |
| `ced46cc57` `9e49e42a4` | Free ends stop flush, and their 3D tests | #2435 |
| `7472a24c0` | Curves past a half circle | #2265 |
| `f55c288f6` `fc6066446` `b54514d59` `b271b1917` | Solid corners beside tight curves | #2330 |
| `052f228d0` | A face cut where a tangent arc ends on it | #2730 |
| `955eb1642` | A room outline with a curve along its tangent | #2784 |

**Settled another way, or needed only with the branch's own cuts (7)**

| Commit | What | On `main` |
|---|---|---|
| `a93cebbad` | Gross area across a small gap in the shell | The caps close the gap. A 200 mm gap in a 300 mm shell gives 22.09 m² on both |
| `1e68f8b73` `0c3990ebe` | First version of the divided shell, and its digests | Replaced on the branch itself by `d551e8f9c` (C) |
| `a982c2f96` | New walls meeting existing ones | The square T gives the same outline on both (895,000 mm²) |
| `5cc94bd5b` | A wall ending just beside a corner | Repairs a bevel the cuts made. A 100 mm wall ending 24 mm from a corner gives the same outline on both |
| `df9dcb438` `47518e15f` | One line after a merge, and its layout | Nothing to take |

**Can come upstream (5)**

| Commit | What | Topic |
|---|---|---|
| `0453491eb` | Ends cut where separate walls meet. Two-wall corners came with #2103 and the square three-end junction is #2837; its other junctions are D | A |
| `1d22eb999` | Ends landing on a curve; a curve's face straight on at a corner | B, and E |
| `d551e8f9c` `28e1a2f51` `314ca448b` | Gross area of each enclosure with a room, its tests and digests | C |

**Conflicts with a current ruling (6)**

| Commit | What | Ruling |
|---|---|---|
| `326efc457` | Curved ends cut as straight ones. Its tight-curve part is upstream (#2266) | RM-D390, ADR 0027 |
| `78533cf4b` `8ad48943f` | Two thicknesses in line | RM-D390, ADR 0027 |
| `4fdf890c9` | A wall and a curve leaving one point the same way | RM-D390, ADR 0027 |
| `5c64c07b4` | A corner with a wall drawn over it | RM-D479: nothing else on the point |
| `b5d5558ed` | Every end as written. Its off-centre T is in A | ADR 0027, "Free ends" |

**Stored results only (8).** These follow the changes above and would be taken again in each PR:
`213f67949` `26f6d9db7` `c2b966b3b` `849d2606a` `9db6f7af6` `657924066` `60c2bb850` `19b097135`.
