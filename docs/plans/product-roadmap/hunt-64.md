# HUNT-64: where the cards of batch eight meet

A search for errors only; no code is changed. Everything was run on `integration/batch-0102i` at `83c2a56d`, as built from
source, and compared with the published 1.91.0 and 1.90.0. The findings below were run again at `cf934038`, whose
later commits change the test gate only. About 20,000 generated plans were read by two or more exits of the tool, or by a
hand-made oracle.

**Nothing found here is new in the batch.** No case was found where the batch is worse than 1.91.0. There are six findings, and
all of them are in 1.91.0: one is a loss 1.91.0 brought, five are in 1.90.0 already. They are in the areas the batch
worked on, and the batch left them as they were.

## Findings

### 1 · Missing or short dimension, P2 · A bay with its own room takes the overall span away from a straight facade

```arch
plan "Bay" {
  dims auto overall
  room id=a at (0,0) size 6000x4000 uses living label "Living"
  room id=b polygon (6000,1000) arc (6000,3000) radius 1250 cw uses office label "Bay"
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=y exterior thickness 200 { (6000,1000) arc (6000,3000) radius 1250 cw }
}
```

- **Actual:** only 4200 is printed. The east-west span is missing, and neither `compile` nor `lint` says so.
- **Expected:** 6200 and 4200. The east facade is a straight, closed wall with 1000 mm beside the bay at each end, and the
  language reference says "a bay projecting past a straight facade keeps the straight facade as the reference" (RM-D93).
  Leave room `b` out and the same walls do print 6200.
- **By hand:** centrelines 0 and 6000, half a wall at each side: 6200. The arc stands 1250 - sqrt(1250² - 1000²) = 500
  past the chord, so its outer face is 6000 + 500 + 100 + 100 = 6700 from the west face, which is what `bbox_outer` says.
- **The same house, other ways to write it:**

  | Walls of the bay | Without room `b` | With room `b` |
  |---|---|---|
  | closed house, `exterior` arc (the plan above) | 6200 | none |
  | house open at the bay, `exterior` wall on the chord | 6200 | none |
  | house open at the bay, `partition` on the chord | 6200 | 6700 |
  | closed house, the arc a `partition` | 6200 | 6600, half a wall short of the face |

  One drawing, three figures and a blank. A rectangular bay, drawn the same way with its own room, prints 7100.
- **How often:** in 600 random closed houses with such a bay, turned and mirrored, the span is missing in 595 with the
  bay's room and in none without it.
- **Since:** the blank since 1.91.0. 1.90.0 printed 6600 there, which was wrong too. The 6600 of the last row is in 1.90.0.
- **Where the cards meet:** the batch's own rule (RM9.1008, "a wall on the chord of the arc it closes is no facade") and
  RM-D93 both speak of this plan. The first is about what closes the arc, the second about what stands beside it; the
  room decides which one is heard.
- **Known?** In part. RM9.944 wants "the drawn outer edge, or nothing" and was narrowed by RM-D93 to sides with no
  parallel straight leg. This side has one, and no card names the bay's own room.

### 2 · False alarm, P2 · A wall that ends exactly on the boundary line is not seen by the two enclosure rules

```arch
plan "K" {
  room id=a at (0,0) size 3000x4000 uses bedroom label "A"
  room id=b at (3000,0) size 3000x4000 uses bath label "B"
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=v partition thickness 100 { (3000,0) (3000,1200) }
  wall id=v2 partition thickness 100 { (3000,2700) (3000,4000) }
  wall id=w partition thickness 200 { (3000,1950) (4500,1950) }
}
```

- **Actual:** `W_BOUNDARY_NO_WALL` "open for 1500 mm (x 3000, y 1200–2700), wider than a 900 mm doorway", and
  `W_ROOM_NOT_ENCLOSED` "~1500 mm".
- **Expected:** no `W_BOUNDARY_NO_WALL`, and about 1300 mm in the other.
- **By hand:** wall `w` is 200 thick and its end closes y 1850 to 2050 of the line. What is left is 1200 to 1850 and
  2050 to 2700: two openings of 650 each, both under 900, 1300 together. Start `w` at x 2990 instead of 3000 and that is what
  both rules say.
- **Why it matters:** a T-joint is normally written with its end on the other wall's centreline, so the form that fails is
  the ordinary one.
- **Since:** 1.90.0 or earlier.
- **Known?** No card found. RM9.942 is about walls to be demolished at a joint and RM9.909 about thick end walls. Both
  measure the gap to wall faces; neither looks at a wall that meets the line from the side.

