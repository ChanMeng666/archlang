# HUNT-67: does a suggestion about furniture hold when it is followed

A search for errors only; no code is changed. `finish` (with its `furnish` stage), `suggest` and `fix` were run on
`integration/batch-0102i` at `a0ebec04` (the same tree as `main` at `eca7b7aa`), as built from source. `repair` was run on
`claude/rm9.987` at `501132d1`, the branch that is changing it. Every finding was run again on the published 1.90.0 and
1.91.0. About 4,900 generated plans were used: 1 to 6 rooms, about one in ten with an L-shaped room, rooms with `uses`,
with a label in English or Chinese or with neither, furniture drawn by its outline, islands with stools, written or derived
walls.

**One finding is new in the batch: number 1.** The other six are in 1.91.0 and, but for the one about stools, in 1.90.0. Number 2
is the one to read before `claude/rm9.987` is merged.

## Findings

### 1 · New in the batch, P2 · The first choice of `suggest` depends on which room is written first

```arch
plan "O" {
  room id=b at (4000,0) size 2500x4400 uses hall label "B"
  room id=a at (0,0) size 4000x4400 uses dining label "A"
  walls from rooms exterior 200 partition 200
  door on a.top at center width 900 sliding
}
```

- **Actual:** for room "B" `suggest` offers three doors in the outside wall, `door on exterior at 39.908% width 900` first. The door
  between the two rooms is not among them. Write room `a` before room `b`, the same drawing, and
  `door on partition at 50% width 900` comes first.
- **Expected:** the door between the rooms first, in both. 1.90.0 and 1.91.0 do that.
- **By hand:** the front door is a sliding door that leaves 450 mm, so the way into the building is too narrow whatever is
  added. `W_PATH_TOO_NARROW` says so once, and names the first written room it applies to. With the door pasted it names "A" in
  one order and "B" in the other.
- **Cause (my reading):** the check for a new warning sees that the name changed from "A" to "B", takes the old
  warning for one the door brought, and drops the door. With `swing into a` in place of `sliding` both orders agree.
- **How often:** 4 of 437 plans with the rooms shuffled. It needs a narrow way in that is there already.
- **Known?** No card found. RM9.986 brought the check.

### 2 · Advice that stops short, P2 · `repair` leaves a piece in front of the way out and says there is nothing to repair

```arch
plan "Exit" {
  room id=a at (0,0) size 5000x3000 uses living label "Living"
  walls from rooms exterior 200 partition 100
  door id=d on a.left at center width 900 swing into a
  window on a.right width 1200
  furniture sofa id=f at (700,500) size 900x2000 rotate 90
}
```

- **Actual:** the sofa moves to x 901, "moved out of a door's swing", and `unresolved` is empty. `lint` still gives
  `W_EXIT_APPROACH_BLOCKED`. With the sofa drawn at x 950 nothing moves and the command prints "no changes — nothing to repair",
  with the same warning.
- **Expected:** x 1014, or a line in `unresolved`. Draw the same sofa at x 300, nearer the door, and the branch does move it to
  1014, which is clean.
- **By hand:** the wall's face is at x 100 and the way out needs 914 mm, so 1014. At 901 it is 113 mm short, which is what the
  hint of `lint` says.
- **How often:** on 1,528 plans the warning was left in 153. In 42 of them `unresolved` was empty, and in 84 more it spoke of
  other things only.
- **Cause (my reading):** the 914 mm are used when a piece is pushed out of a doorway, not when it is pushed out of
  a swing, and a piece that only stands in the 914 mm is not looked at.
- **Since:** the silence is in 1.90.0. The branch fixed the sofa at x 300, which 1.91.0 leaves at 901.
- **Known?** In part. It is the rest of class 2 of `repair-suggest-audit.md`, which asked to "say so in `unresolved`". The help of the
  warning says "`repair` does not move a piece for it". That is a reason for no move, not for "nothing to repair", and on the
  branch it is no longer always true.

