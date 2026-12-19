/**
 * The roofs of the storeys below carried onto a storey, as its lint rules read them
 * (`BuildingContext.roofs`): the record of `src/analyze/carried-roof.ts`, read once per storey under a step
 * meter of its own. `lint.ts` hands it to `./storeys.ts`, which the compile path reaches and which must not
 * import it.
 */

import { noteAnalysisSteps } from "../analysis-steps.js";
import { carrier, floorPastRoofs, type RoofLayers } from "../analyze/carried-roof.js";
import { type StairArrival, stairsUnderRoof } from "../analyze/stair-headroom.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../expr.js";
import type { RoofReader, RoofsAbove } from "./context.js";

/** Read once, at the first call, under a meter of its own, its steps noted. */
function once<T>(read: () => T): () => T | "budget" {
  let got: { v: T | "budget" } | undefined;
  return () => {
    if (!got) {
      const run = withStepMeter(0, read);
      noteAnalysisSteps(Math.min(run.used, MAX_EVAL_STEPS));
      got = { v: "signal" in run ? "budget" : run.value };
    }
    return got.v;
  };
}

export const roofsAbove: RoofReader = (levels) => {
  const onto = carrier(levels.map((l) => l.ir));
  const read = new Map<number, RoofsAbove | "budget" | undefined>();
  // The stairs reader is handed the storey's arrivals by its one caller, the stair rule, which reads them off
  // the shaft's stops the building context holds: read once, at the first call.
  const stairsOn = (i: number, layers: RoofLayers) => {
    let stairs: (() => ReturnType<RoofsAbove["stairs"]>) | undefined;
    return (arrivals: readonly StairArrival[]) => {
      stairs ??= once(() => stairsUnderRoof(levels[i]!.ir, layers, arrivals));
      return stairs();
    };
  };
  return (i) => {
    if (!read.has(i)) {
      const run = withStepMeter(0, (): RoofsAbove | undefined => {
        const layers = onto(i);
        return (
          layers && {
            layers,
            past: floorPastRoofs(layers),
            levelOf: (c) => levels[c.from]!.level,
            stairs: stairsOn(i, layers),
          }
        );
      });
      noteAnalysisSteps(Math.min(run.used, MAX_EVAL_STEPS));
      read.set(i, "signal" in run ? "budget" : run.value);
    }
    return read.get(i);
  };
};