### 3 · Advice that gives no drawing, P2 · "Widen the door" does not look at the wall beside it

```arch
plan "Nib" {
  room id=a at (0,0) size 6000x4000 uses office label "Office"
  walls from rooms exterior 250 partition 120
  door id=d on a.bottom at 620 from start width 700
}
```

- **Actual:** `W_PATH_TOO_NARROW` says: widen door "d" to `width 760`, "which lets the walk clear the 700 mm minimum".
  With `width 760` the plan is refused: `E_OPENING_NIB`, no drawing.
- **Expected:** the width together with a position that holds it (here `at 630`), or the hint without the promise.
- **By hand:** the door spans x 240 to 1000 after the change. The corner wall's face is at x 125, so the jamb is 115 mm,
  under the 125 it needs. Before the change it was 145.
- **How often:** 3 of 159 applied hints on random plans. A `glazed_sliding` door shows it more, because it is asked for 120
  to 200 mm more at once.
- **Since:** 1.90.0 or earlier.
- **Known?** No card found. RM9.553 and RM9.920 hold hints that did nothing, and both are closed. The batch taught
  `suggest` to print only a width and place that fit; this hint has not learned it.

### 4 · The answer turns with the page, P3 · Which room an L-shaped piece belongs to

```arch
plan "L" {
  component c() {
    room id=a at (0,0) size 4000x4000 uses kitchen label "A"
    room id=b at (4000,0) size 4000x4000 uses dining label "B"
    furniture counter id=f polygon (3800,1000) (5800,1000) (5800,1250) (4050,1250) (4050,2200) (3800,2200)
  }
  place c() as k at (0,0)
}
```

- **Actual:** the counter is counted in "A" as written, under `rotate 90` and under `mirror y`, and in "B" under `rotate 180`,
  `rotate 270` and `mirror x`. `W_ROOM_MISSING_DEFINING` then names the other room. In a kitchen it can also change
  place with `W_ROOM_NO_FIXTURE`.
- **Expected:** one room in all six positions.
- **By hand:** the arms are 250 wide, so the corner square is x 3800 to 4050 and the line between the rooms, x 4000, runs
  through it. 0.24 m² of the piece is in "A" and 0.45 m² in "B".
- **Cause:** the centroid falls in the notch, so `polygonLabelPoint` (`src/geometry/polygon.ts`) samples a grid and keeps
  the first of equally deep points, in page order. `pieceMid` (`src/outline-reads.ts`) uses that point as the piece's centre.
- **How often:** 133 of 848 L-shapes laid across a room line.
  A piece wholly in one room is not touched by this.
- **Since:** 1.90.0 or earlier.
- **Known?** No card found. Backlog M.13 is the same kind of tie, in the occupancy seed of a polygon room, and says
  "code read only; no flipped fact has been reproduced".

### 5 · A promise that does not hold, P3 · Widening a room's own side door uncovers another reason for the same warning

```arch
plan "Side" {
  room id=a at (0,0) size 4800x4700 uses bedroom label "A"
  room id=b at (4800,0) size 3400x4700 uses living label "B"
  walls from rooms exterior 300 partition 150
  door id=side on a.top at 800 from start width 700 swing in
  door id=front on b.top at 2000 from start width 900
  door id=inner at (4800,2700) width 900 wall partition swing out
  furniture island id=f at (4500,2500) size 1800x900
}
```

- **Actual:** the hint says to widen "side" to `width 760`, "which lets the walk clear the 700 mm minimum". After that the
  warning for "A" is still there: "From the main entrance the walk to "A" squeezes to 200 mm and stops there".
- **Expected:** the first message also names the island in the inner doorway, or the hint does not promise.
- **By hand:** the island covers x 4500 to 6300 and y 2500 to 3400. The inner door is at x 4800, y 2250 to 3150, so 650 of its 900
  are covered before and after the change. The second message is right; the first left it out.
- **Since:** 1.90.0 or earlier.
- **Known?** No card found.

### 6 · Already on the list, with a worse case · A 325 mm slot is read as 700 mm, or as shut, by which way the plan is turned

```arch
plan "S" {
  component c() {
    room id=a at (0,0) size 3950x3270 uses living label "A"
    room id=c at (0,3270) size 3950x3500 uses office label "C"
    walls from rooms exterior 300 partition 150
    door id=o0 on a.top at 850 from start width 900
    door id=o2 at (1510,3270) width 800 wall partition swing out
    furniture sofa id=f2 at (490,3670) size 1850x300
  }
  place c() as k at (0,0)
}
```

