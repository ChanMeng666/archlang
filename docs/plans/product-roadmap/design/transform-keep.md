# Can a room keep its size when the rest of the plan shrinks?

**Defer `transform --keep` (RM9.592).** At 0.9×, **3 of 38** examples passed the size and
relationship checks below for at least one written ID. All nine passing targets were furniture.
Every one produced exactly the source that ordinary scaling already writes. **0 of 49 rooms**
passed. Even freezing the whole statement, including its position, gave only **2 of 38** plans
and no rooms. There is no new room edit to offer on this corpus. The flag remains unavailable.

## What was measured

I used `6aa308e64` and the 38 direct `examples/*.arch` files, in filename order. The experiment
used the draft at `cf94f8964` for its selection rule and whole-plan control. It used the current
rewriter and resolver for both trials. These are measurements of candidate texts in scratch
space. They are independent of any installed CLI supporting the proposed flag.

1. Run `npm run cli -- transform examples/one-room.arch --scale 0.9 --dry-run --json` for each
   file, substituting its path. The in-process CLI returned 14 successes and 24 refusals.
   All 38 reported `wrote: false`. Require a successful whole-plan control before making an
   exception for a target. This keeps an unrelated scaling failure from disappearing behind a
   keep. It also rules out rescuing a failed control by changing the layout.
2. In each success, enumerate every resolved room and furniture item with an authored ID,
   including rooms inside a `strip`. Try one ID at a time. Count the file once if **any** ID
   passes. All 67 IDs in these 14 plans were unique within their file. No invented IDs,
   bare `let` targets, groups of IDs or edits to imported files. Replaying all `changes` in
   reverse source order, checking each `from`, had to reproduce the CLI's `source` exactly.
3. **Size trial.** Omit edits in the selected room's `size`, strip member length, circle
   radius or polygon vertex list. Let the origin of a rectangle or circle scale. Keep polygon
   points in place. Leave shared definitions and strip headers on the ordinary scaling path.
   Furniture sizes already stay. **Position trial.** Instead omit all numeric edits within
   the selected statement and additionally require identical resolved position. This models
   the draft's stronger promise with the same safety checks.
4. Resolve the edited text. Count errors as refusals. Compare both dimensions in mm exactly,
   a circle by radius, a polygon by its ordered vectors from the first vertex. Check that each
   positive-length straight wall contact survives on the same room edge and wall segment
   and that the rotunda still coincides with both wall arcs. Every straight-room failure
   classified by wall contact lost at least one horizontal or vertical contact.
5. For furniture, check room identity and containment, anchor and inset, host and offset,
   rotation, incoming and outgoing `facing`, and whether each pair involving the item is
   separate, touching or overlapping. The containing rooms here are rectangles. Check the
   shared table bindings in `garden-loft`. Require successful `impact` and no broken hard keep
   for a passing candidate. Unrelated lint warnings do not fail the trial.

These are necessary checks on the forms reached here. The counts are an upper bound for this
rewrite strategy if more checks are added. They do not estimate how often a solver could move
walls, change shared definitions or resize neighbouring rooms to make the edit work.

## Where the 38 went

The 24 control refusals apply to every choice of target in those files. Numbers after filenames
are original source lines, traced back from the failing element when the CLI gave only an ID.
For several errors the table gives the first witness.

| Control refusal | Files | Witnesses in `examples/` (omit `.arch`) |
| --- | ---: | --- |
| `not-uniform` | 14 | classroom-block:95 table_5, clinic:69 c1.d (place at 103), corner-cafe:77 chair_5, courtyard-house:216 chair_22, furnished-flat:134 shower_34, garden-house:79 d_front, hexagon-pavilion:163 f_shelf, hillside-villa:63 shell arc, museum:112 column_2, practice-office:86 desk_3, terrace-row:143 u4 origin, townhouse:102 stove_6, transit-hall:97 opening_4, two-storey:52 kitchen_sink_2 |
| `compile-error` from `E_OPENING_NIB` | 5 | courtyard-family:58 o_living, relational:32 door_1, remodel:36 d_front, turning-stair:35 door_2, two-bed:26 d_front |
| `fixed-changed` | 2 | library:62 w_drum arc start, parametric:39 dim_1 text |
| `imports` | 2 | imports:9, museum-wings:28 |
| `mixed-use` | 1 | laneway-house:59 inset reads a sum that scales |

The other 14 files gave 67 trials in each mode. The last two columns count passing IDs.
The room column gives a witness for each file in the size trial. Wall contacts refer to
centrelines. All line numbers refer to the original file.

