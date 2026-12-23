/**
 * The roofs of the storeys below carried onto a storey, as its lint rules read them
 * (`BuildingContext.roofs`): the record of `src/analyze/carried-roof.ts`, read once per storey under a step
 * meter of its own. `lint.ts` hands it to `./storeys.ts`, which the compile path reaches and which must not
 * import it.
 */

import { carrier, floorPastRoofs, lowJunctions, type RoofLayers } from "../analyze/carried-roof.js";
import { type StairArrival, stairsUnderRoof } from "../analyze/stair-headroom.js";
import type { RoofReader, RoofsAbove } from "./context.js";
import { meterStorey, type StepStop } from "./plan-steps.js";

export const roofsAbove: RoofReader = (levels, plan) => {
  // Each fresh reading has its own storey meter, held to what the plan's total has left.
  const metered = <T>(read: () => T): T | StepStop => {
    const run = meterStorey(plan, 0, read);
    return run.stop ?? run.value;
  };
  const onto = carrier(levels.map((l) => l.ir));
  const read = new Map<number, RoofsAbove | StepStop | undefined>();
  // Keep only the last arrivals table and its reading, local to this storey and this lint call.
  const stairsOn = (i: number, layers: RoofLayers): RoofsAbove["stairs"] => {
    let last: { arrivals: readonly StairArrival[]; result: ReturnType<RoofsAbove["stairs"]> } | undefined;
    return (arrivals) => {
      if (last?.arrivals === arrivals) return last.result;
      const result = metered(() => stairsUnderRoof(levels[i]!.ir, layers, arrivals));
      last = { arrivals, result };
      return result;
    };
  };
  return (i) => {
    if (!read.has(i)) {
      const roofs = metered((): RoofsAbove | undefined => {
        const layers = onto(i);
        return (
          layers && {
            layers,
            past: floorPastRoofs(layers),
            low: lowJunctions(layers),
            levelOf: (c) => levels[c.from]!.level,
            stairs: stairsOn(i, layers),
          }
        );
      });
      read.set(i, roofs);
    }
    return read.get(i);
  };
};
