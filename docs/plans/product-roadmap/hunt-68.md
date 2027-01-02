# HUNT-68: do the unreleased changes hold where they meet, and is the changelog true

A search for errors only; no code is changed. `main` was taken as it stood on 2027-01-02, after the review of `floor_offset`
(RM9.975) was merged, built from source, core and `packages/archlang-3d` both. Every plan was run beside the published 1.92.0. About
4,000 generated plans were used for `repair`, 285 for `floor_offset`, 218 for `suggest`, `fix` and `repair` in a row and 1,057 to
compare `repair` on a plan and its mirror images. About 150 more were written by hand.

**No drawing, DXF, `describe` fact or Plan JSON round trip was found wrong.** `floor_offset` agrees with a hand calculation wherever
`describe` gives it. The findings are about what is said: a 3D sheet that is silent, a hint with the wrong height, a report that
leaves something out. **Findings 1, 2, 4 and 5 are new since 1.92.0.** Two sentences of `[Unreleased]` claim more than the code
does; they are listed on their own [below](#sentences-of-the-changelog-that-are-not-true-as-written).

## Findings

### 1 · Missing warning, P2 · A 3D section draws a sunken room level, and neither the sheet nor the command says so

```arch
plan "S" {
  height 3000
  section A (-500,2000)->(8500,2000) look north
  room id=a at (0,0) size 4000x4000 uses living label "Living"
  room id=b at (4000,0) size 4000x4000 uses living label "Pit" floor_offset -900
  walls from rooms exterior 200 partition 100
  door on a.bottom at center width 900
  door between a and b at 800 from start width 900
  window on b.right at center width 1200
}
```

- **Actual:** `archlang3d section` draws one floor line, marked ±0.000 "Floor", through both rooms. The sheet carries two notes, about the
  ground level and about the roof, and the command prints the same two. `archlang3d elevation --side south` is silent in the same way. Only
  `--json` has the `room-floor-offset-omitted` row, under `assumptions`.
- **Expected:** a third note on the sheet and on stderr: room "b" is written 900 mm lower and is drawn on the storey floor.
  `archlang3d section --help` says "what the sheet leaves out is written on it, on stderr and in --json's notes and assumptions",
  and the package's README says "The sheet names what is missing, the command prints the same".
- **By hand:** the section passes through both rooms at y 2000. The floor right of x 4000 should be at -0.900, and the window in the
  right-hand wall 900 mm lower than drawn. Whoever gets the sheet alone reads ±0.000 as a fact.
- **How often:** every section or elevation of a plan with an offset other than 0.
- **Since:** new. 1.92.0 has no `floor_offset`.
- **Known?** No card found. RM9.975 added the `assumptions` row and not the note. The third step of that card, which draws the floors, would
  end it.

### 2 · Wrong hint and a false warning, P3 · The rules on windows between two rooms use the sill of the wrong floor

```arch
plan "W" {
  height 4000
  room id=a at (0,0) size 4000x4000 uses living floor_offset -1900
  room id=b at (4000,0) size 4000x4000 uses dining
  walls from rooms exterior 200 partition 100
  window id=m at (4000,2000) width 1500 wall partition sill 300 head 1500
  furniture bookcase at (3650,1250) size 300x1500 rotate 90
}
```

- **Actual:** `W_FURNITURE_OVER_WINDOW` for the bookcase in "a", and its hint offers "a unit no higher than the sill (300 mm)".
- **Expected:** silence. With `floor_offset -1500` the warning is right, and the hint should say 1800 mm.
- **By hand:** the sill is counted from the higher floor, that of "b", so it is 300 mm above the storey floor. `describe` says so. The
  bookcase stands 1900 mm lower, so for it the sill is at 300 + 1900 = 2200 mm. The rule passes over windows with a sill of 2100 mm
  or more. Write the same glass with no offset, `sill 2200 head 3400`, and it is silent.
- **The same** with a `stove` in place of the bookcase: `W_HOB_UNDER_WINDOW` warns of a window whose sill is 2200 mm above the
  kitchen's floor.
- **Cause (my reading):** `src/lint/clearance-measure.ts` compares `w.sill` as written. That is right on the higher side of the wall and for an
  outside wall, where only one floor counts.
- **Since:** new.
- **Known?** No card found.

### 3 · Missing note, P2 · `repair` names no new warning when it turned a piece and did not move it

```arch
plan "T" {
  room id=r at (0,0) size 2900x3450 uses bath
  walls from rooms exterior 200 partition 100
  door on r.bottom at center width 900
  furniture wc id=p at (200,300) size 400x700 rotate 90
}
```

- **Actual:** the WC is turned from 90 to 0, "turned to put its back against the wall on its top side", and `unresolved` is empty.
  `lint` now gives `W_WC_SIDE_CLEARANCE`, which the plan did not have: 300 mm to the side wall where 400 mm is needed.
- **Expected:** the line `repair` writes after a move: "W_WC_SIDE_CLEARANCE: … The plan did not have this before the repair".
- **By hand:** the centreline is at 200 + 400 / 2 = 400 mm, and the wall's face at 100 mm, so 300 mm.
- **The same** with a bed turned so that its head is at a window:

  ```arch
  plan "B" {
    room id=r at (0,0) size 2900x3450 uses bedroom
    walls from rooms exterior 200 partition 100
    door on r.bottom at center width 900
    window id=w on r.top at 1900 from start width 800 sill 0
    furniture bed id=p at (800,100) size 1500x2000 rotate 90
  }
  ```

  The bed is turned to 0 and `W_BED_HEAD_AT_WINDOW` is new: the head now covers all 800 mm of the window. Nothing is said.
- **Cause (my reading):** `noteAdded` in `src/repair.ts` looks at changes of the kind `moved` only. Both codes are in the list of warnings it
  names.
- **Since:** the silence is in 1.92.0, which named no new warning at all. The sentence that promises it is new.
- **Known?** In part: HUNT-67 saw it for a stove that is turned, under "Seen, not counted". No card found.

### 4 · False warning, P3 · Three Chinese ways of saying "not accessible" are now read as accessible

```arch
plan "L" {
  room id=a at (0,0) size 3000x2500 uses wc label "未设无障碍卫生间"
  walls from rooms exterior 200 partition 100
  door on a.bottom at 800 from start width 900
  furniture wc against a.top offset 1500 size 400x700
}
```

- **Actual:** `W_ACCESSIBLE_WC_SIDE_WALL`. The same for 「不设无障碍卫生间」 and 「不适合无障碍」.
- **Expected:** silence, as for 「非无障碍」 and 「没有无障碍卫生间」. The label says that there is no accessible toilet.
- **Cause (my reading):** the negation has to stand directly before 无障碍. A verb between the two hides it.
- **Since:** new. 1.92.0 did not read 无障碍, so these plans were silent and can now fail `lint --strict`.
- **In English the same words are older:** "Not an accessible WC", "WC isn't accessible", "WC never accessible" and "Cannot take a wheelchair" are
  read as accessible in 1.92.0 too. The changelog does not promise them.
- **Known?** No card found.

### 5 · Text, P3 · Writing `floor_offset 0` is reported as a change with nothing said about it

Take any plan, add `floor_offset 0` to room "b", and compare the two.

- **Actual:** `archlang diff` and `archlang impact --against` give "room b changed", with no detail. `--lock b` fails with "Locked room "b" changed."
- **Expected:** no row, or "floor_offset not written → 0". With 300 the row is "floor_offset 0 → 300 mm", so a room without the clause is
  taken to be at 0 there.
- **By hand:** the SVG and `lint` of the two plans are the same. The one thing that changes is that `describe` opens `heights.rooms[]`.
- **Beside it:** with `floor_offset 300` the window of that room is listed as "stayed" and `--lock w` passes, though `describe` gives its
  sill and head 300 mm higher. That may be meant, as its own statement is the same and its height above its own floor too. One sentence in the
  reference would settle it.
- **Since:** new.
- **Known?** No card found.

## Sentences of the changelog that are not true as written

For the release. All under `[Unreleased]` of the core, in the entry on `repair`.

- **"It names a new warning that a move brought."** Not every one. It names those of a fixed list of fourteen, and only after a
  move, never after a turn in place (finding 3). Outside the list, `W_CIRCUITOUS_PATH`, `W_ACCESSIBLE_WC_SIDE_WALL` and
  `W_ROOM_MISSING_DEFINING` came without a word. A true sentence: "It names a new warning about the way through or about a piece's
  clearance that moving a piece brought."
- **"A piece moved off a doorway from outside goes past the 914 mm a way out needs, not only past the door's landing."** Not when the
  piece is last pushed by the door's swing:

  ```arch
  plan "E" {
    room id=r at (0,0) size 2550x3800 uses living
    walls from rooms exterior 200 partition 100
    door id=o0 on r.right at 1400 from start width 900
    door id=o1 on r.top at 900 from start width 900
    furniture wardrobe id=f at (1750,800) size 1800x600 rotate 90
  }
  ```

  The wardrobe ends at (350,1757), "moved out of a door's swing", and `W_EXIT_APPROACH_BLOCKED` is new: 807 of 900 mm is clear. By hand the
  opening ends at y 1850, and the wardrobe at (350,1850) gives no such warning. Here `repair` does name the warning. 1.92.0 left the wardrobe in
  the wall. This is the cause of finding 2 of HUNT-67, which is still there. A true sentence adds "unless the door's swing is what
  moves it".

Two more are in the help and the README of the 3D package, not in its changelog: the sheet does not say all that it leaves out
(finding 1).

**Tried and true,** beside 1.92.0 where the old behaviour is described:

- the island's hob under `seating`, and the missing defining piece where it no longer fits; the island named by its id;
- the message for a storey in Python, by setting the variable the package sets;
- `fix` that waits while an import or a statement cannot be read; the MCP `fix` that says `canContinue`, over the protocol;
- `transform --scale`: `new-overlap`, `geometry.wider`, `dim clear`, a comment between `dim` and `faces`, and a component called in a
  branch and in a loop;
- the `finish` note without a span; the passage of a demolished wall, 700 mm before and 300 mm now;
- a wall written as two beside one written whole; a T-joint, 1500 mm before and 1300 mm now;
- the lawn at a stair's head under a pitched roof and under one with no `eaves`; the side of a `dim`;
- the label examples given, in English and Chinese; the side of a door beside a `polygon` room, in walls of 100 and 300 mm;
- every bullet about a piece drawn with `polygon`: the C-shape at 10 and 40 mm, the U-shaped worktop, the stair's hint, `contacts`, a door
  offered beside an L, `facing`, the near miss of a kind, the dashed hood in SVG, the room of an L under a turn and a mirror;
- the stray point of a room's outline; text in a polygon's `x`, `y`, `width` and `height`; an `opening` without `head` in Plan JSON;
- the `rendered` theme over a colour with alpha, in SVG; the round bay with a room of its own;
- `archlang-mcp --help` and `--version`; `squat_wc` and its label; `W_ACCESSIBLE_WC_NO_SEAT`; `describe --sources`;
- `skipped_checks` from the command and over MCP; `manifest --fixtures`, `fixtureSizes()` and `sits`; `W_OVERALL_NOT_DIMENSIONED`;
- all of `floor_offset`; and of `repair` "far fewer plans get another answer when they are turned or mirrored": of 1,057 one-room plans, 68
  in 1.92.0 and 4 now.

**3D changelog:** the model of `squat_wc`, the `room-floor-offset-omitted` row and the forms of `--help` hold.

## Already on a list, seen again

- A plan and its mirror image can still differ in the bottleneck of a walk, by the walking grid (RM9.984).
- "Repair cycles between 2 positions" still ends at one of the two; in 13 of 121 such plans the other had fewer warnings, mostly where it is outside
  the building.

## Seen, not counted

- A piece that stands more than half outside an outside wall is refused with "would put it on floor no room covers". Only the way out is tried, not the
  way in. It is the same in 1.92.0.
- Of 198 "swap W and H" lines written back into the plan, every one cleared `W_FIXTURE_BACK_TO_ROOM`, and `repair` moved none of them again. Two brought
  `W_PATH_TOO_NARROW`.
- The library's `diffPlans()` has no row for a changed `floor_offset`, and none for a changed `floor` either. The documentation promises the row
  for the commands only.

## What agreed

- **`floor_offset`:** with the clause taken out, the SVG and `lint` of all 285 plans were the same, and the DXF of the plans it was
  tried on. Sill and head agreed with a hand calculation beside one room and between two, in a `strip`, on an upper storey, in a
  component turned and mirrored, and in a wall with its own height. Plan JSON gave back the same drawing, heights and warnings.
- **Roofs and heads:** `E_OPENING_ABOVE_WALL`, its hint and the roof checks add the offset.
- **3D:** one `room-floor-offset-omitted` row for each room with an offset other than 0, and none for 0.
- **Bays:** a main room and a bay with two offsets, in a component turned and mirrored, gave 6200 and 4200 mm in every position.
  1.92.0 lost the 4200.
- **`sits`:** of the 204 words of the catalogue, each one's `sits` is what the overlap check does with it against a bookcase. The one that
  differs, `tv`, is explained in the furniture reference.
- **`suggest`, `fix`, `repair` in a row:** no error, and no choice of `suggest` that did not compile. Taking the offsets out changed no
  suggestion. `repair` did not undo what `suggest` had added.
- **A second `repair`** changed nothing, and the offsets changed nothing in what it does.

## What was not done

- **Not tried from the changelog:** the playground's buttons and its Lint list; the walled yard whose gate opens onto water; the language
  reference drawing its examples at load; the entries marked "in the repository only"; the dashed hood in PDF and DXF; the `garage`
  panel beside a `polygon` room; the hint of `W_SEAT_FACING_AWAY`; the words of the Plan JSON schema; the bound on
  furniture parts and the window reveal in 3D; that `finish` still writes `wc`; the Python package itself, as against its variable.
- The MCP server was built and called over its own protocol. The one offered to this session did not connect.
- Loops, terrain and inches were hardly used with `floor_offset`. No GLB was opened in another program.
- Windows and macOS were not tried. The vitest suites, e2e and benchmarks are CI's.
