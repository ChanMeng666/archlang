# AF117 · Do the printed texts work when pasted back?

Measured at commit `ee8dc4440`. Of **605 texts** pasted one at a time into plans with one
planted slip, 262 cleared their diagnostic and raised nothing new, 340 cleared it and another finding
appeared, 3 left it standing. None failed to parse and none named a room or wall the plan lacks.
Another 10 pastes were `maybe-incorrect` fixes, counted apart: 7 cleared, 3 cleared with a new finding.

The script sorts the 340 by what the new finding says:

- **247** are "did you mean" names where every new finding quotes the same wrong name. That is its next use,
  which still has to be corrected. In 42 of them the name offered was not the renamed id.
- **70** are "did you mean" names that brought another finding: 54 over the renamed id and 16 over another id. The
  sweep does not say whether the first error was hiding it or the offered name caused it.
- **23** are fixes, hints and suggestions. They were read one kind at a time and, with the 3 that stayed and the names
  that were not the renamed id, are the source of the findings below.

Nothing here changes the compiler, a hint or a fix. Each finding needs its own card.

## After RM9.952

RM9.952 took up findings 1, 3, 5, 6 and 7. RM9.704 had already made the fix of finding 2 `maybe-incorrect`, and
finding 4 is RM9.864's. The rest of this page is the first run, as it was. The same command (`--draws 3`) before and
after the change, both on the code of commit `92e5dd90` (which prints more texts than the first run did):

| Code | Text | Before: pasted, cleared, cleared with a new finding, stays | After |
|---|---|---|---|
| W_BOUNDARY_NO_WALL | hints | 4, 1, 2, 1 | 2, 2, 0, 0 |
| W_ROOM_MISSING_DEFINING | hints | 6, 5, 1, 0 | 6, 6, 0, 0 |
| W_ROOM_MISSING_DEFINING | next | 5, 4, 1, 0 | 5, 5, 0, 0 |
| E_UNKNOWN_REF | name | 464, 151, 313, 0 | 421, 134, 287, 0 |
| E_KEEP_TARGET | name | 4, 1, 1, 2 | 1, 1, 0, 0 |
| W_OPENING_OVERLAP | clause | 2, 2, 0, 0, and 2 with no place | 4, 4, 0, 0 |
| W_SWING_ROOM_NOT_ADJACENT | fixes (maybe) | 18, 17, 0, 1 | 20, 20, 0, 0 |
| E_FURN_ROOM | fixes (maybe) | 250, 250, 0, 0 | 298, 298, 0, 0 |

All texts: 1,118 before, 1,121 after. Ids offered once per slip: 99 before, 20 of them not the renamed id; 87 after, 6 of
them not the renamed id.

What is left in these codes:

- All but 55 of the 287 `E_UNKNOWN_REF` names show only the next use of the same wrong name. The 55 are names whose plan has
  other uses of the lost room in clauses the first error was hiding.
- A deleted room whose name is one letter from another's (`r_corr` beside `r_wcorr`) is still offered: nothing in the source
  tells it from a slip of the pen.

## Findings

Every input was replayed through `archlang validate --json` by pasting the quoted text before the plan's last `}`,
except where the text replaces another. "New" means not in HUNT-50 or HUNT-51 and no card found for it.

### 1 · P2 · New · `W_BOUNDARY_NO_WALL` offers a wall that stops at the jamb of an off-wall door

```arch
plan "Gap" {
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  room id=a at (0,0) size 4000x4000 label "Living" uses living
  room id=b at (4000,0) size 4000x4000 label "Study" uses office
  door at (4000,2000) width 900
  door on shell at 2000 width 900
  window on shell at 6000 width 1200
  window on shell at 23000 width 1200
}
```

- **Printed:** "Draw the missing partition, e.g. `wall partition thickness 100 { (4000,0) (4000,1550) }`".
- **After pasting:** `W_BOUNDARY_NO_WALL` is still there for the other half, `W_DOOR_OFF_WALL` is still there and
  `W_OPENING_PAST_WALL_END` is new.
