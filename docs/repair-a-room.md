# Find and repair a disconnected room

This lesson follows one plan through three saves. You give its scale a sheet to print on, lose the
bedroom's door by accident, find out from `lint`, and put the door back. Each step has its own input
file, so you can open any of them on its own:
[`step-1.arch`](lessons/repair-a-room/step-1.arch), [`step-2.arch`](lessons/repair-a-room/step-2.arch)
and [`step-3.arch`](lessons/repair-a-room/step-3.arch). Every diff, report and drawing below is
generated from those files (`scripts/repair-lesson.ts`), and a test fails when a file and the page
disagree.

The starting point is [`examples/studio.arch`](../examples/studio.arch), a four-room studio. Under the
default rules `lint` reports one warning on it, `W_SCALE_WITHOUT_PAPER`: it declares `scale 1:50` but
no `paper`, so nothing says what sheet the drawing prints on at that scale (see
[when the compiler says no](says-no.md)).

To follow along, save each step's plan in a folder and run the same commands there with
`npx -y @chanmeng666/archlang` in place of `archlang`.

## Step 1: give the scale a sheet

Add `paper A3` under the scale. At 1:50 the studio, 7.2 m by 6.2 m to the outer faces of its walls, is 144 mm by 124 mm
on paper, which fits an A3 sheet.

<!-- repair-a-room:step-1:start -->

What changed since `studio.arch`:

```diff
--- examples/studio.arch
+++ docs/lessons/repair-a-room/step-1.arch
@@ -9,4 +6,5 @@
   grid 50
   scale 1:50
+  paper A3
   north up
 
```

What `lint` says (default rules):

```bash
archlang lint step-1.arch
```

```text
  lint coverage: skipped orientation (the plan declares no site).
✓ ok
```

The plan, `step-1.arch`:

```arch
# Repair a disconnected room, step 1 of 3: examples/studio.arch with `paper A3` added after
# `scale 1:50`, so the drawing prints at its scale. Default lint reports no warning.
# The lesson: docs/repair-a-room.md. Every other line is the studio's.
plan "Studio 1BR" {
  units mm
  grid 50
  scale 1:50
  paper A3
  north up

  # Exterior shell + partitions. The x=4000 divider runs the FULL height so the bath
  # is walled off from the living space; the right column splits into bedroom / hall / bath.
  wall exterior  thickness 200 { (0,0) (7000,0) (7000,6000) (0,6000) close }
  wall partition thickness 100 { (4000,0) (4000,6000) }
  wall partition thickness 100 { (4000,3000) (7000,3000) }
  wall partition thickness 100 { (4000,4400) (7000,4400) }

  room id=r_living at (0,0)       size 4000x6000 label "Living / Kitchen" uses living kitchen
  room id=r_bed    at (4000,0)    size 3000x3000 label "Bedroom"           uses bedroom
  room id=r_hall   at (4000,3000) size 3000x1400 label "Hall"             uses hall
  room id=r_bath   at (4000,4400) size 3000x1600 label "Bath"             uses bath

  # Entrance into the living space; the hall links it to the bedroom and the bath.
  # Living ↔ hall is a cased opening (circulation needs no door leaf); the bedroom
  # and bath each get a real door off the hall.
  door    id=d_main   at (3000,6000) width 1000 wall exterior  hinge left  swing in
  opening id=o_living at (4000,3700) width 900  wall partition
  door    id=d_bed    at (6400,3000) width 800  wall partition hinge right swing out
  door    id=d_bath   at (4600,4400) width 800  wall partition hinge left  swing out

  window at (0,2000)    width 1500 wall exterior
  window at (7000,1500) width 1200 wall exterior
  window at (7000,5200) width 700  wall exterior

  # Kitchen run along the north wall: sink · counter · stove · counter · fridge (drawn as symbols).
  furniture kitchen_sink at (300,250)  size 800x600
  furniture counter      at (2100,250) size 600x600
  furniture stove        at (1500,250) size 600x600
  furniture fridge       at (2700,250) size 600x650

  # Living + bedroom furniture, kept clear of the door swings.
  furniture sofa at (350,4300) size 2000x900  label "Sofa"
  furniture bed  at (4300,300) size 1500x2000 label "Bed"

  # Bathroom fixtures, kept clear of the door's entry path (the door swings out into
  # the hall): shower in the far corner, basin against the partition, WC on the south
  # wall near the door, clear of the basin so 750 mm is free in front of the pan.
  # The WC stands `against` the room's south edge, so its rotation (180 — cistern to the
  # south wall) is DERIVED and its back sits on that wall's inner face rather than the
  # room rectangle's centerline edge, so the 200mm shell's half-thickness is never named.
  furniture shower at (6000,5000) size 900x900   # against the E + S walls (corner)
  furniture basin  at (5200,4450) size 600x450   # back to the hall partition
  furniture wc     against r_bath.bottom offset 700 size 400x700
  furniture counter at (1100,250) size 400x600

  # Dimension strings: room widths above, overall extents around. The reference
  # (witness) points sit on the building's OUTER faces (x=-100/7100, y=-100/6100 for
  # the 200mm shell) so the extension lines start at the wall face and read outward,
  # never poking back into the building — while the spans still measure centerline to
  # centerline (4000 · 3000 · 7000 · 6000).
  dim (4000,-100)->(0,-100)    offset 250 text "4000"
  dim (7000,-100)->(4000,-100) offset 250 text "3000"
  dim (0,6100)->(7000,6100)    offset 500 text "7000"
  dim (7100,6000)->(7100,0)    offset 500 text "6000"

  title {
    project "Studio Apartment"
    drawn_by "ArchCanvas"
    date "2026-06-27"
  }
}
```

