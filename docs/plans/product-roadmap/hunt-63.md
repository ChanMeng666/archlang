# HUNT-63: where the new features of 1.90 and 1.91 meet

A search for errors only; no code is changed. Everything was run on `release/1.91.0` as built from its branch, and
compared with 1.90.0 and 1.89.0. About 3,600 generated plans and 30 hand-made ones were read by two or more exits of
the tool, or by a hand-made oracle.

No wrong length, area or stool position was found. There are eight findings: two wrong results of low reach, two
doubtful pieces of advice or reporting, and four matters of text. Findings 2, 3 (its seat case), 4 and 6 are first
visible in 1.91.

## Findings

### 1 · Wrong result, P2 · Under a coarse `grid`, `suggest` offers a window behind a wardrobe first

```arch
plan "W" {
  grid 250
  room id=b at (0,0) size 3500x2500 uses bedroom label "Bed"
  walls from rooms exterior 250 partition 250
  door id=d on b.left at center width 1000 swing out
  furniture wardrobe id=w in b anchor top-left flush size 1250x500
}
```

- **Actual:** the first choice is `window on exterior at 14.583% width 1200`. Pasted, it adds
  `W_FURNITURE_OVER_WINDOW`. The choices at 64.583% and 39.583% come after it and do not add that warning.
- **Expected:** the two clear places first, as with `grid 50` or no grid, where the place behind the wardrobe is last.
- **By hand:** everything in this plan is on the grid, and it compiles without a note. 1200 is not a multiple of 250, so every one of the three windows is snapped (to 1250) and adds
  `W_GRID_SNAPPED`. My reading is that none then counts as clean, so the order no longer tells the blocked place from
  the free ones. The wardrobe stands at the top left, where the first window is.
- **The same cause, with a door:** the default door is 900 wide and is not snapped before it is printed. With
  `grid 400` and a ruleset of `minPathClearWidthMm: 800`, `suggest` prints `door on partition at 50% width 900`. It is
  drawn 800 wide, 740 clear, and the same ruleset then reports `W_PATH_TOO_NARROW` (60 mm short). 1.91 rounds a door
  up to the grid when the rules ask for more than 900, but not at 900 or less.
- **Since:** 1.89.0 or earlier for the window and the fixed 900. The door case under a ruleset can only be asked for
  since 1.91, because `suggest` took no ruleset before.
- **Known?** Class 14 of `repair-suggest-audit.md` is about the printed point, not the width or the order.

### 2 · Wrong drawing, P2 · The hob is drawn over the knee space

```arch
plan "H" {
  room id=k at (0,0) size 6000x5000 label "K"
  furniture island id=i at (2000,1500) size 1800x1000 seating top stools 3 overhang 300
}
```

- **Actual:** the hob's plate is drawn from y 1580 to y 2180. `describe()` gives the cabinet from y 1800 to y 2500, and
  the dashed line of the cabinet face is at y 1800. The plate crosses it, with the two large burners in front of
  the stools over nothing.
- **Expected:** the hob inside the cabinet, or no hob where it does not fit.
- **By hand:** 1500 + 300 = 1800 is the cabinet face. 1800 - 1580 = 220 mm of a 600 mm plate has no cabinet under it.
  `seating bottom` with `overhang 500` does the same on the other side: the cabinet stops at y 2000 and the plate
  at y 2180, 180 mm past it.
- **Since:** new in 1.91. The hob stands where it stood before; what is new is that the plan now says where the cabinet is.
- **Known?** No card found. The design says to retain the sink or hob, and does not say where.
- The 3D model draws no hob, so it does not show this.

### 3 · Doubtful advice, P3 · The hint for a missing kitchen piece ignores the space you asked to keep clear

```arch
plan "P" {
  room id=k at (0,0) size 5000x3600 uses kitchen label "Kitchen"
  walls from rooms exterior 200 partition 100
  door id=d on k.left at 1000 from start width 900 swing out
  window on k.right width 1200
  furniture island id=i at (1300,900) size 2400x900 seating bottom stools 3 overhang 200 clear behind 900
}
```

- **Actual:** `W_ROOM_MISSING_DEFINING` offers `furniture kitchen_sink in k anchor top-right flush size 800x600` and
  `furniture counter in k anchor bottom flush size 600x600`. Pasted together, they bring a new warning:
  "The counter leaves 700 mm behind the stools. You asked for 900 mm."
- **Expected:** statements that bring no such warning. The same counter with `anchor left` or `anchor right` lints clean here.
- **By hand:** the worktop ends at y 1800 and the stools at y 2200. The counter's front is at 3500 - 600 = 2900, so
  700 mm are left.
- **Rate:** 11 of 37 plans in a small sweep of this room.
- **Since:** older than 1.89.0 for `clear front 1300` on the island. `clear behind` adds a second way into it in 1.91.
- **Known?** No card found. The warning's text promises only "clear of the room's walls, doors and furniture", so
  this may be a limit to write down rather than an error.

### 4 · Repeated warning, P3 · One blocked door is reported once or twice, by where the island stands

```arch
plan "C" {
  room id=k at (0,0) size 6500x3600 uses kitchen label "Kitchen"
  room id=b right-of k size 3000x3600 uses bedroom label "Bed"
  walls from rooms exterior 200 partition 100
  door id=d on k.bottom at 2800 from start width 900 swing into k
  door id=e between k and b at 900 from start width 800 swing into k
  window on b.right width 1200
  window on k.top width 1200
  furniture bed_double id=f0 at (2850,1100) size 1500x2000 rotate 180
  furniture island id=i at (1743,1400) size 700x1800
}
```

