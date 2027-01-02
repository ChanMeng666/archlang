/**
 * Charged BEFORE the work, not only charged (card RM9.150). A prefix or truncation test proves a meter
 * charged for the work it let through; a meter that charges AFTER the work passes it too, since the
 * crossing then throws one piece of work too late and the work it already did is still counted. This
 * helper sees the order.
 *
 * A {@link Ledger} records two kinds of entry, in the order they happen: a charge (the reads or steps a
 * meter was paid) and a piece of work (observed as it starts, with the reads or steps its own charge pays
 * for). {@link firstUnpaid} walks the entries keeping the credit (charged so far less the work so far)
 * and names the first piece of work that starts without the credit to cover it. Charging after the work
 * leaves the credit short at that work.
 *
 * The plant is {@link chargedAfter}: the same entries with the charge right before a piece of work moved
 * to right after it, which is what the code would record with that one charge placed after its work. A
 * test shows its observers can fail by planting such a site ({@link plantSites}, {@link firstSitesRed}) and
 * requiring the ledger to go red. The credit is the limit: work the credit already carried covers (a
 * charge taken early for later work, a charge rounded up to whole steps, a charge for work no observer
 * sees) shows no late charge, and charges read off the step meter between two pieces of work are one
 * entry, moved together.
 *
 * Work is observed through the modules' own seams, never through a production hook: the
 * {@link GridIndex} prototype (an insert, a walk of a query's cells, and on the fallback each key list
 * and sort it reads, through the Map and Array prototypes while it runs), and own properties set on a
 * test's objects (an array's `filter` or `push`, a lint
 * context's `nameOf`). A charge is observed through a `pay` callback where the code takes one, and
 * otherwise as the step meter's count (`currentSteps`) when the next piece of work starts. Vitest-free,
 * so a `tsx` probe can run the same scenarios against a planted `src/`.
 *
 * A piece of work's cost restates the rate its charge in `src/` uses: the cell rates (imported), the
 * priced fallback's 3 a key or comparison, 120 a column and 40 a row (`GridIndex.populated`), the
 * enclosure rule's 140 a pair and 200 a warning, `BoxSums`' `entryReads` and `hitReads`, and the label
 * setup's rates a wall point, a band piece and a stroke (local constants, not exported). A retuned rate turns a test red for a reason that is not the order: read the
 * new rate in `src/` and carry it here; never move a number to make a test green.
 */

import { resolvePlan } from "../../src/resolve-full.js";
import { currentSteps } from "../../src/expr.js";
import {
  CELL_WALK_READS,
  costedOverlapIndex,
  fillReads,
  type GridBox,
  GridIndex,
} from "../../src/geometry/grid-index.js";
import { polygonLabelPoint, RING_READS_PER_STEP } from "../../src/geometry/polygon.js";
import type { BBox } from "../../src/geometry/rect.js";
import type { ResolvedPlan, RRoom } from "../../src/ir.js";
import { chargeLabelSetup, drawStorey, FREE_LABEL_SETUP, meterDraw, storeyDrawn } from "../../src/draw-meter.js";
import { arcSteps } from "../../src/geometry/arc.js";
import { edgeLines } from "../../src/label-fit.js";
import { BoxSums, type LabelGroup, meanExtent, relocateLabels, wallBands } from "../../src/label-placement.js";
import type { RenderSizes, SceneNode } from "../../src/scene.js";
import { buildLintContext } from "../../src/lint/context.js";
import { BOUNDARY_EDGE_PAIR_READS, boundaryNoWall } from "../../src/lint/rules/enclosure.js";
import { LINT_RULES } from "../../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../../src/lint/ruleset.js";
import { lintStoreys } from "../../src/lint/storeys.js";

/**
 * A charge paid; a piece of work begun, with the cost its own charge pays for; a fence between two calls
 * that each pay for their own work (the credit left over does not carry past it); or a hold and its
 * release around work nested inside other work (the credit at the hold is set aside, the nested work pays
 * for itself, and the release adds the credit set aside back, for the outer work it was charged for).
 */
export type Entry =
  { pay: number } | { work: string; cost: number } | { fence: true } | { hold: true } | { release: true };

