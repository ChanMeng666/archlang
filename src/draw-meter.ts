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
 * Each count is also summed over every storey a compile draws and held to a whole-compile cap
 * ({@link MAX_JOINERY_WORK_TOTAL}, {@link MAX_TAG_TESTS_TOTAL}; card RM9.129), since a storey's own cap
 * bounds a compile only by storeys × cap. Each is at least ten times the corpus's largest whole plan,
 * rounded up to thousands, and at least its storey's cap. The largest whole plan counts 3,491,280 units
 * of joinery (the 24-storey tower of 200 flats a floor, `test/drawing-budget.test.ts`). For the tags,
 * no plan's storeys sum past the corpus's largest single storey (295,996), so the whole cap is the
 * storey's own. A refusal names the storey being drawn when the plan ran out, whichever cap it met.
 *
 * The meter is live only while `compile()` draws ({@link meterDraw}), as the step meter is only while
 * the resolver runs (`src/expr.ts`): `toScene()`, the public `joinWallSet()` and `lint()`'s own drawing
 * are not held by it, just as `toScene()` skips the estimate.
 */

/** The joinery classification work one storey may take, in the units `classify()` charges. */
export const MAX_JOINERY_WORK = 24_585_000;

/** The obstacle cells and tests one storey's opening tags may make. */
export const MAX_TAG_TESTS = 2_960_000;

/**
 * The joinery classification work one compile may take over every storey it draws (card RM9.129): the
 * storeys' counts summed. A storey's own cap alone bounds a compile only by storeys × cap.
 */
export const MAX_JOINERY_WORK_TOTAL = 34_913_000;

/** The obstacle cells and tests one compile's opening tags may make over every storey it draws. */
export const MAX_TAG_TESTS_TOTAL = 2_960_000;

const CAPS = [MAX_JOINERY_WORK, MAX_TAG_TESTS] as const;
const TOTALS = [MAX_JOINERY_WORK_TOTAL, MAX_TAG_TESTS_TOTAL] as const;

/** Which count: the joinery's (0) or the opening tags' (1). */
export type DrawCount = 0 | 1;

/**
 * Thrown when a count crosses a cap, naming the count and the storey being drawn when it did; caught by
 * {@link meterDraw}. `whole` is set when the cap crossed is the whole compile's and not the storey's own
 * (a charge that crosses both is the storey's), and `prior` then holds what the storeys drawn before
 * this one had counted. Which cap a storey meets first can depend on the storeys before it; the storey
 * named never does.
 */
export class DrawLimitSignal {
  constructor(
    readonly count: DrawCount,
    readonly level?: number,
    readonly whole = false,
    readonly prior = 0,
  ) {}
}

/** The counts of the storey being drawn, or null outside a drawing (then nothing is counted). */
let used: number[] | null = null;
/** Where each storey's counts start (0, or a test's offset), the storeys already drawn, and this storey. */
let from: readonly number[] = [0, 0];
let spent = [0, 0];
let storey: number | undefined;
/**
 * The most each count of this storey (`used`) may reach: its own cap, or what the whole compile has
 * left, whichever is lower. Set as each storey starts, so a charge makes one comparison.
 */
let limit: number[] = [...CAPS];

const limits = (): number[] => CAPS.map((c, k) => Math.min(c, TOTALS[k]! - spent[k]! + from[k]!));

/** Charge `n` to count `k` before the work it counts; past a cap, unwind with a {@link DrawLimitSignal}. */
export function chargeDraw(k: DrawCount, n: number): void {
  if (!used) return;
  used[k] = used[k]! + n;
  if (used[k]! > limit[k]!) {
    const whole = !(used[k]! > CAPS[k]);
    throw new DrawLimitSignal(k, storey, whole, whole ? spent[k]! : 0);
  }
}

/**
 * Start storey `level`: each storey counts afresh against its own caps, as each has its own element cap,
 * and the storeys already drawn count against the whole compile's.
 */
export function drawStorey(level?: number): void {
  if (!used) return;
  spent = spent.map((v, k) => v + used![k]! - from[k]!);
  used = [...from];
  storey = level;
  limit = limits();
}

/**
 * Run a drawing under a fresh meter whose storeys' counts start at `start` (0 when absent) and whose
 * whole-compile counts start at `total` (0 when absent; a test's offset), restoring whatever meter was
 * running before: a `compile()` nested in a drawing (a plugin's) counts under its own caps, as it does
 * under the step meter, so its result never depends on who called it. Returns what `fn` counted over
 * every storey, and the signal when a count crossed a cap.
 */
export function meterDraw(
  fn: () => void,
  start: readonly number[] = [0, 0],
  total: readonly number[] = [0, 0],
): { used: number[]; signal?: DrawLimitSignal } {
  const outer = [used, from, spent, storey, limit] as const;
  used = [...start];
  from = start;
  spent = [...total];
  storey = undefined;
  limit = limits();
  const out = (signal?: DrawLimitSignal) => ({
    used: spent.map((v, k) => v + used![k]! - start[k]! - total[k]!),
    signal,
  });
  try {
    fn();
    return out();
  } catch (e) {
    if (e instanceof DrawLimitSignal) return out(e);
    throw e;
  } finally {
    [used, from, spent, storey, limit] = outer;
  }
}