- **By hand:** `wall partition thickness 100 { (4000,0) (4000,4000) }` leaves no warning at all. The door at
  (4000,2000) was meant to stand in that wall, so its own span is part of the missing wall.
- Mirrored, turned by 90 degrees and with the shell written in reverse, the result is the same. Deleting the
  partition of `examples/accessible.arch` gives it too.
- RM9.551 dealt with a gap that ends at a wall. This one ends at a door that has no wall.
- **Where:** the hint in `src/lint/rules/enclosure.ts`.

### 2 · P2 · New · The safe fix of `E_ATTACH_POS_RANGE` chooses which rooms a door joins

```arch
plan "Clamp" {
  wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (0,2000) (9000,2000) }
  wall id=q partition thickness 100 { (6000,2000) (6000,4000) }
  room id=a at (0,0) size 9000x2000 label "Hall" uses hall
  room id=b at (0,2000) size 6000x2000 label "Office" uses office
  room id=c at (6000,2000) size 3000x2000 label "Store" uses storage
  door on w at 4000 width 900
  door on w at 12000 width 900
  door id=d on p at 101% width 900
}
```

- **Printed:** a `machine-applicable` fix to `on p at 92.777%`, which plain `archlang fix` writes.
- **After pasting:** the error is gone. The door joins Hall and Store, which already had a door, and
  `W_ROOM_DISCONNECTED` says the Office cannot be entered.
- **Expected:** ADR 0011 keeps `machine-applicable` for a fix that is provably correct. The end of the wall is the
  nearest place that fits, but where other walls meet the host it is a choice between rooms, so
  `maybe-incorrect` fits better. On a wall with one room on each side nothing is chosen.
- In the sweep 5 of 19 such fixes brought a new finding, all on round walls. Each left a room cut off or an opening
  over two rooms: `aquarium.arch`, `library.arch` and three in `showcase/library-pavilion.arch`.
- RM9.564 moved the fix to a place where the door fits. It did not look at the rooms.
- **Where:** `attachPosFix` in `src/attach-pos-fix.ts`.

### 3 · P2 · New · The WC offered for an accessible WC breaks the rule for accessible WCs

```arch
plan "WC" {
  wall id=s exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }
  room id=r at (0,0) size 3000x3000 label "Accessible WC" uses wc
  furniture basin in r anchor top-left flush size 500x400
  door on s at 4500 width 900
}
```

- **Printed:** "Add it (nothing to import), e.g. `furniture wc in r anchor top flush size 400x700`", and the same in
  `next.hint`.
- **After pasting:** `W_ROOM_MISSING_DEFINING` becomes `W_ACCESSIBLE_WC_SIDE_WALL`. With the label "WC" the same text
  leaves nothing.
- **By hand:** `furniture wc at (2250,100) size 400x700 in r` is clean, so a place exists.
- `test/lint-hint-paste.test.ts` holds these hints to "raises nothing new" but none of its rooms is labelled accessible.
- **Where:** the checks a set goes through in `src/lint/defining.ts`.

### 4 · P2 · Extends HUNT-50 F3 · `suggest` puts a choice that warns above one that does not

```arch
plan "Junction" {
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  wall partition thickness 100 { (0,3000) (6000,3000) }
  wall partition thickness 100 { (4900,3000) (4900,6000) }
  room id=hall at (0,0) size 6000x3000 label "Hall" uses hall
  room id=a at (0,3000) size 4900x3000 label "Living" uses living
  room id=c at (4900,3000) size 1100x3000 label "Store" uses storage
  door on shell at 3000 width 900
  door at (2500,3000) width 800
  window on shell at 15500 width 1500
}
```