### 3 · A refusal that is not true, P2 · Mirror the plan and `repair` no longer finds the place it found

```arch
plan "R" {
  component c() {
    room id=a at (0,0) size 3500x3450 uses circulation label "A"
    room id=b at (3500,0) size 3150x3450 uses circulation label "B"
    room id=c at (6650,0) size 4700x3450 uses circulation label "C"
    walls from rooms exterior 200 partition 120
    door at (0,1300) width 900 wall exterior swing into a
    door at (3500,2200) width 900 wall partition swing into b
    door at (6650,1150) width 800 wall partition swing into b
    furniture wardrobe id=w at (4350,180) size 1200x600
    furniture bed_single id=f at (3650,1400) size 2000x1000 rotate 270
  }
  place c() as k at (0,0) mirror x
}
```

- **Actual:** the bed moves to (3860,1400), in the component's own coordinates, and stays in the door's swing, because "a further move would pinch the walk to
  "C" below 700 mm". The same under `rotate 270`. As written, and under `rotate 90`, `rotate 180` and `mirror y`, it moves to
  (4290,2182), and no warning is left.
- **Expected:** (4290,2182) in all six. `lint` is silent with the bed there in all six, and `describe` gives 740 mm for
  the walk to "C" in each.
- **By hand:** the wall's face is at x 3560, so 730 mm are free beside the bed, and 1402 mm between the bed and the
  wardrobe.
- **How often:** 2 of 352 plans turned or mirrored as a component gave a "would pinch" one way round only.
- **Since:** 1.90.0 or earlier. 1.91.0 blames "the fixpoint"; the branch now gives this reason.
- **Known?** The cause probably: the walking grid moves by a cell with the page (RM9.984, RM9.1000, finding 6 of HUNT-64). That
  it turns into a refusal is not written there.

### 4 · The answer turns with the page, P2 · `finish` furnishes a bathroom, or leaves it empty

```arch
plan "B" {
  room id=bath at (0,2010) size 2120x4450 uses bath
  room id=hall at (0,0) size 2120x2010 uses circulation
  wall id=s exterior thickness 200 { (2120,6460) (0,6460) (0,0) (2120,0) close }
  wall id=p partition thickness 100 { (2120,2010) (0,2010) }
  door at (2120,4340) width 1000 wall exterior swing into bath
  door at (730,2010) width 900 wall partition swing into hall
}
```

- **Actual:** nothing is written: "bath" was left empty, the checks "rejected 4 complete wet-room sets (W_PATH_TOO_NARROW)".
  Turn the page by half a turn (every x becomes 2120 - x and every y 6460 - y) and a WC, a basin and a shower are written.
- **Expected:** one answer. Paste those three lines into the plan above:

  ```text
  furniture wc against wall s segment 1 offset 550 side left in bath
  furniture basin against wall s segment 0 offset 400 side left in bath
  furniture shower against wall s segment 1 offset 3500 side left in bath
  ```

  It compiles, and `lint` gives no new warning, by the default rules or under `accessibility-advisory`.
- **By hand:** it is the same layout in the same house. `describe` gives the walk to the hall 840 mm in one and 700 mm in the
  other, and neither is the gap: the shower's corner (1120,3950) and the door's jamb (940,4400), on the turned page, are 485 mm apart.
- **How often:** in 392 plans, each turned twice, 18 get other pieces one way round. In 6 of them a room is furnished one way and
  left empty or short of its main piece the other. In the rest a fridge, a coffee table or the second counter comes or
  goes, or a bath becomes a shower. Shuffling the rooms did it once.
- **Cause:** `finish` refuses a layout that narrows a walk already under the 900 mm of `accessibility-advisory`, and the walk is read
  on the grid of finding 3, so 840 mm stays 840 one way round and becomes 700 the other. An optional piece
  lost this way has no note.
