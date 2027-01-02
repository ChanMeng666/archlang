# ADR 0016 — Component instances are resolved in their own frame, then transformed

**Status:** Accepted (v1.22)
**Supersedes:** nothing. **Amends:** [ADR 0004](0004-relational-placement-not-optimizer.md) —
relational placement now runs once *per coordinate frame*, not once per plan.

## Context

Until v1.22 a `component` was a **text macro**. `wing()` spliced its body into the caller's
coordinate system and the caller's id space, with global per-kind auto-id counters. That is
right for a small parameterised motif (`bed(300, 300)`) and wrong for a piece of building:
drawing the same wing twice meant re-deriving every coordinate by hand, every id collided
or drifted with source order, and nothing in the output said the two halves were the same
thing. A 40-room building composed of six wards was 40 hand-edited numbers that fall out of
step the first time the brief changes.

The goal is the model the owner stated: **one `.arch` file authors one room or wing in local
coordinates, and instances compose like React components.** That needs three things a macro
cannot give: an addressable identity (`as west`), an explicit placement (`at (x,y)`), and a
rigid transform (`rotate` / `mirror`) so a symmetrical building is one component, not two.

## Decision

### 1. `place` is a new statement; the bare call is untouched

```
place <component>(<args>) as <name> at (x,y) [rotate 0|90|180|270] [mirror x|y]
```

`as` and `at` are **required**. An instance that cannot be addressed is not a component, and
one that lands wherever its literals point is the macro — which keeps its exact old
semantics under its old spelling. A plan containing no `place` resolves through the
identical single pass and is **byte-for-byte unchanged** (asserted: every pre-existing SVG
snapshot and visual golden is untouched by this change).

### 2. The transform is applied to the resolver's OUTPUT, not to its inputs

The obvious implementation is to compose the frame into `evalPt`/`snapPt` so every
coordinate arrives pre-transformed and the existing single pass runs unchanged. **We
rejected that.** Every derived-geometry rule in the resolver is stated in *world* terms:

| rule | what it names |
|------|---------------|
| `furniture … in <room> anchor top-left` | a corner **of the page** |
| `furniture … against wall <w> side left` | a **face**, by the wall's traversal handedness |
| `door … hinge left` / `swing in` | a side of the wall direction / its left normal |
| `room … right-of <r>` | the page's **+x** ([ADR 0004](0004-relational-placement-not-optimizer.md)) |
| `dim … offset <n>` | a signed distance along the measured segment's left normal |
| a room's `at` + `size` | the **top-left** corner — which a turn or a flip moves |

Feeding pre-rotated coordinates into those rules silently changes what they mean: `anchor
top-left` in a 180°-turned instance would put the piece in the physically *opposite* corner
of the room, and the room rectangle itself would be displaced by its own extent. Making them
correct would mean teaching *every element resolver* what a frame is — a cross-cutting
change to a dozen modules, each with its own way to get it subtly wrong.

