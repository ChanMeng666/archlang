/**
 * The drawing's meter (card RM9.123 (c), RM-D227; ADR 0022, third addendum): work `compile()` does WHILE
 * it draws, which the drawing budget's estimate (`MAX_DRAW_UNITS`, `src/draw-budget.ts`, made from the
 * IR before anything is drawn) cannot see, charged before it is done, each storey against caps of its
 * own ({@link drawStorey}), and reported as the same `E_DRAWING_LIMIT`. Counts, never time, so the
 * verdict is the same on every machine.
 *
 *  - {@link MAX_JOINERY_WORK}: the wall joinery's classification (`src/geometry/joinery-classify.ts`),
 *    in units of one read: each edge a winding test walks an eighth of one, each edge group read forty,
 *    and each edge indexed forty, or one per index cell its box fills where that is more (card RM9.128).
 *    Weighted so a unit takes about the same time (70 to 100 ns measured) on a long wall wound edge by
 *    edge, on walls piled over one another and on an ordinary building alike.
 *    `CompileWork` keeps the unweighted `joineryClassifyReads` and `joineryWindingReads`.
 *  - {@link MAX_TAG_TESTS}: the opening tags the drawing places (`openingTagFrames`,
 *    `src/opening-schedule.ts`), each obstacle cell filled and each obstacle a tag's place is tested
 *    against (`CompileWork.openingTagTests`). The resolver's own placement, for the sheet fit, is
 *    charged to the step meter instead (`chargeOpeningTagSetup`).
 *
 * Each cap is at least ten times the largest storey of the corpus, rounded up to thousands (RM-D227):
 * every `.arch` file, the docs' `arch` fences, the test tables' plans, the bench plans, and the plans
 * the test files build, run through the tests themselves with the meter recording each storey. That
 * largest storey counts 2,458,404 units of joinery (300 looped off-wall openings in
 * `test/window-opening-fix-charge.test.ts`; left out, as a hostile plan built to stop another budget,
 * the 2,000 overlapping walls of `test/rectilinear-sides.test.ts` at 10,128,967, under the cap too) and
 * 295,996 tag tests (900 windows on a 6 m wall, `test/sheet-annotations.test.ts`). What
 * `test/drawing-meter.test.ts` re-reads to pin the margins is narrower: the corpus `.arch` files, the
 * work-count table's plans and its own copies of the heaviest test plans. Raising a cap is the owner's
 * call; lowering one by the rules is the coordinator's (RM-D83).
 *
 * The meter is live only while `compile()` draws ({@link meterDraw}), as the step meter is only while
 * the resolver runs (`src/expr.ts`): `toScene()`, the public `joinWallSet()` and `lint()`'s own drawing
 * are not held by it, just as `toScene()` skips the estimate.
 */

/** The joinery classification work one storey may take, in the units `classify()` charges. */
export const MAX_JOINERY_WORK = 24_585_000;

/** The obstacle cells and tests one storey's opening tags may make. */
export const MAX_TAG_TESTS = 2_960_000;

const CAPS = [MAX_JOINERY_WORK, MAX_TAG_TESTS] as const;

/** Which count: the joinery's (0) or the opening tags' (1). */
export type DrawCount = 0 | 1;

/** Thrown when a storey counts past a cap, naming the count and the storey; caught by {@link meterDraw}. */
export class DrawLimitSignal {
  constructor(
    readonly count: DrawCount,
    readonly level?: number,
  ) {}
}

/** The counts of the storey being drawn, or null outside a drawing (then nothing is counted). */
let used: number[] | null = null;
/** Where each storey's counts start (0, or a test's offset), the storeys already drawn, and this storey. */
let from: readonly number[] = [0, 0];
let spent = [0, 0];
let storey: number | undefined;

/** Charge `n` to count `k` before the work it counts; past the cap, unwind with a {@link DrawLimitSignal}. */
export function chargeDraw(k: DrawCount, n: number): void {
  if (!used) return;
  used[k] = used[k]! + n;
  if (used[k]! > CAPS[k]) throw new DrawLimitSignal(k, storey);
}

/** Start storey `level`: each storey counts afresh against its own caps, as each has its own element cap. */
export function drawStorey(level?: number): void {
  if (!used) return;
  spent = spent.map((v, k) => v + used![k]! - from[k]!);
  used = [...from];
  storey = level;
}

/**
 * Run a drawing under a fresh meter whose storeys' counts start at `start` (0 when absent), restoring
 * whatever meter was running before: a `compile()` nested in a drawing (a plugin's) counts under its own
 * caps, as it does under the step meter, so its result never depends on who called it. Returns what
 * `fn` counted over every storey, and the signal when a storey crossed a cap.
 */
export function meterDraw(
  fn: () => void,
  start: readonly number[] = [0, 0],
): { used: number[]; signal?: DrawLimitSignal } {
  const outer = [used, from, spent, storey] as const;
  used = [...start];
  from = start;
  spent = [0, 0];
  storey = undefined;
  const out = (signal?: DrawLimitSignal) => ({ used: spent.map((v, k) => v + used![k]! - start[k]!), signal });
  try {
    fn();
    return out();
  } catch (e) {
    if (e instanceof DrawLimitSignal) return out(e);
    throw e;
  } finally {
    [used, from, spent, storey] = outer;
  }
}