- **Printed, in this order:** `door at (5450, 3000) width 900`, `door at (4900, 4500) width 900`, then a door to the outside.
- **After pasting:** the first raises `W_OPENING_AT_JUNCTION`. The second is clean.
- HUNT-50 F3 reports that a choice does not say it adds a warning. The order is the extra point: an agent that
  takes the first choice gets the worse one. The mirrored, turned and reversed plans do the same.
  `showcase/kit-of-parts.arch` without its ensuite door shows it with three new warnings on the first choice.
- Over the sweep 14 of 52 choices cleared their fault and added a finding. In 3 of the 14 that was only
  `W_GRID_SNAPPED`, from a position off the plan's grid, which is HUNT-50 F3's second form. The other 11 added more.
- `test/suggest.test.ts` pastes the first choice of each suggestion and checks only the fault it names.
- **Where:** `suggestionsInOrder` and `pasteCheck` in `src/suggest.ts`. RM9.864 (todo) is about its order.

### 5 · P3 · New · "Did you mean" offers a neighbour when the room is gone

```arch
plan "Gone" {
  wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  room id=r_living at (0,0) size 9000x4000 label "Living" uses storage
  door on w at 2000 width 900
  furniture table at (r_dining.cx, r_dining.cy) size 800x800
}
```

- **Printed:** "did you mean "r_living.cx"?" and the same for `cy`.
- **After pasting both:** no finding is left. The table stands in the living room, not in a dining room that no longer exists.
- The script counts each id offered once per slip. After an id slip 69 were offered: 61 were the renamed id and 8
  another one, such as `r_bed1` for `r_bed2` when that room is now `z_bed2`. After a deleted statement 4 were offered,
  each another id.
- **Expected:** the wording is a question, so this is a limit more than a fault. An agent cannot tell a near miss in
  spelling from a room that is missing.
- **Where:** the nearest-name search in `src/expr.ts`, used by `src/room-datums.ts`.

### 6 · P3 · New · A `keep` is offered a name it already holds

```arch
plan "Keep" {
  room id=r_bed1 at (0,0) size 3000x3000
  room id=z_bed2 at (4000,0) size 3000x3000
  keep equal depth r_bed1 r_bed2
}
```

- **Printed:** "`r_bed2` in `equal depth r_bed1 r_bed2` names no element here (did you mean `r_bed1`?)".
- **After pasting:** `E_KEEP_SELF`, "This keep compares one target with itself".
- **Expected:** leave out the names the same `keep` already has. `z_bed2` is then the nearest one left.
- The two rows that stayed are a smaller form of this: with two wrong names in one `keep`, only the first is named,
  so the same code comes back for the second.
- **Where:** the hint in `src/keep-measure.ts`.

### 7 · P3 · New · `W_OPENING_OVERLAP` prints places for two openings and locates one

```arch
plan "Overlap" {
  wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  room id=r at (0,0) size 9000x4000 label "Shop" uses office
  door at (3000,0) width 1000 wall w swing in
  door at (4000,0) width 1000 wall w swing in
}
```

- **Printed:** four hints that end in an `at (x, 0)`. The first two are for the flagged door. The last two begin "Or
  move the door" and are for the other one.
- **Actual:** the diagnostic has no `related` location, and the id of the other door is only in a later hint. Here it is
  `door_1`, a name that is not in the source. Pasted over the flagged door, `at (2900, 0)` lands on the other door.
- **Expected:** a `related` span on the other opening. The sweep could not place these texts and lists them as "no place".
- **Where:** `src/lint/rules/openings.ts`.

## Codes the seven paste tests do not name

`E_ATTACH_POS_RANGE`, `E_KEEP_TARGET`, `E_LAYOUT_REF` and `W_LENGTH_IN_METRES` are the codes with text to paste that
none of the seven tests names. All 17 texts of `W_LENGTH_IN_METRES` and the single-use names of `E_LAYOUT_REF` worked.
Other tests cover the fixes of these codes, such as `test/machine-fix-safety.test.ts`, but they do not paste every printed text.

The table's last column reads the codes from the tests' source, leaving out comment lines. A named code is not proof
that each of its texts is pasted: findings 1, 3 and 4 are all in codes that a paste test names.

