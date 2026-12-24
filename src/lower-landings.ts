/**
 * The `outdoor` surfaces another flight's foot reaches, found once per storey by the resolver.
 * Apart from `src/steps-height.ts` (card RM9.500), which reads them back for `describe()` and lint.
 * Charged to the step meter before anything is sorted or read.
 */

import { stepsFoot } from "./elements/outdoor-steps.js";
import { chargeSteps } from "./expr.js";
import { RING_READS_PER_STEP } from "./geometry/polygon.js";
import type { ResolvedElement, ROutdoor } from "./ir.js";
import { sortSteps } from "./room-tiling.js";

/**
 * The surfaces with `steps` that the foot of another surface's steps touches or lies on, on one storey. The foot may
 * miss by half a `grid` (1 mm at least): a surface is snapped to the grid and a `going` is not, so a landing written
 * at the foot can lie that far from it.
 *
 * Each foot reads only the surfaces that start within its reach along x, found by halving in a sorted list; the sort
 * and those reads are charged to the step meter before they are made.
 */
export function lowerLandings(elements: readonly ResolvedElement[], grid: number): Set<ROutdoor> {
  const found = new Set<ROutdoor>();
  const own = elements.filter((e): e is ROutdoor => e.kind === "outdoor" && (e as ROutdoor).steps !== undefined);
  if (own.length < 2) return found;
  chargeSteps(sortSteps(own.length));
  own.sort((a, b) => a.at.x - b.at.x);
  const widest = own.reduce((w, o) => Math.max(w, o.size.w), 0);
  const slack = Math.max(1, grid / 2);
  /** How many surfaces start left of `x`. */
  const before = (x: number): number => {
    let lo = 0;
    let hi = own.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (own[mid]!.at.x < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  for (const a of own) {
    const foot = stepsFoot(a);
    if (!foot) continue;
    const [p, q] = foot;
    const from = before(p.x - slack - widest);
    const to = before(q.x + slack + 1);
    chargeSteps(1 + Math.ceil((to - from) / RING_READS_PER_STEP));
    for (let i = from; i < to; i++) {
      const { at, size } = own[i]!;
      if (
        at.x <= q.x + slack &&
        p.x - slack <= at.x + size.w &&
        at.y <= q.y + slack &&
        p.y - slack <= at.y + size.h &&
        own[i] !== a
      )
        found.add(own[i]!);
    }
  }
  return found;
}
