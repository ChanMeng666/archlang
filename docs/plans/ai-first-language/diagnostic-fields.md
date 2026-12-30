# Which diagnostic values still require reading English?

At commit `0fe8f452682b016419a080f7b83632ce65ddddff`, **575 of 1,318 items** in
diagnostic messages and hints had no corresponding value in either the diagnostic
output or a single `describe --facts` call on the same input. **627** required
that extra call. The diagnostic output itself supplied **116**.

The biggest gap was worktop length beside a hob. All 14
`W_HOB_NO_LANDING` reports gave two measured lengths and two requirements.
`rule.value` supplied 305 mm. The two lengths and the 381 mm requirement
accounted for 42 gaps. Twelve hobs had 0 mm on both sides. Two had 0 mm on
one side and 600 mm on the other. The hob rows describe windows and the gap
to a tall unit. They omit the two lengths of worktop.

| Where the item was found | Measured | Limit | Difference | Subject ID | Other ID | Total |
|---|---:|---:|---:|---:|---:|---:|
| English alone (G) | 236 | 94 | 73 | 133 | 39 | 575 |
| Diagnostic output (J) | 7 | 101 | 1 | 4 | 3 | 116 |
| Extra call to describe (F) | 246 | 23 | 0 | 216 | 142 | 627 |
| All | 489 | 218 | 74 | 353 | 184 | 1,318 |

Two distinctions matter when using these counts.

- **All 172 missing IDs came from inputs without a usable description.**
  Among the 651 diagnostics on describable inputs, every quoted ID was present
  in the output or a fact row. A reference can survive even when its target
  does not exist. Finding two IDs does not establish the relation between them.
- **73 of 74 differences required English.** The exception was a signed keep
  residual. A caller could sometimes calculate a difference, but calculation
  was outside the lookup counted here.

## The ten codes with the most gaps

Each column from M through O counts English-only items. M counts measurements,
L limits, D differences, S subject IDs and O other IDs. The last two columns
count all roles available directly or with one extra call. The order is by
descending gaps, then ascending code in code-unit order. All ten still have
gaps after the extra call.

| Rank | Code | Diagnostics | M | L | D | S | O | Gaps | Direct | Extra call |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | `W_HOB_NO_LANDING` | 14 | 28 | 14 | 0 | 0 | 0 | 42 | 14 | 0 |
| 2 | `W_OPENING_AT_JUNCTION` | 14 | 22 | 0 | 0 | 0 | 0 | 22 | 5 | 37 |
| 3 | `W_FLOOR_UNASSIGNED` | 5 | 11 | 5 | 0 | 0 | 0 | 16 | 0 | 14 |
| 4 | `E_ATTACH_WALL_REF` | 14 | 0 | 0 | 0 | 14 | 0 | 14 | 0 | 0 |
| 5 | `W_BOUNDARY_NO_WALL` | 10 | 11 | 0 | 0 | 0 | 0 | 11 | 10 | 21 |
| 6 | `W_STAIR_TOO_STEEP` | 2 | 0 | 9 | 2 | 0 | 0 | 11 | 0 | 8 |
| 7 | `E_LAYOUT_REF` | 5 | 0 | 0 | 0 | 5 | 5 | 10 | 0 | 0 |
| 8 | `W_PATH_TOO_NARROW` | 12 | 0 | 0 | 10 | 0 | 0 | 10 | 12 | 31 |
| 9 | `E_PARTITION_TOO_SHORT` | 2 | 2 | 2 | 0 | 2 | 3 | 9 | 0 | 0 |
| 10 | `W_FURNITURE_ON_STAIR` | 4 | 6 | 3 | 0 | 0 | 0 | 9 | 0 | 5 |

The ten account for 154 gaps. Their sources explain why counts differ even
between warnings with similar wording.

- At a junction the overlaps and distances to a jamb are missing. On four
  reports a hint also measures the longest clear stretch. The opening span it
  compares against is available separately. A room boundary has a similar
  split between the measured length of the gap and the 900 mm rule.
- For unassigned floor the report gives uncovered area, face area, coverage
  and the 95% limit. Four single enclosures have the same face area in
  `totals.gross_internal_area_m2`. The partitioned case has a 47.08 m² face
  inside a 47.47 m² storey.
- The three error codes in the table come entirely from catalog examples.
  Missing hosts and missing rooms often prevent a plan from resolving.
  `E_ATTACH_WALL_REF` includes secondary errors on other entries' fragments.
- The stair rows give the actual run and minimum run. The prose also gives
  the constraints on rise and going, required counts and shortfalls.
  The furniture warning measures the rectangle of overlap with a flight.
  A flight's dimensions alone do not give that overlap.
- The path warning gives a shortfall ten times. Eight widths come from
  `circulation.rooms[].bottleneckClearWidthMm` and four from
  `circulation.blocked[].widestWayInMm`. The two blocked walks with no gap
  print zero against the minimum without stating a difference.

## A closer look at the accessible WC

| Code and input | Direct limit | Measured in English only | Difference in English only | Subject in describe only | Other in describe only |
|---|---|---:|---:|---|---|
| `W_ACCESSIBLE_WC_SIDE_WALL` in `clearances/accessible-wc-pan-far.arch` | `rule.value` 500 mm | 1,175 mm | 675 mm | `wc_1` | `shell` |
| `W_ACCESSIBLE_WC_SIDE_WALL` in its catalog example | `rule.value` 500 mm | 1,400 mm | 900 mm | `wc_1` | `w` |

Both `lint` and `validate` produced the warning. Neither diagnostic carried
either ID, the measurement or the difference in its structured fields.
In the defect plan, `clearances.wcs[0].id` gives the assigned pan ID and
`walls[0].id` gives the authored wall ID. The two `sides[].centreline_mm`
values are both 400 with `by: null`. They answer the ordinary side-clearance
check, so they cannot supply the distance to the nearer wall for this rule.
The pan centreline is at x = 1,275 and the shell's inner face at x = 100.
Their separation is 1,175 mm, 675 mm beyond the maximum. This arithmetic
checks the reading independently.

## Inputs and counting method

I used the repository's CLI dispatcher and parsed its JSON stdout for each
command. The inputs were all 102 defect plans and 102 clean twins in
`test/defect-corpus/`, plus the `example` of every one of the 342 entries in
`ERROR_CATALOG`. The separate `fixed` snippets were outside this run.
No evaluation runs were read.

| Input group | Diagnostics after matching commands | With items | With gaps | Gaps | Direct | Extra call |
|---|---:|---:|---:|---:|---:|---:|
| Defect corpus including twins | 224 | 175 | 105 | 188 | 56 | 328 |
| Catalog | 1,195 | 342 | 221 | 387 | 60 | 299 |
| Total | 1,419 | 517 | 326 | 575 | 116 | 627 |

Of the 575 gaps, 253 came from errors and 322 from warnings. Looking at
the defect corpus alone removes all of the missing IDs. Its 188 gaps are
114 measurements, 31 limits and 43 differences.

A clean twin fixes its targeted defect and can still raise other warnings.
The catalog can likewise raise a different code or several codes. I counted
every emitted diagnostic on the included plans. In particular, 501 occurrences
of `E_DIV_ZERO` contributed no items. These frequencies describe this corpus
and its examples. They give no estimate of frequencies in user plans.

### Input preparation and coverage

- I kept complete plans intact and wrapped fragments in a millimetre plan,
  following `test/error-catalog-examples.test.ts`. A fresh directory held
  the test's `wing.arch` fixture. The commands used the example's named
  profile or headroom overlay where requested. Each catalog example ran as
  data, including the nine shell, host and API examples. The nine produced
  24 incidental parse and empty-plan rows with zero items. The tables exclude
  those rows. The script lists those inputs under `nonplans`.
- Seven examples were Plan JSON. I used `compile --from-json --json` and
  passed the CLI conversion's source to the other commands when available.
  `E_JSON_KIND`, `E_JSON_MIRROR` and `E_JSON_SCHEMA` produced no source.
  Only their compile diagnostics were available.
- 279 examples emitted their own code. The script lists the other 63 under
  `missing`. These include fragments needing more context, external modules,
  intent checks and other hosts. Among the 537 included inputs, 361 had a
  usable description, 173 returned source errors from `describe` and three
  lacked source. A refused description contributes no facts.
- Every command requested `--json`. The script accepts exits 0 and 2, requires
  a diagnostic array and stops on a malformed result. All 11 fact names in
  `DESCRIBE_FACTS` were requested together. I used the corresponding storey
  on multi-level plans and the adjacent storey for comparisons across floors.