- **Actual:** `describe` gives room "C" a `bottleneckClearWidthMm` of 700 and `lint` is silent. Under `rotate 90`, `rotate 180`
  and `mirror y`, `W_PATH_TOO_NARROW` says the walk "squeezes to 400 mm and stops there".
- **By hand:** the wall's face is at y 3345 and the sofa's at y 3670. The sofa is wider than the door at both ends, so the
  only way on is a slot of 325 mm. Shut is the right answer.
- **How often:** of 468 random slots under 400 mm, 92 change their verdict with the page. Of 717 from 400 to 699 mm, 710 are read as
  passable every way round.
- **Since:** 1.90.0 or earlier.
- **Known?** The cause is. Walls carry no body radius in the walking grid, RM9.984 and RM9.1000 (RM-D485) will count them and
  the furniture, and `docs/analysis.md` says a turned plan can move by a cell when its rooms are not a whole number of cells. That
  the move can turn silence into "no route" is not written there. This plan would do as a test for those cards.

## Seen, not counted

- `repair` can list one piece twice under `unresolved`, once for the wall and the neighbour it meets and once for its
  stools. Both lines are true.
- A `move` hint for a shape in a doorway can bring `W_FURNITURE_WALL_COLLISION` (19 of about 840 applied). In 10 there is no
  clear place. In the other 9 the clear place seems to be outside the building or beyond another wall; two of them were worked out by hand.

## What agreed

- **Against 1.91.0:** 653 compiled plans from two generators. New warnings are of the kinds the changelog announces
  (garage width, windows that look indoors), and `W_BOUNDARY_NO_WALL` goes in 7. Their kinds were compared, not each plan.
- **Turns, mirrors, components, levels, Plan JSON:** about 740 plans. Apart from findings 4 and 6 only
  `W_ANNOTATION_OVERLAP` changed, on pages that are not square.
- **Enclosure to wall faces, by hand oracle:** 2,000 plans. Both rules gave the oracle's answer except for finding 2, and for 11
  plans with two demolished lengths and a gap between them, which are read as one open run on purpose. Every wall a
  hint asked for closed the gap.
- **Garage width:** 3,000 plans against the oracle, and 1,000 against the clear size `dims auto rooms clear` prints.
  Verdict and figure agree.
- **Daylight:** 3,000 plans. `lint`, `suggest` and `validate --intent` agree with each other on which rooms have a window.
- **`suggest`:** about 1,000 plans with the first choices pasted, and 272 under five profiles and inside a level. Everything compiled. None
  of the warnings the changelog says are gone came back, and no first choice was worse than that of 1.91.0.
- **`repair`:** 212 plans, the same output as 1.91.0, stable when run again and after Plan JSON.
- **`fix` and `transform`:** 315 plans with hard constraints. None that held was broken, no plan stopped compiling, and no
  report claimed a file it had not written.
- **Plan JSON warnings:** every number changed in 149 plans, and sampled numbers in 529 repository plans. Only the
  derived fields the reference lists, and `version`, are dropped in silence. 2,200 edits to dimensions written by loops were kept.
- **Curved and stepped outlines:** 1,200 outlines written as one wall, two, reversed, and edge by edge print the same overall
  figures, but for three that cross themselves. Inner walls, garden walls, columns and furniture added to 800 of them moved nothing else.
- **Hints:** about 1,000 applied in 480 plans (missing fixtures, swing, `pocket`, widen, extend a wall, rotate, window walls). Besides findings 3
  and 5, the new warnings they brought were about neighbours, which the hints do not promise.
- **Schedule, title and legend on 119 sheets:** the words in the SVG, the PDF and the DXF are the same, apart from the scale bar's
  "0" and "1m" in the DXF. Tags match openings one to one.
- **3D:** 800 plans with windows in curved walls have a sill and a board at each window, apart from two whose openings overlap. 300 mono-pitch roofs give the
  levels worked out by hand.

## What was not done

- PDF and DXF were read as text, not opened in a viewer or a CAD program. No drawing was judged by eye.
- Windows and macOS, the Python package, the playground, the MCP server and the published packages of this batch were not tried.
- The vitest suites, e2e and benchmarks were not run; they are CI's.
- Stools with other exits than `describe`, `lint` and `suggest`, and imported files, were not tried.