/** The entries of one run, in order. Zero charges are left out: placing one anywhere changes nothing. */
export class Ledger {
  readonly entries: Entry[] = [];
  private counted = 0;

  /**
   * `steps`, when given, reads the step meter: the steps it counted since the last piece of work are
   * recorded as one charge before the next. Without it, charges are recorded only through {@link pay}.
   */
  constructor(private readonly steps?: () => number) {}

  /** Record a charge of `n` (a meter's `pay` callback). */
  readonly pay = (n: number): void => {
    if (n > 0) this.entries.push({ pay: n });
  };

  /** Record a piece of work as it starts, costing `cost` in the charges' unit. */
  readonly work = (what: string, cost: number): void => {
    this.sync();
    this.entries.push({ work: what, cost });
  };

  /** Record a fence: what follows pays for itself, whatever was paid before. */
  fence(): void {
    this.sync();
    this.entries.push({ fence: true });
  }

  /** Set the credit charged so far aside: the work up to the {@link release} pays for itself. */
  hold(): void {
    this.sync();
    this.entries.push({ hold: true });
  }

  /** Add the credit set aside at the {@link hold} back. */
  release(): void {
    this.sync();
    this.entries.push({ release: true });
  }

  /** Record the steps the meter counted since the last entry as one charge (with a meter to read). */
  private sync(): void {
    if (!this.steps) return;
    const now = this.steps();
    this.pay(now - this.counted);
    this.counted = now;
  }
}

/** The first piece of work that starts without the charges before it covering it (charged so far less
 *  the work so far), as a sentence; undefined when every piece is paid ahead. */
export function firstUnpaid(entries: readonly Entry[]): string | undefined {
  let credit = 0;
  let held = 0;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]!;
    if ("pay" in e) {
      credit += e.pay;
      continue;
    }
    if ("fence" in e) {
      credit = 0;
      continue;
    }
    if ("hold" in e) {
      held += credit;
      credit = 0;
      continue;
    }
    if ("release" in e) {
      credit += held;
      held = 0;
      continue;
    }
    // A cost in steps from reads is fractional; the meters round each charge up.
    if (e.cost > credit + 1e-9) return `entry ${i}: ${e.work} costs ${e.cost} with ${credit} paid ahead`;
    credit -= e.cost;
  }
  return undefined;
}

/** The positions of the pieces of work (of a cost above 0) a charge comes right before: where
 *  {@link chargedAfter} plants. */
export function plantSites(entries: readonly Entry[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < entries.length; i++) {
    const e = entries[i]!;
    if ("work" in e && e.cost > 0 && "pay" in entries[i - 1]!) out.push(i);
  }
  return out;
}

/** The plant: `entries` with the charge right before the work at `site` moved to right after it. */
export function chargedAfter(entries: readonly Entry[], site: number): Entry[] {
  const out = [...entries];
  const [charge] = out.splice(site - 1, 1);
  out.splice(site, 0, charge!);
  return out;
}

/** Each planted site (its position and work), and whether the ledger went red with its charge moved
 *  after it. */
export function plantVerdicts(entries: readonly Entry[]): { site: number; work: string; red: boolean }[] {
  return plantSites(entries).map((site) => ({
    site,
    work: (entries[site] as { work: string }).work,
    red: firstUnpaid(chargedAfter(entries, site)) !== undefined,
  }));
}

/**
 * For each kind of work in `kinds`, whether the ledger goes red with the charge before its first site
 * (from position `from` on) moved after it: the site with the least credit carried to it, so the one where
 * a charge placed after its work is surest to show. A kind with no site reads `no site`.
 */
export function firstSitesRed(entries: readonly Entry[], kinds: readonly string[], from = 0): Record<string, string> {
  const verdicts = plantVerdicts(entries);
  const out: Record<string, string> = {};
  for (const k of kinds) {
    const v = verdicts.find((x) => x.work === k && x.site >= from);
    out[k] = v === undefined ? "no site" : v.red ? "red" : "green";
  }
  return out;
}

/** The private fields the observers read. */
interface GridInternals {
  buckets: Map<number, Map<number, unknown[]>>;
  priced: boolean | undefined;
}

