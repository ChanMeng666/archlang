# Doors and windows measured to the nearer jamb

**Status** Draft · RM9.757 · Design for discussion

## For the surveyor

Hook the tape on the inside corner. Read the distance to the first edge
of the opening. Then measure straight across it. That first edge is the
**near jamb**. It can be on either side of the door, wherever the hinges are.

Here is how you could write the kitchen door in
[the survey](https://github.com/ChanMeng666/archlang/issues/2613#issuecomment-8187533761).
**This is a proposal. The two lines below do not work in ArchLang yet.**
Use either line on its own.

```arch static
door on w_kuecheflur at 244cm from face start to jamb width 84cm swing out hinge near end
door on w_kuecheflur at 280cm from face start to jamb width 84cm swing out hinge near end
```

- **Use 244 cm if that is what the tape says.** `face start` means the
  face of the wall you touch at the start of the kitchen partition.
  `to jamb` stops the tape at the first edge. Change the width and that
  edge stays put.
- **Use 280 cm to keep the door where it is in the drawing.** The
  partition in [the plan](https://github.com/ChanMeng666/archlang/issues/2608)
  already starts at the inside face. The extra 36 cm in
  `at (244cm +36cm +84cm/2)` puts the first edge 280 cm from that face.
  The two readings put the door in different places. Keep the original
  line until you know which distance you want.

On a single straight wall you drew, `start` is where you began drawing
it. On a room edge, start at the left or the top of the page. Use `end`
to measure from the other end. For a shared door, you can name the side
of the room where you started.

```arch static
window id=sky on a.top at 600 from face end to jamb width 1200
door id=d between a and b at 800 from face a.top to jamb width 800
```

Those two examples use millimetres. If the wall ends in the open, hook
the tape on the end itself and write `from end to jamb`. Leave out
`to jamb` **and** `face` for the old measurement to the middle.
Nothing in an existing drawing moves.

Start with horizontal and vertical walls. If you drew a whole outline
as one wall, name a straight room edge. You cannot name the whole
outline or a wall with a bend. Keep measuring to the middle on curves
and slopes. If a curved or sloping wall meets the end of your straight
wall, leave out `face` and measure from the end itself.

---

## Technical appendix

### What the compiler can check today

The controls below use [main at b92e0bc14](https://github.com/ChanMeng666/archlang/commit/b92e0bc14d3dad9910012b98ecbd88e934f0fcdc).
I ran today's **centre** forms through the source compiler. I read points
and widths from `planToJson().json.openings`, wall segments and junctions
from `resolvePlan` and `standingJunctionSpans`, relations from `describe`,
diagnostics from `compile` and `lint`, and printed spans from the Scene.
Jambs below are centre ± half the nominal width, in mm. Neither `to jamb`
nor RM9.700's wall `face` parses on this revision. The proposed lines
state the results a future compiler must match.

#### The extra half wall

In the complete #2608 source, change only the kitchen door's `at` expression.
Its partition runs from `(720,2660)` to `(4520,2660)`, thickness 200.
The west wall is 720 thick on `x = 360`. Its face towards the door is
`360 + 720/2 = 720`. The two meeting walls occupy `[−720,0]` and
`[3800,4010]` along that partition, measured from its own start.

| Reading | Today's `at` expression | Offset to centre | Centre | Jambs on x | Gap from west face |
| --- | --- | ---: | --- | --- | ---: |
| As filed | `(244cm +36cm +84cm/2)` | 3220 | (3940,2660) | 3520–4360 | 2800 |
| Same drawing | `(280cm +84cm/2)` | 3220 | (3940,2660) | 3520–4360 | 2800 |
| Tape reading | `(244cm +84cm/2)` | 2860 | (3580,2660) | 3160–4000 | 2440 |

The first two produced identical SVG. All three versions join `flur` and
`kueche`, with `hinge right` and `swing out` after resolution. In the
third, change `84cm` to `94cm` in both the expression and `width`.
The centre becomes `x = 3630`, the jambs 3160–4100. In the proposed form only `width`
changes. As a separate control start the partition on the west **axis**
at `(360,2660)`. Now the original sum is right for the tape reading.
The offset is 3220 and the centre is again at 3580.

#### A window and a shared door

Here is a complete control that works today. All three alternatives
below must put the window and shared door here. The kitchen door uses
the first plan, separately.

```arch static
plan "Tape" {
  units mm
  dims auto all
  schedule openings sizes
  room id=a at (0,0) size 4000x3600
  room id=b right-of a size 4000x3600
  walls from rooms exterior 200 partition 100
  window id=sky on a.top at (50 + 600 + 1200/2) from end width 1200
  door id=d between a and b at (100 + 800 + 800/2) from a.top width 800
}
```

The top wall runs from 0 to 8000. Room `a` ends at 4000, at a T with
the partition. Its face towards `a` is at `4000 − 100/2 = 3950`.
Go back 600 to 3350, then across 1200 to 2150. The window centre is
`(2750,0)`. The shared run goes down from `(4000,0)` to `(4000,3600)`.
The top wall's lower face is at `y = 100`. The door starts at 900 and
ends at 1700, with `centreline_at` equal to `(4000,1300)`.

### Three ways to record the same survey

**A. Finish an offset with `to jamb` (recommended).** `face` qualifies
the starting line. `to jamb` says where to stop.

```arch static
door on w_kuecheflur at 244cm from face start to jamb width 84cm swing out hinge near end
window id=sky on a.top at 600 from face end to jamb width 1200
door id=d between a and b at 800 from face a.top to jamb width 800
```

**B. Give the gap its own clause in place of `at`.** This reads well
beside `width`. It adds a second way to start a position, including on a
wall where `at` is required. Every parser, completion, rewrite and error
for a missing or repeated position needs to know that `gap` competes
with `at`. A room's `gap` already measures a different distance.

```arch static
door on w_kuecheflur gap 244cm from face start width 84cm swing out hinge near end
window id=sky on a.top gap 600 from face end width 1200
door id=d between a and b gap 800 from face a.top width 800
```

**C. Convert once in an editor.** Pick the face, enter the gap and width,
and insert these lines. They work today and cost no compiler bytes.

```arch static
door on w_kuecheflur at 2860 width 84cm swing out hinge near end
window id=sky on a.top at 1250 from end width 1200
door id=d between a and b at 1300 from a.top width 800
```

Widen the shared door to 1000. C leaves its centre at 1300 and the near edge
moves to 800. A and B keep the edge at 900 and move the centre to 1400.
Instead, keep width 800 and thicken just the top wall from 200 to 300
(an authored wall along the full top). The measured door's centre moves
to 1350. C loses both dependencies and offers nothing to someone
typing a plan outside the editor. A keeps the existing `on` and `between`
grammar and the expression slot. It also keeps the two decisions separate.
A surveyor can have measured to a jamb from a set-out line.

### The two ends of the tape

Add one position to `door`, `window` and the cased `opening`. Keep the
existing restrictions on their hosts. In particular a window cannot be
`between` rooms and `open between` still takes no position.

```text
at <distance> from [face] (start | end | <room>.<edge>) to jamb
at <distance> from <opening-id>.(start | end) to jamb
```

The second line can ship later. The dot belongs to the name, as in
`sky.start`. Keep the old [position rules](../../../language-reference.md#openings-by-relation)
for every old spelling. Read the length expression once with the current
units, bindings and parenthesised modulo rules. Require a finite,
non-negative gap and the usual positive opening width. The width is the
full cut, even on a double or sliding door. Report a negative gap at
the length with `E_OPENING_DATUM`. Retain `E_NON_FINITE`,
`E_OUT_OF_RANGE` and `E_OPENING_WIDTH` for their existing causes.

Take a coordinate `s` increasing along the run. Let `q` be the hook of
the tape, `u` its direction (+1 or −1), `g` the gap and `w` the width.
Resolve in the opening's own frame.

```text
first jamb = q + u × g
far jamb   = q + u × (g + w)
centre     = q + u × (g + w/2)
```

Sort the two jambs only to check the occupied interval. Keep `u` for
hints. No hinge, swing, leaf, compass bearing or choice of host drawing
direction on a room edge can change which jamb was measured.

| Origin | Where the hook goes and which way to read |
| --- | --- |
| `start`, `end` | On a named wall use the first or last **resolved centreline** point and walk inwards. On a room edge or a shared run start at smaller x or y, end at larger, and walk inwards. |
| `a.top` and the other room edges | Use the existing datum line, including for a room sized with `clear` (ADR 0039). On a relation it must meet a run end perpendicularly. Walk into that run. On a named wall require one crossing and walk in the wall's written direction, as `hostedDatumDistance` does. To walk back from its last point write `end`. |
| `face` before either of those | Hook on the face towards the direction of travel. Several walls can give the same reading. On a room relation this is the clear face towards the run. A short stub drawn to that face can have **zero** distance from its own endpoint to the face. |
| `sky.start`, `sky.end` | Use an opening already placed in the order below. Take its smaller or larger station **in the target run's coordinates**. Walk outwards towards start or end respectively. Its width is already accounted for. |

For example, `at 800 from a.top to jamb` puts the shared door's centre
at `y = 1200`. Add `face` and it is 1300. Keep `face` and change
`a.top` to `end` or `a.bottom` and it is 2300. Today's `at 800 from a.top`
puts it at 800. These are four distinct instructions.

#### Finding a face without choosing a wall for the author

1. Use the existing room, datum and run selection first. On a pair with
   several shared runs, only a room edge meeting exactly one run at an
   end can disambiguate. Strip `face` for that test. A bare end or a
   referenced opening cannot select a run. Keep `E_OPENING_HOST_AMBIGUOUS`
   for an unresolved choice and `E_OPENING_DATUM` for an edge that misses.
2. For `face`, find the segment along the run at the **unshifted** mark,
   looking just into the direction of measurement. Use interval endpoints,
   without moving the mark by a sampling distance. Require one supporting
   segment there. For `on a.top` this may be part of a longer wall, or
   the edge may have several wall bodies. The supporting segment need
   not be the body on which the final span lands. If no segment continues
   from the mark, there is no face reading there. Report a missing or
   ambiguous support as `E_OPENING_DATUM` when the host itself exists.
3. In `src/opening-junctions.ts` use the meeting intervals in
   `standingJunctionSpans`, projected into `s` as in `hostFit`. Keep
   perpendicular straight wall bodies whose closed interval contains
   the mark (the existing `JUNCTION_EPS` comparison). Exclude only the
   supporting **segment** of the host. A perpendicular return of that
   same wall counts at a corner. Exclude demolition and a wholly voided
   `open between` boundary, even where a free-end check retains it for
   nib purposes. A narrower void still leaves wall at the ends. A drawn
   cap alone supplies no new datum.
4. For each eligible interval `[lo,hi]` take `hi` when measuring forwards
   and `lo` when measuring backwards. **Require one face coordinate, however
   many walls supply it.** No candidate means a missing face. Treat the
   coordinates as equal if `max − min ≤ JUNCTION_EPS`. A larger spread
   means an ambiguous face. Within tolerance use the maximum for `q`
   going forwards and the minimum going backwards. This gives the same
   result in either wall order. At an interior room datum on a named
   wall, take the face ahead along the written direction. This uses
   the **meeting** wall's thickness. An oblique or curved meeting at the
   mark makes a face measurement unsupported, even if a square wall also
   meets there. Distant curves have no bearing on it.
5. Find the centre and reapply the existing host rules to the **whole**
   span. `between` needs one body on the shared run. An edge needs
   one exterior body under the span and no competing body. Keep the
   checks for a demolished host, an open pair, a partition on an exterior
   edge and a span straddling a split. A different body under the span
   never changes the origin. Test every meeting wall for the nib.

**A corridor junction.** In the [`Mixed` example](../../../language-reference.md#walls-between-and-around-rooms),
the partition between `living` and `bed` ends at `(4000,3000)`. At the hall,
walls `q` and `r` each give the interval `[2950,3050]` on y. The same two
intervals appear with `walls from rooms exterior 200 partition 100` in
place of the four walls (omit `k`, which names `q`). Both readings start
at `y = 2950`. For `d`, `at 350 from face end to jamb width 800` reaches
2600 and puts the centre at 2200, just as today's `at 800 from end` does.
Add `{ between bed and hall thickness 200 }` to the derived walls and
one interval becomes `[2900,3100]`. Now the two faces disagree, 2950
and 2900. Refuse the face reading.

**Grid.** With `grid 0` allow half units, so width 801 at a gap of 800
from `face a.top` gives `y = 1300.5`. With a grid, use the resolved walls.
For this form report `E_OPENING_DATUM` if the existing snap would change
the written width or the calculated centre. Compare against the raw
width before the element hands its snapped width to `resolveOpeningLead`.
Show the requested and snapped readings. For example, on `grid 50`,
today's `at 1275 from a.top` gives 1300. With width 800 a requested gap
of 775 would become 800. The nearest gaps on this grid are 750 and 800
(centres 1250 and 1300). Offer those after checking the fit. A finer grid
or `grid 0` can change other coordinates throughout the plan. Never change
it as a local fix. Keep all existing snap paths, including `at corner`.

#### Controls for both ends

Each row is a separate placement. These are ordinary centre forms for
the controls. The measurements in the middle column are proposed.

| Wall or run | Hook, gap and width | Today's `at` and resulting centre |
| --- | --- | --- |
| Kitchen T, west wall runs through | `from face start`, x 720, +2440, width 840 | `2860` → (3580,2660) |
| Same partition, opposite T on the 210 wall at x 4625 | `from face end`, x 4520, −520, width 840 | `940 from end` → (3580,2660) |
| Room `a`'s top, left corner | `from face start`, x 100, +600, width 1200 | `1300 from start` → (1300,0) |
| Same edge, right T inside the long exterior wall | `from face end`, x 3950, −600, width 1200 | `1250 from end` → (2750,0) |
| Same T with partition 200 instead of 100 | `from face end`, x 3900, −600, width 1200 | `1300 from end` → (2700,0) |
| Free wall `f` drawn (4000,0) to (0,0), thickness 200 | `from start`, x 4000, −600, width 1200 | `1200 from start` → (2800,0) |
| Same wall, other free end | `from end`, x 0, +600, width 1200 | `1200 from end` → (1200,0) |

On `f`, a room with right edge at 4000 gives the same first result
with `at 1200 from a.right`. Neither free end supplies a `face`.
A wall can be measured without a closed room.

#### A wall written by its face

Take the clockwise shell in [Rooms from a point and walls measured by a
face](rooms-and-walls-by-face.md#for-the-surveyor), without the room.
Compare the measured shell with its centreline control.

```arch static
wall id=top exterior thickness 720 face left { (0,0) (7520,0) }
wall id=east exterior thickness 660 face left { (7520,0) (7520,8000) }
wall id=base exterior thickness 720 face left { (7520,8000) (0,8000) }
wall id=west exterior thickness 720 face left { (0,8000) (0,0) }
```

```arch static
wall id=top exterior thickness 720 { (360,360) (7190,360) }
wall id=east exterior thickness 660 { (7190,360) (7190,7640) }
wall id=base exterior thickness 720 { (7190,7640) (360,7640) }
wall id=west exterior thickness 720 { (360,7640) (360,360) }
```

Finish RM9.700's corner conversion first. Discard the written face as
an opening datum. On `top` the run is 6830 long, the clear faces at
`x = 720` and `7190 − 330 = 6860`. Use a window
of width 1200 with gap 600, once from each end.

- From `face start`, `at 1560 from start` gives centre `(1920,360)`,
  jambs 1320–2520.
- From `face end`, `at 1530 from end` gives centre `(5660,360)`,
  jambs 5060–6260. Reverse the top run and use `from start` with
  the same offset. It gives the same point.
- On the kitchen partition RM9.700's `face left { (720,2560) (4520,2560) }`
  with thickness 200 gives the axis `y = 2660`. Neither end is a paired
  exterior corner. Both T readings in the table still apply.

The existing `at center` and `at 50%` on `top` both gave `x = 3775`,
the midpoint of 360 and 7190. With `axes { x at 0, 2750 }` the window
on `a.top` at `axis 2` gave `x = 2750`. Axes still locate centres.

#### Measuring from an opening already placed

Add `window id=next on a.top at 400 from sky.start to jamb width 800`
after `sky`. Project its source window's jambs, 2150 and 3350, onto the
room edge. From 2150 walk towards the start to 1750. The second cut is
950–1750, centre `(1350,0)`. Today's `at 1350 from start` puts it there.
Measuring the other way from `next.end` would recover `sky` if `next`
were written first. Never infer which opening comes first from its
coordinates.

**Placement order.** Use the existing passes in `src/elements/defs.ts`
and `resolveGroup` in `src/ir.ts`. The compiler places doors first, then
windows, then cased openings. Within a kind, “earlier” means earlier in
expanded source order. The order of rows in an export does not decide
which jambs are available.

| Opening being placed | May measure from |
| --- | --- |
| `door` | An earlier door |
| `window` | Any door, or an earlier window |
| `opening` | Any door or window, or an earlier cased opening |

For example, replace the two openings in `Tape` with these lines.
The door is written last but placed first. Its jambs are 950 and 1750.
The window starts at 2150 and its centre is 2750. I checked both source
orders with today's `at 1250 from end` for the window.

```arch static
window id=sky on a.top at 400 from entry.end to jamb width 1200
door id=entry on a.top at 1350 from start width 800
```

The reverse dependency would give the same points on paper. Refuse it
at `from sky.start` with `E_OPENING_DATUM`. The window has yet to be
placed when the door needs it, even though it is written first.

```arch static
window id=sky on a.top at 1250 from end width 1200
door id=entry on a.top at 400 from sky.start to jamb width 800
```

Require a unique explicit id in this expanded group on this storey.
Both cuts must be on the same straight host segment and the referenced
cut wholly on the target run. Reject a corner pair, a refused or
generated cut, a different host, level or instance, and a name that
identifies several expansions. A reference local to a component works
in each copy.

If the placed openings have no match, check the ids declared in the
same group. `assignIds` runs on `grp.entries` before placement, so it
already sees `sky` when the door asks for it. A declared but unavailable
or unusable id gives `E_OPENING_DATUM`, including a self reference or a
cut still to be placed. Only an unknown id such as `skyy` gives
`E_UNKNOWN_REF`. A cycle fails at the first unavailable jamb. Never
defer a read or retry a placement. Keep the existing overlap and mullion
checks on the finished set. An anchor is a physical jamb.

### Parsing and scope

- In `src/attach.ts` recognise a new `AttachPos` variant only after a
  length and `from`. Look for the **pair** `to jamb` before the opening's
  trailing clauses. Read `face` as a modifier only with an endpoint or
  room edge followed by that pair. Require the same suffix for an opening
  reference. Diagnose incomplete new forms at the missing word. No changes
  to the lexer, global `KEYWORDS`, reserved names or statement starts.
  Keep expression and reference spans, and print through `attachPosStr`
  in `src/statement-print-placed.ts`. Accept the survey's line breaks.
- `let to = 1000`, `let face = 200`, `let jamb = 150` and
  `window on w at to + face + jamb from start width 800` compile today
  on a wall from `(0,0)` to `(4000,0)`. The centre must stay at 1350.
  Test assignments, calls, ids, dotted names, the room or wall ambiguity
  check and `hinge near end`. A new word must never eat the next statement.
- `at (x,y)`, a bare wall distance, percentages, `center`, omitted window
  positions, `axis 2`, `axis.2`, `corner`, and every existing `from`
  retain their grammar. None accepts `to jamb` except the length with
  `from`. Mixing alternatives or repeating a clause is a parse error.
  `50%` on a room edge still gives `E_OPENING_DATUM`. Keep rejecting axis
  arithmetic. `open between … at` remains a parse error even though
  `src/elements/walls-from-rooms.ts` shares the position parser for advice.
- Initially support one open, straight horizontal or vertical segment on
  a named wall. Reject `on <wall>` for any polyline with multiple runs
  or a closed ring, including a hand-drawn exterior with `close`.
  A room relation (`on <room>.<edge>` or `between`) needs one straight
  segment under the opening. It can belong to a hand-drawn, `around`
  or derived ring if the usual host checks pass. At `a.top` the return of a
  hand-drawn 200-thick shell at x = 0 gives the same x = 100 hook as
  the derived shell. Reject a slanted or curved target or reference
  with `E_OPENING_DATUM` and suggest the existing centre form.
  On an arc a window spans arc length. A door can have
  parallel jambs (ADR 0018). A single half-width rule would mislead.
- Resolve before `transformElement` (ADR 0016). Rotate or mirror the
  finished result, including its handedness. Put the two-room control
  inside `component flat()` with the sheet settings left out. At `(5000,5000) rotate 90` the window and
  door centres are `(5000,7750)` and `(3700,9000)`. At
  `(20000,0) mirror x` they are `(17250,0)` and `(16000,1300)`.
  Both read the same local gaps. Preserve the visibility of descendant
  walls, and never borrow a face from a parent or sibling.

I also compiled the shared-door control on two storeys with the same
local ids, with the labels empty and Chinese, with identical Chinese
labels, and with an extra vertex at `(2000,0)` on `a`'s top edge. In
that last control, use the same rectangle as a polygon and place `b`
at `(4000,0)`. The centres stayed at `(2750,0)` and `(4000,1300)`.

### What to say when the measurement fails

Distinguish the wall carrying the opening from the wall the tape touched.
Keep `E_ATTACH_WALL_REF` for a missing or ambiguous named host,
`E_OPENING_NO_SHARED_WALL` for a missing relational host and the
existing host ambiguity rules. Point a **reference** error at the
`from` words. These are proposed messages and edits.

| Failure | Message and action |
| --- | --- |
| No meeting wall at `f`'s end | `E_OPENING_DATUM`. “There is no wall face at this end. If you measured from the end itself, write at 600 from end to jamb.” Verify the free-end placement above. |
| Different faces at the mark | `E_OPENING_DATUM`. “The wall faces are 100 and 150 mm from the start. Measure from the run start if you know the distance from that line.” Show one source location for each of two different coordinates where available. |
| Named polyline or closed outline | `E_OPENING_DATUM`. “This wall has more than one segment. Name a straight room edge or the two rooms it divides, or measure to the centre.” |
| Slanted or curved wall meets the hook point | `E_OPENING_DATUM`. “The wall at this end does not give a square face. If you measured from the end itself, use from end to jamb.” For a start or room mark, name that mark instead. |
| Door measured from `sky.start` | `E_OPENING_DATUM`. “Doors are placed before windows, so a door cannot measure from window `sky`. Measure the window from the door, or write the door's distance from start or end.” |
| New named-wall cut past a free end | `E_ATTACH_POS_RANGE`. “With width 1200, the largest gap from end is 2800. Try at 2800 from end to jamb.” A gap of 2801 on `f` puts the far jamb at 4001. |
| Relational door too close at the start | `E_OPENING_NIB`. “The gap from face a.top is 99 mm. Keep at least 100 mm. Try at 100 from face a.top to jamb.” |
| Same door too close at the other end | `E_OPENING_NIB`. “The gap from face a.top is 2501 mm. That leaves 99 mm at the far jamb. Try at 2500 from face a.top to jamb.” From the bottom the equivalent correction is `at 100 from face end to jamb`. |
| No position fits | `E_OPENING_NIB`. “Width 3300 cannot fit between these walls. At 100 from face a.top to jamb the widest fit is width 3200.” Offer no move at the original width. |

For the two-face case keep the two rooms and door, omit the window
and replace `walls from rooms` by
a partition on their shared run (thickness 100) and two exterior walls on
`y = 0`, from 0 to 4000 and 4000 to 8000, thicknesses 200 and 300.
The compiler's meeting spans are `[−100,100]` and `[−150,150]`.
`at 250 from a.top to jamb width 800` clears both (today `at 650 from a.top`).
Do not choose the thickest wall as a proxy for the tape. `open between`
needs the clear span across every wall and makes a different decision.

For an old named-wall placement the range check is on the **centre**.
On `f`, `at 3401 from end width 1200` compiled with
`W_OPENING_PAST_WALL_END`. `3400` cleared it. The full-span refusal
above applies only when a jamb is explicitly requested. Keep short
named-wall nibs as `W_OPENING_AT_JUNCTION`. In #2608 the entrance's
1010-wide cut runs from 3390 to 4400. It has 120 to the partition at
4520, short of the 360 required by the 720 host. The measured gap is
`3390 − 720 = 2670`. If a move is wanted, `at 2430 from face start to jamb`
gives 3150–4160. I tried today's suggested `at 3295` in the house and
the warning cleared. The survey records an existing door. Never move it
just to clear the warning.

On relations keep `max(100 mm, host thickness / 2)` from
`src/opening-junctions.ts` and `nibFault` in `src/opening-relation.ts`.
Keep the cased opening's flush exception (through 0.5 mm), the rule for
a wall inside the span, and the run and body limits. A bare end has no
imaginary meeting wall. No profile changes a compile refusal.

**Replaying the hints.** The shared door's permitted interval for width
800 runs from gap 100 through 2500. Today's `at 599 from a.top` failed
and `600` passed. `3001` failed and `3000` passed. From `end`, `599`
failed and `600` passed. With width 1000 the first pair becomes 699
and 700. The cased opening at 500 and 500.5 passed, at 501 failed.
For a gap of 100, width 3300 puts the centre at 1850 and fails,
width 3200 puts it at 1800 and passes. **Recompute the centre when
suggesting width.** Today's fixed-centre advice at 1850 gives 3100.
That is the wrong question when the near jamb is fixed.

Turn each candidate centre `c` back into `g = u × (c − q) − w/2`.
Keep the author's origin, direction and unit where exact. Check the
printed expression again, including grid, body, nib, neighbours, pocket
run and the spaces joined. At a fixed gap, take the distance from the
first jamb to the next legal limit for width. Suppress a number unless
the new placement survives. Never replace a shared expression with one
iteration's value. Treat a move as advice requiring a choice (ADR 0011).
A pasted edit must clear its stated fault.

### What survives downstream

| Reader | Contract |
| --- | --- |
| Resolver and `describe` | In `resolveOpeningLead` share the distance conversion across the three kinds. Store the ordinary centre and host. Keep the local anchor, direction, source spans and supporting ids beside the resolved element. Never mutate the memoised AST. Named walls keep `placement: "attached"`. Room forms keep `"relational"` and print the full measured `relation`. Preserve `centreline_at` on `between`. Named walls need no new summary key. Access, clear width, circulation (ADR 0008), net areas, joins, exports and 3D use the same geometry as the centre control. |
| Plan JSON and `fmt` | Preserve the expression in source. Use the existing `relation.at` string for portable relations, substituting the evaluated gap for a binding that will not travel. Keep the suffix in that substitution. Check the real parser probe in `src/plan-json/from-json.ts`. Keep the existing coordinate export for named attachments and flattened instances. If an anchor cannot travel, report the loss and export the resolved point. Round-trip host, width and both jambs. |
| `edit`, `depends`, `impact` | Keep `edit`'s root room width restriction. Track gap and width expressions, room edges, host, each contributing wall's thickness (even for equal faces) and referenced opening through `statement-reads.ts`, `placement-written.ts` and `depends.ts`. Recompile both drafts. Compare actual jambs and hosts for locks (`src/impact-geometry.ts`), including the case where another wall becomes eligible. |
| `transform --scale` | Refuse every `to jamb` position, including those without `face`. Report the line and explain that scaling the gap while width and wall thickness stay fixed would misplace the opening. Suggest writing the equivalent centre first. Follow RM9.700's wall `face` refusal in `src/cli/transform.ts`, including dry runs. Return `unsupported` with `wrote: false` and no rewritten source. |
| `diff` | Keep opening pairing, resize, rehost and space changes. Compare the host and relation lead independently of the offset. A centre rewritten to its equivalent gap on the same host is no move. Today's `diffOpenings` has no move-only row. Use `impact` to see a shift along an unchanged wall. |
| `lint`, `fix`, `repair` | Retain `W_OPENING_AT_JUNCTION`, corner, overlap, mullion, pocket and connector checks. Share the inverse above between `leadOf`, `legalText`, `placeClause` and other move hints. Never patch a centre into a gap span. Keep furniture repair working around the resolved opening. No new automatic door move. |
| LSP and editors | Offer `face` and `to jamb` only where legal, complete only visible jambs available in placement order, support rename and go-to-definition, and distinguish arrival edge and hinge in hover. Pull hints back into the local frame. Suppress edits across files, in loops or repeated placements without a unique source fix. Test non-ASCII text before the edited span and protocol ranges. |
| Schedule and dimensions | Keep the cut width and handing. The control prints `D01 80` and `W01 120` with table widths 800 and 1200. `dims auto all` reads outside corners and jambs, so the top chain is `2250 + 1200 + 4750 = 8200`. On the unequal shell measured from the east it is `5060 + 1200 + 1260 = 7520`. The last 1260 includes the 660 wall. Do not substitute the 600 tape reading or change `dims auto walls`. |

**Why refuse scaling?** Take `sky` alone in `Tape` with `at 1250 from end`.
Today's `transform --scale 2` doubles that distance to 2500. Room `a`
now ends at 8000. The partition stays 100 thick and the window stays
1200 wide. The centre is at `8000 − 2500 = 5500`. Doubling just the
measured gap from 600 to 1200 gives `8000 − 50 − 1200 − 600 = 6150`,
**650 mm too far right**. I checked the latter point with `at 1850 from end`
on the scaled plan. Even without a face, half the width stays fixed.

#### Work and output bounds

This draft adds no runtime work. For implementation, guard
every new pass by the presence of the form. Keep old evaluation steps and
the limits in ADR 0022. Count work before allocation, including each
candidate, list item and string copy.

- Per face reading, pay for the visible wall points before building
  segments. Scan the segments and the resulting meeting intervals once
  each, reusing the host fit where possible. With `F` readings and `S`
  segments this costs `O(F × S)` for straight runs. Include the existing
  extra scans for carried-on ends and curved obstacles. Keep only the
  minimum and maximum face coordinates and their sources for diagnostics.
  Retain and charge each contributing id for dependencies. No pairwise
  face search.
- Index declarations as `assignIds` visits `grp.entries`. Record placed
  openings as each kind resolves. Charge each insertion and each lookup
  of a placed opening. On a miss, also charge the declaration lookup.
  No extra pass or per-miss scan. The extra work is linear in group
  entries and references. Never copy the chain into a relation, a
  diagnostic or a dependency row.
- Each possible hint must pay for the full landing and neighbour check
  under `tryChargeAdvice` before constructing it. Keep at most one
  checked move per direction. If advice runs out, give the reason
  without a guessed number. Use the existing 80-character
  offset preview limit for each quoted name or expression. Check the
  length before copying. Elide a long one and omit any edit that needs it.
  Apply this guard to new hints only. For repeated relation text, charge
  the printed length before storing each row or reusing a shared string.
  Keep `MAX_DIAGNOSTICS` and the normal limit marker.
- Exercise `MAX_ELEMENTS` (5000 per storey), `MAX_EVAL_STEPS` (5000000)
  and `MODEL_RANGE_MM` independently. Generate long chains, a ring of
  references, many coincident candidates and a 60000-character argument.
  Record the largest admitted plan, actual visits, elapsed time and
  output bytes per new loop on the implementation card. Check the next
  over-budget case returns the catalogued error. No time-based limit.

### Language and embed budgets

At the revision above I ran `renderLlmSpec` with `SPEC_EXAMPLES` as in
`test/llm-spec-drift.test.ts`. The result equals the LF file and has
**29898 UTF-16 units**. `scripts/byte-caps.mjs` requires fewer than
30000, leaving **101**. Try this insertion immediately after
“required for a door.” on the door line of `scripts/gen-llm-spec.ts`,
including its leading space and no newline.

```text
 H/V: `at 600 from face end to jamb` (clear face to near jamb).
```

That string costs 63 units. H/V means horizontal or vertical. Count
[RM9.700 and RM9.702's reservations](rooms-and-walls-by-face.md#language-budget)
before spending the margin. RM9.700 adds 60 (29958 at `063d32e53`).
Reserve 40 for RM9.702's room line. That leaves one unit. With this
insertion the total is **29898 + 60 + 40 + 63 = 30061**. The strict cap
requires a saving of **at least 62**.

I tried these two cuts in memory in the text from `scripts/gen-llm-spec.ts`.
Keep the examples, generated lists and all error codes.

- Under “Start here”, replace the sentence beginning “Write rooms” with
  “Draw rooms (corridors too), derive walls and place openings by room.”
  Keep the following line. This saves 21 units.
- Keep `In` and the generated `ORDER_FREE_STATEMENTS` list with its final
  comma and space. Replace the rest of that line, from “the clauses after
  the placement” through the sentence about `describe --json`, with this
  single line. This saves 54 units.

```text
clauses after placement (door/window kinds too) can come in any order, once each (E_DUP_CLAUSE). Out of order, drop parentheses: `rotate (90)` reads as a call. Keys like `rooms[]` and `totals.floor_area_m2` come from `describe --json`.
```

The combined render is **29986**, leaving **13**. Keep the full grammar,
including opening references, in the language reference. Add no global
keywords. Re-render on integrated main for each card and keep the cap.

The document adds **zero runtime bytes**. For planning, allow roughly
**3 kB gzip** for the first compiler change. As a scale comparison,
I joined the existing `parseAttachPos`, `hostedDatumDistance`,
`placeCorner`, `nibMoves` and `attachPosStr` source sections, each up
to the next declaration of `isEdgeName`, `axisLine`, `partyWalls`,
`nibRefusal` and `atStr` respectively. TypeScript transformed together
with esbuild (minify, ES2022) gave 6576 bytes, 2914 with Node's default
`gzipSync`. For the jamb lookup and checks I appended the
sections from `readEdge` up to `hostedDatumDistance` and `registerOpenings`
up to `hostedSegment`. The same measurement gave 3419 compressed bytes
in all, **about 0.5 kB more**. These are estimates from similar existing
functions. Actual growth depends on how much code the new form shares.

The checked-in `playground/e2e/startup-chunks.baseline.json` records
309354 bytes at its last embed measurement and a 318000-byte ceiling.
Only a fresh build can establish today's free space. No playground
build was made for this note. `src/compile-path.ts` reaches the parser,
resolver and position printer. Keep editor, `describe` and lint work off
that path. Each implementing change must measure `npm run size:embed`
before and after on the same integrated base, including the compiler and
first-use paths. Recover space first if necessary. No baseline changes.

**First load.** In RM9.700 at `063d32e53`, `siteKeepsUrlFor` in
`playground/src/site-keeps-page.ts` also loads `site-keeps-core.js` on
the word `face` alone. A window with `from face start` would fetch the
wall reader on both the page and the embed. Narrow only the wall trigger
to `face left` or `face right` before a wall body. Keep the numeric prefix
case (`200face left`), whitespace and comments before `{`. A room datum
such as `from face left.top` must not count. Preserve the independent
`keep site` and terrain triggers. Check a cold start before the reader
has loaded. No opening alone should add that request.

### Decision record

**The owner approved the amendment of ADR 0028 §5 on 2026-12-30 (RM-D475).** It defines position forms,
the direction of a hosted offset and the refusal rule. This draft
changes no ADR; the PR of step B does. Insert the proposed text after the corner-window paragraph
in [ADR 0028](../../../adr/0028-rooms-primary-derived-walls.md) and fill in
the date of that PR.

```md
*Amended <date>:* On a single straight horizontal or vertical run, an opening
may finish a length offset with `to jamb`. Measure to the first jamb from
the stated origin. A named wall must be one open segment. A room relation
may select one straight segment of a closed wall. With `face` before an
end or room edge, use the face towards the opening. Exclude the supporting
segment itself. Require at least one standing perpendicular wall at the
mark. All eligible face coordinates must agree within `JUNCTION_EPS`.
Refuse an oblique or curved meeting there. The centre lies half the
nominal width farther along. Resolve in the author's frame after wall
placement. Refuse a grid change to the reading and a span outside its run.
Keep the relational nib refusal and the named wall's junction warning.
No opening slides to make it fit. All existing positions retain their meanings.

With `to jamb`, measure outwards from a named opening's `.start` or `.end`
(the first or last jamb in this run's direction). The opening must lie on
the same segment and wholly on this run. A door can use an earlier door.
A window can use any door or an earlier window. A cased opening can use
any door or window or an earlier cased opening. All references stay
within the group and storey. Earlier means earlier in expanded source
order within the kind.
```

No change to ADR 0039's room sizing or ADR 0027's areas. ADRs 0008,
0011, 0016, 0018, 0022 and 0031 still govern facts, edits, frames,
cuts, budgets and the resolved-plan interface.

### Independently mergeable cards

| Card and prerequisite | Scope and proof |
| --- | --- |
| A. Measure a straight run | Pure helper, no grammar. Feed it the actual wall intervals above. Check both jambs against independent endpoint arithmetic at both ends, with reversed runs, unequal corners, T contacts at the axis and at the face, a gap, an unclosed wall, the two hall walls in `Mixed` (same face passes, unequal faces fail), a return of the same ring, a redundant polygon vertex, a courtyard, a split exterior and fully or partly open boundaries. Treat `0.1 + 0.2` and `0.3` as one face in either order. Accept a spread exactly at `JUNCTION_EPS` and refuse one just above it. Remove the face conversion and the axis control must fail. |
| B. Read `to jamb` after A and owner approval | Land the ADR text, parser, resolver, printer, diagnostics, hint inversion, source readers, JSON, LSP, reference and generated language surfaces together for end and room origins. Reserve the final ADR paragraph for C. Test a named ring and polyline refusal, a room edge on an authored ring, a slanted meeting even beside a square one and both grid neighbours. Replay all centre controls and paste each suggested fix, then change the width and repeat. Test every rotation and reflection, two instances, an imported component, a loop, another storey, empty, repeated and Chinese labels, and the named-wall warning. Compare the old corpus byte for byte for SVG, `describe`, `lint`, compile diagnostics, Scenes and steps. |
| B (continued). Scaling and loading | In `test/cli-transform.test.ts` refuse `transform --scale` at 2 and 1.001 for `to jamb` positions with and without `face`, on walls, room edges and shared runs, including a component. Assert exit 2, line, reason, unchanged file and dry-run result. Keep a centre placement with `id=jamb` scalable. Keep the 5500 centre control and the 6150 counterexample. Narrow RM9.700's load trigger. In `playground/test/site-keeps.test.ts` check `siteKeepsUrlFor` returns `undefined` for `from face start`, `from face end` and room marks alone. Check `200face left`, `face right`, `keep site` and terrain still load the reader. Check the cold embed's requests. |
| C. Measure from a placed opening after B | Add the second grammar line and final ADR paragraph. Cover every cell of the placement table in both source orders, including the accepted and refused cross-kind examples, `sky.start` and the reverse construction. Check `sky` gives `E_OPENING_DATUM` for the door and `skyy` gives `E_UNKNOWN_REF`, charging both lookups in each case. Resize the anchor, reverse the host, rename the id, import and export. Reject unavailable, cyclic, repeated and cross-frame references. Extend B's scaling refusal to jamb references. Measure the long chain, diagnostic size and incremental embed bytes. Keep B's old-input law. |
| D. Pin the surveyed house after B and RM9.700 | Compare both shell spellings and both kitchen readings with explicit centre controls. Check both jambs, hinge, swing, host, access, the entrance warning, table, dimensions, 3D cuts and lock behaviour. Switch back to the centreline origin without compensating the half wall and the comparison must fail. Independent of C and of rooms inferred from walls. |

B can use ordinary centreline walls while RM9.700 is pending. If B lands
first, pin the no-load cases in B and narrow the trigger when RM9.700
integrates. Each card must leave unsupported forms visibly refused and
the examples for the forms it ships runnable.