Instead: **an instance resolves entirely in its own frame — against its own walls and rooms,
with its own relational-placement pass — and one rigid transform then carries the result
into the plan.** Every rule above keeps meaning exactly what it means when the component is
drawn on its own, by construction rather than by care. This is exact, not approximate: a
quarter-turn composed with an axis reflection is an isometry of the rectilinear world, so
resolving-then-transforming and transforming-then-resolving agree wherever the rule is
equivariant — and the handed rules that are *not* (`swing`, a signed `dim` offset, a
fixture's quarter-turn) are flipped explicitly, in one place, in `src/frame.ts`.

A frame is a **2×2 signed-permutation matrix plus a translation**: entries in `{-1,0,1}`,
`|det| = 1`. No trigonometry, so no float is introduced and output stays byte-stable; and
frames **compose by matrix multiply**, so a `place` inside a component body is free.

### 3. An instance is a closed world going OUT, not going IN

The plan resolves last and sees every instance's walls and rooms under their namespaced ids,
so the parent can reach in: `door … wall west.shell`, `furniture … in west.main`,
`describe --room west.main`. The reverse does **not** hold — a component cannot reference
anything outside itself.

This is deliberate, and it is the same encapsulation a UI component has: a child that reads
its parent's DOM is not reusable. A component that must touch its surroundings takes the
reference as a parameter, or the parent draws the connecting element — which is what
`examples/museum-wings.arch` does with its two hall doors. The alternative (expressing the
plan's walls in each instance's local frame by inverse transform) is implementable but buys
a coupling we do not want to promise.

**Addendum: the law holds at every level.** Every level can reach into its own
descendants, and none can reach out. As first built only the root could reach in, so a
component that placed a child and referenced it (`door … on i.shell`, `furniture … in i.main`,
`room … right-of i.main`) failed with `E_PLACE_REF` / `E_ATTACH_WALL_REF` / `E_LAYOUT_REF` —
and so did `examples/clinic.arch` the moment it was itself imported and placed, even at the
identity: composition was not associative. Instances now resolve deepest first, and each sees
its descendants' walls and rooms carried into its own local frame by the composed authored
`place` frames, under ids relative to it (`c2.main`, not `g.c2.main`) — the same frame
arithmetic its body gets when compiled as the plan. An instance still never sees its parent's
or its siblings' elements.

This widens more than reference by id. EVERY rule that searches walls or rooms by position or
by category now also finds a component's descendants, exactly as the same rule at the root
finds its instances: a door, window or opening hosted by position or by a category (`wall
exterior`), `against wall <category>`, a `dim faces` / `dim clear` projection, a curve `dim`
naming a wall category, the wall height an opening inherits, the rail an `outdoor` derives from
the walls, and the room lookups a door makes (`swing into`). Descendant walls come before the
component's own, as instance walls come before the root's, and the nearest-wall host is
first-wins — so a child's wall coincident with the component's own hosts the door, whatever the
source order, as it does at the root. A component that already placed a child can therefore
resolve differently than before, and a plan that compiled clean can now raise a diagnostic —
`against wall exterior` in a component whose child also has an exterior wall now matches two
walls (`E_FURN_AGAINST`).
A plan with no `place` inside a component body is unaffected (measured byte for byte over the
shipped corpus).

A host found through a descendant reaches the plan by two float evaluation orders (the child's
frame, then the component's; the wall itself by their composition), which need not agree when
the grid is 0. So an opening is registered on its wall by the host's wall **id**, never by its
endpoint coordinates; endpoint equality only chooses among walls sharing an id.

**Exception: an opening with no wall of its own is hosted after placement.** A
component that draws only a door (an entrance set, a bay of windows) had nothing to host it: the
door drew on no wall, cut nothing, was `between` no `exterior`, and the plan reported
`W_NO_ENTRANCE` beside a door drawn on its outer wall. The rule is narrow, and it is a rule about
where a finished element stands, never about what a component's statements can name:

1. **Who.** A `door`, `window` or `opening` born in an instance and written at a point
   (`at (x,y)`), which lies on no wall its component could see: the component and its descendants
   draw no wall, or none of the category it asks for, or the point is past the reach of the
   nearest one (`onWallReach`, the `W_*_OFF_WALL` test). That is read in the component's own
   frame, where the opening was resolved, so a `place` at a fractional point cannot change it. One
   written `on <wall> at …`, `between A and B`, on a stair landing or with `wall <id>` names its
   host and is untouched, except that a `wall <id>` in a component that draws no wall names
   nothing and is reported (`W_DOOR_OFF_WALL`, or the window's or opening's). `wall <category>` (`wall exterior`) keeps its meaning: only walls of that
   category are searched.
2. **When.** After every instance is carried into the plan and the root has resolved, before the
   openings are put on their walls' lines and registered. The component's body has finished by
   then. So its statements still see nothing outside: `swing into <room>` and `swing inward` read
   the component's own walls and rooms, exactly as before.
3. **Where.** Over every standing wall of the plan at the opening's placed point: the nearest one
   (of the category asked for, when one is), where it reaches the point. That is the plan's own
   order of questions: a nearer wall that does not reach is not passed over for one behind it. A wall being demolished never hosts this way, so a plan that compiled
   does not gain `E_OPENING_ON_DEMOLISHED_WALL`, and a new wall on a demolished wall's line hosts
   alone. A curved segment never hosts here: its jambs and width limit are resolved with the
   statement. The opening then has its `hinge` and `swing` as the frame carried them (a mirrored
   instance flips `swing`, as it does for a door on the component's own wall). Two doors read
   the inside of the building without a word, a `garage` door and a `glazed_sliding` pair: they read
   it again from the plan's rooms, as the same door written in the plan does. Its wall is cut,
   `between` names both sides, and the entrance checks read it.
4. **What it leaves behind.** Everything the opening had from the host its component gave it
   goes: the `W_*_OFF_WALL` warning, a curved host's jambs and its refusals, and the heights. The
   heights are read again against the new wall, as the statement reads them of its own host: a
   cased opening's default head is that wall's height, and a head above it is
   `E_OPENING_ABOVE_WALL`. A door written in a component and hosted this way therefore has the
   host, the heights and the reports of the same door written in the plan (pinned by a law test).
5. **A tie is refused, never guessed.** When two different walls are equally near, and both reach the
   point, (two walls on one line, a point on the joint of two walls), the opening keeps
   what it had and `W_OPENING_HOST_TIE` names both. The answer does not depend on the order the
   walls were written in. The hint is a statement that compiles: `wall <category>` added in the
   component where the two walls differ in category; else the opening written in the plan with
   `wall <id>`, or `between A and B at center` for a partition derived from rooms. Two segments of
   ONE wall are not a tie: the wall is cut either way.
6. **Too far is unchanged.** Where the nearest standing wall does not reach it, the opening keeps what it had: no host
   and no report in a component that sees no wall, the component's own `W_*_OFF_WALL` otherwise.
7. **Plan JSON.** A component's row for such an opening carries the `wall` word it wrote (a category, or a
   name no wall answers to) and never its far host's, so the document reads back to the same hosting.
8. **Cost.** Each candidate pays two steps per wall segment of the plan before its scans, and a
   tie pays for the names its report prints, on the evaluator's step meter (`E_STEP_LIMIT`).

**The byte-identity law.** A plan in which every opening born in an instance already lies on a
wall its component could see compiles to the same SVG, `describe()`, `lint()` and diagnostics,
byte for byte: the pass finds no candidate and does nothing. Pinned over the corpus.

### 4. Ids are namespaced; zone membership comes free

Every id born inside an instance becomes `<instance>.<id>`, and auto-id counters restart per
instance, so two instances of one component are **order-independent**. Dotted names are legal
in reference positions and rejected in declaration positions (`E_DOTTED_DECL`) — the
namespace belongs to the `place`, so a dotted name can only ever be a reference.

A `place`d instance is also **implicitly a [zone](../language-reference.md#zones--wings-and-departments-v122)**,
pushed through the identical `ZoneFrame` mechanism a hand-written `zone` block uses.
Composing by wing therefore *gives* you the grouping — `describe().zones`, `describe --zone`,
the grouped room schedule — with no second declaration. (Zone path and id namespace stay
separate: wrapping a `place` in `zone north` makes the zone `north.west` while the rooms stay
`west.*`, because a zone is metadata and must never rename anything.)

### 5. Analysis is unaffected

Flattening happens *before* `lint`, `describe()` and the wall union run, so the plan is one
building: cross-instance room overlap fires, `dims auto` measures the composed facade, the
positioning axes pick up instance openings, and the circulation grid floods across the whole
plan. Instance identity survives only as append-only *facts* (`describe().instances`, plus
`instance`/`component` on the rooms, doors and fixtures).

## The cross-file span bug this uncovered

The Phase-0 spike for this work asked a narrow question — where do the spans of an imported
component's body point? — and found a live defect, present since imports shipped in v0.10:

A component's statements carry spans into the file they were **written** in, while the
diagnostic is reported against the file being **compiled**. `import.ts` collapses module
*parse* errors to the import site, but resolve-time diagnostics from imported bodies kept
their module-relative spans, which silently addressed unrelated bytes of the importer. Worse,
those offsets rode along in `diagnostics[].fixes`, and `applyFixes` spliced them in. Verified:
an off-wall `door` inside an imported component produced a `machine-applicable` fix that
`arch fix` applied to the importer, rewriting the middle of an unrelated `wall` statement:

```
wall exterior thickness 200 { (door id=d on exterior_1 at 50% width 800lose }
```

**Decision.** Keep the primary span **module-relative** and say so: `Diagnostic` gains
append-only `file` (the module the span is measured in), `instance` and `component`;
`FixSuggestion` gains `file`; and **`applyFixes` skips any suggestion carrying one**, with a
reason naming the file the edit belongs to. When the `place`/call itself is in the compiled
source, a `relatedSpans` entry points at it, so a reader always has one location it can
render against the file it has.

**Rejected alternative: re-point the primary span at the `place` statement**, demoting the
body span to `relatedSpans`. It reads well for a human and is wrong for the loop that
matters. It destroys the only precise location of the actual defect — an agent editing the
component library needs the body byte, and N instances of one broken component would produce
N identical messages pointing at N different `place` lines with no way back. It also changes
the span of every *existing* imported-component diagnostic, a larger behavioural break than
adding a field. And it does not even fix the bug on its own: the `fixes[].edits[].spans`
would still be module-relative, so the corruption would remain unless the fixes were dropped
entirely — losing machine-applicability for exactly the plans that need it most.

## Consequences

- **Good.** One wing, authored once, placed twice — the flagship
  `examples/museum-wings.arch` is 42 × 12 m and three statements of composition. `describe()`
  now answers "what are this building's real degrees of freedom?" honestly: a wing is one
  `at`, not N coordinates. `arch fix` can no longer corrupt an importing file.
- **Cost.** Resolution is now grouped rather than one flat pass; the root group resolves
  last, so for a plan *with* instances the plan-wide wall array is ordered
  instance-walls-then-root-walls rather than pure source order. Element draw order is
  unaffected (it is rebuilt from the entry stream), and a plan with no `place` has exactly
  one group, so nothing about the historical path changes.
- **Limitation, inherited — closed.** A `stair` inside a rotated instance used to re-derive
  its UP/DN arrow from the global footprint by the fixed drafting convention in
  `src/vertical.ts`, so a turn could flip it. Now each run's `transform` reads the tail in the
  component's LOCAL frame and carries it (`_tail`, the edge acted on by the frame), so a
  placed stair, escalator or lift is drawn, and entered by the nav grid, from the image of
  its authored end; a mirrored stair's break line is mirrored too (`_mirror`). The fixed
  convention still decides the tail at the root and inside the component.
- **Handed fixtures.** A mirror reflects the fixture symbol and reverses its
  handedness. For example, `mirror x` moves the return of an unrotated `sofa_l`
  from the left to the right. A quarter-turn preserves handedness.