/**
 * Observe every {@link GridIndex}'s work until the returned function restores it, each piece recorded
 * through `work` at the cost its charge pays for, in reads times `unit` (1 for a meter paid in reads,
 * `1 / RING_READS_PER_STEP` for one paid in steps):
 *  - an insert: {@link fillReads}, the cells and the columns it fills;
 *  - a query off the fallback (`forEach`, `forEachBucket`): {@link CELL_WALK_READS} a cell of its range;
 *  - on the fallback, as `populated` reads it: the column keys (3 a key priced, 1 unpriced); their sort
 *    (priced, 3 a comparison of `c·⌈log2 c⌉`); each column in range (priced, 120 and 3 a row key;
 *    unpriced, 1 a row key); and each column's sort of its rows in range, with those rows (priced, 40 a
 *    row and 3 a comparison);
 *  - each entry `forEach` hands its visitor: 1, the read the costed index pays a batch of ahead
 *    (`costedOverlapIndex`), recorded AFTER the visitor returns, since the visitor pays for its batch
 *    itself; recorded only to spend that credit, so it shows no late charge of its own.
 * Map and array prototypes are watched only while a fallback runs; any other array sort is told to
 * `onSort`, when given, with its length.
 */
export function observeGridIndex(
  work: (what: string, cost: number) => void,
  unit = 1,
  onSort?: (length: number) => void,
): () => void {
  const proto = GridIndex.prototype;
  const { insert, forEach, forEachBucket } = proto;
  const keys = Map.prototype.keys;
  const sort = Array.prototype.sort;
  let fallback: { buckets: Map<number, unknown>; priced: boolean; sorts: number } | undefined;
  const lg = (c: number): number => Math.ceil(Math.log2(c || 1));

  proto.insert = function (this: GridIndex<unknown>, box: GridBox, item: unknown) {
    work("insert", fillReads(box, this.cellSize) * unit);
    insert.call(this, box, item);
  };
  const query = <F extends (...a: never[]) => void>(real: F, entries: boolean): F =>
    function (this: GridIndex<unknown>, box: GridBox, inner: (item: unknown) => void, pay?: unknown) {
      const visit = entries
        ? (item: unknown) => {
            inner(item);
            work("entry, visited", unit);
          }
        : inner;
      if (!this.takesFallback(box)) {
        work("walk", this.rangeCells(box) * CELL_WALK_READS * unit);
        return (real as unknown as (...a: unknown[]) => void).call(this, box, visit, pay);
      }
      const own = this as unknown as GridInternals;
      const outer = fallback;
      fallback = { buckets: own.buckets, priced: own.priced === true, sorts: 0 };
      try {
        return (real as unknown as (...a: unknown[]) => void).call(this, box, visit, pay);
      } finally {
        fallback = outer;
      }
    } as unknown as F;
  proto.forEach = query(forEach, true);
  proto.forEachBucket = query(forEachBucket, false);
  Map.prototype.keys = function (this: Map<unknown, unknown>) {
    if (fallback) {
      if (this === fallback.buckets) work("column keys", this.size * (fallback.priced ? 3 : 1) * unit);
      else work("column", (fallback.priced ? 120 + this.size * 3 : this.size) * unit);
    }
    return keys.call(this);
  } as typeof Map.prototype.keys;
  Array.prototype.sort = function <T>(this: T[], cmp?: (a: T, b: T) => number) {
    if (fallback) {
      const c = this.length;
      const priced = fallback.priced;
      // The first sort of a fallback is the columns', each later one a column's rows.
      if (fallback.sorts++ === 0) work("column sort", priced ? c * lg(c) * 3 * unit : 0);
      else work("rows", priced ? c * (40 + lg(c) * 3) * unit : 0);
    } else onSort?.(this.length);
    return sort.call(this, cmp) as T[];
  } as typeof Array.prototype.sort;
  return () => {
    proto.insert = insert;
    proto.forEach = forEach;
    proto.forEachBucket = forEachBucket;
    Map.prototype.keys = keys;
    Array.prototype.sort = sort;
  };
}

/** `c·⌈log2 c⌉`, the comparisons the meters count for a sort of `c` items. */
const comparisons = (c: number): number => (c > 1 ? c * Math.ceil(Math.log2(c)) : 0);

