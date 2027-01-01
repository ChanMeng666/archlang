/**
 * Which `door` and `furniture` statements draw something, and on which storeys (card RM9.552). Read by `lint()` only: kept out of
 * `./storeys.ts`, which `src/compile-path.ts` reaches too, so the playground's first load does not carry it.
 */
import type { RDoor, RFurniture } from "../ir.js";
import type { LintStorey } from "./storeys.js";

/** The source statement that drew `d`, as a key: its file and its span. `undefined` for an element with no span. */
export const doorStatement = (d: Pick<RDoor | RFurniture, "span" | "_file">): string | undefined =>
  d.span && `${d._file ?? ""}|${d.span.start}|${d.span.end}`;

/** Tell every storey which statements draw a door, or a piece of furniture, on two storeys or more, and on which
 *  (`BuildingContext.sharedDoors`): one pass over the elements. */
export function shareDoorStatements(storeys: readonly LintStorey[]): void {
  const on = new Map<string, Set<number>>();
  for (const { ir, level } of storeys)
    for (const e of ir.elements) {
      const key = e.kind === "door" || e.kind === "furniture" ? doorStatement(e as RDoor | RFurniture) : undefined;
      if (key === undefined || level === undefined) continue;
      const levels = on.get(key);
      if (levels) levels.add(level);
      else on.set(key, new Set([level]));
    }
  const shared = new Map([...on].filter(([, levels]) => levels.size > 1).map(([k, levels]) => [k, [...levels]]));
  if (shared.size > 0) for (const { building } of storeys) if (building) building.sharedDoors = shared;
}