<!-- repair-a-room:step-1:end -->

`lint` has nothing to report. That is the state to come back to.

**Next:** the next save loses a door.

## Step 2: a door goes missing

Suppose an edit deletes the line that declares the bedroom's door, `d_bed`, perhaps while moving
furniture or rewriting the hall. Nothing else changes.

<!-- repair-a-room:step-2:start -->

What changed since `step-1.arch`:

```diff
--- docs/lessons/repair-a-room/step-1.arch
+++ docs/lessons/repair-a-room/step-2.arch
@@ -26,5 +26,4 @@
   door    id=d_main   at (3000,6000) width 1000 wall exterior  hinge left  swing in
   opening id=o_living at (4000,3700) width 900  wall partition
-  door    id=d_bed    at (6400,3000) width 800  wall partition hinge right swing out
   door    id=d_bath   at (4600,4400) width 800  wall partition hinge left  swing out
 
```

What `lint` says (default rules):

```bash
archlang lint step-2.arch
```

```text
1 warning in 1 code: W_ROOM_DISCONNECTED ×1

warning[W_ROOM_DISCONNECTED]: Room "Bedroom" has no door or opening — it can't be entered.
   --> 19:3
   |
19 |   room id=r_bed    at (4000,0)    size 3000x3000 label "Bedroom"           uses bedroom
   |   ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
   = help: Add a `door` or a cased `opening` on one of its walls.
  = fix: Add a `door` on one of the room's walls.

  lint coverage: skipped orientation (the plan declares no site).
✓ ok (1 warning)
expect W_ROOM_DISCONNECTED reason "Explain why"
```

