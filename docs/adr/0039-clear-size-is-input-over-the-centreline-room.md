# 39. A room's clear size is input over the centreline room

- **Status:** Accepted 2026-12-25 (owner ruling, 2026-12-25, which delegated the open choices).
  It adds to [ADR 0027](0027-net-internal-area.md) and changes none of it: a room is
  still a shape on wall centrelines, with its net area measured beside the centreline one.
- **Date:** 2026-12
- **Relates to:** [ADR 0027](0027-net-internal-area.md) (the net area beside the centreline
  area), [ADR 0004](0004-relational-placement-not-optimizer.md) (placement is not an optimizer),
  [ADR 0028](0028-rooms-primary-derived-walls.md) §3 (`walls from rooms`),
  [ADR 0033](0033-keep-invariants.md) (`keep` is checked, never solved),
  [ADR 0022](0022-exact-decisions-and-bounded-input.md) (counted budgets)
- **Scope:** the `room` statement's clauses (`src/elements/room.ts`), one resolver hook
  (`ResolveCtx.wallsToCome`, `src/ir.ts`), a check in `walls from rooms`
  (`src/elements/walls-from-rooms.ts`), two catalogued errors. `describe()`, `lint()`, Plan JSON
  and the drawing gain nothing: a room written with `clear` is, after the resolver, the room `size`
  would have written.

## Context

Someone recording an existing home measures each room face to face with a tape. ArchLang rooms
are centreline rectangles, so the author added half of each wall's thickness to every reading by
hand (the design note is `docs/plans/product-roadmap/design/clear-dimensions.md`). A user met
exactly this: a room taped at 3 × 2 m and written `size 3000x2000` came out as 5.04 m² net.

## Decision

### 1. `clear <W>x<D>` stands where `size` does, and is input only

A rectangular room may write `clear <W>x<D>` in place of `size <W>x<H>`. The room resolver adds
half of the wall each edge carries and from there the room is an ordinary centreline rectangle:
`at` is still its centreline corner, `area_m2` the centreline area, `net_area_m2` the clear one.
The parse-stage node keeps the clause as written (`RoomNode.clear`, `RoomNode.faces`) and is never
written to. What the resolver assumed is kept beside the resolved room in a side table
(`src/room-clear.ts`), not on it, so the resolved room has the keys it always had.

`describe()` does not echo the clear size. The design note left that to the implementing change;
it is left out so that the two spellings of one room are the same bytes everywhere.

### 2. Which wall an edge carries is fixed before any geometry

The thicknesses are the ones the group's `walls from rooms` statement will use, read from its
node in its own environment before it resolves. Each edge's class is read off the statements:

1. **An edge a relational placement names is a partition.** `room b right-of a` names `b`'s left
   edge and `a`'s right edge. A `between <A> and <B> thickness <mm>` clause for the pair gives the
   thickness; where several rooms name one edge, the thickness they all agree on, else the
   statement's `partition`.
2. **Every other edge carries the exterior wall.**
3. **`faces <edge> partition|exterior` overrides either**, once per edge.

Rule 1 covers both rooms of a placement. The design note's own example
(`room l at … clear …`, `room r right-of l … clear …`) needs it: with only the placed room's edge
taken as a partition, `l`'s right edge would default to exterior and the example would be 50 mm
off. Both readings are of the source text alone, so nothing is iterated (ADR 0004).

### 3. Each assumption is checked against the derived walls, and nothing is moved

After `walls from rooms` derives its walls, each `clear` room's four edges are held to the walls
that stand on them. An edge must carry a wall along its whole length, of the one thickness
assumed. The class is not compared: an exterior wall and a partition of one thickness leave the
same clear size, so an edge whose class was guessed wrong at equal thicknesses is no error.
Otherwise `E_ROOM_CLEAR_EDGE` names the edge, the wall that was assumed and the thicknesses that
stand there; the clear size is off by half their difference. The hint quotes a `faces` clause,
and that amount, only where the whole edge carries the other class's wall at the thickness the
clause would take (a pair's own `between … thickness` is not it); in every other case it says to
write the room's `size`. An authored wall on the edge is compared by thickness like any other; its thickness is
never read into a room.

When the derivation itself fails (`E_ROOMS_OVERLAP`, `E_ROOMS_NOT_TILING`) and a room of the set
was sized from `clear`, the refusal gains one hint that says so, because a wrong edge class shows
first as rooms that overlap or leave a gap.

### 4. Where the form is refused (`E_ROOM_CLEAR`)

- a `polygon` or `circle` room;
- `size` and `clear` on one room;
- a group with no `walls from rooms` statement (hand-written walls resolve after rooms);
- a thickness of that statement that reads a room datum, which is not known before the rooms
  are placed (the refusal names the thickness and the edge);
- a room the statement leaves out with `except`;
- `faces` without `clear`, or twice for one edge.

The room is still drawn: from `size` where it has one, else with the clear size read as the
centreline size.

### 5. Measurements that disagree go back to the author

An overall measurement is written as a `keep fixed <datum> at <mm>` (ADR 0033). The rooms stand
where their clear sizes put them and `W_KEEP_VIOLATED` reports the residual. The compiler does not
choose which reading is wrong and spreads no error.

### 6. Parsing

`clear` and `faces` are read only on the room's own line: `clear` with its value after it, `faces`
with an edge word and a class word after it. After a `size`, on a `polygon` or on a `circle`, where
the line parsed before, `clear` is the clause only before a `WxD` literal, so
`room … size 4000x3000 clear(2000)` is still a call of a component named `clear`; after
`floor boards` a binding of either name is still a board's width. A `clear <W>x<D>` on the line
below its room is a parse error that says the clause goes on the room's line. `clear = 3`, `clear(…)` and `faces = 2` on a later
line, a component named either word, `furniture … clear front <mm>` and `dim faces|clear …` read
as they always have. A rectangle without `size` was a parse error, so no plan that compiled reads
differently.

## Consequences

- A plan that writes neither word is byte-identical: SVG, `describe()`, `lint()`,
  `compile().diagnostics`, every page's Scene and the evaluation steps
  (`test/room-clear-byte-identity.test.ts`).
- Cost: a `clear` room reads the group's entries once per group (two passes, charged) and each of
  its four edges reads the wall pieces on its own line, charged before the read.
- `grid` still snaps the centreline size; when it moves it, `W_GRID_SNAPPED` names both numbers.
- Plan JSON carries the centreline size, so a plan made from an export is written with `size`.

- `describe --facts depends` and `impact` name, for a `clear` room, what the thicknesses it is
  measured to read: `exterior` where an edge took the exterior wall; where one took a partition,
  `partition` and every `between … thickness` that names the room.
- One exception to "the net area is the taped area": a `walls from rooms` whose walls are all
  `status demolish`. The clear size is still worked from the thicknesses written, while the net
  area is measured to walls that stand, so the two differ. It is not refused.

## Not decided here

- A strip's rooms do not take `clear`.
- An explicit `faces <edge> <mm>` thickness, which would let a plan with hand-written walls use
  the form, and would give an edge only `faces` names a pair's own thickness.
- Drawing the clear width and depth on the plan.
- The design note asked for a `W_KEEP_VIOLATED` hint that lists the usual suspects when a room was
  sized from `clear`. It is left out (owner ruling, 2026-12-25): it would make the two spellings
  of one room differ in `lint()`.
- `describe --facts depends` takes a `clear` room's placement as it takes a `size` room's, and its
  centreline width and depth as unknown, since neither is a literal of the source.
