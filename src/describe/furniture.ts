/**
 * The `furniture` list of a `describe()` summary: {@link furnitureSummaries}, one
 * {@link FurnitureSummary} per piece, with the `clear` zone facts when a piece declares one.
 * Moved out of `summarize`.
 *
 * Pure. Comparisons, clips, swing tests and column reads for a `clear` zone draw from
 * a storey's allowance and a total over the storeys, as `lint()` draws them (`src/lint/plan-steps.ts`).
 */

import type { RColumn, RDoor, RFurniture, RWall as RWallFact } from "../ir.js";
import { type DeclaredWorld, clearWorldOf, measureClear } from "../furniture-relation.js";
import type { PlanSteps } from "../lint/plan-steps.js";
import { type StoreyAllowance, pairAllowance, storeyAllowance } from "../lint/storey-allowance.js";
import type { ClearFact, FurnitureSummary } from "./types.js";
import { instanceOf } from "./shared-rows.js";

/** One summary per piece, in element order; `walls`, `doorEls` and `columns` are the obstacles of the `clear` world. */
export function furnitureSummaries(
  furnEls: readonly RFurniture[],
  walls: readonly RWallFact[],
  doorEls: readonly RDoor[],
  columns: readonly RColumn[],
  plan?: PlanSteps,
): FurnitureSummary[] {
  // The `clear` measure's obstacle world, built only when a piece declares a zone, so a plan
  // without one does no new work.
  const clearWorld = furnEls.some((f) => f._clear) ? clearWorldOf(furnEls, walls, doorEls, columns) : undefined;
  const allowance = storeyAllowance(plan);
  const pairs = pairAllowance(plan);
  const furniture: FurnitureSummary[] = furnEls.map((f) => ({
    id: f.id,
    category: f.category,
    ...(f.label !== undefined ? { label: f.label } : {}),
    ...(f.room !== undefined ? { room: f.room } : {}),
    ...(f.rotate ? { rotate: f.rotate } : {}),
    ...instanceOf(f),
    ...(f._relation !== undefined ? { relation: f._relation } : {}),
    ...(f._facing !== undefined ? { facing: f._facing } : {}),
    ...(f._clear && clearWorld ? { clear: clearFacts(f, f._clear, clearWorld, allowance, pairs) } : {}),
  }));
  return furniture;
}

/** The same rows as objects of their own: the top level repeats the lowest storey's. */
export function copyFurnitureRows(rows: readonly FurnitureSummary[]): FurnitureSummary[] {
  return rows.map((row) => {
    if (!row.clear) return { ...row };
    const { front, sides, front_omitted, sides_omitted } = row.clear;
    const clear: NonNullable<FurnitureSummary["clear"]> = {};
    if (front) clear.front = copyFact(front);
    if (sides) clear.sides = copyFact(sides);
    if (front_omitted) clear.front_omitted = { ...front_omitted };
    if (sides_omitted) clear.sides_omitted = { ...sides_omitted };
    return { ...row, clear };
  });
}

const copyFact = (fact: ClearFact): ClearFact => ({
  ...fact,
  ...(fact.allowed ? { allowed: [...fact.allowed] } : {}),
});

const MAX_ALLOWED_IDS = 50;

/** Compare both sides with the final depth, then report each qualifying piece once in source order. */
function allowedIds(
  furniture: readonly RFurniture[],
  passed: ReadonlyMap<RFurniture, number>,
  measured: number,
  pairs: StoreyAllowance,
): Pick<ClearFact, "allowed" | "allowed_omitted"> | null {
  if (!passed.size) return {};
  if (!pairs.take(furniture.length)) return null;
  const allowed: string[] = [];
  let omitted = 0;
  for (const piece of furniture) {
    const at = passed.get(piece);
    if (at === undefined || at >= measured) continue;
    if (allowed.length === MAX_ALLOWED_IDS) {
      omitted++;
      continue;
    }
    // Reserve the id and its text, including the independent copy the lowest storey can expose.
    if (!pairs.take(2 * (1 + piece.id.length))) return null;
    allowed.push(piece.id);
  }
  return { ...(allowed.length ? { allowed } : {}), ...(omitted ? { allowed_omitted: omitted } : {}) };
}

/** The declared clear zones of one piece, each with its measured free depth (ADR 0029 §4). */
function clearFacts(
  f: RFurniture,
  c: NonNullable<RFurniture["_clear"]>,
  world: DeclaredWorld,
  allowance: StoreyAllowance,
  pairs: StoreyAllowance,
): NonNullable<FurnitureSummary["clear"]> {
  const out: NonNullable<FurnitureSummary["clear"]> = {};
  for (const zone of ["front", "sides"] as const) {
    const declared = c[zone];
    if (declared === undefined) continue;
    const passed = c[`${zone}Allow`] && new Map<RFurniture, number>();
    const depth = measureClear(f, zone, declared, world, allowance, pairs, passed);
    const ids = depth && passed ? allowedIds(world.furniture, passed, depth.measured, pairs) : {};
    if (!depth || !ids) {
      out[`${zone}_omitted`] = { declared, reason: pairs.stop! };
      continue;
    }
    const { measured, columnsOmitted } = depth;
    out[zone] = {
      declared,
      measured,
      ...ids,
      ...(columnsOmitted ? { columns_omitted: columnsOmitted } : {}),
    };
  }
  return out;
}