| Command | Calls | Exit 2 | Raw diagnostic rows | Rows after removing nonplans |
|---|---:|---:|---:|---:|
| `compile` | 546 | 186 | 867 | 843 |
| `lint` | 543 | 182 | 1,292 | 1,277 |
| `validate` | 543 | 182 | 1,431 | 1,407 |
| `describe` (lookup only) | 543 | 182 | 854 | 830 |

Within one input I matched code, file, storey, instance, span, message,
hints and occurrence number in each command. Shared keys must agree.
I kept the union of the matching diagnostics' fields and used the matching
`validate.keeps` row when available. I retained multiple identical occurrences
within a command. In order, `validate` contributed 1,407 rows, `lint` added
none and `compile` added 12. A repeated copy in `next`, a catalog `fix` or
a description's diagnostics adds no observations.

### What qualifies as an item

The script records numeric candidates and quoted words from `message` and
`hints`, then classifies them by the English templates present at this commit.
The masks in the appendix consume numbers in reading order. They apply to
this revision's vocabulary and ordering. New templates need review.

- M includes reported inputs, observed sizes and counts. L includes operative
  bounds and required counts. D is a stated shortfall or excess, including
  a signed residual. A repeated statement of the same fact counts once per
  diagnostic. Two sides, endpoints under test or bounds can have the same
  value and count separately. A hint can supply a fact absent from the
  message, such as the extra worktop needed next to a fridge.
- I excluded incidental coordinates locating the object, storey and source
  indices, citations, reference examples, alternative profiles, enum choices
  and hypothetical positions or dimensions after a proposed edit. I also
  excluded syntax examples and unused settings such as the 1:50 scale
  without a paper size in `W_SCALE_WITHOUT_PAPER`. A measured
  quantity or an explicit bound on the present geometry still counts when it
  occurs in a repair hint. There is no inferred residual.
- S identifies the object under discussion. O identifies an obstacle, host,
  target or other participant. For symmetric lists I used the first object as
  S. For a named obstacle with an unnamed subject I counted O alone. The
  scope includes authored and assigned IDs, named instances, components and
  section marks. I used complete double-quoted or backtick-quoted identifiers.
  Room labels, category names, filenames, variables, unquoted names and names
  inside longer code fragments such as `on w1` are outside that convention.
  A repeated ID counts once in the same diagnostic.
- Direct matches take precedence. Of 116, 95 are rule values, seven are
  values in replacement text, six are overprint references, five are exact
  overprint texts, one is an instance, and two come from a matching keep
  (the target in the fixed expression and its signed residual). A scalar
  or a constrained expression inside a structured row can therefore count
  even if it takes parsing a number or clause. A location, `related[].message`,
  a fix title or a ruleset note supplies no structured measurement or ID.
- I matched the quantity to a relevant path and the printed precision.
  For example, a 1,500 mm window width cannot establish a 1,500 mm overlap,
  and a 300 mm approach depth cannot establish a 300 mm shortfall. The
  script records equal scalar paths on misses under `collisions` for review.
  It uses available IDs, labels and levels to narrow fact rows. For an
  unnamed object it can establish that a corresponding quantity occurs on
  that plan without proving a unique association. Extracting IDs alone
  cannot tell a caller which item to edit.

## Manual check of 20 diagnostics

I sampled diagnostics with at least one counted item. Within the 147 error
rows and 370 warning rows separately, I ranked each row by the lowercase
hex SHA-256 of the UTF-8 string `AF124/<input>/<row>`. The input is the
catalog key or the path relative to `test/defect-corpus/`. Row numbers start
at 1 in the matched order above, before dropping rows with no items.
I read the hashes in ascending order and took the first five distinct error
codes and the first fifteen distinct warning codes, keeping the first row of
each. This deterministic random order gives more coverage of the warnings
that report measurements. The sample tests classifications and does not
estimate a population error rate.

For each row I read the input, original message, hints, extra keys and fact
rows by hand. Rows 8 and 19 caught missed lookups. I changed the single-shell
and dependency lookups, reran the entire count and checked the same 20 rows
again. The former recovered four face areas, the latter one reference. The
table gives the final readings. In the evidence column, G means English only,
J direct and F a second call. Dimensions are in millimetres unless marked.

| Draw | Input and row | Emitted code | Manual evidence and verdict |
|---:|---|---|---|
| 1 | `E_DIAGNOSTIC_LIMIT` #501 | `E_DIAGNOSTIC_LIMIT` | Agrees. G limit 500. The preceding division errors do not provide a limit field. |
| 2 | `E_ROOM_ALIGN_AXIS` #2 | `E_LAYOUT_REF` | Agrees. G subject `b`, other `a`. The latter room was never declared. No description resolved. |
| 3 | `E_ROOM_POLY_DEGENERATE` #1 | `E_ROOM_POLY_DEGENERATE` | Agrees. Three collinear points leave G count 0, minimum 3 and assigned ID `room_1`. Empty summary totals cannot supply the vertex count. |
| 4 | `E_LAYOUT_CYCLE` #1 | `E_LAYOUT_CYCLE` | Agrees. G `a`. The other statement's `related` span has both names in prose alone. |
| 5 | `E_FURN_FLUSH` #1 | `E_PLACE_REF` | Agrees. G `wc_1`. The text `in bath` quotes a clause. The room has no separate quoted ID. |
| 6 | `W_STAIR_HEAD_VOID` #1 | `W_STAIR_UNMATCHED` | Agrees. F `s` is the down stair on level 2 in `clearances.stairs`. The word `dir` is a keyword. |
| 7 | `W_OPENING_NOT_DIMENSIONED` #1 | `W_OPENING_NOT_DIMENSIONED` | Agrees. F `window_1` in `windows`. The four coordinates locate the sloping wall. |
| 8 | `W_HEADROOM_NOT_DRAWN` #4 | `W_FLOOR_UNASSIGNED` | Corrected. The single shell gives (6 − 0.2) × (4 − 0.2) = 22.04 m² in F `totals.gross_internal_area_m2`. F also has `tub` and `w`. G 18.9 m², 14.2% and 95%. |
| 9 | `clearances/fridge-over-window-end.arch` #2 | `W_FURNITURE_OVER_WINDOW` | Agrees. F `clearances.tall_units[].windows[]` has 150 covered and width 1,200. F identifies `fridge_3`, `win_kit`, `shell`. G sill 900, even though a door has that width. |
| 10 | `W_STAIR_PAST_ROOF` #1 | `W_STAIR_PAST_ROOF` | Agrees. F `s` on level 2. The roof line at y = 900 and stair starting at y = 200 explain the G excess 700. |
| 11 | `W_FLOOR_UNASSIGNED` #3 | `W_HABITABLE_NO_WINDOW` | Agrees. F `rooms` gives `room_1` and 4.52 m² to centrelines. The net figure is 4.39 m². “Snug” is the label. |
| 12 | `clearances/wc-side-clearance.arch` #2 | `W_ROOM_MISSING_DEFINING` | Agrees. F `r_bath` in `rooms`. The 1,700 × 700 bath is a proposed addition. |
| 13 | `clearances/sink-opposite-dishwasher.arch` #1 | `W_FURN_CLEARANCE` | Agrees. F `catalogue_front_mm` 550 for the sink. G measured 300 and difference 250. The quoted categories differ from `kitchen_sink_1` and `dishwasher_5`. |
| 14 | `clearances/bed-undersized.arch` #1 | `W_BED_UNDERSIZED` | Agrees. G length 1,500 against 1,900, short 400. G width 700 against 750, short 50. No `rule` accompanies the combined warning. |
| 15 | `W_UNKNOWN_FURNITURE` #1 | `W_UNKNOWN_FURNITURE` | Agrees. F `grand_pianno_1` in `furniture`. The replacement `grand_piano` names a category. |
| 16 | `W_ALIAS_MATCH` #2 | `W_ROOM_NOT_ENCLOSED` | Agrees. G approximately 2,000 of unwalled perimeter. J `rule.value` is 300 and absent from the sentence. The headroom threshold 2,000 is unrelated. |
| 17 | `circulation-privacy/bath-leafless-to-living.arch` #2 | `W_WET_ROOM_DOOR` | Agrees. F `openings[].width` 800. The suggested 700 door is advice for a replacement. “Bathroom 1” is a label. |
| 18 | `W_EXTERIOR_DOOR_ONTO_ROOF` #2 | `W_STAIR_NO_VOID` | Agrees. F `st` in level 2's `verticals` points down. The same ID on level 1 points up. |
| 19 | `W_SWING_ROOM_NOT_ADJACENT` #1 | `W_SWING_ROOM_NOT_ADJACENT` | Corrected. F `depends.elements` has `door_1` with `on` containing `faraway`. The reference survives despite the empty room list. |
| 20 | `W_JSON_RENAMED_ID` #5 | `W_JSON_RENAMED_ID` | Agrees. F converted rooms give `MasterRoom` and `MasterRoom_2`. G duplicate count 1. The 1 in the JSON pointer is a row index. |