/** The three boxes of `test/grid-index.test.ts`'s costed-index cases: a 100 mm cell, 8 buckets. */
export const OVERLAP_BOXES: readonly GridBox[] = [
  { minX: 0, minY: 0, maxX: 100, maxY: 100 },
  { minX: 0, minY: 0, maxX: 100, maxY: 100 },
  { minX: 1000, minY: 0, maxX: 1100, maxY: 100 },
];

/**
 * {@link costedOverlapIndex} over `boxes`, its columns paid as the enclosure rules ask, built and asked `q`, its `pay` recorded. Work besides the
 * index's own ({@link observeGridIndex}): the build's sort of the extents (with their reads,
 * `n + c·⌈log2 c⌉`) and the query's sort of its matches (`c + c·⌈log2 c⌉`).
 */
export function overlapIndexEntries(q: GridBox, boxes: readonly GridBox[] = OVERLAP_BOXES): Entry[] {
  const ledger = new Ledger();
  let phase = "extent sort";
  const restore = observeGridIndex(ledger.work, 1, (c) => ledger.work(phase, c + comparisons(c)));
  try {
    const query = costedOverlapIndex(boxes, ledger.pay, { columns: true });
    phase = "match sort";
    query(q);
  } finally {
    restore();
  }
  return ledger.entries;
}

/** The reads sorting `c` items is charged by the enclosure rule: half a read a comparison. */
const sortReads = (c: number): number => Math.ceil(comparisons(c) / 2);

/**
 * `W_BOUNDARY_NO_WALL` (`boundaryNoWall`, `src/lint/rules/enclosure.ts`) over the first storey of `src`,
 * its charges read off its step meter, work in steps (reads over {@link RING_READS_PER_STEP}). Work besides
 * the candidate indices' own ({@link observeGridIndex}): the candidates' first read of the storey's wall
 * segments (each segment, connector, open run and piece of furniture), the indices' sorts of their
 * extents, each pair's shared runs (its first two box reads: 140 and {@link BOUNDARY_EDGE_PAIR_READS} a
 * pair of ring edges) and each warning's naming (200, and for a room named the first time every room of
 * the storey read and sorted). The candidates are built inside the first pair's work, after its charge:
 * the credit at their first read is held ({@link Ledger.hold}) and released before the pair's shared runs,
 * so they pay for themselves. Returns the entries and the warnings.
 */
export function boundaryEntries(src: string): { entries: Entry[]; warnings: number } {
  const { ir, levels } = resolvePlan(src);
  const storey = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
  const ctx = buildLintContext(storey.ir, DEFAULT_RULESET, LINT_RULES, storey.building, () => {});
  const ledger = new Ledger(currentSteps);
  const unit = 1 / RING_READS_PER_STEP;
  let building = false;
  const segs = ctx.wallSegs;
  const count = segs.length + ctx.connectors.length + ctx.openRuns.length + ctx.furniture.length;
  // The rule reads the wall segments first when it builds the candidates, before it charges for them.
  let held: "no" | "held" | "released" = "no";
  Object.defineProperty(ctx, "wallSegs", {
    configurable: true,
    get() {
      if (held === "no") {
        held = "held";
        ledger.hold();
      }
      return segs;
    },
  });
  Object.defineProperty(segs, "filter", {
    configurable: true,
    value(this: unknown[], ...a: Parameters<unknown[]["filter"]>) {
      ledger.work("candidates", count * unit);
      building = true;
      return Array.prototype.filter.apply(this, a);
    },
  });
  // The rule reads every room's box once before its first charge; each pair's `sharedRuns` then reads
  // its two rooms' boxes first.
  const rects = ctx.roomRects;
  const read = Map.prototype.get;
  let gets = 0;
  let naming = false;
  let first: { poly?: unknown[] } | undefined;
  const ring = (b: { poly?: unknown[] }): number => (b.poly ? b.poly.length : 4);
  rects.get = (id: string) => {
    const b = read.call(rects, id) as ReturnType<typeof rects.get>;
    if (naming || ++gets <= ctx.rooms.length) return b;
    building = false;
    if (held === "held") {
      held = "released";
      ledger.release();
    }
    if (first === undefined) first = b!;
    else {
      ledger.work("shared runs", (140 + ring(first) * ring(b!) * BOUNDARY_EDGE_PAIR_READS) * unit);
      first = undefined;
    }
    return b;
  };
  const nameOf = ctx.nameOf;
  const named = new Set<string>();
  const roomReads = ctx.rooms.length + sortReads(ctx.rooms.length);
  let calls = 0;
  ctx.nameOf = (r: RRoom, noun?: string) => {
    const fresh = !named.has(r.id);
    named.add(r.id);
    // A warning names its pair in turn: the first name pays for the finding's words.
    ledger.work("naming", ((calls++ % 2 === 0 ? 200 : 0) + (fresh ? roomReads : 0)) * unit);
    naming = true;
    try {
      return nameOf(r, noun);
    } finally {
      naming = false;
    }
  };
  // Between the candidates' first read and the first pair's shared runs, the only sorts are the two
  // indices' sorts of their extents, each paid with its reads (`n + c·⌈log2 c⌉`).
  const restore = observeGridIndex(ledger.work, unit, (c) => {
    if (building) ledger.work("extent sort", (c + comparisons(c)) * unit);
  });
  try {
    const out = boundaryNoWall.check(ctx);
    return { entries: ledger.entries, warnings: out.length };
  } finally {
    restore();
  }
}

