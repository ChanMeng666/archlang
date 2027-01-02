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
 *    An opening's cut is charged the cells its box fills in the cuts' own index past forty for each
 *    edge of its loop, which is what those edges are charged as groups (card RM9.135).
 *    Weighted so a unit takes about the same time (70 to 100 ns measured) on a long wall wound edge by
 *    edge, on walls piled over one another and on an ordinary building alike. Where a loop is left open,
 *    `settle` (`src/geometry/joinery-settle.ts`) pays for edges, ordering the keys, walking each cluster
 *    and ordering its ends. Each search pays for its initial ends, every waiting vertex on each scan
 *    and each outgoing link read. It reserves the path and one second pass over the edges before
 *    changing them. All repairs in the join share `SETTLE_WORK`.
 *    `CompileWork` keeps the unweighted `joineryClassifyReads` and `joineryWindingReads`.
 *  - {@link MAX_TAG_TESTS}: the opening tags the drawing places (`openingTagFrames`,
 *    `src/opening-schedule.ts`), each obstacle cell filled and each obstacle a tag's place is tested
 *    against (`CompileWork.openingTagTests`). The resolver's own placement, for the sheet fit, is
 *    charged to the step meter instead (`chargeOpeningTagSetup`).
 *  - {@link MAX_JOINERY_SPLIT_WORK}: the wall joinery's split phase (`splitAll`, `src/geometry/joinery.ts`;
 *    card RM9.130), each charged before it is done: one unit for each index cell an edge's box fills (an
 *    edge too large to bucket is one entry on the overflow list); an eighth of one, rounded up, for each
 *    edge's list of candidate pairs the index hands the crossing scan (`CompileWork.joinerySplitTests`),
 *    whose boxes are tested; one for each pair whose boxes meet, which is intersected and cut in; and an
 *    eighth of one, rounded up per query, for each cell, key or entry a query reads past its own cells,
 *    each before its read: on the index's fallback the keys and buckets it reads, an overflow edge's
 *    range, and the overflow list. A direct arc query pays the same eighth for each bucket entry read,
 *    including repeats, stopping at earlier indices. Equal arc boxes share cells and pay one slot
 *    per edge plus the shared cells past the first. An arc that would fill more cells than there
 *    are edges takes one slot in a separate list instead. A check against that list or by a
 *    listed arc costs an eighth per entry read. A new interior split of an arc costs five more
 *    units for the sub-arc and its grouping key (RM9.182). A pair cut in
 *    holds some 130 to 150 bytes and a filled cell about 20 (`src/geometry/packed-cells.ts`). When the
 *    units were set a cell took about 200 ns, eight box tests 0.6 to 1.2 µs, a pair cut in about 1 µs.
 *    A count of its own, not the classification's: the corpus's largest
 *    storey is the same plan for both, at a tenth of the classification's cap already, so any charge
 *    added to that count would take the cap below ten times the corpus.
 *
 * Each cap is at least ten times the largest storey of the corpus, rounded up to thousands (RM-D227):
 * every `.arch` file, the docs' `arch` fences, the test tables' plans, the bench plans, and the plans
 * the test files build, run through the tests themselves with the meter recording each storey. That
 * largest storey counts 2,458,404 units of joinery (300 looped off-wall openings in
 * `test/window-opening-fix-charge.test.ts`; left out, as a hostile plan built to stop another budget,
 * the 2,000 overlapping walls of `test/rectilinear-sides.test.ts` at 10,128,967, under the cap too) and
 * 295,996 tag tests (900 windows on a 6 m wall, `test/sheet-annotations.test.ts`) and 337,396 units of the
 * split (the same 300 off-wall openings; the static plans written in the test files are read too). The
 * room-label relocation's largest storey, a living room 1.2 km long with 200 bedrooms under it (`comb(200)`
 * in `test/drawing-meter.test.ts`), counted 14,700,184 reads when its cap was set and counts 14,561,282 since
 * the grid's columns are charged and a label's own place is read once (card RM9.183); its largest whole plan,
 * the 24-storey tower, 74,211,188 and 73,088,840. Left out, as hostile plans built to stop that cap, the crowds of small
 * rooms with long labels the same file builds (`crowd(40, 50)` and its stores, the card's input, at
 * about 470,000,000; `crowd(30, 40)` and its stores at 172,311,590). What
 * `test/drawing-meter.test.ts` re-reads to pin the margins is narrower: the corpus `.arch` files, the
 * work-count table's plans and its own copies of the heaviest test plans. Raising a cap is the owner's
 * call; lowering one by the rules is the coordinator's (RM-D83).
 *
 * Each count is also summed over every storey a compile draws and held to a whole-compile cap
 * ({@link MAX_JOINERY_WORK_TOTAL}, {@link MAX_TAG_TESTS_TOTAL}; card RM9.129), since a storey's own cap
 * bounds a compile only by storeys × cap. Each is at least ten times the corpus's largest whole plan,
 * rounded up to thousands, and at least its storey's cap. The largest whole plan counts 3,494,160 units
 * of joinery (the 24-storey tower of 200 flats a floor, `test/drawing-budget.test.ts`). For the tags and
 * the split, no plan's storeys sum past the corpus's largest single storey (295,996 and 337,396), so each
 * whole cap is the storey's own. A refusal names the storey being drawn when the plan ran out, whichever
 * cap it met.
 *
 * The meter is live only while `compile()` draws ({@link meterDraw}) and while `lint()` draws a storey
 * for itself (`meteredScene`, `src/scene-memo.ts`; card RM9.130), as the step meter is only while the
 * resolver runs (`src/expr.ts`): `toScene()` and the public `joinWallSet()` are not held by it, just as
 * `toScene()` skips the estimate. A `lint()` storey past a cap is not drawn, and the rules that read the
 * drawing file the `annotation-budget` skip, as past the estimate; nothing is thrown.
 *
 * A fourth count, {@link MAX_LABEL_WORK}, is the room-label relocation (`relocateLabels`,
 * `src/label-placement.ts`; card RM9.152), in reads at the rate the step meter's ring reads are
 * charged (`RING_READS_PER_STEP`, `src/geometry/polygon.ts`): each place scored, each floor test, each
 * grid cell and box its sums read, each charged before it is done. Its setup (each label's point on a polygon, `src/label-anchor.ts`, the walls' bands, the
 * boxes' mean extent and the index of the lines a label keeps off; card RM9.184) is charged to it too,
 * past a fixed number of free reads a storey ({@link FREE_LABEL_SETUP}). `lint()`'s own drawing is held
 * to it ({@link meterDraw}'s `hold`) as to the other counts. `compile()` is never refused by it: past
 * it, the relocation stops and the labels it had not moved stay where they are drawn (card RM9.178;
 * {@link LabelStopSignal}), the storey is named in {@link meterDraw}'s `stops`, and its Scene is not
 * offered to the memo ({@link labelsStopped}), so `lint()` never reads a drawing whose relocation
 * stopped in place of its own; a Scene `compile()` offers carries what it cost, so `lint()` reaches
 * the same verdict whether it draws the storey or is handed it. `lint()` notes what it counted, in
 * steps ({@link labelSteps}), to the analysis tally (`src/analysis-steps.ts`), and `compile()` notes
 * its own, so `reroll()` charges each proof both.
 */

import type { Point } from "./ast.js";
import { RING_READS_PER_STEP } from "./geometry/polygon.js";

/** The joinery classification work one storey may take, in the units `classify()` charges. */
export const MAX_JOINERY_WORK = 24_585_000;

/** The obstacle cells and tests one storey's opening tags may make. */
export const MAX_TAG_TESTS = 2_960_000;

/**
 * The joinery classification work one compile may take over every storey it draws (card RM9.129): the
 * storeys' counts summed. A storey's own cap alone bounds a compile only by storeys × cap.
 */
export const MAX_JOINERY_WORK_TOTAL = 34_942_000;

/** The obstacle cells and tests one compile's opening tags may make over every storey it draws. */
export const MAX_TAG_TESTS_TOTAL = 2_960_000;

/**
 * The work the wall joinery's split phase may take in one storey (card RM9.130): each index cell an
 * edge's box fills, an eighth (rounded up) for each edge's candidate pairs' box tests, each pair
 * intersected, and an eighth (rounded up per query) for each cell, key or entry a query reads past its
 * own cells. Arc queries include repeated bucket reads. Wide arcs pay for list reads instead of grid
 * cells. Each new arc split costs five units.
 */
export const MAX_JOINERY_SPLIT_WORK = 3_374_000;

/** The split phase's work over every storey one compile draws. */
export const MAX_JOINERY_SPLIT_WORK_TOTAL = 3_374_000;

/**
 * The room-label relocation work one storey may take (card RM9.152), in reads at
 * `RING_READS_PER_STEP` a step, the rate its charges are calibrated to (about 1.5 s on one machine).
 * By the rule the other caps keep, ten times the corpus's largest storey, rounded up to thousands: a
 * living room 1.2 km long with 200 bedrooms under it (`comb(200)`, `test/drawing-meter.test.ts`),
 * 14,700,184 reads when the cap was set. Past it `lint()`'s own drawing stops, and `compile()`'s relocation
 * stops and draws on ({@link meterDraw}).
 */
export const MAX_LABEL_WORK = 147_002_000;

/**
 * The room-label relocation work one compile, or one `lint()` run's drawing, may take over every storey it draws. By
 * the rule the other whole caps keep, ten times the largest whole plan of the corpus, rounded up to
 * thousands: the 24-storey tower of 200 flats a floor (`test/drawing-meter.test.ts`), 74,211,188
 * reads when the cap was set. At least a storey's cap.
 */
export const MAX_LABEL_WORK_TOTAL = 742_112_000;

export const CAPS = [MAX_JOINERY_WORK, MAX_TAG_TESTS, MAX_JOINERY_SPLIT_WORK, MAX_LABEL_WORK] as const;
export const TOTALS = [
  MAX_JOINERY_WORK_TOTAL,
  MAX_TAG_TESTS_TOTAL,
  MAX_JOINERY_SPLIT_WORK_TOTAL,
  MAX_LABEL_WORK_TOTAL,
] as const;

/**
 * The reads one storey's label setup may take before any is counted ({@link chargeLabelSetup}; card
 * RM9.184): a fixed amount a storey, as the cells past forty are for the joinery's cut index. Not a cap:
 * past it, every read counts to {@link MAX_LABEL_WORK}. Ten times the corpus's largest setup, rounded up to
 * thousands: 105,806 reads (`comb(200)`, `test/drawing-meter.test.ts`).
 */
export const FREE_LABEL_SETUP = 1_059_000;

/** The count past whose cap `compile()` stops relocating instead of refusing ({@link MAX_LABEL_WORK}). */
const LABELS = 3;

/** No count yet: where a storey or a compile starts. */
const ZERO: readonly number[] = [0, 0, 0, 0];

/**
 * Which count: the joinery classification's (0), the opening tags' (1), the joinery split's (2) or the
 * room-label relocation's (3).
 */
export type DrawCount = 0 | 1 | 2 | 3;

/** The steps `reads` of room-label relocation are noted as: `RING_READS_PER_STEP` reads a step. */
export const labelSteps = (reads: number): number => Math.ceil(reads / RING_READS_PER_STEP);

/**
 * Thrown when `compile()`'s room-label relocation would cross {@link MAX_LABEL_WORK} or what
 * {@link MAX_LABEL_WORK_TOTAL} leaves; caught by `relocateLabels` (`src/label-placement.ts`), which
 * leaves every label it had not moved where it is drawn. The charge that crossed is not counted, since
 * the work it would pay for is not done, and every later charge to that count in the storey throws it
 * again.
 */
export class LabelStopSignal {}

const LABEL_STOP = new LabelStopSignal();

/**
 * A storey whose room-label relocation stopped: its level, whether the whole compile's cap stopped it,
 * and then what the storeys drawn before it had counted (`prior`, 0 otherwise).
 */
export interface LabelStop {
  level?: number;
  whole: boolean;
  prior: number;
}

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
let from: readonly number[] = ZERO;
let spent = [...ZERO];
let storey: number | undefined;
/**
 * The most each count of this storey (`used`) may reach: its own cap, or what the whole compile has
 * left, whichever is lower. Set as each storey starts, so a charge makes one comparison.
 */
let limit: number[] = [...CAPS];
/** Whether past {@link MAX_LABEL_WORK} the drawing is refused (`lint()`'s own) or stops relocating (`compile()`). */
let holdLabels = false;
/** The reads of label setup this storey has asked for, its free ones among them. */
let setup = 0;
/** The label point found for each ring this storey draws a label on ({@link storeyAnchor}). */
let anchors = new Map<readonly Point[], Point>();
/** The storeys of this drawing whose room-label relocation stopped, in the order drawn. */
let stops: LabelStop[] = [];

const limits = (): number[] => CAPS.map((c, k) => Math.min(c, TOTALS[k]! - spent[k]! + from[k]!));

/**
 * Charge `n` to count `k` before the work it counts; past a cap, unwind with a {@link DrawLimitSignal},
 * or, for `compile()`'s room-label relocation, with a {@link LabelStopSignal}: that charge is taken
 * back and the storey's limit for the count set below any count, so every later charge throws it too.
 */
export function chargeDraw(k: DrawCount, n: number): void {
  if (!used) return;
  used[k] = used[k]! + n;
  if (used[k]! > limit[k]!) {
    const whole = !(used[k]! > CAPS[k]);
    if (k === LABELS && !holdLabels) {
      used[k] = used[k]! - n;
      if (limit[k]! >= 0)
        stops.push({ ...(storey === undefined ? {} : { level: storey }), whole, prior: whole ? spent[k]! : 0 });
      limit[k] = -1;
      throw LABEL_STOP;
    }
    throw new DrawLimitSignal(k, storey, whole, whole ? spent[k]! : 0);
  }
}

/**
 * Charge `n` reads of the room labels' setup (the search for a label's point on a polygon, the walls' bands, the mean of the boxes' extents,
 * the index of the lines a label keeps off) before they are made: nothing for the storey's first
 * {@link FREE_LABEL_SETUP}, then each to the relocation's count as {@link chargeDraw} does.
 */
export function chargeLabelSetup(n: number): void {
  if (!used) return;
  const past = Math.max(0, setup - FREE_LABEL_SETUP);
  setup += n;
  const due = Math.max(0, setup - FREE_LABEL_SETUP) - past;
  if (due > 0) chargeDraw(LABELS, due);
}

/** The reads of label setup the storey being drawn has asked for, its free ones among them. */
export const labelSetupAsked = (): number => setup;

/** `find`'s point for `ring`, found once a storey; outside a drawing, found each time. */
export function storeyAnchor(ring: readonly Point[], find: () => Point): Point {
  if (!used) return find();
  const known = anchors.get(ring);
  if (known) return known;
  const p = find();
  anchors.set(ring, p);
  return p;
}

/** Whether the storey being drawn stopped its room-label relocation ({@link LabelStopSignal}). */
export function labelsStopped(): boolean {
  return used !== null && limit[LABELS]! < 0;
}

/**
 * Start storey `level`: each storey counts afresh against its own caps, as each has its own element cap,
 * and the storeys already drawn count against the whole compile's.
 */
export function drawStorey(level?: number): void {
  if (!used) return;
  spent = spent.map((v, k) => v + used![k]! - from[k]!);
  used = [...from];
  setup = 0;
  anchors = new Map();
  storey = level;
  limit = limits();
}

/**
 * Run a drawing under a fresh meter whose storeys' counts start at `start` (0 when absent) and whose
 * whole-compile counts start at `total` (0 when absent; a test's offset), restoring whatever meter was
 * running before: a `compile()` nested in a drawing (a plugin's) counts under its own caps, as it does
 * under the step meter, so its result never depends on who called it. Returns what `fn` counted over
 * every storey, and the signal when a count crossed a cap. `hold` refuses the drawing past
 * {@link MAX_LABEL_WORK} too (`lint()`'s own drawing); without it the relocation stops there and the
 * drawing goes on, and `stops` names each storey where it stopped.
 */
export function meterDraw(
  fn: () => void,
  start: readonly number[] = ZERO,
  total: readonly number[] = ZERO,
  hold = false,
): { used: number[]; signal?: DrawLimitSignal; stops: LabelStop[] } {
  const outer = [used, from, spent, storey, limit, holdLabels, stops, setup, anchors] as const;
  // A caller's offsets name the counts it knows; the rest start at 0.
  start = ZERO.map((z, k) => start[k] ?? z);
  total = ZERO.map((z, k) => total[k] ?? z);
  used = [...start];
  from = start;
  spent = [...total];
  storey = undefined;
  holdLabels = hold;
  stops = [];
  setup = 0;
  anchors = new Map();
  limit = limits();
  const out = (signal?: DrawLimitSignal) => ({
    used: spent.map((v, k) => v + used![k]! - start[k]! - total[k]!),
    signal,
    stops,
  });
  try {
    fn();
    return out();
  } catch (e) {
    if (e instanceof DrawLimitSignal) return out(e);
    throw e;
  } finally {
    [used, from, spent, storey, limit, holdLabels, stops, setup, anchors] = outer;
  }
}

/**
 * What the storey being drawn has counted so far, or `undefined` outside a drawing: the counts the Scene
 * memo keeps beside a Scene `compile()` offers it (`src/scene-memo.ts`), so a `lint()` that reads that
 * Scene holds it to the caps as if it had drawn it (card RM9.130).
 */
export function storeyDrawn(): number[] | undefined {
  return used ? used.map((v, k) => v - from[k]!) : undefined;
}
