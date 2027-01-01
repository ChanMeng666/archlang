/**
 * The climbs of a building's stairs, for `lint()`, `describe --facts stairs` and the 3D preview.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and a drawing reads one climb at a time (`climbRise`).
 */
import type { ResolvedPlan } from "../ir.js";
import { storeysOfIr } from "../ir/side-tables.js";
import { type RVertical, verticalsOf } from "../vertical.js";
import { type ShaftNeighbours, type NeighbourStorey, shaftNeighbours, climbsTo } from "./shaft-neighbours.js";

/** How far a `dir up` stair climbs ({@link stairClimbs}): the storey it arrives on and the height to it, mm. */
export interface StairClimb {
  to: number;
  rise: number;
}

/**
 * Per storey of `levels` (ascending), by id, the climb of the `dir up` stair that has a stair for its next stop
 * above: {@link climbsTo} for a reader outside the core (the 3D preview), so it builds the climb `lint()` judges
 * and a door on a landing stands on. A stair with no entry climbs its own storey.
 */
export function stairClimbs(levels: readonly NeighbourStorey[]): Array<Map<string, StairClimb>> {
  const near = shaftNeighbours(levels);
  return levels.map(({ ir }, i) => {
    const out = new Map<string, StairClimb>();
    // The first run of an id on a storey is its stop there, as `shaftNeighbours` reads it.
    const seen = new Set<string>();
    for (const v of verticalsOf(ir)) {
      const to = seen.has(v.id) ? undefined : climbsTo(v, near[i]!.get(v.id));
      seen.add(v.id);
      if (to) out.set(v.id, { to: to.level, rise: to.rise });
    }
    return out;
  });
}

const climbsOf = new WeakMap<readonly ResolvedPlan[], Array<Map<string, StairClimb>>>();

/** The runs `vs` of the storey `ir`, each stair with how far it climbs from there (`RStair._rise`): to its next stop,
 *  else the storey height. What a walk measures the headroom under a flight by. */
export function withRise(ir: ResolvedPlan, vs: RVertical[] = verticalsOf(ir)): RVertical[] {
  if (!vs.some((v) => v.kind === "stair")) return vs;
  const building = storeysOfIr.get(ir);
  let climbs = building && climbsOf.get(building);
  if (building && !climbs) {
    climbs = stairClimbs(building.map((b) => ({ level: b.level ?? 1, ir: b })));
    climbsOf.set(building, climbs);
  }
  const own = building && climbs?.[building.indexOf(ir)];
  return vs.map((v) => (v.kind === "stair" ? { ...v, _rise: own?.get(v.id)?.rise ?? ir.storeyHeight } : v));
}

/**
 * Is `v` a stair drawn `dir up` on the last stop of its shaft: it comes up from a storey below, and no storey above
 * draws it? Nothing drawn is climbed from here, so no check measures that climb. A stair drawn on one storey alone
 * is not one: it is `W_STAIR_UNMATCHED`, and it climbs its storey.
 */
export const endsHere = (v: RVertical, near: ShaftNeighbours | undefined): boolean =>
  v.kind === "stair" && v.dir === "up" && near?.below?.run.kind === "stair" && near.above === undefined;