/** The reads `BoxSums` charges for a query's `n` hits: a term each and an eighth of one a comparison. */
const hitReads = (n: number): number => n + Math.ceil(comparisons(n) / 8);

/**
 * The room-label relocation's {@link BoxSums} (`src/label-placement.ts`, card RM9.152) at a 1,000 mm cell,
 * its `pay` recorded: 40 boxes pushed in a row, a sum that builds the grid, a fence, a sum through it
 * (off the fallback), a box pushed into it, a fence and a sum over a range wide enough for the fallback.
 * Work besides the grid's own ({@link observeGridIndex}): each box pushed (1), the boxes counted before the
 * grid is built (1 a box; the only loop that iterates the list), each bucket's entries once
 * handed to the query (half a read an entry, recorded after the bucket is read, so as only to spend the
 * credit it was paid), and the sort of the hits (a term each and an eighth of a read a comparison).
 */
export function boxSumsEntries(): Entry[] {
  const ledger = new Ledger();
  const sums = new BoxSums(1000, ledger.pay);
  Object.defineProperty(sums.boxes, "push", {
    configurable: true,
    value(this: BBox[], ...b: BBox[]) {
      ledger.work("push", b.length);
      return Array.prototype.push.apply(this, b);
    },
  });
  Object.defineProperty(sums.boxes, Symbol.iterator, {
    configurable: true,
    value(this: BBox[]) {
      ledger.work("box count", this.length);
      return Array.prototype[Symbol.iterator].call(this);
    },
  });
  const typed = Object.getPrototypeOf(Int32Array.prototype) as { sort: (this: Int32Array) => Int32Array };
  const sort = typed.sort;
  typed.sort = function (this: Int32Array) {
    ledger.work("hit sort", hitReads(this.length));
    return sort.call(this);
  };
  // `observeGridIndex`'s restore puts back the prototype's own `forEachBucket`, under this wrapper too.
  let restore = (): void => {};
  try {
    restore = observeGridIndex(ledger.work);
    const bucketed = GridIndex.prototype.forEachBucket;
    GridIndex.prototype.forEachBucket = function <T>(
      this: GridIndex<T>,
      box: GridBox,
      visit: (bucket: readonly T[]) => void,
      pay?: (reads: number) => void,
    ) {
      bucketed.call(
        this,
        box,
        (bucket) => {
          visit(bucket);
          ledger.work("entries, read", Math.ceil(bucket.length / 2));
        },
        pay,
      );
    };
    for (let i = 0; i < 40; i++) sums.push({ x: i * 500, y: 0, w: 400, h: 400 });
    sums.sum({ x: 0, y: 0, w: 300, h: 300 });
    ledger.fence();
    sums.sum({ x: 0, y: 0, w: 5000, h: 300 });
    sums.push({ x: 100, y: 100, w: 2500, h: 200 });
    ledger.fence();
    sums.sum({ x: -1e7, y: 0, w: 2e7, h: 100 });
  } finally {
    restore();
    typed.sort = sort;
  }
  return ledger.entries;
}