The random draw included no direct matches among its counted items. In
addition to the WC example above, I checked the other direct paths separately.
The catalog's `W_KEEP_VIOLATED` matches the source span of the keep with
target 100 and residual −100, while the left edge is at 0 in `rooms[].bbox.x`.
The `E_ARC_RADIUS` edit supplies the minimum radius 5,000. In
`annotation-collisions/label-over-wc.arch`, `overprint.subject.room` identifies
`r_bath` and `overprint.over` includes the swing of `d_bath`.
`E_KEEP_PLACEMENT` carries the quoted instance `w` directly.

## Counts by code

In each five-number column the order is **measured, limit, difference,
subject ID, other ID**. Gaps are the sum of the first vector. The other
two columns are mutually exclusive with it and with each other.
The table includes the 207 codes with items. The script's `codes` array
also lists the 81 emitted codes with five zeros in all three columns.

<details>
<summary>All 207 codes with counted items, in ranking order</summary>

| Code | Diagnostics | Gaps | English alone | Direct | Extra call |
|---|---:|---:|---|---|---|
| `W_HOB_NO_LANDING` | 14 | 42 | 28 14 0 0 0 | 0 14 0 0 0 | 0 0 0 0 0 |
| `W_OPENING_AT_JUNCTION` | 14 | 22 | 22 0 0 0 0 | 0 5 0 0 0 | 9 0 0 14 14 |
| `W_FLOOR_UNASSIGNED` | 5 | 16 | 11 5 0 0 0 | 0 0 0 0 0 | 4 0 0 5 5 |
| `E_ATTACH_WALL_REF` | 14 | 14 | 0 0 0 14 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_BOUNDARY_NO_WALL` | 10 | 11 | 11 0 0 0 0 | 0 10 0 0 0 | 0 0 0 10 11 |
| `W_STAIR_TOO_STEEP` | 2 | 11 | 0 9 2 0 0 | 0 0 0 0 0 | 4 2 0 2 0 |
| `E_LAYOUT_REF` | 5 | 10 | 0 0 0 5 5 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_PATH_TOO_NARROW` | 12 | 10 | 0 0 10 0 0 | 0 12 0 0 0 | 20 0 0 0 11 |
| `E_PARTITION_TOO_SHORT` | 2 | 9 | 2 2 0 2 3 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_FURNITURE_ON_STAIR` | 4 | 9 | 6 3 0 0 0 | 0 0 0 0 0 | 0 1 0 0 4 |
| `W_BED_UNDERSIZED` | 2 | 8 | 3 2 3 0 0 | 0 1 0 0 0 | 0 0 0 0 0 |
| `W_CONNECTOR_AMBIGUOUS` | 4 | 8 | 8 0 0 0 0 | 0 0 0 0 0 | 0 0 0 4 12 |
| `W_ROOM_VIA_PRIVATE` | 7 | 8 | 8 0 0 0 0 | 0 0 0 0 0 | 7 0 0 0 0 |
| `W_STAIR_SIDE_ENTRY` | 4 | 8 | 4 4 0 0 0 | 0 0 0 0 0 | 0 0 0 4 4 |
| `W_SWING_OBSTRUCTED` | 3 | 8 | 3 2 3 0 0 | 0 0 0 0 0 | 0 1 0 0 2 |
| `E_ROOMS_NOT_TILING` | 2 | 7 | 2 0 0 2 3 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_OPENING_OVERLAP` | 6 | 7 | 7 0 0 0 0 | 0 1 0 0 0 | 1 0 0 6 12 |
| `W_WET_ROOM_DOOR` | 7 | 7 | 7 0 0 0 0 | 0 1 0 0 0 | 6 0 0 0 0 |
| `W_BED_HEAD_AT_WINDOW` | 4 | 6 | 6 0 0 0 0 | 0 0 0 0 0 | 6 0 0 0 0 |
| `W_DOORWAY_BLOCKED` | 6 | 6 | 0 0 6 0 0 | 0 6 0 0 0 | 7 1 0 0 1 |
| `W_EXIT_APPROACH_BLOCKED` | 2 | 6 | 4 0 2 0 0 | 0 2 0 0 0 | 2 0 0 1 1 |
| `W_FOOTPRINT_TRANSPOSED` | 3 | 6 | 6 0 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_FURN_CLEARANCE` | 3 | 6 | 3 0 3 0 0 | 0 0 0 0 0 | 0 3 0 0 0 |
| `W_HOB_FRIDGE_GAP` | 2 | 6 | 0 2 4 0 0 | 0 2 0 0 0 | 2 0 0 0 0 |
| `W_LEAF_ACROSS_DOORWAY` | 2 | 6 | 4 2 0 0 0 | 0 0 0 0 0 | 2 2 0 2 2 |
| `W_LENGTH_IN_METRES` | 3 | 6 | 4 0 0 2 0 | 0 0 0 0 0 | 2 0 0 1 0 |
| `W_ROOM_OUTSIDE_SHELL` | 3 | 6 | 3 0 3 0 0 | 0 0 0 0 0 | 0 0 0 3 0 |
| `W_STAIR_NO_LANDING` | 6 | 6 | 0 0 6 0 0 | 0 0 0 0 0 | 6 6 0 6 3 |
| `E_OPENING_HOST_AMBIGUOUS` | 1 | 5 | 1 0 0 1 3 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOMS_OVERLAP` | 2 | 5 | 0 0 0 2 3 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_VOID_RAIL` | 1 | 5 | 2 2 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_WALL_BETWEEN_NOT_ADJACENT` | 2 | 5 | 0 0 0 2 3 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_DRAWING_OVERFLOW` | 1 | 5 | 2 2 1 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_DATUM_NAME` | 2 | 4 | 0 0 0 2 2 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_DOOR_LANDING` | 1 | 4 | 2 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_FURN_ROOM` | 4 | 4 | 0 0 0 4 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_HEIGHT_RANGE` | 1 | 4 | 1 2 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_OPENING_NIB` | 1 | 4 | 2 1 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_PITCH` | 1 | 4 | 1 2 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOM_ARC_SAG` | 1 | 4 | 2 1 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_RUN_TOO_LONG` | 1 | 4 | 2 1 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_SILL_ABOVE_HEAD` | 1 | 4 | 2 1 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_WALL_BETWEEN_WIDTH` | 1 | 4 | 1 1 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_ACCESSIBLE_WC_SIDE_WALL` | 2 | 4 | 2 0 2 0 0 | 0 2 0 0 0 | 0 0 0 2 2 |
| `W_DIM_TEXT_MISMATCH` | 2 | 4 | 2 0 2 0 0 | 2 0 0 0 0 | 0 0 0 2 0 |
| `W_DOOR_NEAR_CORNER` | 2 | 4 | 2 0 2 0 0 | 0 0 0 0 0 | 0 2 0 0 2 |
| `W_GARAGE_OPENING_UNDERSIZED` | 2 | 4 | 0 2 2 0 0 | 0 0 0 0 0 | 2 0 0 2 2 |
| `W_GARAGE_TOO_NARROW` | 2 | 4 | 1 1 2 0 0 | 0 1 0 0 0 | 1 0 0 1 1 |
| `W_ROOM_NOT_ENCLOSED` | 4 | 4 | 4 0 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_STAIR_HEAD_VOID` | 2 | 4 | 2 0 2 0 0 | 0 0 0 0 0 | 0 2 0 2 2 |
| `W_TITLE_OVERFLOW` | 2 | 4 | 2 2 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ARC_RADIUS` | 1 | 3 | 2 0 0 1 0 | 0 1 0 0 0 | 0 0 0 0 0 |
| `E_ARGCOUNT` | 1 | 3 | 1 1 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_DOOR_OPEN_RANGE` | 1 | 3 | 1 1 0 1 0 | 0 1 0 0 0 | 0 0 0 0 0 |
| `E_FACING_TIE` | 1 | 3 | 1 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_OUTDOOR_POLY_DEGENERATE` | 1 | 3 | 1 1 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_OUT_OF_RANGE` | 1 | 3 | 1 1 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_DORMER` | 1 | 3 | 2 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_EDGES` | 1 | 3 | 1 1 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_POLY_DEGENERATE` | 1 | 3 | 1 1 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOM_ARC_RADIUS` | 1 | 3 | 2 0 0 1 0 | 0 1 0 0 0 | 0 0 0 0 0 |
| `E_ROOM_CLEAR_EDGE` | 1 | 3 | 2 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOM_POLY_DEGENERATE` | 1 | 3 | 1 1 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOM_SIZE` | 3 | 3 | 0 0 0 3 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_STAIR_WIDTH` | 1 | 3 | 0 2 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_WALL_BETWEEN_OPEN` | 1 | 3 | 0 0 0 1 2 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_FURNITURE_OVER_WINDOW` | 3 | 3 | 3 0 0 0 0 | 0 0 0 0 0 | 6 0 0 3 6 |
| `W_LEAF_TOO_WIDE` | 3 | 3 | 0 0 3 0 0 | 0 3 0 0 0 | 3 0 0 1 0 |
| `W_OPENING_ABOVE_LINING` | 1 | 3 | 1 1 1 0 0 | 0 0 0 0 0 | 2 0 0 0 0 |
| `W_POCKET_RUN` | 1 | 3 | 1 1 1 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_WALL_END_SHORT` | 3 | 3 | 0 0 3 0 0 | 0 0 0 0 0 | 0 0 0 3 2 |
| `W_WC_SIDE_CLEARANCE` | 3 | 3 | 0 0 3 0 0 | 0 3 0 0 0 | 3 0 0 3 3 |
| `E_ARITY` | 1 | 2 | 1 1 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_DATUM_UNPLACED` | 2 | 2 | 0 0 0 2 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_DRAWING_LIMIT` | 1 | 2 | 1 1 0 0 0 | 0 0 0 0 0 | 0 0 0 1 0 |
| `E_FACING_MISS` | 1 | 2 | 0 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_FACING_TARGET` | 1 | 2 | 0 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_FACING_TRANSPOSED` | 1 | 2 | 0 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_FURN_AGAINST_DEMOLISHED_WALL` | 1 | 2 | 0 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_FURN_CLEAR` | 1 | 2 | 0 1 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_GROUND_RANGE` | 1 | 2 | 1 1 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_INDEX` | 1 | 2 | 1 1 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_LAYOUT_CYCLE` | 2 | 2 | 0 0 0 2 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_LAYOUT_UNPLACED` | 1 | 2 | 0 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_OPENING_ABOVE_WALL` | 1 | 2 | 1 0 0 1 0 | 0 1 0 0 0 | 0 0 0 0 0 |
| `E_OPENING_ON_DEMOLISHED_WALL` | 1 | 2 | 0 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_OUTDOOR_STEPS` | 1 | 2 | 0 1 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_PLACE_POLY` | 1 | 2 | 0 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_PLACE_REF` | 2 | 2 | 0 0 0 2 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_CURVED` | 1 | 2 | 0 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_OVERHANG` | 1 | 2 | 1 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_WALL` | 1 | 2 | 0 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_WINDOW_FACE` | 1 | 2 | 0 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_WINDOW_HOST` | 1 | 2 | 0 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOM_NOT_RECTANGLE` | 2 | 2 | 0 0 0 2 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_SEGMENT_SELECT` | 1 | 2 | 1 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_SITE_BOUNDARY_DEGENERATE` | 1 | 2 | 1 1 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_UNKNOWN_REF` | 3 | 2 | 0 0 0 2 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_WALL_BETWEEN_DUP` | 1 | 2 | 0 0 0 1 1 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_DIM_OVERLAP` | 1 | 2 | 2 0 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_ENTRANCE_INTO_PRIVATE` | 2 | 2 | 2 0 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_EXTERIOR_RING_OPEN` | 2 | 2 | 2 0 0 0 0 | 0 0 0 0 0 | 0 0 0 2 1 |
| `W_FURNITURE_ON_VOID` | 1 | 2 | 2 0 0 0 0 | 0 0 0 0 0 | 0 0 0 0 1 |
| `W_GRID_SNAPPED` | 1 | 2 | 2 0 0 0 0 | 0 0 0 0 0 | 2 0 0 1 0 |
| `W_OPENING_ABOVE_ROOF` | 1 | 2 | 0 1 1 0 0 | 0 0 0 0 0 | 2 0 0 0 0 |
| `W_OPENING_PAST_WALL_END` | 1 | 2 | 0 1 1 0 0 | 0 0 0 0 0 | 0 0 0 1 1 |
| `W_ROOM_LABEL_OUTSIDE` | 1 | 2 | 2 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 0 |
| `W_SHAFT_FOOTPRINT_MISMATCH` | 2 | 2 | 2 0 0 0 0 | 0 0 0 0 0 | 8 0 0 2 0 |
| `W_STAIR_RISER_TOO_HIGH` | 2 | 2 | 0 2 0 0 0 | 0 2 0 0 0 | 10 0 0 2 0 |
| `E_ARC_DOORWAY_WIDTH` | 1 | 1 | 0 0 0 1 0 | 0 1 0 0 0 | 0 0 0 0 0 |
| `E_COLUMN_SIZE` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_DIAGNOSTIC_LIMIT` | 1 | 1 | 0 1 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_DOOR_KIND_CLAUSE` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_DOOR_KIND_CURVED` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_DOOR_LIFT` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_DOOR_WIDTH` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_DUP_ID` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_DUP_INSTANCE` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ELEMENT_LIMIT` | 1 | 1 | 0 1 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_FACING_CONFLICT` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_FENCE_CURVED` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_FLOOR_BOARDS` | 1 | 1 | 1 0 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_FURN_AGAINST` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_FURN_ROTATE` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_FURN_SIZE` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_KEEP_LIMIT` | 1 | 1 | 0 1 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_KEEP_TARGET` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_KEEP_VALUE` | 1 | 1 | 1 0 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_OPENING_DATUM` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_OPENING_NO_SHARED_WALL` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_OPENING_WIDTH` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_OUTDOOR_POLY_SELF_INTERSECT` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_OUTDOOR_RAIL` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_OUTDOOR_SIZE` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_RANGE_LIMIT` | 1 | 1 | 0 1 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_AMBIGUOUS` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_CEILING` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_SELF_INTERSECT` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOF_SIDE` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOM_ALIGN` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOM_ALIGN_AXIS` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOM_CLEAR` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOM_POLY_SELF_INTERSECT` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_ROOM_RADIUS` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_SECTION_AXIS` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_SECTION_DUP` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_SECTION_LOOK` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_SITE_DATUM` | 1 | 1 | 1 0 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_STAIR_PIECES` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_STAIR_RAIL` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_STEP_LIMIT` | 1 | 1 | 0 1 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_SWING_SIDE` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_TERRAIN_VERTEX_CONFLICT` | 1 | 1 | 1 0 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_UNKNOWN_COMPONENT` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_VERT_SIZE` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_VOID_POLY` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_VOID_SIZE` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_WALL_ID_RESERVED` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_WALL_THICKNESS` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_WHILE_LIMIT` | 1 | 1 | 0 1 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_WINDOW_CORNER` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_WINDOW_KIND_CLAUSE` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_WINDOW_WIDTH` | 1 | 1 | 0 0 0 1 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_BALCONY_NO_DOOR` | 1 | 1 | 0 1 0 0 0 | 0 0 0 0 0 | 0 0 0 1 0 |
| `W_CLEAR_HEIGHT_MISMATCH` | 1 | 1 | 1 0 0 0 0 | 0 0 0 0 0 | 3 0 0 0 0 |
| `W_DIM_ROOM_CLEAR` | 1 | 1 | 1 0 0 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `W_DOOR_ONTO_VOID` | 1 | 1 | 0 1 0 0 0 | 0 0 0 0 0 | 0 0 0 1 1 |
| `W_FURN_CLEAR_FRONT` | 1 | 1 | 0 0 1 0 0 | 0 0 0 0 0 | 1 1 0 1 1 |
| `W_FURN_CLEAR_SIDES` | 1 | 1 | 0 0 1 0 0 | 0 0 0 0 0 | 1 1 0 1 1 |
| `W_JSON_RENAMED_ID` | 1 | 1 | 1 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 1 |
| `W_ROOM_TOO_NARROW` | 1 | 1 | 0 0 1 0 0 | 0 1 0 0 0 | 1 0 0 0 0 |
| `W_STAIR_HEADROOM_LOW` | 1 | 1 | 1 0 0 0 0 | 0 1 0 0 0 | 1 0 0 1 0 |
| `W_STAIR_PAST_ROOF` | 1 | 1 | 0 0 1 0 0 | 0 0 0 0 0 | 0 0 0 1 0 |
| `W_SWING_OVER_STAIR` | 3 | 1 | 0 1 0 0 0 | 0 0 0 0 0 | 0 0 0 3 3 |
| `W_WALL_OUTSIDE_SHELL` | 1 | 1 | 0 0 1 0 0 | 0 0 0 0 0 | 0 0 0 0 0 |
| `E_KEEP_PLACEMENT` | 1 | 0 | 0 0 0 0 0 | 0 0 0 1 0 | 0 0 0 0 0 |
| `W_ANNOTATION_OVERLAP` | 28 | 0 | 0 0 0 0 0 | 5 0 0 3 3 | 24 0 0 0 0 |
| `W_AREA_AS_LENGTH` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 1 0 0 1 0 |
| `W_CIRCUITOUS_PATH` | 1 | 0 | 0 0 0 0 0 | 0 1 0 0 0 | 1 0 0 0 1 |
| `W_DIMENSION_MISMATCH` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 1 0 0 1 0 |
| `W_DIM_THICKNESS_UNPLACED` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 1 0 0 1 1 |
| `W_DOOR_CLEARANCE` | 2 | 0 | 0 0 0 0 0 | 0 2 0 0 0 | 2 0 0 0 0 |
| `W_EXTERIOR_DOOR_ONTO_ROOF` | 2 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 2 0 |
| `W_HABITABLE_NO_WINDOW` | 56 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 56 0 0 56 21 |
| `W_HATCH_SCALE` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 0 |
| `W_HEADROOM_NOT_DRAWN` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 0 |
| `W_HOB_UNDER_WINDOW` | 2 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 4 0 0 0 2 |
| `W_KEEP_VIOLATED` | 1 | 0 | 0 0 0 0 0 | 0 1 1 0 0 | 1 0 0 0 0 |
| `W_LABEL_PIECE_MISSING` | 2 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 2 0 |
| `W_OPENING_LONGER_THAN_WALL` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 2 1 0 0 0 |
| `W_OPENING_NOT_DIMENSIONED` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 0 |
| `W_OUTDOOR_OVERLAPS_ROOM` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 1 |
| `W_ROOF_CONFLICT` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 1 |
| `W_ROOF_WORD_PLACED` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 0 |
| `W_ROOM_MISSING_DEFINING` | 23 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 23 0 |
| `W_ROOM_PAST_ROOF` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 2 0 0 0 0 |
| `W_ROOM_TOO_SMALL` | 25 | 0 | 0 0 0 0 0 | 0 25 0 0 0 | 25 0 0 0 0 |
| `W_ROUTE_ZERO_LENGTH` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 0 |
| `W_SEAT_DRAWN_TWICE` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 0 |
| `W_SEAT_FACING_AWAY` | 2 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 2 0 |
| `W_STAIR_DIR_MISMATCH` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 0 |
| `W_STAIR_NO_TRANSFER` | 2 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 2 2 |
| `W_STAIR_NO_VOID` | 16 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 16 0 |
| `W_STAIR_UNMATCHED` | 2 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 2 0 |
| `W_STOREY_TOO_LOW` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 2 0 0 0 0 |
| `W_SWING_ROOM_NOT_ADJACENT` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 1 |
| `W_UNKNOWN_FURNITURE` | 1 | 0 | 0 0 0 0 0 | 0 0 0 0 0 | 0 0 0 1 0 |

</details>

## Reproduce the count

Use a clean checkout of the commit above with dependencies installed.
I used Node 24.22.3 on Linux. Copy the entire block into Bash from the
repository root. It uses the same `runCli` parser and JSON writers as
the binary, with captured streams. It creates an isolated directory with
`mktemp -d` and prints the path to `audit.json` there. That file contains
the command totals, the full ranking, the sampled JSON and the per-diagnostic
ledger. In `stats`, each triple is calls, exits with status 2 and raw
diagnostic rows. Compare `raw` (candidates before classification, including
repeats and context) to `values` (role, value, result and lookup alias).
The last assertions check coverage at this revision.

```bash
timeout 300s node --import tsx --input-type=module <<'AF124'
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { runCli } from "./src/cli/run.ts";
import { sourceFromJson } from "./src/cli/io.ts";
import { ERROR_CATALOG, ERROR_CODES } from "./src/error-catalog.ts";
import { DESCRIBE_FACTS } from "./src/describe.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const base = "test/defect-corpus/";
const inputs = readdirSync(base, { recursive: true }).filter(f => f.endsWith(".arch"))
  .sort().map(f => [f, readFileSync(base + f, "utf8")]);
