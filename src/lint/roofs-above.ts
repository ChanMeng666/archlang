/**
 * The roofs of the storeys below carried onto a storey, as its lint rules read them
 * (`BuildingContext.roofs`): the record of `src/analyze/carried-roof.ts`, read once per storey under a step
 * meter of its own. `lint.ts` hands it to `./storeys.ts`, which the compile path reaches and which must not
 * import it.
 */

import { noteAnalysisSteps } from "../analysis-steps.js";
import { carrier, floorPastRoofs } from "../analyze/carried-roof.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../expr.js";
import type { RoofReader, RoofsAbove } from "./context.js";

export const roofsAbove: RoofReader = (levels) => {
  const onto = carrier(levels.map((l) => l.ir));
  const read = new Map<number, RoofsAbove | "budget" | undefined>();
  return (i) => {
    if (!read.has(i)) {
      const run = withStepMeter(0, (): RoofsAbove | undefined => {
        const layers = onto(i);
        return layers && { layers, past: floorPastRoofs(layers), levelOf: (c) => levels[c.from]!.level };
      });
      noteAnalysisSteps(Math.min(run.used, MAX_EVAL_STEPS));
      read.set(i, "signal" in run ? "budget" : run.value);
    }
    return read.get(i);
  };
};
