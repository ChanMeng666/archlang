# Outdoor surfaces and fences on the ground, in 3D (RM9.427)

This note is in English for the reporter of [issue #2071](https://github.com/ChanMeng666/archlang/issues/2071). Cards RM9.427 (flat ground) and RM9.428 (`terrain`) in `../cards.md`. A design note only: it changes no source byte. Baseline `main` `138fa273e`; "prototype" is a throwaway patch of `packages/archlang-3d`, in no branch.

**The change in one sentence:** when a plan writes `site { ground <mm> }`, the 3D package lays the outdoor surfaces and stands the fences of the storey at the ground on that ground; a `deck`, a `balcony`, whatever lies over the building and whatever is on a higher storey stay where they are. Syntax, `describe()`, `lint()` and the 2D plan do not change, and a plan without `ground` keeps its bytes.

## Today, measured

The reporter's `slope.arch`, with `terrain { … }` replaced by `ground -600`. The scene's z starts at the cellar floor, so ±0 (`datum level 1`) is 2300 mm and the ground is 1700 mm.

| | Today | Prototype |
|---|---|---|
| `street`, `drive`, `garden_e`, `garden_w` (top) | 2300 | **1700** |
| `along`, `front_fence` (foot) | 2300 | **1700** |
| An added balcony (top, its railing's foot) | 2301 | 2301 |
| An added deck, and a fence on its edge | 2301, 2300 | 2301, 2300 |

`meta.groundZ` is already 1700. Only the drawings (`archlang3d section`, `elevation`) read it; the mesh does not.

## The rule

`ground(p)` is the ground's height at plan point `p`. With `ground`, it is one number. With `terrain`, it is the height of the triangle over `p`. Everything below is written with `ground(p)`, so RM9.428 changes that function and cuts along triangle edges, and changes no decision.

### 1. Which surfaces follow the ground

Three tests, in this order:

1. **The kind.** `deck` and `balcony` stay at the floor. The other nine (`lawn`, `planting`, `paving`, `gravel`, `water`, `driveway`, `patio`, `sand`, `soil`) follow the ground.
2. **The storey** is at the ground (§ 2).
3. **The place.** The part of a surface that lies over the building stays at the floor, as today; the rest follows. "The building" is the slab of the surface's own storey and of every storey below it.

Test 3 cuts a surface, it does not choose for the whole of it. It is what keeps these right without a rule each:

| Case | Result |
|---|---|
| A patio in a courtyard (three shipped plans): the slab runs under it | stays, or it would vanish under the slab |
| One lawn drawn over the whole lot, house included | 1700 outside; nothing passes through the cellar |
| Paving over a cellar or garage that is wider than the house | stays on that roof |
| A surface drawn to the wall's centre line | the strip inside the wall stays hidden in it |

The package already has the exact cut (`cutUnder`, `mesh/slab.ts`); the prototype uses it. If a cut fails, the surface stays whole at the floor and the ledger says so.

**The landing of an outside stair is written `deck`.** The kind decides, as the reporter proposes; the stair does not. The alternative, "a surface on which a stair arrives stays", was dropped: when the stair arrives on the edge of a large yard, the whole yard would float again, which is the fault of this issue, and the author could not switch it off. A landing that sinks is put right with one word. To make that easy to find, the ledger names the surface and the stair when a stair arrives on a surface that follows the ground (`outdoor-on-ground-at-stair`). No plan in the repository has such a landing.

### 2. Which storeys are at the ground

From the storey whose floor is nearest the ground, up to the storey `datum level` names if that one is higher.

- "Nearest" is the rule `archlang3d elevation` already uses (`hanging`, `section/draw.ts`): a storey counts as buried when the ground is above half its height. Both must call one function.
- The `datum level` half is needed for a house whose garden is drawn on the ground floor while the ground is down at the cellar door. With `ground -2300`, "nearest" alone picks the cellar and leaves the garden at 2300; with it, the garden goes to 0.
- With `terrain`, the ground has a range: its lowest to its highest height along the building's walls. The storeys are those from the one nearest the lowest to the one nearest the highest, and `datum level` as above. For `slope.arch` the ground runs from 0 to 2100 along the walls, so both storeys are at the ground and the drive follows the slope down to the cellar door.

| Plan (prototype) | Result |
|---|---|
| `datum level 1`, `ground -600` | storey 1 follows, to 1700 |
| The same with no `datum level`, `ground 1700` | the same |
| `ground 300` | surfaces and fences at 2600, above the floor; none inside the house |
| `ground -2300` | storey 1 follows, to 0 |
| A sunken yard drawn on the cellar storey, ground 1700 | stays at 0: it is dug out |
| A terrace on storey 2, partly over storey 1 and partly past it, written `paving` | stays whole at 4900 |

### 3. The step at the door

It is shown as it is. With `ground -600` the door's sill stands 600 mm over the paving. No step, ramp, plinth or retaining wall is drawn: steps are RM9.410.

One result needs an answer from the owner (question 3). A house **without** a cellar has a 200 mm slab, so with `ground -600` there are 400 mm of air under it, and it is seen to float. The same gap is already left out of the elevations, with a note: "Not drawn: what stands between the floor slab and the ground (400 mm)".

### 4. Fences, columns and furniture

| | Foot | Top |
|---|---|---|
| Fence | what it stands on: a deck or a balcony (edge included) or the building at the floor, else `ground(p)`. A run that crosses from one to the other is cut there | foot + the style's height |
| Column outdoors | the lower of the floor and `ground(p)` | where it is today, since it carries something. With nothing built over it, the column moves whole |
| Furniture outdoors (a tree, a car, a bench) | `ground(p)` under its centre | moves whole, stays level |
| Furniture hung on a wall, or in a room | the floor, as today | |

On a slope a fence's posts and pickets stay plumb, each on the ground under it, and its rails are cut at the triangles' edges and run along the ground.

The card's flat step names only surfaces and fences. A tree that stands 600 mm above the lawn looks like a fault, so columns and furniture should come with the same PR (question 2). They are not in the prototype.

### 5. The viewer's ground and the declared ground

**There is one ground at each place.**

- With `ground`, the viewer's plane moves from the lowest floor to the declared height. Left where it is, the garden of `slope.arch` stands 1700 mm above it.
- The plane needs a hole wherever something is built or dug below it: the storeys under the ground, and a surface that stays below it. Without the hole the replay's first storey is wrong: the plane fills the cellar and hides its floor and the lower 1700 mm of its walls (seen in the prototype).
- A surface's top and the plane lie in one plane, as they do today, and the existing depth offset puts the plane behind. Nothing new can stripe. RM9.419 keeps its own fix.
- The plane stays the viewer's and is in no GLB, so the limits line under every 3D view stays true. Its height is written in the ledger row that already announces it (`ground-plane-viewer-only`).
- With `terrain` (RM9.428) the triangles are the author's, so they are built into the mesh and the GLB, less the building and less the surfaces that lie on them. A bare face and a surface then never share a place, in any viewer. The limits line must change in that PR.

## For RM9.428

- **Outside the triangles:** `ground` where the plan writes it too, else the floor, as today, with a ledger row. Nothing is extrapolated.
- **`ground` and `terrain` both written:** in the flat step `ground` counts, as it does in the elevations. RM9.428 then gives the triangles precedence where they lie.
- **Cutting:** each surface against each triangle whose box it meets, after the building is cut out. Count the pairs before cutting, with a limit and a refusal that can be read.
- **Reading the triangles:** `site.terrain` is on the resolved plan the package already reads, so the core needs no new export.

## What else moves

Only plans that write `ground`:

- **Elevations and sections.** They are drawn from the same solids, so the surfaces and fences move there too, down to the ground line. Checked on two plans: the drawing changes, the notes do not.
- **The storey view.** A storey at the ground shown alone keeps its surfaces at the ground. No plane is drawn for it, as today.
- **The ledger** gets a row for each element that follows the ground, with its height, and one for a gap under the slab.

## Byte identity

The claim: a plan that does not write `ground` builds the same Mesh3D, and so the same GLB, byte for byte.

- Checked with the prototype over the 659 committed `.arch` files: the 636 that build a mesh are byte-identical (12 have no walls, 11 have errors). None of them writes `ground`, so the implementation must bring its own fixtures, and no key frame or generated picture should move.
- As a test: SHA-256 of the GLB per plan, baseline from `main` at the time of the PR. Its power: the new fixtures must differ from the baseline build.

## Options dropped

- **Everything on the ground storey follows, by storey alone.** A deck, a balcony and a courtyard patio would sink.
- **Every storey follows wherever nothing is built below.** The part of an upper terrace past the wall would drop to the garden.
- **Keep or move a surface whole, by how much of it lies over the building.** Any share is a guess, and a lawn over the whole lot would run through the cellar.
- **A word on the surface (`outdoor … on ground`).** It needs syntax, and the kind already says it.

## Pull request

One PR in `packages/archlang-3d`, 1 day (1.5 with columns and furniture), after RM9.417, RM9.418, RM9.425, RM9.282 and RM9.145. It adds an optional field to `meta` in Scene3D for the storeys at the ground, 0 bytes to `spec.llm.md` and nothing to the core.

*Accept:* each row of the tables above as a test; overlapping surfaces keep their 0.5 mm steps on the ground; a mirrored and a turned file; the plane's hole over a cellar and over a sunken yard; the elevation's ground line; the byte-identity law. The README, CHANGELOG, `docs-site/3d.md` and the ledger rules are updated in the same PR.

## Questions for the owner

1. **Is the landing of an outside stair written `deck`, with a ledger row that names the stair?** Recommended: yes. The alternative keeps any surface on which a stair arrives at the floor, a large yard included.
2. **Do outdoor columns and furniture come down in the flat step too?** Recommended: yes, half a day more. Otherwise trees and cars stand in the air until RM9.428.
3. **A house without a cellar over a low ground: leave the gap under its slab, and say so in the ledger?** Recommended: yes for this card, as the elevations do. The alternative is to draw a plinth down to the ground, which the plan does not state; it would be a card of its own.