for (const c of ERROR_CODES) inputs.push([c, ERROR_CATALOG[c].example]);
// Isolate imports and supply the section fixture from test/error-catalog-examples.test.ts.
process.chdir(execFileSync("mktemp", ["-d"], {encoding:"utf8"}).trim());
writeFileSync("wing.arch", 'plan "Wing" {\n  units mm\n  section A (500,-900)->(500,1900) look east\n  room id=r at (0,0) size 1000x1000\n}\n');
const runs = [], cases = [];
async function cli(name, cmd, src, ...flags) {
  let out = "", err = "";
  const status = await runCli([cmd, "-", "--json", ...flags], {
    readStdin: () => Buffer.from(src), cwd: () => process.cwd(), env: {},
    stdout: { write(s) { out += s } }, stderr: { write(s) { err += s } }
  });
  assert([0, 2].includes(status), JSON.stringify({name, cmd, status, err}));
  const result = JSON.parse(out);
  assert(Array.isArray(result.diagnostics), name + " " + cmd);
  runs.push([name, cmd, status, result.diagnostics.length]);
  return result;
}

for (const [name, raw] of inputs) {
  const json = raw.startsWith("{") ? raw.split("   # ")[0] : null;
  const conv = json && sourceFromJson(json);
  const src = conv ? conv.source : name.endsWith(".arch") || /^\s*plan\b/.test(raw)
    ? raw : 'plan "E" {\n  units mm\n' + raw + '\n}\n';
  const nonplan = /^(archlang |lint\(|tools\/call )/.test(raw);
  const profile = /# lint --profile ([a-z-]+)/.exec(raw)?.[1];
  const flags = profile ? ["--profile", profile] : [];
  const overlay = /# compile --overlay headroom\b/.test(raw);
  const compile = await cli(name, "compile", json ?? src, ...(
    json ? ["--from-json"] : overlay ? ["--overlay", "headroom"] : []));
  const lint = src && await cli(name, "lint", src, ...flags);
  const validate = src && await cli(name, "validate", src, ...flags);
  const facts = src && await cli(name, "describe", src, "--facts", DESCRIBE_FACTS.join(","));
  const rows = new Map();
  for (const [verb, obj] of Object.entries({validate, lint, compile})) {
    const counts = new Map();
    for (const d of obj?.diagnostics ?? []) {
      const k = JSON.stringify([d.code, d.file, d.level, d.instance, d.span, d.message, d.hints]);
      counts.set(k, 1 + (counts.get(k) ?? 0));
      const key = k + counts.get(k);
      if (!rows.has(key)) rows.set(key, {d, verbs: []});
      const row = rows.get(key);
      row.verbs.push(verb);
      for (const k of Object.keys(d)) if (k in row.d) assert.deepEqual(row.d[k], d[k], name);
      Object.assign(row.d, d);
    }
  }
  cases.push({name, nonplan, facts, keeps: validate?.keeps, rows: [...rows.values()]});
}

// A slot consumes one number. Lowercase path aliases select the equivalent fact.
// A dash consumes context. Repeated prose about one fact has just one slot.
const paths = {
  area: "rooms.area_m2", net: "rooms.net_area_m2", w: "rooms.bbox.w", h: "rooms.bbox.h",
  door: "doors.width", opening: "openings.width", window: "windows.width",
  head: "windows.head", sill: "windows.sill", thick: "walls.thickness",
  wall: "quantities.walls.length_centreline_mm", gap: "clearances.hobs.tall_unit_gap.gap_mm",
  hob: "clearances.hobs.windows.covered_mm", cover: "clearances.tall_units.windows.covered_mm",
  side: "clearances.wcs.sides.centreline_mm", front: "clearances.furniture.catalogue_front_mm",
  blocked: "clearances.doorways.approach.blocked_by.clear_mm",
  stretch: "clearances.doorways.stretch.clear_mm", needed: "clearances.doorways.stretch.need_mm",
  declared: "furniture.clear.*.declared", space: "furniture.clear.*.measured",
  path: "circulation.rooms.bottleneckClearWidthMm", detour: "circulation.rooms.detourRatio",
  depth: "access.rooms.depthFromEntrance", run: "clearances.stairs.run_mm", min: "clearances.stairs.min_run_mm",
  landing: "clearances.stairs.landings.need_mm", free: "clearances.stairs.landings.clear_mm",
  flight: "clearances.stairs.width_mm", rise: "stairs.riser_mm", treads: "stairs.treads",
  risers: "stairs.risers", height: "heights.storey_height", clear: "heights.clear_height",
  slab: "above.heights.slab", left: "rooms.bbox.x", floor: "totals.gross_internal_area_m2",
  x1: "below.verticals.bbox.w", y1: "below.verticals.bbox.h",
  x2: "verticals.bbox.w", y2: "verticals.bbox.h", roof: "headroom.rooms.lines.from.y",
  approach: "clearances.doorways.approach.need_mm", stopped: "circulation.blocked.widestWayInMm"
};
const numbers = s => [...s.matchAll(/-?\d+(?:\.\d+)?/g)].map(x => +x[0]);
const mm = s => [...s.matchAll(/(-?\d+(?:\.\d+)?)(?= mm\b| × \d+ mm)/g)].map(x => +x[1]);
const words = s => s.split(" ");
const E = {
  ARC_DOORWAY_WIDTH:"L", ARC_RADIUS:"M M L", ARGCOUNT:"L M", ARITY:"L M",
  DIAGNOSTIC_LIMIT:"L", DOOR_OPEN_RANGE:"M L L", DRAWING_LIMIT:"M L", ELEMENT_LIMIT:"L",
  FACING_TIE:"M", FLOOR_BOARDS:"M", FURN_CLEAR:"L", GROUND_RANGE:"M L -",
  HEIGHT_RANGE:"M L L -", INDEX:"M L", KEEP_LIMIT:"L", OPENING_ABOVE_WALL:"M L",
  OPENING_HOST_AMBIGUOUS:"M", OPENING_NIB:"- - M L - M", OUTDOOR_POLY_DEGENERATE:"M L",
  OUTDOOR_STEPS:"L", OUT_OF_RANGE:"M L - - -", PARTITION_TOO_SHORT:"M - - - - L",
  RANGE_LIMIT:"L", ROOF_DORMER:"M M", ROOF_EDGES:"M L", ROOF_OVERHANG:"M",
  ROOF_PITCH:"M L L", ROOF_POLY_DEGENERATE:"M L", ROOMS_NOT_TILING:"M",
  ROOM_ARC_RADIUS:"M M L", ROOM_ARC_SAG:"M M L", ROOM_CLEAR_EDGE:"M M",
  ROOM_POLY_DEGENERATE:"M L", RUN_TOO_LONG:"M L M -", SEGMENT_SELECT:"M - -",
  SILL_ABOVE_HEAD:"M M", SITE_BOUNDARY_DEGENERATE:"M L", SITE_DATUM:"M",
  STAIR_WIDTH:"L L", STEP_LIMIT:"L", TERRAIN_VERTEX_CONFLICT:"M - -",
  VOID_RAIL:"M L L - M", WALL_BETWEEN_WIDTH:"M L", WHILE_LIMIT:"L"
};
const W = {
  ACCESSIBLE_WC_SIDE_WALL:"M L D", AREA_AS_LENGTH:"Mw", BALCONY_NO_DOOR:"L",
  BED_HEAD_AT_WINDOW:"M Mwindow Msill", DIMENSION_MISMATCH:"Mw",
  DIM_THICKNESS_UNPLACED:"Mthick", DOOR_CLEARANCE:"Mdoor L", DOOR_NEAR_CORNER:"Lthick M D",
  DOOR_ONTO_VOID:"L", EXIT_APPROACH_BLOCKED:"M M Mdoor L", EXTERIOR_RING_OPEN:"M",
  FURNITURE_ON_VOID:"M M", FURNITURE_OVER_WINDOW:"Mcover Mwindow",
  FURN_CLEARANCE:"Lfront M D", FURN_CLEAR_FRONT:"Ldeclared Mspace D", FURN_CLEAR_SIDES:"Ldeclared Mspace D",
  GARAGE_OPENING_UNDERSIZED:"Mdoor L D",
  HOB_FRIDGE_GAP:"Mgap L D", HOB_NO_LANDING:"M M L L", HOB_UNDER_WINDOW:"Mhob Mwindow",
  LEAF_ACROSS_DOORWAY:"M M Mdoor L", LEAF_TOO_WIDE:"Mdoor L D", LENGTH_IN_METRES:"Mw Mh",
  OPENING_ABOVE_LINING:"Mhead M Mwindow L D", OPENING_ABOVE_ROOF:"Mhead Mwindow L D",
  OPENING_LONGER_THAN_WALL:"Mdoor Mwall Lwall", OPENING_PAST_WALL_END:"D",
  POCKET_RUN:"L M D", ROOM_NOT_ENCLOSED:"M", ROOM_TOO_NARROW:"Mw L D",
  STAIR_HEADROOM_LOW:"M L", STAIR_HEAD_VOID:"M Llanding D", STAIR_NO_LANDING:"Mfree Llanding D",
  STAIR_PAST_ROOF:"D", STAIR_SIDE_ENTRY:"M L", WALL_END_SHORT:"D",
  WALL_OUTSIDE_SHELL:"D", WC_SIDE_CLEARANCE:"Mside L D"
};
function numeric(d, add) {
  const c = d.code.slice(2), m = d.message.replaceAll(/"[^"]*"/g, "");
  const h = (d.hints ?? []).join(" ");
  function take(spec, ns) {
    const a = words(spec);
    assert.equal(ns.length, a.length, d.code + " " + ns + " " + spec);
    a.forEach((slot, i) => {
      if (slot !== "-") add(slot[0], ns[i], slot.slice(1));
    });
  }
  function capture(spec, re, s = m) {
    for (const hit of s.matchAll(re)) take(spec, hit.slice(1).map(Number));
  }
  if (d.code.startsWith("E_")) {
    if (E[c]) take(E[c], numbers(m));
    if (c === "DOOR_LANDING") capture("M M", /size (\d+)x(\d+)/g, h);
    if (c === "KEEP_VALUE") capture("M", /asks for (\d+) mm/g, h);
    if (c === "SILL_ABOVE_HEAD") capture("L", /no higher than the (\d+) mm/g, h);
    return;
  }
  const a = mm(m);
  if (W[c]) take(W[c], a);
  switch (c) {
    case "ANNOTATION_OVERLAP":
      capture("M", /R(\d+) mm/g);
      capture("Mnet", /([\d.]+) m²/g);
      break;
    case "BED_UNDERSIZED": take(a.length === 3 ? "M L D" : "M L D M L D", a); break;
    case "BOUNDARY_NO_WALL": take(a.length === 2 ? "M L" : "M L M", a); break;
    case "CIRCUITOUS_PATH": take("Mdetour L", numbers(m)); break;
    case "CLEAR_HEIGHT_MISMATCH": take("- Mclear Mheight Mslab M", numbers(m)); break;
    case "CONNECTOR_AMBIGUOUS": take("M M", a); break;
    case "DIM_OVERLAP": capture("M", /offset (-?\d+)/g); break;
    case "DIM_ROOM_CLEAR": take("M", numbers(m)); break;
    case "DIM_TEXT_MISMATCH": take("M M D", numbers(m).slice(-3)); break;
    case "DOORWAY_BLOCKED": take(a.length === 3 ? "L Mblocked D" : "L Mstretch Mopening Lneeded D", a); break;
    case "DRAWING_OVERFLOW": take("M M L L D", numbers(m).slice(-5)); break;
    case "EXIT_APPROACH_BLOCKED": capture("D", /Move "[^"]+" (\d+) mm further/g, h); break;
    case "FLOOR_UNASSIGNED": take("M Mfloor M L", numbers(m)); break;
    case "FOOTPRINT_TRANSPOSED": take("M M - -", a); break;
    case "FURNITURE_ON_STAIR": take(a.length === 3 ? "M M L" : "Llanding", a); break;
    case "FURNITURE_OVER_WINDOW": capture("Msill", /sill \((\d+) mm\)/g, h); break;
    case "GARAGE_TOO_NARROW": take(m.includes("across") ? "Mw L D" : "M L D", a); break;
    case "GRID_SNAPPED": take("M - Mw Mh M", numbers(m)); break;
    case "HOB_FRIDGE_GAP": capture("D L", /(\d+) mm leaves the (\d+) mm of worktop/g, h); break;
    case "LEAF_ACROSS_DOORWAY": capture("Lapproach", /at least (\d+) mm clear/g, h); break;
    case "HABITABLE_NO_WINDOW": capture("Marea", /([\d.]+) m²/g); break;
    case "JSON_RENAMED_ID": capture("M", /(\d+) id is/g); break;
    case "KEEP_VIOLATED": take("L Mleft -", numbers(m)); capture("D", /residual (-?\d+) mm/g, h); break;
    case "OPENING_AT_JUNCTION":
      take({1:"M", 4:"M L - Mthick", 5:"M M L - Mthick"}[a.length], a);
      break;
    case "OPENING_OVERLAP": take(a.length === 1 ? "M" : "M L", a); break;
    case "OPENING_PAST_WALL_END": capture("L", /use width (\d+), the widest/g, h); break;
    case "PATH_TOO_NARROW":
      take(a.length === 2 ? "Mstopped L" : a.length === 3 ? "Mstopped D L" : "Mpath D L -", a);
      capture("Mdoor", /\(now (\d+)\)/g, h);
      break;
    case "ROOM_LABEL_OUTSIDE": take("M M", numbers(m)); break;
    case "ROOM_OUTSIDE_SHELL": take("M D", numbers(m)); break;
    case "ROOM_PAST_ROOF": capture("Mroof", /y (\d+)/g); break;
    case "ROOM_TOO_SMALL": take("Marea L", numbers(m)); break;
    case "ROOM_VIA_PRIVATE": capture("Mdepth", /access depth (\d+)/g); break;
    case "SHAFT_FOOTPRINT_MISMATCH":
      capture("M", /(\d+)%/g);
      capture("Mx1 My1 Mx2 My2", /size (\d+)x(\d+).*size (\d+)x(\d+)/g, h);
      break;
    case "STAIR_HEADROOM_LOW": capture("Mflight", /runs (\d+) mm across/g, h); break;
    case "STAIR_RISER_TOO_HIGH": take("Mtreads Mrun Mheight Mrisers Mrise L - - L", numbers(m).slice(-9)); break;
    case "STAIR_TOO_STEEP":
      take("Mrun Mheight L L L L Lmin D", numbers(m).slice(-8));
      capture("L", /it needs a (\d+) mm run/g, h);
      break;
    case "STOREY_TOO_LOW": take("- Mheight Mslab", numbers(m)); break;
    case "SWING_OBSTRUCTED": take(m.includes("hinges") ? "M L D" : "Ldoor M D", a); break;
    case "SWING_OVER_STAIR": capture("L", /within (\d+) mm/g); break;
    case "TITLE_OVERFLOW": take("M L", numbers(m)); break;
    case "WET_ROOM_DOOR":
      capture("Mdoor", /through a door (\d+) mm/g);
      capture("Mopening", /opening (\d+) mm/g);
      capture("M", /(\d+) (?:connectors|mm from its)/g);
      capture("L", /at least (\d+) mm from/g, h);
      break;
  }
  capture("M", /a straight (?:run of )?(\d+) mm of (?:exterior|edge)/g, h);
  capture("M Mspan", /longest clear stretch[^.]*is (\d+) mm, against its (\d+) mm/g, h);
}

function objects(d, add) {
  const c = d.code.slice(2), h = (d.hints ?? []).join(" ");
  const all = d.message + " " + h;
  const quoted = s => [...s.matchAll(/"([^"]+)"/g)].map(x => x[1]);
  const ticks = [...all.matchAll(/`([\w.]+)`/g)].map(x => x[1]);
  let ids = quoted(all), first = 0;
  if (d.code.startsWith("E_")) {
    // The quoted values in these templates are syntax, names of variables,
    // paths, built-ins or a placeholder, never plan objects.
    if (/^(ACC_PLACEMENT|ARITY|ASSIGN_UNDEF|CLEAR_SCOPE|DOMAIN|IMPORT_.*|JSON_.*|LEVEL_.*|NON_FINITE|PARSE|REDEF|ROOF_PLACEMENT|SECTION_SCOPE|SITE_DATUM|STRIP_.*|UNKNOWN_FN|WHILE_LIMIT|ZONE_FILL_CONFLICT)$/.test(c)) ids = [];
    if (c === "UNKNOWN_REF" && !all.startsWith("Unknown room")) ids = [];
    if (/^(DOOR_KIND_.*|WINDOW_KIND_CLAUSE|ROOM_ALIGN_AXIS)$/.test(c)) ids = ids.slice(0,1);
    if (c === "FACING_TRANSPOSED") first = 1;
    if (c === "WALL_ID_RESERVED" || c === "KEEP_TARGET" || c === "KEEP_PLACEMENT") ids = ticks.slice(0,1);
  } else {
    ids = [];
    if (words("AREA_AS_LENGTH DIMENSION_MISMATCH DIM_TEXT_MISMATCH GRID_SNAPPED HATCH_SCALE LENGTH_IN_METRES OPENING_NOT_DIMENSIONED ROOM_LABEL_OUTSIDE ROUTE_ZERO_LENGTH SEAT_DRAWN_TWICE SEAT_FACING_AWAY UNKNOWN_FURNITURE ROOF_WORD_PLACED").includes(c))
      ids = quoted(all).slice(0,1);
    if (words("ACCESSIBLE_WC_SIDE_WALL WC_SIDE_CLEARANCE FURNITURE_OVER_WINDOW FURN_CLEAR_FRONT FURN_CLEAR_SIDES").includes(c))
      ids = quoted(h);
    if (words("FURN_CLEAR_FRONT FURN_CLEAR_SIDES").includes(c)) first = 1;
    if (words("JSON_RENAMED_ID SWING_ROOM_NOT_ADJACENT").includes(c)) ids = quoted(d.message);
    if (words("BOUNDARY_NO_WALL CONNECTOR_AMBIGUOUS FLOOR_UNASSIGNED OPENING_AT_JUNCTION OPENING_OVERLAP OPENING_PAST_WALL_END ROOM_OUTSIDE_SHELL EXTERIOR_RING_OPEN WALL_END_SHORT").includes(c))
      ids = quoted(d.hints.at(-1));
    if (c === "LEAF_ACROSS_DOORWAY" || c === "LEAF_TOO_WIDE" || c === "EXIT_APPROACH_BLOCKED")
      ids = [...h.matchAll(/(?:door|Move) "([^"]+)"/g)].map(x => x[1]);
    if (c === "EXIT_APPROACH_BLOCKED" && /Move "[^"]+" \d+ mm/.test(h) && d.message.startsWith('"' + ids[0] + '"')) ids = [];
    if (c === "DOORWAY_BLOCKED" && h.includes("stretch")) ids = quoted(h);
    if (c === "PATH_TOO_NARROW") ids = [...h.matchAll(/Widen door "([^"]+)"/g)].map(x => x[1]);
    if (/^(DOOR_NEAR_CORNER|HOB_UNDER_WINDOW|STAIR_NO_LANDING)$/.test(c))
      ids = [...h.matchAll(/wall "([^"]+)"/g)].map(x => x[1]);
    if (/^(ANNOTATION_OVERLAP|BALCONY_NO_DOOR|BOUNDARY_NO_WALL|CIRCUITOUS_PATH|DIM_THICKNESS_UNPLACED|DOOR_ONTO_VOID|EXTERIOR_DOOR_ONTO_ROOF|FURNITURE_ON_.*|GARAGE_.*|HABITABLE_NO_WINDOW|HEADROOM_NOT_DRAWN|LABEL_PIECE_MISSING|OUTDOOR_OVERLAPS_ROOM|PATH_TOO_NARROW|ROOF_CONFLICT|ROOM_MISSING_DEFINING|SHAFT_.*|STAIR_.*|SWING_OBSTRUCTED|SWING_OVER_STAIR)$/.test(c)) {
      const skip = words("R balcony lawn steps window exterior dim door opening rotate uses void level pitch roof eaves null dir hinge sliding pocket height stairHeadroomMm stairDrawnMaxRiseMm");
      const refs = ticks.filter(x => !skip.includes(x));
      ids = c === "BOUNDARY_NO_WALL" ? ids.concat(refs) : refs.concat(ids);
    }
    if (/^(CIRCUITOUS_PATH|DOOR_NEAR_CORNER|DOORWAY_BLOCKED|FURNITURE_ON_.*|HOB_UNDER_WINDOW|PATH_TOO_NARROW|SWING_OBSTRUCTED)$/.test(c)) first = -1;
    if (c === "HABITABLE_NO_WINDOW") first = ids.length - 1;
    if (c === "ANNOTATION_OVERLAP" && d.overprint.subject.kind !== "room-label") first = -1;
  }
  [...new Set(ids)].forEach((id,i) => add(i === first ? "S" : "O", id, "id"));
}

function at(root, path) {
  return path.split(".").reduce((rows, key) => rows.flatMap(x =>
    key === "*" ? Object.values(x ?? {}) : x?.[key] ?? []), [root]);
}

function locate(x, d, role, v, field, ids) {
  const c = d.code.slice(2);
  if (role === "L" && d.rule?.value === v) return "J:rule.value";
  const keeps = (x.keeps ?? []).filter(k => k.level === d.level && k.instance === d.instance &&
    k.file === d.file && k.span && String(k.span) === String(d.span));
  const keys = {M:["measured","measured_mm"], L:["limit"], D:["residual","residual_mm"]};
  if (keeps.some(k => keys[role]?.some(key => k[key] === v))) return "J:keeps";
  if (c === "KEEP_VIOLATED" && role === "L" && keeps.some(k => k.keep.endsWith(" at " + v)))
    return "J:keeps.keep";
  // Related spans have only coordinates, a file and prose at this revision.
  const op = d.overprint, items = op ? [op.subject, ...op.over] : [];
  if (typeof v === "string") {
    if ([d.instance, d.component, ...(d.related ?? []).map(r => r.id)].includes(v))
      return "J:reference";
    if (items.some(i => i.id === v || i.room === v)) return "J:overprint";
  }
  if (c === "ANNOTATION_OVERLAP" && items.some(i =>
    field === "net" ? i.text === v.toFixed(1) + " m²" : i.text === "R" + v))
    return "J:overprint.text";
  // A replacement can contain the exact quantity even on a refused plan.
  const edits = (d.fixes ?? []).flatMap(f => f.edits.map(e => e.newText));
  if (role === "L" && (edits.includes(String(v)) ||
      c === "OPENING_ABOVE_WALL" && edits.includes("head " + v) ||
      c === "DOOR_OPEN_RANGE" && edits.some(e => e.endsWith(" open " + v))))
    return "J:fixes";
  if (c === "DIM_TEXT_MISMATCH" && edits.includes(JSON.stringify(String(v)))) return "J:fixes";
  if (!x.facts?.ok || !field) return "G";
  const levels = x.facts.levels ?? [x.facts];
  const i = levels.findIndex(l => l.level === d.level);
  assert(i >= 0, x.name + " " + d.code);
  const f = {...levels[i], above:levels[i+1], below:levels[i-1]};
  if (field === "id") {
    for (const path of words("depends.elements.id provenance.elements.id walls.id rooms.id doors.id openings.id windows.id verticals.id furniture.id provenance.elements.component depends.elements.on"))
      if (at(f, path).includes(v)) return "F:" + path;
    return "G";
  }
  if (field === "floor" && !(f.walls.length === 1 && f.walls[0].closed && f.walls[0].category === "exterior"))
    return "G";
  if (field === "span") field = c === "OPENING_OVERLAP" ? "window" :
    f.openings.some(r => r.id === ids[0]) ? "opening" : "door";
  const path = paths[field];
  assert(path, field);
  // Restrict object rows to the named item where the template gives a handle.
  const key = path.split(".")[0];
  if (Array.isArray(f[key])) {
    const named = f[key].filter(r => ids.includes(r.id));
    if (named.length) f[key] = named;
  }
  if (field === "net") f.rooms = f.rooms.filter(r => items.some(t => t.room === r.id));
  if (field === "front") {
    const type = /Fixture "([^"]+)"/.exec(d.message)[1];
    f.clearances = {...f.clearances, furniture:f.clearances.furniture.filter(r => r.category === type)};
  }
  if (["path","stopped","depth","detour"].includes(field)) {
    const labels = [...d.message.matchAll(/"([^"]+)"/g)];
    const label = labels[field === "detour" ? labels.length - 1 : 0][1];
    const room = f.rooms.find(r => r.label === label)?.id;
    const [group,list] = path.split(".");
    f[group] = {[list]:(f[group]?.[list] ?? []).filter(r => (r.roomId ?? r.id) === room)};
  }
  if (field === "roof") return f.headroom.rooms.some(r =>
    r.lines?.some(l => l.threshold_mm === 0 && l.from.y === v && l.to.y === v)) ? "F:" + path : "G";
  const decimals = {net:1, rise:0, w:3}[field];
  for (const n of at(f, path))
    if (n === v || typeof n === "number" && decimals != null && +n.toFixed(decimals) === v)
      return "F:" + path;
  return "G";
}

