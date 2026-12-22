# Writing a room by its tape-measured clear size

Card RM9.65 (backlog UF.5). A design note only: it changes no source byte and keeps the
meaning of every existing room form. Someone recording an existing home measures face to face
with a tape or a laser. ArchLang rooms are shapes on wall centrelines (ADR 0027), so today
the author adds half of each wall's thickness by hand to every measurement.

Behaviour below was read from `main` at `b0c765e` with the CLI from `npm run build`.

## 1. The card's worked example, checked

Two rectangular rooms share a 100 mm partition. The exterior walls are 200 mm and their
centrelines enclose 8000 × 4000 mm.

| Partition centreline from the left exterior centreline | Left clear | Right clear | Left net | Right net |
|---|---|---|---|---|
| 4000 mm | 4000 − 100 − 50 = **3850** × 3800 | 4000 − 50 − 100 = **3850** × 3800 | 14.63 m² | 14.63 m² |
| 4300 mm (moved 300 mm right) | 4300 − 150 = **4150** × 3800 | 3700 − 150 = **3550** × 3800 | 15.77 m² | 13.49 m² |

The depth is 4000 − 100 − 100 = 3800 mm in both rows. The net figures are what `describe`
reports today for two rooms written `size 4300x4000` and `right-of l align top size 3700x4000`
under `walls from rooms exterior 200 partition 100`: `net_area_m2` 15.77 and 13.49 (14.63 and
14.63 for the 4000 mm split). So the arithmetic below agrees with the compiler's own net area.

**Back from the tape to the centrelines.** A rectangle's centreline width is its clear width
plus half the thickness of the wall on each side:

- left room: 4150 + 200/2 + 100/2 = **4300**; right room: 3550 + 100/2 + 200/2 = **3700**;
- both depths: 3800 + 100 + 100 = **4000**.

The two widths sum to 8000, which is the centreline box. Measured outside, the building is
8000 + 200 = 8200 mm face to face.

## 2. The proposed form

A room may give `clear <W>x<D>` in place of `size <W>x<D>`:

```text
room id=l at (0,0) clear 4150x3800 label "Living" uses living
room id=r right-of l align top clear 3550x3800 label "Bedroom" uses bedroom
walls from rooms exterior 200 partition 100
```

- **It is input only.** The resolver turns it into the centreline rectangle above, and from
  then on the room is the same as one written with `size`. `area_m2` stays the centreline
  figure and `net_area_m2` stays the clear one. The default meaning of a room does not change,
  and no existing plan is affected.
- **Rectangles only** in the first step. A polygon or circle room with `clear` is an `E_*`
  diagnostic with a byte span, as other rectangle-only clauses are (`E_ROOM_NOT_RECTANGLE`).
- `describe()` reports the room exactly as if `size` had been written. Whether to also echo
  `clear_input` is left to the implementing PR; it would appear only on rooms that use the form.

## 3. Which thickness each edge takes

The derivation needs, for each of the four edges, the thickness of the wall that will stand
there. Under `walls from rooms` that wall is derived from the rooms, and whether an edge is an
exterior or a partition depends on where the rooms end up. Solving that by iteration would be
a solver, which ADR 0004 rules out. So the edge classes are fixed before any geometry:

1. **An edge named by the room's relational placement is a partition.** `right-of l` makes
   this room's left edge the one it shares with `l`. `below`, `above` and `left-of` work the
   same way.
2. **Every other edge is exterior** unless the room says otherwise with
   `faces <edge> partition|exterior` (for example `faces bottom partition` for a room whose
   lower neighbour is placed later).
3. **After `walls from rooms` derives its walls, each assumption is checked.** An edge assumed
   exterior that turns out to be shared, or the reverse, is an error that names the edge and the
   `faces` clause that would fix it. Nothing moves to make it fit.

**Two thicknesses.** The rule is per edge, so a room with an exterior wall on one side and a
partition on the other takes half of each, as the left room in §1 does. A `walls from rooms …
{ between A and B thickness <mm> }` override is a partition with its own thickness, and the
edge shared with B takes half of that.

**Authored walls.** A plan that writes its walls with `wall …` instead of `walls from rooms`
does not get `clear` in the first step: walls are resolved after rooms, so a room cannot read
their thickness. That is an `E_*` diagnostic naming the restriction. A later step could read
an explicit `faces <edge> <mm>` thickness.

## 4. When the measurements disagree

The card's question: if the author also measured the overall width, and the overall width and
the two clear widths do not agree, which figure goes back to the author?

The language already has a checked, never-solved invariant for this: `keep` (ADR 0033). The
author writes the overall measurement as a keep:

```text
keep fixed r.right at 8000
```

The compiler places the rooms from their clear sizes and reports the difference. Checked on
`main` with `keep fixed r.right at 8050` against the 4300 + 3700 rooms: `validate` reports
`W_KEEP_VIOLATED` "This keep holds the right edge of "R" at x 8050; it is at x 8000, 50 mm
left of that. A keep moves nothing." So:

- **The overall figure goes back to the author, with the residual.** The clear widths are what
  fixed the geometry. The keep is the cross-check and the one diagnostic. It does not say
  which tape reading is wrong, because the compiler cannot know.
- The hint should name the usual suspects in order: a wall thickness that was assumed rather
  than measured (read it at a door jamb), then the overall reading, then each clear width.
- Spreading the residual across the measurements is out of scope (UF.5: "reconciling
  inconsistent measurements is out of scope"). The backlog evidence points to survey-network
  adjustment for that, which would be an explicit transform outside `compile()`.

## 5. How this splits with U.9 and RM9.30

| Card | Direction | What it is |
|---|---|---|
| RM9.65 (this) | Input | write a room by its clear size; the room is still a centreline shape |
| U.9 | Output | draw a room's clear width and depth on the plan: an opt-in dims form, a drawing change with its own byte-identity law |
| RM9.30 (`as-built-reading.md`) | Rules | read a recorded building's shortfalls as observations, not failures |

An as-built survey uses all three: `clear` to enter what the tape says, U.9 to print it back,
and the record reading so the old house's narrow doors do not fail `--strict`.

## 6. What it costs, and what is not proposed

- **Corpus bytes:** zero. No example writes `clear` or `faces`, so SVG, `describe()` and
  `lint()` stay byte-identical; the form ships with a byte-identity law.
- **Spec:** about 200 UTF-16 units for the clause, `faces` and the restriction, which waits on
  RM9.17's headroom (`spec.llm.md` is near its 30,000-unit cap).
- **Keyword:** `faces` already names a `dim` mode (`dim faces …`). The implementer checks
  that a room clause can reuse it without an ambiguous parse, or picks another word.
- **ADR:** an amendment to ADR 0027 or a short new ADR recording that `clear` is input sugar
  over the centreline room.
- **Not proposed:** changing what `size` means; accepting `clear` on polygon or circle rooms;
  any automatic reconciliation of conflicting measurements; reading thickness from authored
  walls in the first step.
