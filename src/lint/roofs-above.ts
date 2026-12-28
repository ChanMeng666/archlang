/**
 * The roofs of the storeys below carried onto a storey, as its lint rules read them
 * (`BuildingContext.roofs`): the record of `src/analyze/carried-roof.ts`, read once per storey under a step
 * meter of its own. `lint.ts` hands it to `./storeys.ts`, which the compile path reaches and which must not
 * import it.
 */

import { followsWalls } from "../roof-support.js";
import {
  carrier,
  floorPastRoofs,
  lowJunctions,
  type RoofLayers,
  withOwnRoofs,
  withWings,
} from "../analyze/carried-roof.js";
import { headroomCap } from "../analyze/headroom-cap.js";
import { lowestPlaned, type StairArrival, stairsUnderRoof } from "../analyze/stair-headroom.js";
import { standingRoof } from "../elements/standing-roof.js";
import { currentSteps, MAX_EVAL_STEPS } from "../expr.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";
import type { RVoid } from "../ir.js";
import type { FloorUnderRoofs, RoofReader, RoofsAbove, StairRoofs } from "./context.js";
import type { StepStop } from "./plan-steps.js";
import { meterStorey } from "./storey-steps.js";

export const roofsAbove: RoofReader = (levels, plan) => {
  // Each fresh reading has its own storey meter, held to what the plan's total has left.
  const metered = <T>(read: () => T): T | StepStop => {
    const run = meterStorey(plan, 0, read);
    return run.stop ?? run.value;
  };
  const irs = levels.map((l) => l.ir);
  const onto = carrier(irs);
  let planed: number | undefined;
  /** Whether storey `i` or one below it has a roof with planes. */
  const hasPlanes = (i: number): boolean => {
    planed ??= lowestPlaned(irs);
    return planed >= 0 && planed <= i;
  };
  // Whether a storey has a roof `carrier` could carry up, and whether one could reach storey `i`. Asked only
  // once the total has stopped a reading: a storey no roof can reach is not left unread.
  const roofed = new Map<number, boolean>();
  const mayCarry = (i: number): boolean => {
    for (let j = i - 1; j >= 0 && levels[j]!.ir._heightWritten; j--) {
      if (!roofed.has(j))
        roofed.set(
          j,
          levels[j]!.ir.elements.some((e) => standingRoof(e) && followsWalls(e) && !!e.surfaces),
        );
      if (roofed.get(j)) return true;
    }
    return false;
  };
  const read = new Map<number, RoofsAbove | StepStop | undefined>();
  // Keep only the last arrivals table and its reading, local to this storey and this lint call.
  const stairsOn = (i: number, layers: RoofLayers | undefined): RoofsAbove["stairs"] => {
    let last: { arrivals: readonly StairArrival[]; result: ReturnType<RoofsAbove["stairs"]> } | undefined;
    const cap = headroomCap(irs[i]!, i + 1 < irs.length);
    const underRoof = (arrivals: readonly StairArrival[], voids?: readonly RVoid[]) =>
      stairsUnderRoof(irs[i]!, layers, arrivals, cap, hasPlanes(i) ? irs.slice(0, i + 1) : undefined, voids);
    return (arrivals, redrawn) => {
      if (redrawn) {
        const run = meterStorey(redrawn.steps, 0, () => underRoof(arrivals, redrawn.voids));
        return run.stop ?? run.value;
      }
      if (last?.arrivals === arrivals) return last.result;
      const result = metered(() => underRoof(arrivals));
      last = { arrivals, result };
      return result;
    };
  };
  const floorOf = (record: FloorUnderRoofs): RoofsAbove["floor"] => {
    let floor: FloorUnderRoofs | undefined;
    const winged = (): FloorUnderRoofs => {
      // Test only inevitable future work. The actual charge stays at liningSeams.
      // A declined join never enters the cache and the meter counts what ran.
      const start = currentSteps();
      let fallback: FloorUnderRoofs | undefined;
      try {
        const layers = withWings(record.layers, (reads) => {
          const need = currentSteps() + Math.ceil(reads / RING_READS_PER_STEP);
          if (need <= MAX_EVAL_STEPS) return;
          fallback = { ...record, stop: need - start > MAX_EVAL_STEPS ? "budget" : "plan-budget" };
          throw fallback;
        });
        return layers === record.layers ? record : { layers, past: floorPastRoofs(layers), low: lowJunctions(layers) };
      } catch (e) {
        if (fallback && e === fallback) return fallback;
        throw e;
      }
    };
    return () => {
      if (!floor) {
        const run = metered(winged);
        floor = typeof run === "string" ? { ...record, stop: run } : run;
      }
      return floor;
    };
  };
  const above = (i: number): RoofsAbove | StepStop | undefined => {
    if (!read.has(i)) {
      const roofs = metered((): RoofsAbove | undefined => {
        const layers = onto(i);
        if (!layers) return undefined;
        const record: FloorUnderRoofs = { layers, past: floorPastRoofs(layers), low: lowJunctions(layers) };
        return {
          layers,
          floor: floorOf(record),
          levelOf: (c) => levels[c.from]!.level,
          stairs: stairsOn(i, layers),
        };
      });
      read.set(i, roofs === "plan-budget" && !mayCarry(i) ? undefined : roofs);
    }
    return read.get(i);
  };
  const overStairs = new Map<number, StairRoofs | StepStop | undefined>();
  return Object.assign(above, {
    stairs: (i: number) => {
      if (!overStairs.has(i)) {
        const roofs = above(i);
        const { ir } = levels[i]!;
        // The storey's own are read only where it has one with planes on a wall ring; the reading below is then left as it is.
        const layers =
          typeof roofs === "string" || !ir.elements.some((e) => standingRoof(e) && followsWalls(e) && e.surfaces)
            ? roofs && (typeof roofs === "string" ? roofs : roofs.layers)
            : metered(() => withOwnRoofs(roofs?.layers, ir, i));
        overStairs.set(
          i,
          typeof layers === "string"
            ? layers
            : roofs && layers === (roofs as RoofsAbove).layers
              ? roofs
              : layers || hasPlanes(i)
                ? { levelOf: (c) => levels[c.from]!.level, stairs: stairsOn(i, layers) }
                : undefined,
        );
      }
      return overStairs.get(i);
    },
  });
};