/**
 * The unpriced fallback of a {@link GridIndex}, as the wall joinery's split reads it (card RM9.183): twelve
 * one-cell boxes over four columns, asked twice for everything, a fence between. The second query reads
 * the keys the first put in order, so it does no key work of its own.
 */
export function unpricedFallbackEntries(): Entry[] {
  const ledger = new Ledger();
  const restore = observeGridIndex(ledger.work);
  try {
    const g = new GridIndex<number>(100);
    for (let i = 0; i < 12; i++) {
      const x = (i % 4) * 100;
      const y = Math.floor(i / 4) * 100;
      const box = { minX: x, minY: y, maxX: x + 50, maxY: y + 50 };
      ledger.pay(fillReads(box, 100));
      g.insert(box, i);
    }
    const all: GridBox = { minX: -1e5, minY: -1e5, maxX: 1e5, maxY: 1e5 };
    for (let q = 0; q < 2; q++) {
      ledger.fence();
      g.forEach(all, () => {}, ledger.pay);
    }
  } finally {
    restore();
  }
  return ledger.entries;
}

/**
 * The room-label relocation's first loop over its groups (`relocateLabels`, card RM9.184), a read a group,
 * its charges read off the drawing's meter: one room label on an empty floor.
 */
export function relocationGroupEntries(): Entry[] {
  const ledger = new Ledger(() => storeyDrawn()![3]!);
  const node = {
    layer: "labels",
    prim: { t: "text", at: { x: 5000, y: 5000 }, value: "A", size: 200, anchor: "middle" },
    paint: {},
  } as unknown as SceneNode;
  const ring = [
    { x: 0, y: 0 },
    { x: 10_000, y: 0 },
    { x: 10_000, y: 10_000 },
    { x: 0, y: 10_000 },
  ];
  const groups: LabelGroup[] = [{ ring, anchor: { x: 5000, y: 5000 }, fixed: false, from: 0, to: 1 }];
  let first = true;
  Object.defineProperty(groups, Symbol.iterator, {
    configurable: true,
    value(this: LabelGroup[]) {
      if (first) ledger.work("groups", this.length);
      first = false;
      return Array.prototype[Symbol.iterator].call(this);
    },
  });
  const ir = { walls: [], elements: [] } as unknown as ResolvedPlan;
  meterDraw(() => {
    drawStorey();
    relocateLabels([node], groups, ir, { roomFont: 200 } as RenderSizes);
  });
  return ledger.entries;
}

/** `p`, telling `first` the first time its `x` is read. */
function watched(p: { x: number; y: number }, first: () => void): { x: number; y: number } {
  let read = false;
  return {
    get x() {
      if (!read) first();
      read = true;
      return p.x;
    },
    y: p.y,
  };
}

/** What a wall's point and a piece of its band are charged (`wallQuads`, `src/label-placement.ts`). */
const WALL_POINT_READS = 20;
const WALL_PIECE_READS = 80;

/**
 * The relocation's walls (`wallBands`, card RM9.184), its `pay` recorded: a straight wall, then a
 * curved one. Work: each wall's points read (seen as its thickness is) and the pieces of a segment (seen
 * as the point it starts at is read, the curved one's off its arc).
 */
export function wallBandsEntries(): Entry[] {
  const ledger = new Ledger();
  const wall = (points: { x: number; y: number }[], arcs?: unknown[]) => {
    let asked = false;
    const w = { id: "w", kind: "wall", category: "partition", points, ...(arcs ? { arcs } : {}) };
    Object.defineProperty(w, "thickness", {
      get() {
        if (!asked) ledger.work("wall points", points.length * WALL_POINT_READS);
        asked = true;
        return 100;
      },
    });
    return w;
  };
  const arc = { center: { x: 0, y: 0 }, r: 1000, a: { x: 1000, y: 0 }, b: { x: 0, y: 1000 }, sweep: Math.PI / 2 };
  const pieces = arcSteps({ ...arc, start: 0 });
  // `arcTessellate` reads the arc's first point once it has its count; `arcSteps` reads none.
  let turned = false;
  const curve = {
    ...arc,
    start: 0,
    get a() {
      if (!turned) ledger.work("curved band pieces", pieces * WALL_PIECE_READS);
      turned = true;
      return arc.a;
    },
  };
  const walls = [
    wall([watched({ x: 0, y: 0 }, () => ledger.work("band piece", WALL_PIECE_READS)), { x: 4000, y: 0 }]),
    wall([arc.a, arc.b], [curve]),
  ];
  wallBands({ walls, elements: walls } as unknown as ResolvedPlan, 30, ledger.pay);
  return ledger.entries;
}