| File | Room IDs | Furniture IDs | Room refusal | Size | Position |
| --- | ---: | ---: | --- | ---: | ---: |
| accessible | 2 | 0 | 18 loses the partition at 16 | 0 | 0 |
| aquarium | 8 | 0 | 81 retains radius 8000, wall 59 shrinks to 7200 | 0 | 0 |
| attached | 2 | 0 | 15–16 inherit 3600 instead of 4000 from strip 14 | 0 | 0 |
| bungalow | 8 | 1 | 66 loses w_bed1 at 55 | 0 | 0 |
| gallery-l | 2 | 0 | polygon 29 loses spine at 26 | 0 | 0 |
| garden-loft | 3 | 1 | 24 loses w_spine at 21 | 1 | 0 |
| knob-flat | 4 | 0 | 19–22 read changed bindings at 15–17 | 0 | 0 |
| materials | 4 | 14 | 78 makes the side of w_south ambiguous at 107 | 6 | 4 |
| museum-wing | 4 | 2 | 33 loses spine at 29 | 2 | 2 |
| one-room | 1 | 0 | 10 loses the east and south runs of shell at 9 | 0 | 0 |
| sheet-notes | 3 | 0 | 39 loses w_mid at 35 | 0 | 0 |
| studio | 4 | 0 | 23 breaks `against r_bath.bottom` at 55 | 0 | 0 |
| themed | 2 | 0 | 30 loses the partition at 28 | 0 | 0 |
| tiny-house | 2 | 0 | 65 breaks `against r_wet.bottom` at 107 | 0 | 0 |
| **Total** | **49** | **18** | **No room passed** | **9** | **6** |

For rooms, classifying by resolution error first, then size, then contact, **39** lost wall contact, **4** changed size
through a shared `let`, **2** inherited a different strip height, and **4** failed resolution
with `E_FURN_AGAINST` (materials:107 and 116, studio:55, tiny-house:107). The position trial
gave 40, 4, 2 and 3 respectively. Across both trials all 134 outcomes are accounted for.

### Which furniture passed

Both sides of each passing size trial measured the following width × depth in mm.

| File | IDs and measured sizes | Position trial passes |
| --- | --- | --- |
| garden-loft | 45 `t_dining` 1300 × 900 | None. The top anchor moves x from 1450 to 1250. |
| materials | 108 `f_rack1` 2600 × 600, 109 `f_table` 2600 × 1300, 110 `f_saw` 2000 × 1000, 111 `f_desk` 1600 × 800, 112 `f_ochair` 500 × 500, 117 `f_basin` 600 × 450 | `f_sink` 800 × 600, `f_bench1` 700 × 3000, `f_rack1`, `f_table` |
| museum-wing | 55–56 `bench1`, `bench2` each 1800 × 600 | Both |

The other nine size trials also kept the furniture dimensions. In `materials`, lines 103–107
and 116 changed their `against` offsets, and 113–114 extended beyond their rooms. In
`bungalow`, the chair at 141 and the table at 138 went from a 50 mm gap to a 50 mm overlap.
Counting only the dimensions of the furniture would have admitted all 18 pieces across four plans. A passing ID says
nothing about the rest of the fit-out being free of warnings.

## What a safe command would need

A counterexample with just one room is `one-room.arch`. Restore only `5000x4000` at line 10 in the
ordinary scaled source. Line 9 now draws a 4500 × 3600 shell. The room and wall used to
coincide on all four sides. The east and south edges now stand 500 and 400 mm outside the
wall centrelines. `compile --json` succeeds without diagnostics. There is no second room to
compare. Checking the whole-plan control and the selected room independently misses both gaps.

### Proposed selection and comparison

Use one `--keep <id[,id…]>` on `transform` only. Select rooms and furniture by written ID.
Allow a dotted instance path, and a level qualifier when a name repeats across storeys.
A bare `let` would require a different promise about every consumer of that value.
Keep the existing no-flag path byte-for-byte, including both streams on refusal.

1. Resolve selectors to exactly one live occurrence each. Key an occurrence by file, level,
   instance path, statement identity and loop iteration path. Map statement identities across
   the numeric edits, since byte offsets move. A label, an auto-ID or a shared source span
   cannot identify a single copy. Reject missing or ambiguous targets before any write.
2. Trace dependencies during expansion and evaluation, in their defining scope. Keep the
   original source location for each read and its declaration or host. Index both incoming
   and outgoing edges. An unchanged expression can evaluate differently and a changed read
   can cancel out in its result. Reject a shared edit that changes an unselected copy outside
   ordinary scaling. Resolve imports through the same world and leave their files untouched.
