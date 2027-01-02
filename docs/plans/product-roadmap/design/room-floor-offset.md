# A room's floor level inside one storey (RM9.796)

**Settled 2026-12-30** with the corrections of its review: see [What the review changed](#what-the-review-changed). Written by the reporter of [issue #2693](https://github.com/ChanMeng666/archlang/issues/2693). Card RM9.796 (`../cards.md`), ruling RM-D475: an optional per-room floor level is agreed; the words are settled here. A design note only: it changes no source byte. Baseline `main` `75615a74a`. The figures below come from a throwaway implementation of this form, kept on this fork and held until the note is settled.

**Recommended:** `room … floor_offset <mm>`, signed, from the storey's finished floor. A passage between two floors may write `steps risers <n> going <mm>`, with `n` from 2 to 64. The first version draws nothing new on the plan. The test case is the reporter's house: one ground floor, part of it about 300 mm higher because the site falls.

## Today, measured

The reporter's example, compiled on `main` with the new clauses left out:

| Written | Result |
|---|---|
| Two rooms, one storey, no level written | compiles. `describe()` reports no heights; with a storey height written, one elevation for the storey and nothing per room |
| `outdoor … steps` | outdoor only. It does not raise a room |
| a second `level` | a second drawing, not a step inside one floor |
| `stair` | joins two storeys |

Heights are data and draw nothing on the plan, apart from the selections RM-D188 names. The first version keeps that: the clause, its checks, and the facts in `describe()`.

## The form

```text
room … [floor_offset <mm>]
door|opening … [steps risers <n> going <mm>]
open [id=…] between <A> and <B> [width <mm>] [steps risers <n> going <mm>]
```

1. **`floor_offset`** is signed millimetres from the storey's finished floor. Positive is up. Not written: the room stays on the storey floor, and a plan that writes none is byte-identical in SVG, `describe()` and `lint()`.
2. **`E_ROOM_FLOOR_OFFSET`**, at the clause, when the value is not finite, lies beyond ±100,000 (the limit of every height), or is positive and not below the storey's height (3000 when none is written; the message says so). A sunken room has no storey limit.
3. **`steps`** is read only on a `door`, an `opening`, or `open … between`, and only when the two rooms' floors differ. `risers <n>` is a whole number from **2 to 64**, the same range outdoor `steps` accepts. One riser has no tread, so it is refused. **No `steps` written means a single threshold**: the two floors meet at the passage, and nothing is drawn for it.
4. **`going <mm>`** is the depth of one tread. `n` risers have `n − 1` treads. The flight stands in the lower room, starting at the wall's face, `(n − 1) × going` deep, across the passage width.
5. **`E_PASSAGE_STEPS`** for a riser count outside 2 to 64, a `going` that is not positive, steps on a passage whose rooms share a floor, and steps on a passage that does not join two rooms. Steps that do not fit are a warning (below).
6. A plan that writes `floor_offset` opens `describe().heights.rooms[]`: each room's offset, and the finished-floor elevation from the datum. A room that wrote none is listed with offset 0 once any room on the storey wrote one. `floor_offset` opens `heights` but, like `slab` and `clear`, does not count as a written height for lint, Plan JSON or the quantities.
7. **`floor_offset` and `steps` are clauses only on their statement's own line and never before `=` or `(`**, so both stay free as names. Their values are expressions. `floor_offset` is accepted on every form of `room`, the rooms of a `strip` included.

## Walls, sills and heads

Keep wall tops where they are. A wall's `height` is measured from the **storey floor**, as it is today, and the top stays at that height above the storey floor. The wall does not rise with the higher room.

A door, an opening or a window measures from the higher floor of the rooms on its two faces, at the place where it stands; with one room, from that room's floor. An `opening` with no `head` still ends at the wall's top. Checks against a wall, a roof or a lining add the offset. A `lift` door keeps its depth from `head` as written. `describe()` gives `sill` and `head` above the storey floor, as it does for a door on a stair landing.

`outdoor` surfaces and their `drop` stay measured from the storey floor. The difference at the outside door of a raised room is not checked yet; an offset on `outdoor` can be added later without changing these words.

Worked, storey height 3000, kitchen `floor_offset 300`, living on the storey floor:

| Written | From | Result |
|---|---|---|
| wall, no `height` | storey floor | top at 3000. From the floor to the storey line: 2700 in the kitchen, 3000 in the living room |
| `wall … height 2400` | storey floor | top at 2400, which is 2100 above the kitchen floor |
| `window … sill 900 head 2100` on the kitchen's outer wall | kitchen floor | glass from 1200 to 2400 above the storey floor |
| the same window, default sill and head | kitchen floor | glass from 1200 to 2400 above the storey floor |
| a door between living and kitchen, `head 2100` | the higher floor, the kitchen | head at 2400 above the storey floor, so the leaf clears the kitchen floor |
| a window on the wall between living and kitchen | the higher floor, the kitchen | the same numbers as the kitchen's outer window |
| `opening` with no `head` between living and kitchen | the wall's top, as today | head at 3000 above the storey floor, never above the wall |

3D, which stays downstream: the slab of each room sits at its own floor, and a wall's foot follows the lower of the two floors it separates. On an upper storey the foot of an exterior wall goes down to the top of the wall below it, so a storey whose rooms are all raised leaves no gap. Furniture stands on its room's floor.

## Five cases, by hand

Storey floor 0, storey height 3000, unless a case says otherwise.

**1. The reporter's house.** Living at 0, kitchen `floor_offset 300`, `opening … steps risers 2 going 300`. Rise 300, two risers of 150, one tread 300 deep in the living room. From the kitchen floor to the storey line: 2700. `describe().heights.rooms` reports kitchen offset 300 and living offset 0.

**2. A sunken room.** Living `floor_offset -400`, the rest of the storey at 0. The living floor is 400 below the storey floor. A passage with `steps risers 2 going 280` climbs 200 per riser, one tread in the living room. From the living floor to the storey line: 3400. The 3D viewer's ground plane drops to the lowest floor, otherwise the sunken slab lies under it.

**3. A bathroom 20 mm lower.** Bath `floor_offset -20`, hall at 0, no `steps` written. The difference is one threshold. A riser of 20 mm is below any step a drawing would show, and one riser is refused, so leaving `steps` out is the right writing. Lint does not ask for steps under the existing riser limit.

**4. A room touching two different floors.** Hall at 0, kitchen at 300, bath at −20. The hall touches both. The hall–kitchen passage differs by 300 and may take steps. The hall–bath passage differs by 20 and is a threshold. Each passage is judged on its own two floors. A wall between the kitchen and the bath has its foot at −20, the lower floor, and its top still at the storey height above 0.

**5. A stair that ends in an offset room.** The stair still joins two storeys. Its rise is the storey height, measured from the storey floor, and it does not grow by the room's offset. If the room at the head of the stair is `floor_offset 300`, the last riser of the stair and the room floor differ by 300 mm. That difference is a fact in `describe()`, and a later card can decide whether the stair's rise should follow the room. This note does not change `stair`.

## The plan

The first version draws nothing new: no change-of-level line, no level tags, no extra schedule column. The facts are in `describe()`.

Each of these is a later decision, on its own:

| Idea | What it would draw | Why it waits |
|---|---|---|
| Level tags | each room's finished floor, as `+0.30` | a height printed on the plan |
| Schedule column | a floor-level column on `schedule rooms` | a height printed on the sheet |
| Threshold line | a line on the shared edge of two rooms at different floors, where no steps are written | a new line whose meaning is a height |
| UP/DN arrow | an arrow whose direction comes from the two floors, not from a written `dir` | the direction is derived from heights |

**Passage steps, if a later decision draws them.** In the lower room, across the passage: one line at each riser, the two sides of the flight, and an arrow from the passage toward the lower floor with `UP` or `DN` at its tail, the words a stair uses. No height is printed. The depth comes from `going`, which is a length in the plan. A threshold draws nothing. The word must be an obstacle for the room label. Until that decision, writing `steps` changes the facts and the checks, and the plan stays as it is.

## `describe()` and lint

```json
"heights": {
  "rooms": [
    { "id": "living", "floor_offset": 0, "elevation": 0 },
    { "id": "kitchen", "floor_offset": 300, "elevation": 300 }
  ]
}
```

`elevation` is the finished floor from the datum. `clear_height` is the storey's own reported `clear_height` less the offset, present only when the storey reports one. A sunken floor above is not taken off the storey below in this version. The access graph records a passage as a threshold or as steps, with the rise and the riser count.

Lint, all warnings, none of them drawn:

- `W_STAIR_RISER_TOO_HIGH` reads passage steps too, with its existing limit.
- `W_PASSAGE_NO_STEPS` when two rooms differ by more than that limit and the passage writes no steps.
- `W_PASSAGE_STEPS_NO_FIT` when the flight does not fit in the lower room.
- `W_PASSAGE_STEPS_CLASH` when the flight meets furniture or another flight.

No warning says that a room is reached only over a step: it would fire on the reporter's own house with nothing to fix, and [entrance steps](entrance-steps.md) already say nothing about step-free access. The access graph carries the fact.

In the first version, headroom and WoFlV leave out a room with an offset other than 0 and give the reason: both measure from the storey's finished floor today.

## Spec bytes

Cap `< 30,000`, today 29,983 (`spec.llm.md`): 16 free. Every figure is the file with the edit applied.

| Add | |
|---|---:|
| room line: ` [floor_offset <mm>]` | +20 |
| room comment: `` `floor_offset`: from the storey floor. `` | +39 |
| `door`: ` [steps risers <n> going <mm>]`; `opening` and `open`: ` [steps …]` | +50 |
| door comment: `` `steps` 2–64. `` | +14 |

| Cut | What goes | |
|---|---|---:|
| **C1** room: `boards: a seam per joint, a board centred on origin. ` → ``boards: `origin` centres one. `` | the seam rule, which the language reference keeps; what `origin` means stays | −23 |
| **C2** room: `` `floor`: a hatch, drawn only; `` → `` `floor`: a hatch; `` | "drawn only", already said by the hatch | −12 |
| **C3** opening: `a leafless cased opening, still connecting its two spaces in the access graph. ` → `a leafless passage. ` | the access graph; "passage" keeps that it connects | −59 |
| **C4** `walls from rooms`: `rooms: rectangles or rectilinear polygons tiling one floor. ` → `rooms tile one floor. ` | the shape list, which the paragraph on L-shaped rooms gives | −38 |

PR 1, the room clause with C1, C2 and C4, ends at **29,969**. PR 2, the steps with C3, ends at **29,974**. Count again on the `main` of that day.

## Bundle size

`npm run size:embed`, gzip bytes, on the held branches after the plan draws nothing new for `floor_offset`. The branches sit on `74fc16e34`. To fit that `main`, `schedule openings` was moved off the first-use path, which is why every branch is under that `main`.

| | embed | compiler | first use |
|---|---:|---:|---:|
| `main` `74fc16e34` | 316,896 | 336,921 | 422,917 |
| room clause, checks, facts | 314,719 (−2,177) | 334,757 (−2,164) | 420,827 (−2,090) |
| passage steps, access graph, lint | 316,516 (−380) | 336,550 (−371) | 422,614 (−303) |
| 3D preview | 316,516 (−380) | 336,555 (−366) | 422,245 (−672) |

The 3D package is not on these paths. The first-use drop on the 3D branch is the example plan loaded lazily. Current `main` `75615a74a` measures 316,189, 336,200 and 416,462. The code stays held. When it is taken up, the figure that counts is `size:embed` on the settled form against the `main` of that day.

## Pull requests, after the note

1. **Room clause.** Grammar, `E_ROOM_FLOOR_OFFSET`, facts in `describe()`, Plan JSON, `fmt`, the language reference, the spec with C1, C2 and C4, the byte-identity law. The card settles which floor counts where two rooms overlap. The plan is unchanged.
2. **Passage steps.** `steps risers <n> going <mm>`, 2 to 64, the access-graph facts, the lint rules, Plan JSON, `fmt`, the language reference, the spec with C3. Drawing waits for its own decision.
3. **3D.** Split slabs, wall feet at the lower floor, openings measured from the room floor, treads, the ground plane under a sunken room.

## Settled

1. `floor_offset <mm>` on `room`, signed, from the storey floor.
2. `steps risers <n> going <mm>` with `n` from 2 to 64; no `steps` means a threshold. One riser stays refused, as outdoor `steps` refuses it.
3. Wall tops stay and `height` is measured from the storey floor. Doors, openings and windows measure from the higher floor on their two faces.
4. The first version draws nothing new, passage steps included. Each drawing idea waits for its own decision.
5. The cuts C1 to C4 as above.
6. A stair keeps the storey rise, and a room offset at its head is a fact only.

## What the review changed

| The note said | Now | Why |
|---|---|---|
| a passage's `head` from the higher floor, always | an `opening` with no `head` ends at the wall's top | its default is the wall's height: 300 more would stand above the wall, in case 1 |
| steps that do not fit: an error and a warning | a warning | one fault, one code |
| `clear_height` from the storey height | from the storey's own `clear_height`, when it has one | today it is the written `clear`, or the height less the slab above, else absent |
| any offset as large as the storey is refused | only a raised one | a sunken floor takes nothing from the storey |
| `W_ROOM_NO_STEP_FREE_ROUTE` | dropped | it would warn on a correct house |
| nothing on names, outside doors, headroom | written out | each would have come up in the first pull request |
