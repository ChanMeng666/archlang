/**
 * Which room a void or a shaft is in, for `describe()` and `lint()`.
 * The step meter pays for the room and piece lists, clipping, area scans and sorting before each runs.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no drawing reads this.
 */
import { noteAnalysisSteps } from "../analysis-steps.js";
import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { arcPointAt } from "../geometry/arc.js";
import { type EdgeLoop, edgeEnd, edgeStart, loopAreaFrom } from "../geometry/band.js";
import { arcParamSigned, lineCircleParams, subArc } from "../geometry/intersect.js";
import { clipToConvex, polygonArea, rectRing, VERTEX_EPS } from "../geometry/polygon.js";
import { type BBox, rectOverlapAmounts } from "../geometry/rect.js";
import type { RRoom, RVoid } from "../ir.js";
import { type PlanSteps, type StepStop, drawStorey } from "../lint/plan-steps.js";
import { sortSteps } from "../room-tiling.js";
import { type RVertical, verticalRect } from "../vertical.js";
import type { RoomBox } from "./rooms.js";

/**
 * Clamp the boundary to the rectangle. This preserves winding about every interior point
 * and leaves none outside. Between cuts at the four supporting lines a curve either stays
 * intact or runs along a side (possibly doubling back, which adds no area).
 */
function curvedOverlap(edges: EdgeLoop, p: BBox): number {
  // Four lines, at most eight cuts and nine resulting edges per original edge.
  chargeSteps(40 * edges.length);
  const { x, y } = p;
  const right = x + p.w;
  const bottom = y + p.h;
  const clamp = (q: Point) => ({ x: Math.max(x, Math.min(right, q.x)), y: Math.max(y, Math.min(bottom, q.y)) });
  const loop: EdgeLoop = [];
  let enters = false;
  for (const e of edges) {
    const a = edgeStart(e);
    const b = edgeEnd(e);
    const cuts = [0, 1];
    const cut = (t: number) => {
      if (t > 0 && t < 1) cuts.push(t);
    };
    for (const axis of ["x", "y"] as const) {
      const other = axis === "x" ? "y" : "x";
      for (const v of axis === "x" ? [x, right] : [y, bottom]) {
        if (e.t === "line") {
          if (a[axis] !== b[axis]) cut((v - a[axis]) / (b[axis] - a[axis]));
        } else {
          const { center, r } = e.arc;
          const from = { ...center, [axis]: v };
          const along = axis === "x" ? { x: 0, y: 1 } : { x: 1, y: 0 };
          for (const d of lineCircleParams(from, along, center, r))
            cut(arcParamSigned(e.arc, { ...from, [other]: from[other] + d }));
        }
      }
    }
    cuts.sort((l, r) => l - r);
    const at = (t: number) => {
      if (t === 0) return a;
      if (t === 1) return b;
      return e.t === "arc" ? arcPointAt(e.arc, t) : { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
    };
    for (let i = 1; i < cuts.length; i++) {
      const lo = cuts[i - 1]!;
      const hi = cuts[i]!;
      if (lo === hi) continue;
      const mid = at((lo + hi) / 2);
      if (x < mid.x && mid.x < right && y < mid.y && mid.y < bottom) {
        enters = true;
        if (e.t === "arc") {
          loop.push({ t: "arc", arc: subArc(e.arc, lo, hi) });
          continue;
        }
      }
      loop.push({ t: "line", a: clamp(at(lo)), b: clamp(at(hi)) });
    }
  }
  const area = Math.abs(loopAreaFrom(loop, x, y));
  // A boundary confined to the sides winds around the entire rectangle or none of it.
  // Round that integer winding to remove residual area from a retraced side.
  return enters ? area : Math.round(area / (p.w * p.h)) * p.w * p.h;
}

function overlap(p: BBox, b: RoomBox): number {
  const { ox, oy } = rectOverlapAmounts(p, b);
  if (ox <= 0 || oy <= 0) return 0;
  if (b.edges) return curvedOverlap(b.edges, p);
  if (!b.poly) return ox * oy;
  // Pay for the four corners and their winding. Each of four passes can double the ring.
  // Include the input copy and final area scan, translated before multiplication.
  chargeSteps(8 + 32 * b.poly.length);
  const area = polygonArea(clipToConvex(b.poly, rectRing(p)));
  // At corner contact, two cuts at the same vertex can round to slightly different
  // coordinates. A triangle smaller than a square of drawing precision has no share.
  return area > VERTEX_EPS * VERTEX_EPS ? area : 0;
}

/** Count each room's own share of the whole gap, with the smallest id winning a tie (CRF2).
 * Compare every share with the actual maximum so a chain of near ties cannot change the winner. */
export function roomHoldingMost<R extends { id: string }>(
  pieces: readonly BBox[],
  rooms: readonly R[],
  boxOf: (room: R) => RoomBox | undefined,
): R | undefined {
  chargeSteps(2 * rooms.length + pieces.length);
  const shares: { room: R; area: number }[] = [];
  let largest = 0;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pieces) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x + p.w);
    y1 = Math.max(y1, p.y + p.h);
  }
  for (const room of rooms) {
    const box = boxOf(room);
    if (!box) continue;
    chargeSteps(pieces.length);
    const parts: number[] = [];
    for (const p of pieces) {
      const area = overlap(p, box);
      if (area > 0) parts.push(area);
    }
    if (!parts.length) continue;
    chargeSteps(sortSteps(parts.length) + parts.length);
    let area = 0;
    for (const part of parts.sort((a, b) => a - b)) area += part;
    shares.push({ room, area });
    largest = Math.max(largest, area);
  }
  // Convert the drawing's linear contact tolerance to a strip of area along the gap.
  const span = Math.max(x1 - x0, y1 - y0);
  let best: R | undefined;
  for (const { room, area } of shares)
    if (largest - area <= VERTEX_EPS * span && (!best || room.id < best.id)) best = room;
  return best;
}

/** One storey allowance for all its gaps. Never name a winner from a partial count. */
export function gapOwners(rooms: readonly RRoom[], boxes: ReadonlyMap<string, RoomBox>, plan?: PlanSteps) {
  let used = 0;
  let stop: StepStop | undefined;
  return (gap: RVoid | RVertical): { room?: RRoom; stop?: StepStop } => {
    if (rooms.length === 0) return {};
    if (stop) return { stop };
    const run = drawStorey(plan, used, () => {
      const parts = gap.kind === "void" ? gap.parts : undefined;
      chargeSteps(parts?.length ?? 1);
      return roomHoldingMost(parts ? parts.map(verticalRect) : [verticalRect(gap)], rooms, (r) => boxes.get(r.id));
    });
    used += run.spent;
    noteAnalysisSteps(run.spent);
    if (run.stop) {
      stop = run.stop;
      return { stop };
    }
    return { room: run.value };
  };
}