3. Compare original and candidate by occurrence, storey by storey. Require exact local sizes
   and shape for the kept set. Apply the ordinary scaling checks to the unkept part of the
   **actual candidate**. Compare the union of old and new crossing relations, including
   additions and deletions. An unknown relation or an unpaired occurrence prevents writing.
   Keep the control as a separate check. Its success alone says nothing about this candidate.

| Relation crossing the selection | Compare before and after |
| --- | --- |
| `right-of`, other directions and room datums | Target occurrence, direction, alignment, evaluated gap and the realised gap on that axis, even when only the reference room is kept |
| Wall support and room contact | Coincident runs, wall side and thickness, shared boundaries and overlap. Compare actual segments and arcs in the same local frame. Coalesce collinear subdivisions and retain every disjoint interval around openings. An open wall supplies only its written runs. |
| `on w1`, `between`, swing | Host and run, side, rooms served, hinge and opening interval relative to the kept edge. Resolve an end or percentage position on both plans. The same percentage can land on a different segment. |
| `against`, `in`, anchor, `facing` | Host face, along-run distance, inset, orientation, containment, recipient and actual contact. Check a chair pointing at a kept table as well as the reverse selection. |
| `let` and function reads | Binding identity and evaluated value for every direct and transitive read, including shadowed names and reads inside expressions |
| `strip` | Member order, axis, share, common span, gap and realised offsets. A change to an earlier member can move a later one. |
| Component arguments and loops | Per-call actual values, definition and call sites, iteration domain, index and value, branch taken, instance rotation and reflection. Compare local dimensions before mapping contacts to world coordinates. |

4. Refuse a changed relation with exit 2 before writing the input, `-o`, a backup or a source
   on stdout. Give the original file and line, relation, endpoints, level or instance when
   needed, and the two values. For example, `one-room.arch:10 r_main east edge lost shell
   (line 9), gap 0 → 500 mm`. JSON should carry `wrote: false` and structured evidence.
   Reject an empty list, duplicate flag or malformed selector as usage. Keep the ordinary
   `impact`, hard keeps and hash guards. A successful furniture assertion should say when
   ordinary scaling already preserved the size.
5. Collect each dependency once with a visited set. Charge before allocating each trace row,
   interval, comparison pair or diagnostic item. Stream candidate contacts and retain only
   the first deterministic failure with bounded excerpts. Even 2,500 selected and 2,500
   unselected elements in one storey allow 6,250,000 pairs before segment work. A complete
   Cartesian product already exceeds `MAX_EVAL_STEPS` (5,000,000). Use a spatial index and
   refuse on exhaustion, including in dense cases. Never treat a partial walk as success.

### Controls for a future implementation

I compiled these additional before/after pairs outside the corpus. They test the distinction
the comparison must make. I specified the edits directly and checked the resulting geometry.
These pairs demonstrate representable results and counterexamples only.

| Pair | Measured result and expected decision |
| --- | --- |
| Two levels, both with `id=a` and `label ""` | Level 2 stays 2000 × 3000. Level 1 changes from 4000 × 3000 to 3600 × 2700. Accept only the qualified upper room, reject an ambiguous bare name. |
| Two calls of `bay(w,d)`, both labelled “隔间” | `leftbay` at (9000,9000) moves to (8100,8100) with `rotate 90 mirror x`. A local 2000 × 3000 measures 3000 × 2000 in world axes both times. `rightbay` shrinks from 4000 × 3000 to 3600 × 2700. Accept distinct arguments, refuse a changed argument read by the kept copy. |
| Imported `booth()` placed as `kept` | `kept.box` stays 2000 × 3000 at the origin while a separate local room shrinks from 4000 × 3000 to 3600 × 2700. A future import-aware control must verify the read-only component. Today's transform refuses imports. |
| `b right-of a`, keep `a` | Line 3 gap 500 → 450 mm, refuse even though `a` stays 2000 × 3000. |
| Door on a wall coincident with the kept room | Line 4 `on w1 at 2000` becomes 1800. The same host ID hides a 200 mm move. Refuse. |
| Width `W - W + 2000` | Line 3 stays 2000 mm while line 2 changes `W` from 4000 to 3600. Refuse the changed read. |
| `for i in 0..2`, identical labels | Both copies stay 2000 × 3000. With the pitch changed from 6000 to 5400 the second origin alone moves. Require per-iteration matching and refuse an unqualified shared statement. |

Revisit the flag when there are real room edits that survive these checks. A future CLI change
would need the parser and manifest entries, generated help and reference, exercised flag matrix,
write-boundary and byte-identity tests, and a review of the existing unknown-flag assertion in
`test/cli-transform.test.ts`. None of those surfaces change with this note.