// Keep discarded candidates inspectable. This pass also checks the locations of
// equal scalars for G items independently of the semantic paths above.
function candidates(d) {
  const s = [d.message, ...(d.hints ?? [])].join("\n");
  const quotes = [...s.matchAll(/"([^"]*)"|`([\w.]+)`/g)].map(m => m[1] ?? m[2]);
  return {quotes, digits:numbers(s.replaceAll(/"[^"]*"/g,"").replaceAll(/`[A-Za-z_]\w*`/g,""))};
}
function equalLeaves(obj, value, out, path = "") {
  if (obj === value) out.add(path);
  if (Array.isArray(obj)) for (const x of obj) equalLeaves(x,value,out,path+"[]");
  else if (obj && typeof obj === "object") for (const [k,x] of Object.entries(obj)) {
    if (!words("message hints fix title caption diagnostics").includes(k))
      equalLeaves(x,value,out,path+"."+k);
  }
}
const ledger = [], byCode = new Map();
const roles = "MLDSO", bins = "GJF";
const counts = () => Array(15).fill(0);
for (const x of cases) {
  for (const [i,{d,verbs}] of x.rows.entries()) {
    const tokens = [], raw = candidates(d);
    const add = (...t) => tokens.push(t);
    numeric(d,add);
    objects(d,add);
    const ids = tokens.filter(t => t[2] === "id").map(t => t[1]);
    if (x.nonplan) {
      assert.equal(tokens.length, 0);
      continue;
    }
    if (!byCode.has(d.code)) byCode.set(d.code, counts());
    const collisions = {};
    const values = tokens.map(([r,v,k]) => {
      const where = locate(x,d,r,v,k,ids);
      assert((typeof v === "number" ? raw.digits : raw.quotes).includes(v), d.code + " " + v);
      if (where === "G") {
        const hits = new Set();
        equalLeaves({d, keeps:x.keeps, facts:x.facts}, v, hits);
        if (hits.size) collisions[r+v] = [...hits];
      }
      byCode.get(d.code)[5*bins.indexOf(where[0])+roles.indexOf(r)]++;
      return [r,v,where,k];
    });
    ledger.push({name:x.name, row:i+1, code:d.code, verbs, values, raw, collisions});
  }
}

import { createHash } from "node:crypto";
const sample = [];
for (const [prefix, n] of [["E",5], ["W",15]]) {
  const pool = ledger.filter(r => r.code.startsWith(prefix) && r.values.length);
  const rank = r => createHash("sha256").update("AF124/" + r.name + "/" + r.row).digest("hex");
  pool.sort((a,b) => rank(a) < rank(b) ? -1 : 1);
  const used = new Set();
  for (const row of pool) {
    if (used.has(row.code)) continue;
    sample.push(row);
    used.add(row.code);
    if (used.size === n) break;
  }
  assert.equal(used.size, n);
}

const sum = a => a.reduce((x,y) => x+y,0);
const cmp = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const codes = [...byCode].map(([code,a]) => ({
  code, rows:ledger.filter(r => r.code === code).length,
  gaps:sum(a.slice(0,5)), G:a.slice(0,5), J:a.slice(5,10), F:a.slice(10)
})).sort((a,b) => b.gaps - a.gaps || cmp(a.code,b.code));
function summarize(rows) {
  const a = counts();
  for (const row of rows) for (const [r,v,w] of row.values)
    a[5*bins.indexOf(w[0])+roles.indexOf(r)]++;
  return {rows:rows.length, withValues:rows.filter(r => r.values.length).length,
    withGap:rows.filter(r => r.values.some(t => t[2] === "G")).length,
    G:a.slice(0,5), J:a.slice(5,10), F:a.slice(10)};
}
const groups = Object.groupBy(runs, run => run[1]);
const stats = Object.fromEntries(Object.entries(groups).map(([k,a]) =>
  [k, [a.length,a.filter(r => r[2] === 2).length,sum(a.map(r => r[3]))]]));
const missing = ERROR_CODES.filter(c => !cases.find(x => x.name === c).rows.some(y => y.d.code === c));
const check = sample.map(r => {
  const x = cases.find(x => x.name === r.name);
  return {...r, diagnostic:x.rows[r.row-1].d, keeps:x.keeps, facts:x.facts};
});
const report = {stats, missing, nonplans:cases.filter(x => x.nonplan).map(x => x.name),
  total:summarize(ledger), defects:summarize(ledger.filter(r => r.name.endsWith(".arch"))),
  catalog:summarize(ledger.filter(r => !r.name.endsWith(".arch"))),
  errors:summarize(ledger.filter(r => r.code.startsWith("E_"))),
  warnings:summarize(ledger.filter(r => r.code.startsWith("W_"))),
  codes, sample:check, ledger};
assert.equal(cases.length, 546);
assert.equal(missing.length, 63);
assert.equal(ledger.length, 1419);
assert.equal(codes.length, 288);
assert.equal(sample.length, 20);
writeFileSync("audit.json", JSON.stringify(report, null, 2));
console.log(stats, report.total, process.cwd() + "/audit.json");
for (const r of codes.slice(0,10)) console.log(r.code, r.gaps, r.G, r.J, r.F);
AF124
```
