# A pitched `roof polygon` over the storey above, in 3D (RM9.420)

This note is in English for the reporter of [issue #2065](https://github.com/ChanMeng666/archlang/issues/2065). Card RM9.420 (`../cards.md`). It extends [roof-across-storeys.md](roof-across-storeys.md), whose first version carries only `roof overhang`. A design note only: it changes no source byte. Baseline `main` `138fa273e`; "prototype" is a throwaway patch of `packages/archlang-3d`, in no branch.

**The change in one sentence:** in the 3D package only, a `roof polygon` with planes that covers a whole room of a storey above cuts that storey's walls and replaces its assumed flat roof, as a `roof overhang` does today. Syntax, `describe()`, `lint()`, the clear heights and the 2D plan do not change.

## Today, measured

The reporter's two plans, z in mm from the lower floor:

| | Attic gable walls | Over the attic | Ledger |
|---|---|---|---|
| `roof overhang 500 … eaves 1720` | 2600 to 4632.7 | nothing extra | `roof-over-storey-above` |
| `roof polygon … eaves 1300` | 2600 to **4500** | assumed flat roof, **4500 to 4650** | `roof-over-storey-above-not-read`, `roof-default-footprint` |

The planes are the same to 0.4 mm: the polygon starts 500 mm further out, and 1300 + 500 · tan 40° = 1719.55, where the other plan says 1720.

The core's `carriedRoofs` (`src/analyze/carried-roof.ts`) leaves polygons out, and the 3D package builds from that list. It left them out for two reasons: a polygon may be a canopy, and it names no wall ring.

## The rule

A `roof polygon` of storey *n* acts on a storey above it when all four hold:

1. **It has planes** (`pitch` with `ridge`, `rise` or `edges`). A polygon without a pitch never acts, whatever it covers.
2. **It rises above that floor:** the highest point of its underside is above the floor level.
3. **Its outline covers at least one whole room of that storey.** This is what separates a roof from a canopy, a porch or a skirt roof along a wall: those lie beside the rooms or over a strip of one. The core already uses this test for a polygon over the rooms of its own storey.
4. **Every storey from the roof up to the one below the room has a written `height`**, the condition `roof overhang` has. Without it the distance down to the roof is an assumption. The prototype does not check this yet.

What then happens is the existing behaviour of a carried roof, with no second implementation:

- a wall without its own `height` follows the roof where more than half of it lies under the outline;
- a wall with its own `height` keeps it and passes through the roof (RM-D291);
- the assumed flat roof is left out over the rooms the planes cover;
- the ledger says `roof-over-storey-above` with the outline's box instead of `…-not-read`. A roof that fails rule 3 or 4 keeps `…-not-read`.

**With other roofs:**

| Also there | Result |
|---|---|
| The upper storey's own pitched roof over the room | It wins; the polygon below does not act on that room. A roof drawn a second time on the attic storey gives the model it gives today |
| The upper storey's own flat outline over the room | It shelters the room, as it does under a `roof overhang` |
| Two polygons of one storey over the same room | The first one written gives the wall tops, as for two roofs on one storey today. The valley between them stays with RM9.314 |
| A `roof overhang` and a polygon, a wing for example | Each acts inside its own outline |

## What the prototype gives

| Plan | Today | Prototype |
|---|---|---|
| Reporter's polygon | gables 4500, flat roof on top | gables **4632.3**, no flat roof |
| Reporter's overhang | 4632.7 | the same |
| Flat canopy on the lower storey | upper walls 5200, flat roof 5200 to 5350 | the same |
| Pitched porch lapping 200 mm over the wall line (a skirt) | the same as the canopy, plus `…-not-read` | the same |
| **Wing:** main `roof overhang`, wing `roof polygon` with an attic room | wing gable 4500 | wing gable 3973.6, main attic the same |
| **Terrace:** polygon cut back to x 7150 | gables 4500, flat roof | gables 4632.3, no flat roof; the parapet with `height 900` stays at 3500 |
| Attic as wide as the house | gables 4500, flat roof | gables 4632.3, narrowed to y 1078 to 5922, where they meet the roof |
| Polygon over half of the attic room | gables 4500, flat roof, `…-not-read` | the same: rule 3 |
| One gable with `height 2300` | it stands at 4900 | the same; the other gable 4632.3 |
| Attic with its own pitched polygon | gables to that roof | the same |
| Attic with its own flat outline | gables 4500, that outline on top | the same |
| Dormer polygon and main polygon | gables 4500 | gables 4632.3; the dormer covers no whole room and does not act |

Every distinct source in the repository (1,885; 1,230 of them build a model) gives a byte-identical Mesh3D before and after. No committed plan has this shape, so the implementation must bring its own fixtures.

**One difference for the reporter:** "over half of the attic room" stays as today. A cut-back roof that ends in the middle of a room has open sky or another roof beside it, and the plan does not say which. Drawing the attic as two rooms, split where the roof ends, makes it act on the covered one (measured: its gable at 4632.3, the other room's walls at 4500).

## Where it goes

In `packages/archlang-3d/src/scene3d/build.ts`, directly after the loop that turns the core's carried roofs into `Level.carried`. It writes the same record, so the mesh, the sections and the ledger read it without a change of their own.

**Trap 1, found by that split attic.** The other room lost its assumed flat roof as well, although nothing covers it. `flatRoofPlan` (`mesh/build.ts`) drops the whole flat roof once the planes cover half of the *walls'* footprint. A `roof overhang` over part of a storey does the same today. Under a carried polygon this would take away a roof the model has now, so every room the planes leave uncovered must join the `gaps` list that function already keeps for screened rooms. The overhang case is a separate finding and is not changed here.

**Trap 2.** A `roof overhang` with planes over a storey the core refused must not be picked up here. The adapter already reads the syntax tree for authored wall heights, so it can say which roofs are written as polygons, and which storeys have a written `height`. The prototype inferred "polygon" from the eaves line lying on the outline; that is a guess and must not ship.

## Options dropped

- **Let the core carry polygons.** It would also move the clear heights, `describe()` facts, `lint()` and the 0 m line in the plan. The card and the reporter both leave that out, and the core cannot tell what a polygon over part of a storey means for a clear height.
- **Act wherever the outline overlaps a wall.** A porch or a skirt roof would cut the wall behind it. The skirt case above shows it.
- **A new word, `roof polygon … over 2`.** It states what the geometry already says, and costs spec room.
- **A share of the room instead of the whole.** Any number is a guess, and a small edit would switch the model.
- **Only drop the assumed flat roof.** The gables would still end below or above the planes.

## Bytes

| | |
|---|---|
| `spec.llm.md` | **0.** The spec does not describe the 3D package |
| Playground: embed, compiler, first use | **0.** The 3D package loads when the 3D view opens |
| 3D package | the prototype adds about 30 lines; its own size check runs in CI |

`docs/analysis.md` says that a `polygon` is not carried. That stays true of the facts it describes. The 3D package's README and CHANGELOG say what is new.

## Byte identity

The claim: a plan without a pitched polygon over a whole room of a storey above builds the same Mesh3D, bit for bit.

1. A law test over the corpus: SHA-256 of Mesh3D per plan, baseline from `main`'s `src/` at the time of the PR. The sweep above is that test run once.
2. Its power: the new fixtures (attic, wing, terrace) must **differ** from the baseline build, so a rule that never fires fails the test.
3. The core is not in the diff, so SVG, `describe()` and `lint()` cannot move. The existing laws show it.

## Pull requests

One PR in `packages/archlang-3d`, 1 to 1.5 days, **after RM9.417 and RM9.418**. Both change what a wall without a `height` ends at and where a flat roof lies (`mesh/build.ts`). The numbers in the table must be measured again on top of them.

*Accept:* each row of the prototype table as a test; the attic split in two, whose uncovered room keeps its assumed flat roof; the reporter's two plans with one z for the gables when the polygon is written with `eaves 1300.45`; a storey without a written `height`; a mirrored and a turned file; two storeys above one roof; a cut across the attic that shows the walls meeting the planes; the byte-identity law.

## Questions for the owner

1. **Must the outline cover a whole room (rule 3)?** Recommended: yes. It keeps canopies, porches and skirts out without a new word, and it is the core's own test.
2. **The same written-`height` condition as `roof overhang` (rule 4)?** Recommended: yes. Otherwise the same roof would act or not depending on how it is written.
3. **Two pitched polygons over one room: the first one written wins?** Recommended: yes, as on one storey today, until RM9.314 draws the valley.
