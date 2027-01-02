# Common mistakes

The diagnostics an assistant meets most often when it writes ArchLang, with what each means and the
fix. The [tests](../test/docs-common-mistakes.test.ts) run the [example plans](../scripts/common-mistakes.ts)
through the CLI to reproduce each diagnostic in the tables and check one fix for each row that
names a code.
`archlang explain <CODE>` prints the full entry and the [error catalog](error-codes.md) lists
all of them. Most diagnostics carry a `fix` field in `--json` output, and
`archlang fix plan.arch --dry-run` previews the machine-applicable ones.
One run can stop at its pass limit with edits still available, even when it exits successfully.
In that case the text log suggests running `fix` again on the result and `--json` adds
`canContinue: true`. Review the diff first. A further run need not resolve every problem.

Never drop or change a requirement to pass a check — if you fall short, report which requirement
you missed, by how much, and the closest fix that respects the brief.

## Writing the plan

| Mistake | What you see | Fix |
|---|---|---|
| Positioning a door by absolute coordinates | `W_DOOR_OFF_WALL`: the door does not lie on any wall | Host it by relation: `door between a and b …` or `door on <room>.<edge> …`. When the nearest wall is an authored wall with an id, the `at` is two literal numbers and the statement draws one door, the diagnostic offers `door on <wall> at N%`. `archlang fix` applies it if the statement names that wall, or the door stands on the boundary of the two rooms the wall divides, and the rooms the door stands in or beside are still joined by it. Otherwise check that it is the wall you meant, then write `wall <id>` in the statement, or `door on <wall> at N%` yourself. A door in a loop, or in a component used twice, gets no fix: correct its `at` by hand. A wall made by `walls from rooms` gets no machine fix: host the door by rooms. |
| Hosting an opening on a room edge with no wall there | `E_OPENING_NO_SHARED_WALL` | Add `walls from rooms`, or draw the wall. Rooms alone draw no walls. |
| Adding feet and inches again where a length was written once | `E_OPENING_NO_SHARED_WALL` on an edge a millimetre or two off its wall; the first hint names both coordinates | Each imperial literal rounds to a whole millimetre on its own, so `12ft` + `12ft` is 7316 but `24ft` is 7315. Write each length once and build on it (`let H = 12ft`, then `2 * H`), or draw the wall to the room's datum (`b.bottom`). See [Imperial input](language-reference.md#imperial-input). |
| An opening too close to a wall junction | `E_OPENING_NIB`: refused, not moved | Narrow it, move it along the shared edge, or move the wall that meets the run. |
| Furniture `against wall … offset N` past the end of the wall | `E_FURN_AGAINST`: offset is outside the segment run | Keep the offset inside the run the message quotes, or place by room: `in <room> anchor … flush`. |
| Forgetting the bathroom's contents | `W_ROOM_NO_FIXTURE` | Place a `shower`, `bathtub`, `wc` or `basin`; the hint quotes a line to start from. |
| A bathroom reached only through a bedroom | `W_BATH_VIA_BEDROOM` | Join it to a hall or living space. |
| A door that swings into furniture | `W_SWING_OBSTRUCTED`, `W_DOORWAY_BLOCKED` | Move the piece clear of both the swing and the approach. If `W_SWING_OBSTRUCTED` is the only warning, you can instead make the `hinge` or `swing` change its hint offers, or use a sliding or pocket door (a sliding door opens only half its `width`). A sliding or pocket door still needs a clear approach. After `archlang repair`, check the swing again. |

### My room is smaller than I measured

You measured from one inside edge to the other. `size` measures between wall centrelines,
so copying your measurement into `size` makes the room too small by half a wall on each side.

For a rectangular room with `walls from rooms`, put your measurements after `clear`.
The `at` point still marks the corner where the wall centrelines cross.

```arch
plan "Inside measurements" {
  units mm
  room id=studio at (0,0) clear 4800x3800 label "Studio"
  walls from rooms exterior 200 partition 100
  door on studio.bottom at center width 900
  dim clear (studio.left,studio.cy)->(studio.right,studio.cy) offset 0
}
```

Drawing the walls yourself? Replace `walls from rooms` with your own `wall` and write
the room as `size 5000x4000`. Keeping `clear` on the room would give `E_ROOM_CLEAR`.

Add half a wall thickness on each side. The left wall's inside edge is at `x = 100`,
so its centreline is at `x = 0`. The right centreline is at `x = 5000` (100 + 4800 + 100 mm).

```arch
plan "Hand-drawn walls" {
  units mm
  room id=studio at (0,0) size 5000x4000 label "Studio"
  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  door on studio.bottom at center width 900
  dim clear (studio.left,studio.cy)->(studio.right,studio.cy) offset 0
}
```

In both drawings, `dim clear` shows the same 4800 mm inside width.
With 12 ft between two 6-inch walls, put their centrelines `12ft6in` apart.