## Who prints and who applies these texts

| Reader | Hints | Fixes | Suggestions |
|---|---|---|---|
| CLI | `compile`, `lint`, `validate` (and its `next.hint`) print them | `fix` applies the first ranked one, `maybe-incorrect` only with `--unsafe` | `suggest` prints, never applies |
| MCP (`packages/mcp/src/tools.ts`) | In every diagnostic and in `next` | `fix`, the same ranking | `suggest` |
| LSP and VS Code | In the message (`editors/vscode/src/diagnostics.ts`) | Quick fixes in `src/lsp.ts` | None |
| Playground | Diagnostics, lint and checks panels | The fix button in `edit-mode.ts` | `suggest-panel.ts` |
| `repair` | None read | None read, it moves furniture by its own search | None |
| 3D package | None read | None read | None |

Finding 2 therefore reaches the CLI, MCP, the LSP and the playground through the one list in `fixes`.

## Reproduce

`npx tsx scripts/paste-sweep.ts --draws 3 --jobs 4` prints the [full run](#full-run). The report does not depend on
`--jobs`. With one draw (the default) the slips are AF116's own 305: 179 raised a diagnostic and 203 texts were
pasted (85 cleared, 117 cleared with a new finding, 1 stayed), plus one `maybe-incorrect` fix. `--sample` takes two plans.
`test/paste-sweep.test.ts` holds the sorting to hints written by hand, one of them naming a wall that does not exist.

## Reading the table

| Text | What is pasted | Where |
|---|---|---|
| fixes | The edits of one entry of `fixes`, each alternative by itself | At the edits' own spans |
| hints | A whole statement in backticks in any hint. Statements joined by "and" go in together | Before the brace that closes the storey or the plan |
| next | The same, from `next.hint` of `validate --json` | The same |
| suggest | Every candidate, not only the first | At `insertAt`, else before the plan's last brace |
| name | The name after "did you mean" | Over the wrong name the hint or message quotes |
| clause | A clause in backticks with a figure in it | Over the one clause of the flagged statement with the same first word and shape |

The card asks for the first four. `name` and `clause` are the other printed texts that have only one possible place.

- **Cleared** means fewer findings with the same code, storey and location, moved along with the edit. For `suggest` it is
  fewer with its code on that storey. A warning that is gone because a new error stopped `lint` counts as **stays**.
- **Cleared, new** means another finding also appeared, wherever it is. It can be one the first error was hiding.
- **Only the next use** means the message of every new finding quotes the wrong name that was pasted over. The
  **renamed id** is the one the slip wrote in place of the lost one. Any other id offered counts as **another id**.
- **Unparsable** means more syntax errors than before.
- **Not applicable** is counted beside the four results. It means the pasted text raised a missing room, wall or edge where
  it stands. `walls from rooms` derives nothing while the plan has another error, so that case is left out.
- Text with a hole in it (`…` or `<mm>`) is listed, not filled. A word, a clause without a figure and a quote of the plan's own
  source are not text to paste.
- A statement is judged by what the compiler says. Whether the plan is what its author wanted is not measured.

The slips are AF116's eight operators on clean examples, so codes they cannot raise are not in the table. A plan with
`import`ed parts is pasted into at the top level only.

## Full run

Seed 116, 3 draws. 54 clean plans, 757 slips, 470 with a diagnostic, 615 texts pasted.

### Counts

| Code | Text | Pasted | Cleared | Cleared, new | Stays | Unparsable | Not applicable | Paste tests |
|---|---|---:|---:|---:|---:|---:|---:|---|
| E_ATTACH_POS_RANGE | fixes | 19 | 14 | 5 | 0 | 0 | 0 | **gap** |
| E_KEEP_TARGET | name | 4 | 1 | 1 | 2 | 0 | 0 | **gap** |
| E_LAYOUT_REF | name | 8 | 5 | 3 | 0 | 0 | 0 | **gap** |
| E_OPENING_NIB | clause | 2 | 2 | 0 | 0 | 0 | 0 | opening-repairs |
| E_UNKNOWN_REF | name | 464 | 151 | 313 | 0 | 0 | 0 | opening-repairs |
| W_BATH_VIA_BEDROOM | suggest | 4 | 1 | 3 | 0 | 0 | 0 | suggest |
| W_BEDROOM_NO_WINDOW | suggest | 3 | 3 | 0 | 0 | 0 | 0 | suggest |
| W_BOUNDARY_NO_WALL | hints | 4 | 1 | 2 | 1 | 0 | 0 | hint-paste-wall-sill, lint-fix-texts |
| W_HOB_NO_LANDING | hints | 1 | 1 | 0 | 0 | 0 | 0 | lint-fix-texts |
| W_HOB_NO_LANDING | next | 1 | 1 | 0 | 0 | 0 | 0 | lint-fix-texts |
| W_LENGTH_IN_METRES | clause | 17 | 17 | 0 | 0 | 0 | 0 | **gap** |
| W_NO_ENTRANCE | suggest | 15 | 14 | 1 | 0 | 0 | 0 | suggest |
| W_OPENING_OVERLAP | clause | 2 | 2 | 0 | 0 | 0 | 0 | lint-fix-texts |
| W_ROOM_MISSING_DEFINING | hints | 6 | 5 | 1 | 0 | 0 | 0 | lint-hint-paste, lint-fix-texts |
| W_ROOM_MISSING_DEFINING | next | 5 | 4 | 1 | 0 | 0 | 0 | lint-hint-paste, lint-fix-texts |
| W_ROOM_NO_FIXTURE | hints | 10 | 10 | 0 | 0 | 0 | 0 | lint-hint-paste, lint-fix-texts |
| W_ROOM_NO_FIXTURE | next | 10 | 10 | 0 | 0 | 0 | 0 | lint-hint-paste, lint-fix-texts |
| W_ROOM_UNREACHABLE | suggest | 30 | 20 | 10 | 0 | 0 | 0 | suggest |

### `maybe-incorrect` fixes, not failures

| Code | Text | Pasted | Cleared | Cleared, new | Stays | Unparsable | Not applicable | Paste tests |
|---|---|---:|---:|---:|---:|---:|---:|---|
| E_LAYOUT_REF | fixes | 8 | 5 | 3 | 0 | 0 | 0 | **gap** |
| E_OPENING_NIB | fixes | 2 | 2 | 0 | 0 | 0 | 0 | opening-repairs |

### What the new findings are

| Code | Text | Cleared, new | Only the next use of the wrong name | Another finding | Codes of the others |
|---|---|---:|---:|---:|---|
| E_ATTACH_POS_RANGE | fixes | 5 | 0 | 5 | W_CONNECTOR_AMBIGUOUS 4, W_ROOM_DISCONNECTED 1, W_ROOM_UNREACHABLE 1, W_SWING_OBSTRUCTED 1 |
| E_KEEP_TARGET | name | 1 | 0 | 1 | E_KEEP_SELF 1 |
| E_LAYOUT_REF | name | 3 | 0 | 3 | E_OPENING_NO_SHARED_WALL 3 |
| E_UNKNOWN_REF | name | 313 | 247 | 66 | E_DATUM_UNPLACED 2, E_OPENING_HOST_AMBIGUOUS 1, E_OPENING_NIB 10, E_OPENING_NO_SHARED_WALL 46, E_ROOMS_OVERLAP 1, E_WALL_BETWEEN_NOT_ADJACENT 6 |
| W_BATH_VIA_BEDROOM | suggest | 3 | 0 | 3 | W_DOORWAY_BLOCKED 3, W_OPENING_AT_JUNCTION 2, W_SWING_OBSTRUCTED 3 |
| W_BOUNDARY_NO_WALL | hints | 2 | 0 | 2 | W_DOOR_OFF_WALL 2, W_WINDOW_OFF_WALL 2 |
| W_NO_ENTRANCE | suggest | 1 | 0 | 1 | W_CIRCUITOUS_PATH 1, W_OPENING_AT_JUNCTION 1 |
| W_ROOM_MISSING_DEFINING | hints | 1 | 0 | 1 | W_ACCESSIBLE_WC_SIDE_WALL 1 |
| W_ROOM_MISSING_DEFINING | next | 1 | 0 | 1 | W_ACCESSIBLE_WC_SIDE_WALL 1 |
| W_ROOM_UNREACHABLE | suggest | 10 | 0 | 10 | W_ANNOTATION_OVERLAP 1, W_DOORWAY_BLOCKED 3, W_DOOR_NEAR_CORNER 1, W_GRID_SNAPPED 5, W_OPENING_AT_JUNCTION 3, W_PATH_TOO_NARROW 2, W_ROOM_VIA_PRIVATE 1, W_SWING_OBSTRUCTED 3 |

`suggest` choices with nothing new but `W_GRID_SNAPPED`: 3.

### Ids offered by "did you mean", once per slip

| Slip | Ids offered | The renamed id | Another id |
|---|---:|---:|---:|
| drop-statement | 4 | 0 | 4 |
| id-letter | 69 | 61 | 8 |

The names pasted that cleared with a new finding, by what was offered:

| Offered | Only the next use | Another finding |
|---|---:|---:|
| The renamed id | 205 | 54 |
| Another id | 42 | 16 |

### Looks like source, not pasted

| Code | Text | Why | Count | One of them |
|---|---|---|---:|---|
| W_OPENING_OVERLAP | clause | no place | 2 | `at (20400, 12000)` |
| W_ROOM_MISSING_DEFINING | hints | placeholder | 10 | `furniture stove in r_kitch …` |
| W_ROOM_MISSING_DEFINING | next | placeholder | 3 | `furniture stove in r_kitch …` |
| W_TABLE_NO_SEAT | hints | placeholder | 4 | `furniture chair … in r_bed` |
| W_TABLE_NO_SEAT | next | placeholder | 3 | `furniture chair … in r_bed` |

### Raised with no text to paste

`E_ATTACH_WALL_REF`, `E_DATUM_UNPLACED`, `E_FACING_MISS`, `E_FACING_TARGET`, `E_FURN_AGAINST`, `E_FURN_ROOM`, `E_LAYOUT_UNPLACED`, `E_OPENING_NO_SHARED_WALL`, `E_PLACE_REF`, `E_ROOF_AMBIGUOUS`, `E_ROOF_SELF_INTERSECT`, `E_ROOMS_OVERLAP`, `E_ROOM_NOT_RECTANGLE`, `E_WALL_BETWEEN_NOT_ADJACENT`, `E_WALL_BETWEEN_ROOM`, `W_ACCESSIBLE_WC_SIDE_WALL`, `W_ANNOTATION_OVERLAP`, `W_CIRCUITOUS_PATH`, `W_CONNECTOR_AMBIGUOUS`, `W_DOOR_OFF_WALL`, `W_FIXTURE_FLOATING`, `W_FLOOR_UNASSIGNED`, `W_HABITABLE_NO_WINDOW`, `W_OPENING_OFF_WALL`, `W_ROOM_DISCONNECTED`, `W_ROOM_NOT_ENCLOSED`, `W_ROOM_NOT_EQUATOR_FACING`, `W_ROOM_OVERLAP`, `W_ROOM_TOO_SMALL`, `W_ROOM_VIA_PRIVATE`, `W_SWING_ROOM_NOT_ADJACENT`, `W_WET_ROOM_DOOR`, `W_WINDOW_OFF_WALL`

### One of each that did not simply clear

| Code | Text | Result | File | Slip | Pasted | New |
|---|---|---|---|---|---|---|
| E_ATTACH_POS_RANGE | fixes | cleared+new | aquarium.arch | past-wall [7329,7331) 101 | `on rotunda at 98.676%` | W_ROOM_DISCONNECTED |
| E_ATTACH_POS_RANGE | fixes | cleared+new | library.arch | past-wall [7252,7254) 101 | `on w_drum at 96.885%` | W_CONNECTOR_AMBIGUOUS |
| E_ATTACH_POS_RANGE | fixes | cleared+new | showcase/library-pavilion.arch | past-wall [4644,4646) 101 | `on w_drum at 95.669%` | W_CONNECTOR_AMBIGUOUS, W_SWING_OBSTRUCTED |
| E_ATTACH_POS_RANGE | fixes | cleared+new | showcase/library-pavilion.arch | past-wall [15095,15097) 101 | `on w_drum at 96.2%` | W_CONNECTOR_AMBIGUOUS, W_ROOM_UNREACHABLE |
| E_KEEP_TARGET | name | cleared+new | showcase/row-houses.arch | id-letter [5940,5941) z | `h1.r_bed1` | E_KEEP_SELF |
| E_KEEP_TARGET | name | stays | showcase/row-houses.arch | id-letter [5828,5829) z | `h1.z_bed1` | - |
| E_LAYOUT_REF | fixes | cleared+new (maybe) | knob-flat.arch | id-letter [954,955) z | `z_hall` | E_OPENING_NO_SHARED_WALL |
| E_LAYOUT_REF | name | cleared+new | knob-flat.arch | id-letter [954,955) z | `z_hall` | E_OPENING_NO_SHARED_WALL |
| E_LAYOUT_REF | fixes | cleared+new (maybe) | knob-flat.arch | id-letter [764,765) z | `z_live` | E_OPENING_NO_SHARED_WALL |
| E_LAYOUT_REF | name | cleared+new | knob-flat.arch | id-letter [764,765) z | `z_live` | E_OPENING_NO_SHARED_WALL |
| E_UNKNOWN_REF | name | cleared+new | courtyard-family.arch | id-letter [1851,1852) z | `zym` | E_UNKNOWN_REF |
| E_UNKNOWN_REF | name | cleared+new | courtyard-family.arch | id-letter [1627,1628) z | `ziving` | W_SWING_ROOM_NOT_ADJACENT |
| E_UNKNOWN_REF | name | cleared+new | knob-flat.arch | id-letter [954,955) z | `z_hall.bottom` | E_OPENING_NO_SHARED_WALL |
| E_UNKNOWN_REF | name | cleared+new | knob-flat.arch | id-letter [954,955) z | `z_hall` | E_DATUM_UNPLACED |
| E_UNKNOWN_REF | name | cleared+new | showcase/cafe-bakery.arch | id-letter [1334,1335) z | `z_wc_acc.left` | E_FURN_AGAINST |
| E_UNKNOWN_REF | name | cleared+new | showcase/drafting-sheets.materials.arch | id-letter [2288,2289) z | `r_bed1` | E_ROOMS_OVERLAP |
| E_UNKNOWN_REF | name | cleared+new | showcase/drafting-sheets.materials.arch | id-letter [2288,2289) z | `r_bed1` | E_WALL_BETWEEN_NOT_ADJACENT |
| E_UNKNOWN_REF | name | cleared+new | showcase/row-houses.arch | id-letter [5724,5725) z | `z_bath` | W_SWING_ROOM_NOT_ADJACENT |
| E_UNKNOWN_REF | name | cleared+new | showcase/row-houses.arch | id-letter [5724,5725) z | `z_bath.right` | E_FURN_AGAINST |
| E_UNKNOWN_REF | name | cleared+new | showcase/row-houses.arch | id-letter [5940,5941) z | `r_bed1` | E_OPENING_NIB |
| E_UNKNOWN_REF | name | cleared+new | showcase/studio-office.arch | id-letter [1276,1277) z | `r_wc_m` | E_OPENING_HOST_AMBIGUOUS |
| W_BATH_VIA_BEDROOM | suggest | cleared+new | showcase/kit-of-parts.arch | change-use [2826,2830) living | `door at (4150, 6300) width 900` | W_DOORWAY_BLOCKED, W_OPENING_AT_JUNCTION, W_SWING_OBSTRUCTED |
| W_BATH_VIA_BEDROOM | suggest | cleared+new | showcase/riverside-house.arch | drop-statement [12008,12098) ∅ | `door at (12200, 3000) width 900` | W_DOORWAY_BLOCKED, W_SWING_OBSTRUCTED |
| W_BOUNDARY_NO_WALL | hints | stays | accessible.arch | drop-statement [741,794) ∅ | `wall partition thickness 100 { (3500,0) (3500,1550) }` | W_OPENING_PAST_WALL_END |
| W_BOUNDARY_NO_WALL | hints | cleared+new | parametric.arch | drop-statement [819,893) ∅ | `wall partition thickness 100 { (4000,0) (4000,5000) }` | W_DOOR_OFF_WALL, W_WINDOW_OFF_WALL |
| W_NO_ENTRANCE | suggest | cleared+new | courtyard-house.arch | drop-statement [5121,5209) ∅ | `door on shell at 34.364% width 900` | W_CIRCUITOUS_PATH, W_OPENING_AT_JUNCTION |
| W_ROOM_MISSING_DEFINING | hints | cleared+new | practice-office.arch | drop-statement [5362,5423) ∅ | `furniture wc in r_wc anchor bottom flush size 400x700` | W_ACCESSIBLE_WC_SIDE_WALL |
| W_ROOM_MISSING_DEFINING | next | cleared+new | practice-office.arch | drop-statement [5362,5423) ∅ | `furniture wc in r_wc anchor bottom flush size 400x700` | W_ACCESSIBLE_WC_SIDE_WALL |
| W_ROOM_UNREACHABLE | suggest | cleared+new | courtyard-family.arch | drop-statement [3619,3709) ∅ | `door at (5475, 16000) width 900` | W_GRID_SNAPPED, W_OPENING_AT_JUNCTION |
| W_ROOM_UNREACHABLE | suggest | cleared+new | showcase/cafe-bakery.arch | drop-statement [2755,2848) ∅ | `door at (5475, 8500) width 900` | W_GRID_SNAPPED, W_SWING_OBSTRUCTED |
| W_ROOM_UNREACHABLE | suggest | cleared+new | showcase/cafe-bakery.arch | drop-statement [2755,2848) ∅ | `door at (6500, 7825) width 900` | W_GRID_SNAPPED |
| W_ROOM_UNREACHABLE | suggest | cleared+new | showcase/drafting-sheets.materials.arch | drop-statement [4322,4408) ∅ | `door at (7500, 4100) width 900` | W_ANNOTATION_OVERLAP |
| W_ROOM_UNREACHABLE | suggest | cleared+new | showcase/drafting-sheets.materials.arch | drop-statement [4322,4408) ∅ | `door on w_bed23 at 12.162% width 900` | W_DOORWAY_BLOCKED, W_DOOR_NEAR_CORNER, W_PATH_TOO_NARROW, W_ROOM_VIA_PRIVATE, W_SWING_OBSTRUCTED |
| W_ROOM_UNREACHABLE | suggest | cleared+new | showcase/ferry-terminal.arch | drop-statement [14094,14151) ∅ | `door on w_wcs at 82% width 900` | W_DOORWAY_BLOCKED |
| W_ROOM_UNREACHABLE | suggest | cleared+new | showcase/kit-of-parts.arch | drop-statement [4583,4671) ∅ | `door at (4150, 6300) width 900` | W_DOORWAY_BLOCKED, W_OPENING_AT_JUNCTION, W_PATH_TOO_NARROW |
| W_ROOM_UNREACHABLE | suggest | cleared+new | showcase/riverside-house.arch | drop-statement [12008,12098) ∅ | `door at (10600, 2150) width 900` | W_OPENING_AT_JUNCTION, W_SWING_OBSTRUCTED |
