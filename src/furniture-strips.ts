/**
 * The free strip between two pieces, for `lint()`.
 * Apart because the playground's compiler and describe chunks take whole files (`src/compile-path.ts`, `src/describe-path.ts`), and neither reads this.
 */
import type { RFurniture } from "./ir.js";
import { readStrip, nearestColumn } from "./furniture-relation.js";
import type { Strip, ClearMeasure, ClearWorld, DeclaredWorld, DeclaredObstacle } from "./furniture-relation.js";

/** The clear depth of one strip, capped at its declared depth and floored at 0. */
export function measureStrip(s: Strip, world: ClearWorld, self: RFurniture): ClearMeasure {
  const { measured, by } = measureStripWithNext(s, world, self);
  return { measured, by };
}

/** Keep the next depth too. If the nearest piece moves away, this is the remaining clearance.
 * A tie counts twice, and an empty strip has its full depth. */
export function measureStripWithNext(s: Strip, world: ClearWorld, self: RFurniture): ClearMeasure & { next: number } {
  return readStrip(s, world, self)!;
}

/** {@link measureStripWithNext} with the columns read too, for a WC's sides. A piece or a wall is named
 *  before a column that stands no nearer. */
export function measureStripToColumns(
  s: Strip,
  world: DeclaredWorld,
  self: RFurniture,
): { measured: number; by: DeclaredObstacle | null; next: number } {
  const m = measureStripWithNext(s, world, self);
  const near = nearestColumn(s, world.columns, m.next);
  if (near === null) return m;
  return near.measured < m.measured
    ? { measured: near.measured, by: { kind: "column", column: near.column }, next: m.measured }
    : { ...m, next: near.measured };
}
