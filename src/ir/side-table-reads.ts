/**
 * What `describe()`, Plan JSON, `repair()` and the tests read of the side tables (`./side-tables.ts`, which `src/ir.ts` writes).
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no drawing reads this.
 */
import type { CeilingFacts } from "../datum.js";
import type { KeepResult } from "../keep.js";
import type { WallGround } from "../terrain.js";
import type { ResolvedPlan, ResolvedLevel, PlanResolution, ROutdoor, RWall } from "./types.js";
import { pushAll } from "../many.js";
import {
  type InstanceBody,
  instanceBodiesOfIr,
  instancePlacesOfIr,
  type InstancePlace,
  keepStateOfIr,
  stackedResultsOfIr,
  stackedStepsOfIr,
  ceilingOfIr,
  datumElevationOfIr,
  groundOfIr,
  stepsGroundOfIr,
  lowerLandingsOfIr,
  stepsOf,
} from "./side-tables.js";

/**
 * One storey's local instance bodies, keyed by prefix (`west`, `west.inner`) in order of
 * each instance's first direct element. A child can precede its parent here. Empty placements
 * and parents that only place children have no entry. Each body resolves in its own frame
 * (ADR 0016 §3). The map is empty for plans resolved elsewhere. Plan JSON uses it to carry
 * a component's statements as written (PS3.9). The Scene, `describe()` and `lint()` never read it.
 */
export function instanceBodiesOf(ir: ResolvedPlan): ReadonlyMap<string, InstanceBody> {
  return instanceBodiesOfIr.get(ir) ?? new Map();
}

/**
 * Source locations for all successful placements on one storey, keyed by instance prefix in
 * `ir.instances` order (AF17). This includes empty placements and parents that only place
 * children. Two `place` statements can share an alias in different branches of an `if`, so
 * `describe --facts provenance` uses the span to find the statement. It is the only reader.
 */
export function instancePlacesOf(ir: ResolvedPlan): ReadonlyMap<string, InstancePlace> {
  return instancePlacesOfIr.get(ir) ?? new Map();
}

export const lowerLandingsOf = (ir: ResolvedPlan): ReadonlySet<ROutdoor> | undefined => lowerLandingsOfIr.get(ir);

/** One storey's steps' ground; `undefined` when the plan has no (valid) terrain, or the storey no steps. */
export const stepsGroundOf = (ir: ResolvedPlan): ReadonlyMap<ROutdoor, WallGround> | undefined =>
  stepsGroundOfIr.get(ir);

/** One storey's walls' ground facts; `undefined` when the plan has no (valid) terrain. */
export function groundOf(ir: ResolvedPlan): ReadonlyMap<RWall, WallGround> | undefined {
  return groundOfIr.get(ir);
}

/** One storey's elevation above its plan's `datum` storey, in mm; `undefined` on a plan that writes
 *  no `datum` (its elevations are then measured from the lowest storey, `ResolvedPlan.elevation`). */
export function datumElevationOf(ir: ResolvedPlan): number | undefined {
  return datumElevationOfIr.get(ir);
}

/** One storey's clear-height facts as `describe()` reports them: completed when the plan has
 *  storeys, else the storey's own; `undefined` on a plan that writes no `slab` or `clear`. */
export function ceilingOf(ir: ResolvedPlan): CeilingFacts | undefined {
  return ceilingOfIr.get(ir) ?? ir._ceiling;
}

/**
 * Every accepted keep of a resolved plan, measured, in source order: each storey's keeps by level,
 * then the plan's (`stacked`). `undefined` when the plan declares none, so a reader adds no key.
 * Internal: read by `describe()` and `validate`; never on the IR, never in the drawing.
 */
export function keepResultsOf(ir: ResolvedPlan, levels: readonly ResolvedLevel[]): KeepResult[] | undefined {
  const storeys = levels.length > 0 ? levels.map((l) => l.ir) : [ir];
  const out: KeepResult[] = [];
  let any = false;
  for (const s of storeys) {
    const st = keepStateOfIr.get(s);
    if (st?.results) {
      any = true;
      pushAll(out, st.results);
    }
  }
  const plan = stackedResultsOfIr.get(storeys[0]!);
  if (plan) {
    any = true;
    pushAll(out, plan);
  }
  return any ? out : undefined;
}

/** The evaluation steps a whole resolution spent (every storey). Internal: for the tests
 *  that pin the budget against the corpus; not part of the public surface. */
export function evaluationSteps(res: Pick<PlanResolution, "ir" | "levels">): number {
  const top = res.levels.length > 0 ? res.levels[res.levels.length - 1]!.ir : res.ir;
  let used = stepsOf(top).used;
  // A storey left unevaluated above a crossing carries no count; the crossing storey's does.
  for (const l of res.levels) used = Math.max(used, stepsOf(l.ir).used);
  // The landings and the plan's `stacked` keeps are measured after the last storey, on the same counter.
  const first = res.levels[0]?.ir;
  if (first) used = Math.max(used, stackedStepsOfIr.get(first) ?? 0);
  return used;
}
