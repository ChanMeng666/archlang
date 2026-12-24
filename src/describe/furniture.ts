/**
 * The `furniture` list of a `describe()` summary: {@link furnitureSummaries}, one
 * {@link FurnitureSummary} per piece, with the `clear` zone facts when a piece declares one.
 * Moved out of `summarize`.
 *
 * Pure; charges nothing to the step meter. The columns a `clear` zone is measured to are drawn from
 * a storey's allowance and a total over the storeys, as `lint()` draws them (`src/lint/plan-steps.ts`).
 */

import type { RColumn, RDoor, RFurniture, RWall as RWallFact } from "../ir.js";
import { type DeclaredWorld, clearWorldOf, measureClear } from "../furniture-relation.js";
import { type PlanSteps, type StoreyAllowance, storeyAllowance } from "../lint/plan-steps.js";
import type { ClearFact, FurnitureSummary } from "./types.js";
import { instanceOf } from "./shared.js";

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
  const furniture: FurnitureSummary[] = furnEls.map((f) => ({
    id: f.id,
    category: f.category,
    ...(f.label !== undefined ? { label: f.label } : {}),
    ...(f.room !== undefined ? { room: f.room } : {}),
    ...(f.rotate ? { rotate: f.rotate } : {}),
    ...instanceOf(f),
    ...(f._relation !== undefined ? { relation: f._relation } : {}),
    ...(f._facing !== undefined ? { facing: f._facing } : {}),
    ...(f._clear && clearWorld ? { clear: clearFacts(f, f._clear, clearWorld, allowance) } : {}),
  }));
  return furniture;
}

/** The same rows as objects of their own: the top level repeats the lowest storey's. */
export function copyFurnitureRows(rows: readonly FurnitureSummary[]): FurnitureSummary[] {
  return rows.map((row) => {
    if (!row.clear) return { ...row };
    const { front, sides } = row.clear;
    return { ...row, clear: { ...(front ? { front: { ...front } } : {}), ...(sides ? { sides: { ...sides } } : {}) } };
  });
}

/** The declared clear zones of one piece, each with its measured free depth (ADR 0029 §4). */
function clearFacts(
  f: RFurniture,
  c: { front?: number; sides?: number },
  world: DeclaredWorld,
  allowance: StoreyAllowance,
): { front?: ClearFact; sides?: ClearFact } {
  const out: { front?: ClearFact; sides?: ClearFact } = {};
  for (const zone of ["front", "sides"] as const) {
    const declared = c[zone];
    if (declared === undefined) continue;
    const { measured, columnsOmitted } = measureClear(f, zone, declared, world, allowance);
    out[zone] = { declared, measured, ...(columnsOmitted ? { columns_omitted: columnsOmitted } : {}) };
  }
  return out;
}