/** {@link meanExtent} over 40 boxes, its `pay` recorded (card RM9.184): a read a box, before any. */
export function meanExtentEntries(): Entry[] {
  const ledger = new Ledger();
  const boxes: BBox[] = Array.from({ length: 40 }, (_, i) => ({ x: i * 500, y: 0, w: 400, h: 400 }));
  Object.defineProperty(boxes, Symbol.iterator, {
    configurable: true,
    value(this: BBox[]) {
      ledger.work("extents", this.length);
      return Array.prototype[Symbol.iterator].call(this);
    },
  });
  meanExtent(boxes, ledger.pay);
  return ledger.entries;
}

/** What a stroke's box is charged (`STROKE_SETUP_READS`, `src/label-fit.ts`). */
const STROKE_SETUP_READS = 60;

/**
 * The index of the lines a surface's label keeps off (`edgeLines`, `src/label-fit.ts`, card RM9.184), its
 * charges read off the drawing's meter once the storey's free setup is spent: three rails, built on the
 * first read. Work: the strokes boxed (seen as the first is read) and each insert. Nothing is charged, and
 * nothing built, before the read: `eager` is what was counted by then.
 */
export function strokeIndexEntries(): { entries: Entry[]; eager: number } {
  const ledger = new Ledger(() => storeyDrawn()![3]!);
  let eager = 0;
  const rails = 3;
  const nodes = Array.from({ length: rails }, (_, i) => {
    const a = { x: i * 1000, y: 0 };
    return {
      layer: "furniture",
      prim: {
        t: "line",
        a: i === 0 ? watched(a, () => ledger.work("strokes", rails * STROKE_SETUP_READS)) : a,
        b: { x: i * 1000, y: 900 },
      },
      paint: {},
    } as unknown as SceneNode;
  });
  const restore = observeGridIndex(ledger.work);
  try {
    meterDraw(() => {
      drawStorey();
      chargeLabelSetup(FREE_LABEL_SETUP);
      const lines = edgeLines(nodes, 0, nodes.length)!;
      eager = ledger.entries.length + storeyDrawn()![3]!;
      lines.near({ x: 0, y: 0, w: 100, h: 100 });
    });
  } finally {
    restore();
  }
  return { entries: ledger.entries, eager };
}

/**
 * The search for a label's point on a ring whose centroid is off its floor (`polygonLabelPoint`, card
 * RM9.184), its `pay` recorded. Work, each seen at the first vertex read since the last charge: the ring's
 * own facts, then each run of edges and each containment test, at what was charged for it. `unpaid` is a
 * vertex's coordinate read past what the charge before it covers.
 */
export function labelPointEntries(): Entry[] {
  const ledger = new Ledger();
  const corners = [
    [0, 0],
    [9000, 0],
    [9000, 1000],
    [1000, 1000],
    [1000, 8000],
    [9000, 8000],
    [9000, 9000],
    [0, 9000],
  ] as const;
  let charged = 0;
  let reads = 0;
  let charges = 0;
  const read = (): void => {
    reads++;
    const kind = charges === 1 ? "ring" : charged === 8 * corners.length ? "contains" : "edges";
    if (reads === 1) ledger.work(kind, charged);
    else if (reads > charged) ledger.work("unpaid", 1);
  };
  const ring = corners.map(([x, y]) => ({
    get x() {
      read();
      return x;
    },
    y,
  }));
  polygonLabelPoint(ring, (n) => {
    ledger.pay(n);
    charges++;
    charged = n;
    reads = 0;
  });
  return ledger.entries;
}
