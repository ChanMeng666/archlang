/**
 * Source-ordered candidates for the room and doorway checks. The caller still tests the shape.
 *
 * The step meter pays before the grid fills cells and columns, walks a range
 * or sparse keys, visits bucket entries and orders the matches. Without a
 * caller's meter, the build and its queries share one MAX_EVAL_STEPS allowance.
 */
import type { Point } from "../ast.js";
import { noteAnalysisSteps } from "../analysis-steps.js";
import { chargeSteps, currentStepSite, MAX_EVAL_STEPS, withStepMeter } from "../expr.js";
import { boxesMeet, CELL_WALK_READS, fillReads, type GridBox, GridIndex } from "../geometry/grid-index.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";
import { alongHost, type AccessConnector, JAMB_PROBE_INSET_MM } from "./connectors.js";
import type { RoomBox } from "./rooms.js";

const finite = (b: GridBox) => [b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite);
const pay = (reads: number) => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP));

/**
 * Use the caller's meter if it has one. Outside a metered rule the optional
 * index has one evaluator allowance shared by its build and all its queries.
 * On exhaustion pay for a plain scan instead. A refused build or partial
 * query never supplies candidates.
 */
export function nearby(boxes: GridBox[]): (q: GridBox) => number[] {
  let used = 0;
  function run<T>(fn: () => T): T | undefined {
    if (currentStepSite()) return fn();
    if (used > MAX_EVAL_STEPS) return;
    const result = withStepMeter(used, fn);
    used = result.used;
    if ("value" in result) return result.value;
  }
  const query = run(() => build(boxes));
  return (q) => {
    const hits = query && run(() => query(q));
    if (hits) return hits;
    if (currentStepSite()) pay(boxes.length);
    else noteAnalysisSteps(Math.ceil(boxes.length / RING_READS_PER_STEP));
    const all: number[] = [];
    const every = !finite(q);
    boxes.forEach((box, i) => {
      if (every || !finite(box) || boxesMeet(box, q)) all.push(i);
    });
    return all;
  };
}

/**
 * One grid per size, so a long room beside the row neither fills the small rooms' grid nor
 * determines its cell size. At most four cells per box, one grid per power of two from 1 mm
 * to the model extent. Use the same cell and column prices as costedOverlapIndex.
 */
function build(boxes: GridBox[]) {
  pay(boxes.length);
  const loose: number[] = [];
  const grids = new Map<number, GridIndex<number>>();
  boxes.forEach((b, i) => {
    if (!finite(b)) {
      loose.push(i);
      return;
    }
    const size = 2 ** Math.ceil(Math.log2(Math.max(1, b.maxX - b.minX, b.maxY - b.minY)));
    pay(fillReads(b, size));
    let grid = grids.get(size);
    if (!grid) {
      grid = new GridIndex(size, true);
      grids.set(size, grid);
    }
    grid.insert(b, i);
  });
  return (q: GridBox) => {
    if (!finite(q)) {
      pay(boxes.length);
      return boxes.map((_, i) => i);
    }
    pay(loose.length + grids.size);
    const seen = new Set(loose);
    const visit = (bucket: readonly number[]) => {
      pay(bucket.length);
      for (const i of bucket) if (!seen.has(i) && boxesMeet(boxes[i]!, q)) seen.add(i);
    };
    for (const grid of grids.values()) {
      if (!grid.takesFallback(q)) pay(grid.rangeCells(q) * CELL_WALK_READS);
      grid.forEachBucket(q, visit, pay);
    }
    pay(seen.size * (1 + Math.ceil(Math.log2(seen.size || 1))));
    return [...seen].sort((a, b) => a - b);
  };
}

export const boundsOfRoom = ({ x, y, w, h }: RoomBox): GridBox => ({
  minX: x,
  minY: y,
  maxX: x + w,
  maxY: y + h,
});

export const around = ({ x, y }: Point, d: number): GridBox => ({
  minX: x - d,
  minY: y - d,
  maxX: x + d,
  maxY: y + d,
});

/** Preserve both source order and the box identities used by openingFacePoint. */
export function roomCandidates(rooms: Map<string, RoomBox>) {
  const entries = [...rooms];
  const near = nearby(entries.map(([, b]) => boundsOfRoom(b)));
  return (q: GridBox) => {
    const ids = near(q);
    return ids.length === rooms.size ? rooms : new Map(ids.map((i) => entries[i]!));
  };
}

/**
 * A door or window needs the rooms at its centre and on both face paths. Each jamb probe is at
 * most half a width along the wall, then one thickness out, with one more of padding
 * in connectorFaces. On an arc use the actual stations (even for an off-wall centre).
 * A landing also reads the stair foot elsewhere. Keep the whole map for it.
 */
export function roomsByConnector(rooms: Map<string, RoomBox>, tol: number) {
  const near = roomCandidates(rooms);
  return (c: Pick<AccessConnector, "at" | "width" | "host" | "_foot" | "openRun">) => {
    if (c._foot || c.openRun) return rooms;
    const h = c.host;
    let span = Math.abs(c.width) / 2;
    if (h?.arc) {
      const half = Math.max(0, span - Math.min(JAMB_PROBE_INSET_MM, c.width / 4));
      for (const s of [-half, half]) {
        const p = alongHost(h, c.at, s);
        span = Math.max(span, Math.abs(p.x - c.at.x), Math.abs(p.y - c.at.y));
      }
    }
    const reach = Math.max(tol, span + 2 * Math.max(h?.thickness ?? 0, 1)) + 1;
    return near(around(c.at, reach));
  };
}