- **Actual:** two `W_PATH_TOO_NARROW`, for "Kitchen" and for "Bed", both saying that "bed_double" leaves 400 mm of the
  door from outside into "Kitchen" clear. With the island at x 1800, still 400 mm for both rooms, there is one.
- **Expected:** one in both plans, since it is the same bed at the same door.
- **By hand:** `describe().circulation` gives 400 mm for both rooms in both plans, so nothing but the count changes.
- **Since:** new in 1.91, which began to measure this pinch. 1.90.0 and 1.89.0 give no warning for either plan.
- **Known?** No card found. The repeat is harmless, but it makes a count of warnings jump.

### 5 · Text · `repair` names a warning that `lint` does not give

```arch
plan "R" {
  room id=k at (0,0) size 6000x5000 uses kitchen label "Kitchen"
  furniture island id=i at (1500,1500) size 2400x1000 seating bottom stools 3 overhang 300
  furniture stool id=s at (1700,2500) size 400x400
}
```

- **Actual:** `repair` leaves the island with the reason "`W_FURNITURE_OVERLAP` — its worktop or its stools stand there".
  `lint` reports `W_SEAT_DRAWN_TWICE` and no overlap.
- **Expected:** the code `lint` gives, whose remedy (delete the extra stool) is also the right one.
- **Since:** new in 1.91.

### 6 · Text · The two seat warnings do not say which island

Two seated islands in one room, both with 5 stools on 2400 mm and `clear behind 1600` with 900 mm there, give two pairs
of warnings with the same words: "The wall leaves 900 mm behind the stools. You asked for 1600 mm." and "5 stools on
this 2400 mm edge leave 480 mm per person." Only the line number, `values.subject` and, for the first, the hint tell
them apart.

- **Expected:** the island's name or id in the message, as the older message for a clear front has it.
- **Since:** new in 1.91.

### 7 · Text · `--help` is an unknown command in the 3D tool

- **Actual:** `npx archlang-3d --help` prints `archlang3d: unknown command "--help"`, then the usage lines, and exits 3.
  `-h` does the same. `npx archlang-mcp --help` prints nothing and waits for a client, which looks like a hang; it ends
  with exit 0 when its input closes.
- **Expected:** the usage and exit 0, as `archlang --help` does. It is the first thing a new user types.
- **Since:** the 3D tool of 1.89.0 already did this. The short npm names now lead more people to it.

### 8 · Text · The Python package answers with command-line words

- **Actual:** `archlang.compile(source)` on a plan with `level` blocks raises an error that tells the reader to add
  `--level <n>` or `-o <file>`.
- **Expected:** `level=2`, as the package's README writes it.
- **Since:** the first release of the package (it starts the published 1.90 core). 1.89.0 had no Python package.

## What agreed

- **Seats, by hand oracle:** 384 plans over every side, turn and mirror, alone and inside a placed component. The stools,
  the cabinet, the depth behind and the place per person were right in all of them.
- **Seats against hand-written stools:** 600 plans gave the same warnings, walking widths and access, apart from the
  one documented difference (`W_SEAT_DRAWN_TWICE`).
- **Feet, upper storeys, outlines, loops, Plan JSON:** the same answer by each way of writing. A JSON file with a wrong
  `seating` is refused with the path of the field.
- **`values` against the message:** 539 repository fixtures and about 1,400 generated close calls, in millimetres, feet
  and inches, with profiles. No number differed.
- **Hints with a number:** 107 "stools n" hints and 77 "move apart by n" hints were applied. Each removed its warning,
  except where the move would have left the room, which was not tried.
- **`suggest`:** 240 plans under profiles and rulesets, and 240 before and after Plan JSON. Everything pasted compiled.
  A first door between two rooms can still swing into a seat behind the wall while a clean place exists; that is class 7
  of the audit (RM9.986), not counted here.
- **`fix`, `suggest`, `repair` and `finish` in a row, then again after JSON:** 75 plans, no error. New warnings were
  mostly of the kinds RM9.986 and RM9.987 already hold.
- **3D:** the island with its stools has the same extent as in the plan in 17 plans, to the millimetre of the curve
  tolerance. `check` passed on a two-storey house. The line `roof-plan` suggests was pasted into 14 plans and worked each time.
- **Sheets:** long Latin and Chinese names, notes, tables, legend and `dims auto all` on A3, A4 and no paper. The words in
  the DXF are those in the SVG, and its header extents hold the drawing. A long room name that runs past its column in the
  ROOM SCHEDULE is intended (backlog N.6).
- **First use:** the steps of the Python README, and `build`, `check`, `doctor` and `--version` of `npx archlang-3d`, on
  empty folders and caches.

## What was not done

- The published 1.91 packages were not tried, because 1.91 is not published. First use ran the 1.90 packages.
- PDF files were written but their text was not read back. One combined sheet and a few single drawings were looked at by eye.
- One of four batches of the chain `suggest`, `fix`, `repair`, `finish` ran out of time, and one new `W_HOB_NO_LANDING`
  after `finish` under the US profile was not traced.
- Seats beside curved or slanted walls, over water, and in imported files were not tried.
- DXF was read as text, not opened in a CAD program. Windows and macOS were not tried.
