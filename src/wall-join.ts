/**
 * The lowered walls by material and status, for the exports and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { hatchKey, hatchOf } from "./hatches.js";
import { joinCounted } from "./wall-lowering.js";
import type { JoinableWall, JoinedWallSet } from "./wall-lowering.js";

/**
 * **Wall set → joined geometry.** `wallBand` → `openingCut` → `joinWalls`, and nothing
 * else: no theme, no paint, no Scene.
 *
 * Split out of `lowerWallSet` so the axonometric view (`src/view/`) can
 * consume `JoineryResult.outline` — the exact `EdgeLoop[]` the plan view lowers —
 * *before* `emitLoops` narrows it to a `region`/`path`. A 3D extrusion needs the edges,
 * not the primitive: it lifts each one to a side quad and caps the whole loop set at the
 * wall's height, so the third dimension computes no new footprint. Re-deriving the
 * footprint in the view would be a second joinery, and two of those is exactly how a
 * drawing and its own extrusion come to disagree.
 *
 * `groupKeys` fixes which fills are produced and in what order; pass `[]` when only the
 * outline is wanted. Returns `null` for a set with no bandable wall, which is what
 * `lowerWallSet` has always treated as "draw nothing".
 *
 * Pure and deterministic: one `PointInterner` for the whole call (see `joinWalls`
 * for why that matters), no clock, no randomness, no Map-order dependence.
 *
 * Public from the package root (ADR 0031), with the `split` argument that yields one
 * ownership polygon per wall; its numeric tolerances are not part of the promise.
 *
 * A resolved wall has the corners of its own plan (`geometry/corners.ts`), so a subset joins with
 * the solid the whole plan draws. Of walls built by hand, or cloned, nothing is known: their corners
 * are read off the set given here.
 */
export function joinWallSet<W extends JoinableWall>(
  walls: readonly W[],
  groupKeys: readonly string[],
  split?: { faceOf: (w: W) => string; faces: readonly string[] },
): JoinedWallSet | null {
  return joinCounted(walls, groupKeys, split, undefined, materialGroupOf);
}

/** The joinery group a wall's fill joins by its hatch alone: {@link joinWallSet}'s, the public one. */
const materialGroupOf = (w: JoinableWall): string => hatchKey(hatchOf(w));