See [when a wall extends past the point you wrote](../docs-site/guide.md#where-a-wall-ends).

### Why two curve dimensions appear

A written `dim radius` or `dim diameter` can share a [curve call-out](language-reference.md#dimensioning-a-curve-v124)
with `dims auto` on the same storey and in the same component instance. Write the dimension
beside the wall or room it measures. A reference from outside a placed instance keeps both
call-outs. Mirroring the instance also keeps both. On a mirrored diameter the labels can
fall on opposite sides of the line or in the same place. Turning a diameter end for end keeps
both call-outs too.

The two measurements must name the same room or wall segment, start and end at the same
points in the same order, and have the same text and zero offset. With
`sheet text { decimal "," }`, both derive a label such as `R3000,2`. An explicit
`text "R3000.2"` keeps the point. Omit the override to share the automatic label.

## Checking and editing

| Mistake | What you see | Fix |
|---|---|---|
| Running `arch` instead of `archlang` | The wrong program runs on Linux, macOS and Git Bash | Call `archlang`, or `npx -y @chanmeng666/archlang`. |
| Stopping at "it compiles" | Nothing; a plan can compile and still be unsound | Run `archlang validate plan.arch --strict`, and read `describe` against the brief. |
| Regenerating the whole file for a small edit | Rooms you had settled drift | Edit in place and check with `archlang impact --against old.arch --lock <ids>`; see [Change one room](edit-one-room.md). |
| Locking an element that has no written id | `E_LOCK_UNNAMED` | Write `id=` on the element in both versions. |
| `--set` with a name that is not a top-level `let` | `E_SET_OVERRIDE` | Name a top-level `let` the message lists, or compare two files with `--against`. |
| Editing a file that changed since you read it | `E_STALE_SOURCE`, exit `4` | Re-read the file and redo the edit; pass `--expected-hash` (the `source_hash` that `archlang fmt plan.arch --json` prints without writing the file; `validate`, `lint`, `describe` and `compile` print none) to `fix`, `repair` and `finish` to get this guard. |
| Breaking a declared invariant | `W_KEEP_VIOLATED` with a signed residual in mm | The edit moved something a `keep` holds; undo it, or change the keep deliberately. |

## It compiles, but it means something else

Each line in the first column is accepted and drawn, but not as most people expect. The middle
column starts with one of three answers:

- **Warned**: `archlang validate plan.arch` tells you.
- **Not warned yet**: the plan shows the slip, but no check looks for it today.
- **Not checked**: the line is a fair thing to write, so ArchLang cannot know you meant something else.

To see how your own plan was read, run `archlang describe plan.arch`. The
[same tests](../test/docs-common-mistakes.test.ts) compile both versions of every row and compare what
`describe` reports.

| What you write | How ArchLang reads it | What to write instead |
|---|---|---|
| `scale 1:50` and no paper size | **Warned.** The drawing is not printed at 1:50. `W_SCALE_WITHOUT_PAPER` says so. | Name the paper as well: `paper A3`. |
| `grid 100`, then a room with `size 4950x4000` | **Warned.** Sizes are rounded to the grid, so the room becomes 5000 wide. `W_GRID_SNAPPED` gives both sizes. | Use a grid your sizes fit, such as `grid 50`, or remove the grid. |
| Furniture sized in metres: `sofa … size 1.8x0.9` | **Warned.** Plain numbers are millimetres, so the sofa is under 2 mm long. `W_LENGTH_IN_METRES` says so and gives the size in millimetres. | Write millimetres: `size 1800x900`. |
| A `wc` and a `basin` in a room that says `uses living` | **Not warned yet.** The room is checked as a living room. The toilet does not make it a bathroom. | `uses wc`, or a bathroom if it has a shower or bathtub. |
| Walls, a door and furniture, but no `room` | **Not warned yet.** The plan has no rooms and no floor area, so the checks on rooms have nothing to check. | Add the room inside the walls: `room id=r at (0,0) size 5000x4000`. |
| A room with no `label` | **Not checked.** The drawing shows the area but no name. | Add the name: `label "Study"`. |
| A room with `label "Bedroom"` and `uses office` | **Not checked.** Where the two disagree, `uses` decides most checks, so the window check for bedrooms skips this room. Some checks do read the label, and an intent file looks at it first and counts the room as a bedroom. | Make them agree: `uses bedroom`. |
| Nothing at all for a desk the brief asks for | **Not checked.** `lint` reads the plan, not the brief, so it cannot miss the desk. | Add it: `furniture desk in r anchor top flush size 1400x700`. To have the brief checked too, write it as an [intent file](intent.md#fixture-counts) and run `archlang validate plan.arch --intent brief.json`. |
| `furniture bed … label "Guest bed"` | **Not checked.** Furniture that has its own symbol is drawn without its label. The words stay in `describe`. | Put the words on the room: `label "Guest bedroom"`. |
| `sofa against r.top offset 1000 size 1600x900` to leave 1000 mm beside the sofa | **Not checked.** The offset runs from the room's corner to the middle of the sofa. Only 100 mm is left beside it. | The wall is 200 mm thick. Add half the sofa (800) and half the wall (100): `offset 1900`. |
| `door between a and b at 1000 from start width 900` to start the door at 1000 mm | **Not checked.** The middle of the door is at 1000, so the door starts at 550. | Add `to jamb`, which measures to the near side of the door: `at 1000 from start to jamb`. |
| `swing out` on a bottom wall drawn from left to right | **Not checked.** In and out follow the direction the wall was drawn, not the building. This door opens into the room. | `swing outward` opens away from the building, whichever way the wall was drawn. |
| `for i in 1..3` to get three windows | **Not checked.** The last number is left out, so you get two: 1 and 2. | End one higher: `for i in 1..4`. |
| A new window above a `window` that has no id | **Not checked.** Things without an id are numbered from the top of the file. The old `window_1` is now `window_2`, and anything that used the old name points at the new window. | Name what you refer to: `window id=w_main`. |
| `12ft + 12ft` for a length you measured as 24 ft | **Not checked.** Each length is rounded to a whole millimetre before adding: 3658 + 3658 = 7316, but 24 ft is 7315. | Write the whole length once: `24ft`. |

## Exit codes

`0` ok, `1` internal or I/O error, `2` an error in the source (deterministic: fix it, do not retry
blindly), `3` bad usage, `4` stale source.

## Where to look next

- [Use it from an agent](https://archlang.uk/agents) and the [one-page spec](https://archlang.uk/spec)
- [Draw a plan from an image or PDF](from-an-image.md)