Where the bedroom stands in the access graph (`describe`'s `access`, reduced to the bedroom):

```bash
archlang describe step-2.arch --json
```

```json
{
  "room": {
    "id": "r_bed",
    "depthFromEntrance": null,
    "reachable": false,
    "bottleneckClearWidth": null
  },
  "ways_in": []
}
```

What `suggest` offers for the bedroom (its first candidate; `suggest` files the room under `W_ROOM_UNREACHABLE`):

```bash
archlang suggest step-2.arch --json
```

```json
{
  "problem": "Room \"Bedroom\" can't be reached from the entrance.",
  "code": "W_ROOM_UNREACHABLE",
  "roomId": "r_bed",
  "candidates": [
    {
      "insertText": "door at (6400, 3000) width 900",
      "rationale": "A door on wall \"partition_3\" connects \"Bedroom\" to \"r_hall\" (which reaches the entrance).",
      "warnings": [
        {
          "code": "W_OPENING_AT_JUNCTION",
          "message": "The door between \"Bedroom\" and \"Hall\" meets a wall junction — its jamb at x 6850 is 50 mm from the face of the exterior wall at x 7000 (at x 6900). A jamb needs at least 100 mm of wall beside it (the larger of 100 mm and half this wall's 100 mm thickness) to carry its frame or lining."
        }
      ]
    }
  ]
}
```

The plan, `step-2.arch`:

```arch
# Repair a disconnected room, step 2 of 3: step 1 with the bedroom's door (`d_bed`) deleted.
# It still compiles and draws; default lint reports one W_ROOM_DISCONNECTED (the bedroom).
# The lesson: docs/repair-a-room.md. Every other line is step 1's.
plan "Studio 1BR" {
  units mm
  grid 50
  scale 1:50
  paper A3
  north up

  # Exterior shell + partitions. The x=4000 divider runs the FULL height so the bath
  # is walled off from the living space; the right column splits into bedroom / hall / bath.
  wall exterior  thickness 200 { (0,0) (7000,0) (7000,6000) (0,6000) close }
  wall partition thickness 100 { (4000,0) (4000,6000) }
  wall partition thickness 100 { (4000,3000) (7000,3000) }
  wall partition thickness 100 { (4000,4400) (7000,4400) }

  room id=r_living at (0,0)       size 4000x6000 label "Living / Kitchen" uses living kitchen
  room id=r_bed    at (4000,0)    size 3000x3000 label "Bedroom"           uses bedroom
  room id=r_hall   at (4000,3000) size 3000x1400 label "Hall"             uses hall
  room id=r_bath   at (4000,4400) size 3000x1600 label "Bath"             uses bath

  # Entrance into the living space; the hall links it to the bedroom and the bath.
  # Living ↔ hall is a cased opening (circulation needs no door leaf); the bedroom
  # and bath each get a real door off the hall.
  door    id=d_main   at (3000,6000) width 1000 wall exterior  hinge left  swing in
  opening id=o_living at (4000,3700) width 900  wall partition
  door    id=d_bath   at (4600,4400) width 800  wall partition hinge left  swing out

  window at (0,2000)    width 1500 wall exterior
  window at (7000,1500) width 1200 wall exterior
  window at (7000,5200) width 700  wall exterior

  # Kitchen run along the north wall: sink · counter · stove · counter · fridge (drawn as symbols).
  furniture kitchen_sink at (300,250)  size 800x600
  furniture counter      at (2100,250) size 600x600
  furniture stove        at (1500,250) size 600x600
  furniture fridge       at (2700,250) size 600x650

  # Living + bedroom furniture, kept clear of the door swings.
  furniture sofa at (350,4300) size 2000x900  label "Sofa"
  furniture bed  at (4300,300) size 1500x2000 label "Bed"

  # Bathroom fixtures, kept clear of the door's entry path (the door swings out into
  # the hall): shower in the far corner, basin against the partition, WC on the south
  # wall near the door, clear of the basin so 750 mm is free in front of the pan.
  # The WC stands `against` the room's south edge, so its rotation (180 — cistern to the
  # south wall) is DERIVED and its back sits on that wall's inner face rather than the
  # room rectangle's centerline edge, so the 200mm shell's half-thickness is never named.
  furniture shower at (6000,5000) size 900x900   # against the E + S walls (corner)
  furniture basin  at (5200,4450) size 600x450   # back to the hall partition
  furniture wc     against r_bath.bottom offset 700 size 400x700
  furniture counter at (1100,250) size 400x600

  # Dimension strings: room widths above, overall extents around. The reference
  # (witness) points sit on the building's OUTER faces (x=-100/7100, y=-100/6100 for
  # the 200mm shell) so the extension lines start at the wall face and read outward,
  # never poking back into the building — while the spans still measure centerline to
  # centerline (4000 · 3000 · 7000 · 6000).
  dim (4000,-100)->(0,-100)    offset 250 text "4000"
  dim (7000,-100)->(4000,-100) offset 250 text "3000"
  dim (0,6100)->(7000,6100)    offset 500 text "7000"
  dim (7100,6000)->(7100,0)    offset 500 text "6000"

  title {
    project "Studio Apartment"
    drawn_by "ArchCanvas"
    date "2026-06-27"
  }
}
```

<!-- repair-a-room:step-2:end -->

The plan still compiles, and the drawing still shows every room: the bedroom is there, with a plain
wall where its door was. `lint` names the problem and points at the bedroom's `room` statement by
line and column, and `describe` agrees: the bedroom has no way in and is not reachable from the
entrance.

**Next:** put a door back between the bedroom and the hall. Deleting the bedroom would also silence
the warning, but the plan would no longer be the studio. `suggest` (shown above) proposes a door on
the same partition; here the door that was lost is known, so restore its own line, with its id, hinge
and swing.

## Step 3: put the door back

Restore the `door id=d_bed` line on the partition between the bedroom and the hall.

<!-- repair-a-room:step-3:start -->

What changed since `step-2.arch`:

```diff
--- docs/lessons/repair-a-room/step-2.arch
+++ docs/lessons/repair-a-room/step-3.arch
@@ -26,4 +26,5 @@
   door    id=d_main   at (3000,6000) width 1000 wall exterior  hinge left  swing in
   opening id=o_living at (4000,3700) width 900  wall partition
+  door    id=d_bed    at (6400,3000) width 800  wall partition hinge right swing out
   door    id=d_bath   at (4600,4400) width 800  wall partition hinge left  swing out
 
```

What `lint` says (default rules):

```bash
archlang lint step-3.arch
```

```text
  lint coverage: skipped orientation (the plan declares no site).
✓ ok
```

Where the bedroom stands in the access graph (`describe`'s `access`, reduced to the bedroom):

```bash
archlang describe step-3.arch --json
```

```json
{
  "room": {
    "id": "r_bed",
    "depthFromEntrance": 3,
    "reachable": true,
    "bottleneckClearWidth": 740
  },
  "ways_in": [
    {
      "doorId": "d_bed",
      "kind": "door",
      "between": [
        "r_bed",
        "r_hall"
      ]
    }
  ]
}
```

The plan, `step-3.arch`:

```arch
# Repair a disconnected room, step 3 of 3: step 2 with the bedroom's door (`d_bed`) put back
# on the hall partition, so the plan is step 1 again. Default lint reports no warning.
# The lesson: docs/repair-a-room.md. Every other line is step 2's.
plan "Studio 1BR" {
  units mm
  grid 50
  scale 1:50
  paper A3
  north up

  # Exterior shell + partitions. The x=4000 divider runs the FULL height so the bath
  # is walled off from the living space; the right column splits into bedroom / hall / bath.
  wall exterior  thickness 200 { (0,0) (7000,0) (7000,6000) (0,6000) close }
  wall partition thickness 100 { (4000,0) (4000,6000) }
  wall partition thickness 100 { (4000,3000) (7000,3000) }
  wall partition thickness 100 { (4000,4400) (7000,4400) }

  room id=r_living at (0,0)       size 4000x6000 label "Living / Kitchen" uses living kitchen
  room id=r_bed    at (4000,0)    size 3000x3000 label "Bedroom"           uses bedroom
  room id=r_hall   at (4000,3000) size 3000x1400 label "Hall"             uses hall
  room id=r_bath   at (4000,4400) size 3000x1600 label "Bath"             uses bath

  # Entrance into the living space; the hall links it to the bedroom and the bath.
  # Living ↔ hall is a cased opening (circulation needs no door leaf); the bedroom
  # and bath each get a real door off the hall.
  door    id=d_main   at (3000,6000) width 1000 wall exterior  hinge left  swing in
  opening id=o_living at (4000,3700) width 900  wall partition
  door    id=d_bed    at (6400,3000) width 800  wall partition hinge right swing out
  door    id=d_bath   at (4600,4400) width 800  wall partition hinge left  swing out

  window at (0,2000)    width 1500 wall exterior
  window at (7000,1500) width 1200 wall exterior
  window at (7000,5200) width 700  wall exterior

  # Kitchen run along the north wall: sink · counter · stove · counter · fridge (drawn as symbols).
  furniture kitchen_sink at (300,250)  size 800x600
  furniture counter      at (2100,250) size 600x600
  furniture stove        at (1500,250) size 600x600
  furniture fridge       at (2700,250) size 600x650

  # Living + bedroom furniture, kept clear of the door swings.
  furniture sofa at (350,4300) size 2000x900  label "Sofa"
  furniture bed  at (4300,300) size 1500x2000 label "Bed"

  # Bathroom fixtures, kept clear of the door's entry path (the door swings out into
  # the hall): shower in the far corner, basin against the partition, WC on the south
  # wall near the door, clear of the basin so 750 mm is free in front of the pan.
  # The WC stands `against` the room's south edge, so its rotation (180 — cistern to the
  # south wall) is DERIVED and its back sits on that wall's inner face rather than the
  # room rectangle's centerline edge, so the 200mm shell's half-thickness is never named.
  furniture shower at (6000,5000) size 900x900   # against the E + S walls (corner)
  furniture basin  at (5200,4450) size 600x450   # back to the hall partition
  furniture wc     against r_bath.bottom offset 700 size 400x700
  furniture counter at (1100,250) size 400x600

  # Dimension strings: room widths above, overall extents around. The reference
  # (witness) points sit on the building's OUTER faces (x=-100/7100, y=-100/6100 for
  # the 200mm shell) so the extension lines start at the wall face and read outward,
  # never poking back into the building — while the spans still measure centerline to
  # centerline (4000 · 3000 · 7000 · 6000).
  dim (4000,-100)->(0,-100)    offset 250 text "4000"
  dim (7000,-100)->(4000,-100) offset 250 text "3000"
  dim (0,6100)->(7000,6100)    offset 500 text "7000"
  dim (7100,6000)->(7100,0)    offset 500 text "6000"

  title {
    project "Studio Apartment"
    drawn_by "ArchCanvas"
    date "2026-06-27"
  }
}
```

<!-- repair-a-room:step-3:end -->

`lint` is quiet again, and `describe` shows the bedroom reachable through `d_bed` from the hall, three
steps in from the entrance (front door, cased opening, bedroom door), as in step 1. The plan is step 1's plan again, line for line.

## What a quiet lint does and does not mean

No warning means none of the default checks found a problem: here, that every room can be entered
and the scale has a sheet. It does not mean the plan meets a brief or a building code. To check the
plan against what was asked for, write the brief down and run `validate --intent` (see
[the intent contract](intent.md)); stricter advisory rules come with `lint --profile` (see
[when the compiler says no](says-no.md)).

## Next

- [Check a floor plan's reachability and room areas](https://archlang.uk/check-a-floor-plan): the same
  warning on another plan, and the checks as a CI gate.
- [Analysis: describe and lint](analysis.md): every fact and every warning in full.
- [Change one room without moving the others](edit-one-room.md): lock what an edit must not move.
