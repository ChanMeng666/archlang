/**
 * How far each stair of a storey climbs, put on the copies a walk is measured over ({@link withRise}).
 * Apart from `./shaft-climbs.ts`, which no drawing reads: a drawing with the circulation overlay walks the plan too.
 */
import type { ResolvedPlan } from "../ir.js";
import { storeysOfIr } from "../ir/side-tables.js";
import { type RVertical, verticalsOf } from "../vertical.js";
import { climbRise, shaftNeighbours } from "./shaft-neighbours.js";

const nearOf = new WeakMap<readonly ResolvedPlan[], ReturnType<typeof shaftNeighbours>>();

/** The runs `vs` of the storey `ir`, each stair with how far it climbs from there (`RStair._rise`, {@link climbRise}).
 *  What a walk measures the headroom under a flight by. */
export function withRise(ir: ResolvedPlan, vs: RVertical[] = verticalsOf(ir)): RVertical[] {
  if (!vs.some((v) => v.kind === "stair")) return vs;
  const building = storeysOfIr.get(ir);
  let near = building && nearOf.get(building);
  if (building && !near) {
    near = shaftNeighbours(building.map((b) => ({ level: b.level ?? 1, ir: b })));
    nearOf.set(building, near);
  }
  const own = building && near?.[building.indexOf(ir)];
  return vs.map((v) => (v.kind === "stair" ? { ...v, _rise: climbRise(v, ir, own?.get(v.id)) } : v));
}
