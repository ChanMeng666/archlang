# Change one room without moving the others

An assistant that is asked to "make the entry a bit wider" will often rewrite the whole plan, and
the rooms you had already settled drift. ArchLang gives you a way to say what must not change and to
have the compiler check it: `archlang impact` compares the plan before and after an edit and `--lock`
turns "these must stay put" into an exit code.

## The plan

The plan is the one from [Draw a plan from an image or PDF](from-an-image.md). Save it as `old.arch`.
The edit below changes the entry's width, which is one number, `split`:

```arch static
  let split = 3000
```

The three rooms are written with ids (`r_main`, `r_hall`, `r_bath`), the front door is `d_front` and
the window is `w_main`. A lock names an element by the `id=` its author wrote.

## Ask what an edit would do, before making it

`--set` overrides a top-level `let` and compares the plan before and after, without touching the file:

```bash
archlang impact old.arch --set split=3200 --lock r_main,w_main
```

```text
split: 3000 → 3200
Lets (1):
  split: 3000 → 3200
Changed (7):
  door d_front moved 100 mm right
    why: on r_hall (resized) ← reads split (3000 → 3200)
  ...
Held (3):
  ...
Broke (0): none
Healed (0): none
Unchanged diagnostics: 0
Locked (2): none changed
```

The report lists what moved with the chain that moved it, what stayed although something it depends
on changed, and what newly warns. The locked living room and window did not change, so the exit
code is `0`.

## Make a lock fail loudly

Now suppose the assistant changes `hall_d` instead, making the entry deeper. That pushes into the
living room:

```bash
archlang impact old.arch --set hall_d=1700 --lock r_main,w_main,d_front
```

```text
Locked (3): 1 changed, 0 refused
  E_LOCKED_ELEMENT_CHANGED: Locked room "r_main" resized (16.2 m² → 15.1 m²; bottom edge -200 mm).
```

The exit code is `2`. A lock reports an element that moved, resized, was re-hosted, changed its
swing or kind, vanished or appeared; a relabel is not a change. Each report carries the element's position before
and after; with `--against`, in both files.

## Compare two files

When the edit was made by hand or by an assistant, compare the files instead of a number:

```bash
archlang impact new.arch --against old.arch --lock r_main,w_main,d_front --json
```

Read the `lock` object in the JSON: `violations[]` for what changed and `refused[]` for a lock that
could not be checked. A lock on an id that was not written as `id=` (an assigned one such as
`room_3`, which shifts when a statement is inserted above it) is refused with `E_LOCK_UNNAMED`:
write the id first. A lock checks the lowest storey only.

Note that a door centred on a room (`at center`) moves when that room is resized. If the lock on
`d_front` fails for that reason, either the lock was right and the edit is wrong, or the door should
be given a fixed position (`at 1500 from start`).

## Declare what must always hold

A lock is a check you run for one edit. A `keep` is written into the plan and holds for every
edit. The compiler measures it and never moves anything to make it true:

```arch static
  keep fixed r_main.bottom at 3000
```

