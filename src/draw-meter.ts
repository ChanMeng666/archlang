/**
 * The drawing's meter (card RM9.123 (c), RM-D227): work `compile()` does WHILE it draws, which the
 * drawing budget's estimate (`MAX_DRAW_UNITS`, `src/draw-budget.ts`, made from the IR before anything
 * is drawn) cannot see, counted before it is done, each count against a cap of its own, and reported
 * as the same `E_DRAWING_LIMIT`. Counts, never time, so the verdict is the same on every machine.
 *
 *  - {@link MAX_JOINERY_READS}: the wall joinery's classification (`src/geometry/joinery-classify.ts`),
 *    its reads plus its winding tests, the two `CompileWork` counts `joineryClassifyReads` and
 *    `joineryWindingReads` (`src/compile-work.ts`). Pruned, it stays near linear in the walls; where
 *    bands overlap by the hundred a probe still winds every band that may hold it.
 *  - {@link MAX_TAG_TESTS}: the opening tags the drawing places (`openingTagFrames`,
 *    `src/opening-schedule.ts`), each obstacle cell filled and each obstacle a tag's place is tested
 *    against (`CompileWork.openingTagTests`). The resolver's own placement, for the sheet fit, is
 *    charged to the step meter instead (`chargeOpeningTagSetup`).
 *
 * Each cap is at least ten times the largest count over the corpus (every `.arch` file, the docs' `arch`
 * fences, the plans the test tables hold, the work-count table's bench plans and the literal plans in the
 * tests), rounded to thousands (RM-D227). That largest count is 84,500 for the joinery
 * (`bench:OPENING_HEAVY`) and 3,145 for the tags (`examples/showcase/drafting-sheets.materials.arch`).
 * The joinery's cap is exactly ten times its; an ordinary plan near the element cap counts at most
 * about 340,000 (four `OPENING_HEAVY` plans' worth, 4,000 elements). Ten times the tags' would refuse
 * ordinary sheets (an 18 x 18 grid of rooms with its doors and windows counts 44,429; 2,400 tagged
 * openings 265,625, about 111 each), so its cap holds every opening the element cap allows at that
 * rate, with room to spare. `test/drawing-meter.test.ts` pins both. Raising one is the owner's call;
 * lowering one by the rules is the coordinator's (RM-D83).
 *
 * The meter is live only while `compile()` draws ({@link meterDraw}), as the step meter is only while
 * the resolver runs (`src/expr.ts`): `toScene()`, the public `joinWallSet()` and `lint()`'s own drawing
 * are not held by it, just as `toScene()` skips the estimate.
 */

/** The joinery classification's reads and winding tests one `compile()` may make. */
export const MAX_JOINERY_READS = 845_000;

/** The obstacle cells and tests one `compile()`'s opening tags may make. */
export const MAX_TAG_TESTS = 1_000_000;

const CAPS = [MAX_JOINERY_READS, MAX_TAG_TESTS] as const;

/** Which count: the joinery's (0) or the opening tags' (1). */
export type DrawCount = 0 | 1;

/** Thrown when a drawing counts past a cap; caught by {@link meterDraw}. */
export class DrawLimitSignal {
  constructor(readonly count: DrawCount) {}
}

/** The counts of the drawing in progress, or null outside one (then nothing is counted). */
let used: number[] | null = null;

/** Charge `n` to count `k` before the work it counts; past the cap, unwind with a {@link DrawLimitSignal}. */
export function chargeDraw(k: DrawCount, n: number): void {
  if (!used) return;
  used[k] = used[k]! + n;
  if (used[k]! > CAPS[k]) throw new DrawLimitSignal(k);
}

/**
 * Run a drawing under a fresh meter whose counts start at `start` (0 when absent), restoring whatever
 * meter was running before: a `compile()` nested in a drawing (a plugin's) counts under its own caps,
 * as it does under the step meter, so its result never depends on who called it. Returns what `fn`
 * counted, and the signal when a cap was crossed.
 */
export function meterDraw(
  fn: () => void,
  start: readonly number[] = [0, 0],
): { used: number[]; signal?: DrawLimitSignal } {
  const outer = used;
  const m = [...start];
  const out = (signal?: DrawLimitSignal) => ({ used: m.map((v, k) => v - start[k]!), signal });
  used = m;
  try {
    fn();
    return out();
  } catch (e) {
    if (e instanceof DrawLimitSignal) return out(e);
    throw e;
  } finally {
    used = outer;
  }
}
