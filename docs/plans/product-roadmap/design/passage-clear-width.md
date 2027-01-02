# The clear width of a passage (RM9.984)

**Status: decided, option A** (by the coordinator under delegation, 2027-01-02), and implemented; the rule is in the
[2027-01-02 addendum of ADR 0008](../../../adr/0008-circulation-as-facts.md). A+ is the second step of RM9.984, after
the examples it reports are corrected. B is not done.

Card RM9.984: a corridor narrower than the rule asks goes unreported. This page is the case as it was put before the
decision. "Today" was run on `main` at `92e5dd90`. "Proposed" widths come from a
throwaway model that is not committed.

**In short.** `W_PATH_TOO_NARROW` and `circulation.rooms[].bottleneckClearWidthMm` never measure the
distance between two walls. That is the written decision of [ADR 0008](../../../adr/0008-circulation-as-facts.md),
not a slip, so the fix changes what the rule and the fact mean. § 4 asks for that decision.

## 1. The smallest plan

The corridor is 750 mm clear between its wall faces. Both doors stand in its long walls and are
940 mm clear, so no opening is narrower than the corridor.

```arch
plan "Corridor" {
  units mm
  wall exterior thickness 200 { (0,0) (8000,0) (8000,4900) (0,4900) close }
  wall id=p partition thickness 100 { (0,900) (8000,900) }
  room id=corr at (0,0) size 8000x900 label "Corridor" uses circulation
  room id=bed at (0,900) size 8000x4000 label "Bedroom" uses bedroom
  door id=front at (1000,0) width 1000 wall exterior swing into corr
  door id=b at (7000,900) width 1000 wall p swing into bed
  window at (4000,4900) width 1800 wall exterior
}
```

| | today |
|---|---|
| `lint` (asks 700) | nothing |
| `lint --profile accessibility-advisory` (asks 900) | nothing |
| `describe`, both rooms | `bottleneckClearWidthMm: 940`, the door |
| `lint --profile us-residential-advisory` | `W_ROOM_TOO_NARROW`, 750 mm against 914 mm |

At 500 mm clear, below the default 700 as well, the first three rows are the same.

## 2. Why

- **Not the cause:** how a corridor is recognised, or whether its doors are open. The room is read as a passage
  (`isCirculation`), and the last row above measures it correctly.
- **Cause 1, walls.** The walking grid takes a cell's clear width from the distance to furniture, never to
  a wall (`src/analyze/nav-grid.ts`, where the distance transform is seeded). With no furniture near, a
  cell reads "open", so only a door can set the width. ADR 0008 says so: "never proximity to a room wall".
- **Cause 2, furniture against a wall.** The same seeding misses the gap between a piece and the wall
  opposite. A cabinet that leaves 600 mm of a 1900 mm corridor is silent, and `describe` still says 940.
- **Cause 3, the other rule.** `W_ROOM_TOO_NARROW` does measure wall to wall, but only under the `cn-`, `uk-`
  and `us-residential-advisory` profiles, and only a rectangular room. The default ruleset and
  `accessibility-advisory` ask no passage a width, and an L-shaped corridor is not measured under any profile.

## 3. What would be measured, and what moves

**The measure.** The widest circle that can travel from one doorway of a passage to the next without touching a wall.
Its diameter is the passage's clear width, and the two faces it touches at the tightest point are the two the
message names. It reads straight, L-shaped, angled and curved runs the same way, does not depend on the
plan's orientation, and ignores a narrow alcove nobody has to cross. A length equal to the figure asked passes.

**The corpus.** The model ran over all 738 `.arch` files in the repository, on a grid of 25 mm or more, so a
width can read up to about 25 mm low. Counts are of rooms with at least two doorways.

| what counts as a side | rooms | files under 700 mm |
|---|---|---|
| walls, or walls and columns | passages | 3: `examples/showcase/library-pavilion.arch`, `eval/goldens/strip-attach-clean.arch`, `test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch` |
| walls, columns, furniture | passages | 36 |
| walls, columns, furniture | every room | 83 |

- Of the 3, the last two are a door cut by a crossing wall, already reported as `W_OPENING_AT_JUNCTION`.
  Only `library-pavilion` is new: about 550 mm between the curved drum and the jamb of the door to the
  children's library. `describe` says 1100 for that hall today.
- Of the 36, 14 have no walk, doorway, junction or swing warning today: nine `drafting-sheets*` showcase files
  (one entry, about 640 mm), `library-pavilion`, `museum`, `docs/gallery/narrow-plot.arch` (about 625 mm) and
  two audit plans. 13 of these 14 come from furniture; columns alone add none.
- At 900 mm, the 36 become 49.

These are the model's readings, not the final list. The implementation lists every warning and every stored
value that moves, line by line, before any golden changes.

## 4. The decision asked for

**Question: may `W_PATH_TOO_NARROW` and `bottleneckClearWidthMm` count the walls of a passage?**

- **A. Yes, in passages, for walls and columns (recommended).** No new code and no changed threshold. A room
  read as hall, circulation or entry caps the walk through it at the width of § 3, and the message names the
  two faces. It needs a dated addendum to ADR 0008, and a **Behaviour change** entry in the changelog.
  It closes the reported gap with one new report in the repository's own plans, and that one is a real pinch.
- **A+. The same, with furniture.** This is what the card's example list asks for in full. It also reports
  about 13 more of the repository's plans, most of them published examples. Recommended as a second step,
  after those plans are corrected, so that the first does not wait on them.
- **B. Every room, with furniture.** Reports 83 files. Inside a living room a person walks round a
  table's near side as they please, so many of these would be false alarms. Not recommended.
- **C. Ask passages 900 mm in `accessibility-advisory` through `W_ROOM_TOO_NARROW`.** The smallest change, but
  the default ruleset stays silent at 500 mm, L-shaped corridors stay unmeasured, and `describe` stays wrong.
- **D. Leave it, and say so** on the page that lists what `lint` does not check.

**Also to approve with A:** the stored values of `library-pavilion` (lint and describe) will move, and either
the plan is corrected or its new warning is accepted in the source. The recommendation is to move that door
clear of the drum.