- **Since:** 1.90.0 or earlier.
- **Known?** The grid is (RM9.984, RM9.1000). No card names `finish`. This plan would do as a test for those cards.

### 5 · "No position" when there is one, P3 · `finish` tries the middle of the room only, and says it tried them all

```arch
plan "Dine" {
  room id=a at (0,0) size 2900x3300 uses dining label "Dining"
  walls from rooms exterior 200 partition 100
  door on a.bottom at 1600 from start width 900 swing into a
  window on a.top at 800 from start width 900
}
```

- **Actual:** "no position for the required `dining_table` in "a" clears its walls, its doors and the pieces before it — the room was
  left empty".
- **Expected:** the table, or a reason that says what was tried. `furniture dining_table in a anchor top-left flush size 1800x1500`
  compiles and brings no warning, by the default rules or under `accessibility-advisory`.
- **By hand:** the table then ends at y 1600 and the wall at the door is at y 3200: 1600 mm. In the middle, the small table ends at y
  2300, 900 mm from the door, and 914 are needed.
- **The same with a bed or a sofa:** they are tried in the corners, in the middle of a wall and beside another piece, and the
  sentence is the same.
- **How often:** of 26 rooms of one required piece left empty, 7 had a place without a new warning along a wall or, for a table,
  anywhere on a 100 mm grid: 4 dining rooms, 2 living rooms and a bedroom.
- **Since:** 1.90.0 or earlier.
- **Known?** No card found. The comment in `furnish-table.ts` says where each piece goes. `docs/furniture.md` and the message do not.

### 6 · Advice that stops short, P3 · An island is moved as if its stools were not there

```arch
plan "S" {
  room id=a at (0,0) size 5000x3000 uses kitchen label "K"
  walls from rooms exterior 200 partition 100
  door id=d on a.left at center width 900 swing into a
  furniture island id=i at (700,750) size 1000x1500 seating left stools 2 overhang 300
}
```

- **Actual:** nothing moves: "moving it to (901,750) would leave a stool of it in door "d"'s swing".
- **Expected:** a place past the door for both. At x 1700 all four warnings of the island are gone.
- **By hand:** the swing ends at x 900 and the worktop was moved just past it. The stools stand 400 mm in front of the worktop, so
  the island has to go 400 mm further for the swing, and to 1014 + 400 = 1414 for the way out.
- **The same with a wall:** at x 300 the stools stand in the left wall and the worktop is clear of it. `repair` moves nothing and
  says to move the island by hand, where 200 mm to the right would do.
- **Every way round:** the same under `rotate 90`, `rotate 180` and `mirror x`. With `seating right` the island does move.
- **Since:** 1.91.0, which brought `seating`.
- **Known?** No card found. The reference says that "`repair` moves the stools with their island", and that much is so.

### 7 · The answer depends on the order, P3 · `fix` turns a door only when it is the one written first

```arch
plan "D" {
  room id=a at (0,0) size 4200x1900 uses circulation label "A"
  room id=b at (0,1900) size 4200x2500 uses circulation label "B"
  room id=c at (4200,0) size 2100x4400 uses circulation label "C"
  walls from rooms exterior 300 partition 100
  door id=d at (3150,1900) width 900 wall partition swing into b
  door id=e at (4200,2750) width 800 wall partition swing into b
  door id=f on b.bottom at 1000 from start width 1000 swing out
}
```

- **Actual:** the leaves of `d` and `e` meet. `fix` changes nothing and calls the warning "hint only". Write `e` before `d` and it
  applies `hinge right` to `e`, which clears the plan.
- **Expected:** the same edit in both, or the hint naming it.
- **By hand:** the warning is put on the door written first. Turning `d` brings the hinges closer, from 1566 to 750 mm, and
  turning `e` parts them. Only the first door's own change is tried.
- **How often:** 1 of 181 plans with the openings shuffled.
- **Since:** 1.90.0 or earlier.
- **Known?** No card found. The closed work on this rule was about hinges that did not help.

