# 6. A solver is an explicit source transform, never invisible render behavior

- **Status:** Accepted
- **Date:** 2026-06 (v1.4 planning)

## Context

[ADR 0005](0005-no-invisible-architect.md) drew the line that `compile()` renders facts
and `lint` advises, but neither *arranges*. A second adversarial review (Claude Code ×
Codex), prompted by AI-generated plans that rendered with furniture penetrating walls,
fixtures piled in doorways, and rooms with no door, re-opened the obvious question:

> Building games (The Sims, Project Highrise) never let a player drag a sofa through a
> wall. Why can't ArchLang borrow those algorithms so AI-authored plans are automatically
> physically correct and circulation-sound?

The review found the failing plans were mostly an **integration failure**, not a missing
solver: ArchLang's lint *already* flagged the unreachable rooms, floating fixtures, and
obstructed door swings — the upstream generator ignored every warning and shipped anyway.
But it also exposed a real risk: the natural "fix" is to let the compiler nudge the sofa
out of the wall. That is the ADR 0005 temptation again, now wearing a physics costume.

The key clarification: **the boundary is not "deterministic vs non-deterministic."** A
deterministic routine that moves a sofa, picks a wall, or reroutes circulation is *still
designing* — it can be pure and byte-stable and still break the promise that source
coordinates mean exactly what they say. The real line is **faithful rendering vs choosing
intent.**

## Decision

Amend ADR 0005 with one clause:

> **A constraint-solver / arranger may exist in ArchLang only as an explicit, opt-in
> command whose output is new `.arch` source plus a change log. It may never run inside
> `compile()`, and it may never alter render output for a given source.**

Concretely:

- **`compile()` stays faithful.** When furniture overlaps a wall or a fixture blocks a
  door, the renderer draws exactly what was authored. It does **not** clip, snap, or
  relax — doing so would silently hide an authoring error. Catching the problem is
  `lint`'s job (`W_FURNITURE_WALL_COLLISION`, `W_DOORWAY_BLOCKED`, `W_ROOM_NO_CLEAR_PATH`).
- **Closed-form, unambiguous placement remains core-legal** (as ADR 0005 already allows):
  `against wall <id>`, relational room placement — every target explicit, fail-fast on
  ambiguity, no search.
- **Any *corrective* arranging is a source-to-source transform.** A future `arch repair`
  reads a `.arch`, emits a *new, inspectable* `.arch` plus a per-move change log
  explaining what it did and why, and refuses (with a diagnostic) anything it cannot
  resolve unambiguously. The author reviews the diff; nothing happens invisibly.

| Where it belongs | Example |
|------------------|---------|
| `compile()` | render the authored plan, faithfully; **never** auto-correct |
| `lint` (advisory facts) | AABB furniture-vs-wall collision; door-landing clearance; grid flood-fill circulation reachability |
| explicit transform (`arch repair`, agent loop) | move a fixture to its nearest legal wall; nudge furniture out of a wall; emit new source |

This also settles which "game algorithms" map where. **AABB collision** and **grid
flood-fill / navmesh reachability** are legitimate *fact* computations and live in
`analyze`/`lint`. **Force-directed relaxation, simulated annealing, and rectangle
packing** are policy-heavy arrangers; they are out of scope for `compile()` and belong
only behind the explicit-transform seam, if ever.

## Consequences

**Pros.** `compile()` keeps its zero-surprise, byte-stable guarantee even as physical-
correctness intelligence grows. Every correction is reviewable source, never hidden
behavior. The new lint rules give an AI author a strong enough signal to converge on a
sound plan on its own (especially under `arch validate --strict`).

**Cons.** A physically broken plan still renders broken (with loud warnings) until
someone — the agent, `arch repair`, or a human — fixes the source. ArchLang remains a
compiler with a separate, opt-in corrector, not a forgiving drag-and-drop design tool.
We accept that: it is the same trade ADR 0004 and 0005 already made, extended to physics
and circulation.

This ADR governs the v1.4+ roadmap (furniture-vs-wall and doorway-clearance lint, the
circulation flood-fill, `arch validate --strict`, and the `arch repair` transform).