With that line in the plan, `archlang impact old.arch --set hall_d=1700` lists it under "Keeps
broke": `residual 0 → -200 mm`, with the room that changed. The other forms (`align`, `equal`,
`offset`, `min clear`, `on axis`, `stacked`) are in the [language
reference](language-reference.md#keep--declared-invariants-checked-and-never-solved).

## From tape readings to two rooms

<a href="https://archlang.uk/recipes/measured-pair.arch" download>Download the measured pair</a>
to try moving a shared wall in an existing home. The example uses two adjoining rectangles and straight walls of constant thickness.
For a sloping wall, a wall that changes thickness along its run or a non-rectangular room, stop
here. Record the actual faces and corners separately. A single width cannot describe them.

### Field record

Keep the original sheet alongside the source. These are illustrative readings, all in **mm**.

| What was read | Source | Reading (mm) |
|---|---|---|
| West and east clear widths | Tape between finished wall faces, west to east | 2850 and 3850 |
| Clear depth in each room | Tape between north and south inside faces | 3800 in both |
| West exterior, divider, east exterior thicknesses | Tape across the three reveals, including finishes | 200, 100, 200 |
| North and south wall thicknesses | Tape across each reveal | 200 each |
| Overall width and depth | Independent outside-face measurements | 7200 and 4200 |

**Unconfirmed.** Opening positions and services have yet to be surveyed. The file leaves them
out. Expect the entrance and room access warnings until the openings are recorded.

**Author's datum.** Put the intersection of the west and north wall centrelines at (0, 0),
with x increasing east and y south. Use the clear readings to place the walls. Reserve the
independent outside measurements for the two `keep fixed` checks.

### Convert and check

A room's `size` spans wall centrelines. Add half the thickness on each side to the clear distance.
The west room is **2850 + 200/2 + 100/2 = 3000 mm** wide. The east room is
3850 + 100/2 + 200/2 = 4000 mm wide. Each is 3800 + 200/2 + 200/2 = 4000 mm deep.
The divider's two halves count once across the pair. The outside width is
200 + 2850 + 100 + 3850 + 200 = 7200 mm.

From a repository checkout, run each trial against the original file. The overrides leave it intact.

```bash
plan=docs-site/public/recipes/measured-pair.arch
npm run cli -- describe "$plan" --json
npm run cli -- impact "$plan" --set shift=100
npm run cli -- impact "$plan" --set west_t=240
npm run cli -- impact "$plan" --set outside_w=7250
```

To read each trial back, change just that `let` in a copy and run `describe` on the copy.
Read the two `rooms[].bbox.w` values, subtract the corresponding half-thicknesses and
check the result against `net_area_m2` using the 3.8 m clear depth. Read the outside size
from `bbox_outer`. The last column below is the width check's `keeps[].residual_mm`,
modelled minus measured.

| Trial | Centreline widths (mm) | Clear widths (mm) | Net areas (m²) | Outside (mm) | Residual (mm) |
|---|---|---|---|---|---|
| Original | 3000 / 4000 | 2850 / 3850 | 10.83 / 14.63 | 7200 × 4200 | 0 |
| Divider 100 mm east | 3100 / 3900 | 2950 / 3750 | 11.21 / 14.25 | 7200 × 4200 | 0 |
| West wall 240 mm | 3020 / 4000 | 2850 / 3850 | 10.83 / 14.63 | 7240 × 4200 | +40 |
| Outside reading 7250 mm | 3000 / 4000 | 2850 / 3850 | 10.83 / 14.63 | 7200 × 4200 | −50 |

- **Move the divider.** `shift` changes the split within a fixed span. Only the divider and
  the two rooms appear under `Changed`. The outside faces stay at x = −100 and 7100 mm.
- **Change one thickness.** With the west centreline fixed, 20 mm goes outward and the
  divider moves 20 mm east. The file allows for each wall's square end caps at the corners.
  The original tape width now disagrees by 40 mm.
- **Check a conflicting total.** Changing only `outside_w` moves no geometry. Both conflicting
  trials report `W_KEEP_VIOLATED`. Check the reveals, the overall reading and each clear width
  on site. Keep the discrepancy on record and never scale the rooms to make it disappear.
- **Leave a thickness unknown.** Delete `let divider_t = 100` in a copy called `missing.arch`.
  Run `npm run cli -- describe missing.arch --json` and
  `npm run cli -- impact missing.arch --against "$plan"`. Expect `ok: false`, `E_UNKNOWN_REF`
  for `divider_t` and no comparison. Get the missing reading before calculating either width.
  Zero would describe a different wall.

## Make the assistant do it this way

Give the assistant these rules with the edit request:

- Edit the existing file. Do not regenerate it.
- Before writing, run `archlang impact` with `--lock` on every id the request did not name.
- After writing, run `archlang validate plan.arch --strict` and report the `impact` result.
- To make sure it edits the revision you meant, pass `--expected-hash <sha256>` to `fix`, `repair` or
  `finish`; the hash is the `source_hash` of a `--json` run. A file that changed in between is
  refused with `E_STALE_SOURCE` and exit `4`.

## Storeys that must line up

For a plan with `level` blocks, a structural grid shared by all storeys is an `axes` block, and a
stair or lift with the same id on two storeys is one shaft. `keep stacked core on levels 1 2` holds a
shaft's footprint over itself. See [What is new](whats-new.md#stacked-storeys).

### Keep a wet room over the one below

`archlang score plan.arch --taste generic` reports `A_WET_UNSTACKED` (criterion R20) when a bath
or WC stands over or under no bath or WC on the next storey that has one. It is advice:
rooms that do not stack are legal, `lint` never reports them, and the plan has no fact for a pipe
wall. When the stack matters to the design, write it into the plan so that every later edit is
checked against it. Give the two rooms one id (ids are unique within a storey, so the same id on two
storeys is allowed) and keep that id stacked at the plan's root:

```arch static
  keep stacked r_wet on levels 1 2
  level 1 "Ground floor" {
    room id=r_wet at (0,7700) size 2200x2300 label "Cloakroom" uses wc
  }
  level 2 "First floor" {
    room id=r_wet at (0,7700) size 2200x2300 label "Bathroom" uses bath
  }
```

The keep compares the room's four edges on each storey, so the two rooms must have the same
rectangle; a polygon room is refused. An edit that moves the bathroom to the other end of the
landing then reports `W_KEEP_VIOLATED` with the residual in mm ("its top edge is 7700 mm above where
it is on level 1") and moves nothing. Add `advisory` at the end of the line to have it reported
without failing `validate --strict`: no warning is raised, and the broken keep shows only in the
`keeps[]` of `validate --json` and `describe --json`, with `"holds": false` and the residual. The
taste score never reads the keep: it compares the floors themselves.