## Already on a list, seen again

- **Which of two bad places `repair` keeps is decided by the page.** When it ends with "repair cycles between 2 positions", the piece is
  left at the one further left or up on the page. Of 352 plans placed as a component and turned, 20 put a piece elsewhere,
  18 of them in this way. In some the warnings left are of another kind, or one more. Both places are named in
  `unresolved`. This is class 1 and class 10 of the audit, which `claude/rm9.987` works on.
- **First choices of `suggest` that bring a warning a later choice does not:** 34 of 1,016, mostly a wet room's door or a front door into
  a bedroom. RM9.864 and RM9.952 have it.
- **First choices pasted together:** in 9 of 51 plans with several, a door and a window land on one place and give
  `W_OPENING_OVERLAP`. It is the fourth point of RM9.822.
- **A room drawn by its outline gets no suggestion,** as the reference says. The command prints "No suitable opening was
  found." for it, and `--json` gives an empty list, though nothing was looked at. One sentence would do.

## Seen, not counted

- A fixture that floats is pushed to the nearest wall even when it cannot stand with its back to that wall. Then
  `W_FIXTURE_FLOATING` becomes `W_FIXTURE_BACK_TO_ROOM`, with the place to put it in `unresolved`. The 47 such places that were tried each
  cleared the warning and brought no other.
- After `fix` turns a hob, a sink or a WC round, `W_HOB_NO_LANDING` or `W_FURN_CLEARANCE` can be new (8 of 137 plans it changed).
  They were hidden while the piece faced the wall. `repair` does the same with a stove it turns (2 of 352 plans) and has no note
  for it.
- `finish` can bring `W_ROOM_TOO_SMALL` or `W_ROOM_TOO_NARROW` under the residential profiles, because a double bed makes a double bedroom. The
  reference says these profiles are left out.
- `suggest` offers nothing for a small room in which every door would stand in the way of the furniture, and the command does not say
  that this is the reason.
- Most other new warnings after a first choice of `suggest` are about a room that could not be reached before, and was not judged.

## What agreed

- **The text:** nothing that any of the five wrote failed to compile. No comment and no id was lost, and every line of the source is still
  there after `finish`. Half the lines carried comments, some in Chinese.
- **A second run** of `repair`, `finish` and `fix` changed nothing.
- **`suggest`:** 1,354 choices pasted alone. Each removed the warning it was made for, and none failed to compile.
- **`repair`:** the log named every piece that changed. Shuffling the rooms or the openings changed nothing in 352 plans, and an upper
  storey or a component placed without a turn gave the same lines.
- **`finish` with its sheet:** 194 plans, a third of them on two storeys: no new warning it had not named, and each drawing
  fits its sheet.
- **`fix`:** 569 plans with misspelt words, openings beside their wall, doors too wide and pieces turned round, with and without
  `--unsafe`: no plan ended with more errors. The edits were the same when 181 plans were turned or
  written in another order, but for finding 7 and a plan whose mirrored doors hang on the other side.
- **Two storeys:** `suggest` gave the ground floor of 84 houses the choices it gives the same floor alone, and the first choices on
  each storey worked.
- **Inches:** 65 plans written in inches, and the same plans in the millimetres they stand for, got the same answers from all
  the commands. A coordinate written as a sum is not moved, as the reference says.

## What was not done

- Stairs, columns, voids, curved or slanted walls, imports, `keep`s, loops and `facing` were not in the plans.
- `suggest` was not run on rooms inside a placed component, and `finish` does not furnish them.
- The commands were called through the library, and `fix` through a copy of the command's own loop. The plans of findings 2 and 7 were run
  through the command line as well. The MCP server, the playground and the editor were not tried.
- No drawing was judged by eye. Windows and macOS were not tried. The vitest suites, e2e and benchmarks are CI's.
