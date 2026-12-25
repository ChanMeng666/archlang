/**
 * The charge for ring reads, apart from the slab reads it is made for (`src/analyze/charged-slabs.ts`): the
 * open runs of a demolished wall charge by it on every compile, which reads no slab. Pure; charges the step meter.
 */
import { chargeSteps } from "../expr.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";

/** Charge `reads` ring reads. */
export const charge = (reads: number): void => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP));