## Addendum (2026-11-20): ties are resolved by a stated order

`arch repair` used to refuse two furniture choices that have more than one valid answer: a wall
fixture floating equally far from two walls, and a fixture in a corner with its back to the room.
Downstream callers need a deterministic answer, and "refuse" left the plan as broken as before. So
repair now resolves those ties by a published order, and the change log says which key decided.

- **Snap** (`computeFloatingSnap` in `src/repair.ts`): among the walls whose face is equally near
  (the gap from the piece's edge to the wall's face, the length of the move), first a wall the
  piece's catalogued size lets it back onto, then a free destination (the footprint lands clear of
  every other piece and inside the piece's room), then the smallest wall id (digit runs read as
  numbers, so `partition_2` sorts before `partition_10`), then the run of that wall written first
  in its points, then edge order (top, bottom, left, right).
- **Corner turn** (`orientationVerdict`): only the walls the piece's size lets it back onto are
  candidates; among them the nearest face behind its edge, then the smallest wall id, then the run
  written first, then edge order.

Each change's `reason` names the key that separated the pick from the best candidate making a
different move. The order is total, so every such tie has one answer; when that answer would put
the piece onto another piece, onto a stair or into a wall, the no-worse check holds the piece where
it stands and reports it in `unresolved`, as before. Whatever the mover, that check now also never
lets a piece onto floor no room covers, nor through a wall (`leftHomeOf`); moving into the next
room where no wall stands between them is allowed. A piece on a stair is a key of repair's census
(`stair|s|a`, `hardConflictsOf`), so no mover parks a piece on one. A move
off a stair (`computeZonesPush`) is a different case and is not ordered: only a move that does not
put the piece into a wall counts, and an exact tie between two such moves, or no such move, is
refused and reported.

This does not change the line ADR 0011 draws: these choices are made by the reviewed corrector,
never offered as a machine-applicable lint fix, because a choice is not a proof
(`W_FIXTURE_BACK_TO_ROOM` still attaches no fix to a corner).

## Addendum (2027-01-02): the ways apart, and when a move is refused

Two overlapping pieces are parted by moving the later one to an edge of the earlier. Repair used to measure
the overlap and try that one way, so a piece could stop in a wall while another side was free, or in the
floor a fixture is used from. It now compares the distance to each of the four edges
(`computeOverlapPush` in `src/repair.ts`):

- The shortest way is taken unless it ends in a wall, off the floor, in another room, on the floor either
  piece is used from, or on the floor an exterior door needs inside it. Then the shortest way that leaves the
  piece clear of everything is taken; if there is none, the shortest stands and the checks of the finished plan
  decide. The ways are paid for before they are made and read nearest first, each place once; past the allowance
  no place counts as clear.
- A fixture that needs a wall and stands on one is slid along it first. It is taken off the wall only where none of
  the places tried along it is clear, and the report then names the new warning.
- Two equally short ways at right angles are settled by a stated order: one with floor to stand on, then one
  that leaves the piece against a wall, then the piece's own side before its back or front. The key reads the piece and the
  plan and never the page, so a turned plan gets the turned answer, and the change's `reason` names it. Two
  opposite ways stay refused where neither is ruled out. Two longer clear ways are settled by the same order, and
  where it cannot tell them apart the piece is reported. It does not go back to the way already ruled out, unless that
  way only crosses into a room no wall divides off.
- A piece that cycles is parked in its own room where it can be, then in the fewest faults. Between equals it stays
  where the author drew it, or takes the lowest `(x, y)` where that place is not one of them.
- A walk already below the minimum is not made narrower. The one exception is a piece drawn in a wall, which
  has to come out of it; the report then says what the walk lost. Nor may a room be sealed off at its own door, which
  a walk of no width does not show. The finished plan is checked with the moves put back and made again one at a
  time, so only the piece whose move does it is held.
- A piece that made way for a move the compiler then refused is read again beside the piece where it really stands.
- A move stays when it clears a fault and brings a warning that no mover clears (a walk, a clearance, a
  way out), but `unresolved` names that warning and the piece.
