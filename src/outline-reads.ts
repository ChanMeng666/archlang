/**
 * What a furniture outline (`furniture <kind> polygon …`) covers, for the checks that read a
 * rectangle as its own box. Apart from `furniture-relation.ts`: no drawing reads this.
 */

import { rectOf } from "./analyze/size-rect.js";
import type { Point } from "./ast.js";
import { clipToRect } from "./furniture-relation.js";
import { polygonEdges, polygonLabelPoint, RING_READS_PER_STEP, VERTEX_EPS } from "./geometry/polygon.js";
import type { BBox } from "./geometry/rect.js";
import type { RFurniture } from "./ir.js";

/** The steps one clip of an outline to a rectangle costs. */
export const clipSteps = (poly: readonly Point[]): number => 8 * poly.length;

/**
 * The stretches along `axis` that `poly` covers of `r`, each as the box of the part there: the two
 * arms of a U leave the floor between them clear. Keep a step in either edge of a run:
 * the depth on one side cannot make the other side overlap a landing. A point added on
 * a straight edge leaves the run whole. `null` when `take` refuses the work.
 */
export function outlineSpans(
  poly: readonly Point[],
  r: BBox,
  axis: "x" | "y",
  take: (steps: number) => boolean,
): BBox[] | null {
  if (!take(clipSteps(poly))) return null;
  const other = axis === "x" ? "y" : "x";
  const ring = clipToRect(poly, r);
  if (!take(Math.ceil((ring.length * ring.length) / RING_READS_PER_STEP))) return null;
  const at = [...new Set(ring.map((p) => p[axis]))].sort((a, b) => a - b);
  if (!take(Math.max(0, at.length - 1))) return null;
  const edges = polygonEdges(ring);
  const out: BBox[] = [];
  let last: { to: number; lo: number; hi: number; from: number; endLo: number; endHi: number } | undefined;
  const close = (): void => {
    if (!last) return;
    const { from, to, lo, hi } = last;
    out.push(
      axis === "x" ? { x: from, y: lo, w: to - from, h: hi - lo } : { x: lo, y: from, w: hi - lo, h: to - from },
    );
    last = undefined;
  };
  for (let k = 1; k < at.length; k++) {
    const [from, to] = [at[k - 1]!, at[k]!];
    if (to - from <= VERTEX_EPS) continue;
    // Between two corners no edge starts or ends, so the edges over the middle bound the part.
    const over = edges.filter(([a, b]) => a[axis] <= from !== b[axis] <= from);
    const on = ([a, b]: readonly [Point, Point], v: number): number =>
      a[other] + ((b[other] - a[other]) * (v - a[axis])) / (b[axis] - a[axis]);
    const mid = (from + to) / 2;
    over.sort((a, b) => on(a, mid) - on(b, mid));
    const solid = over.filter((_, i) => {
      const j = i - (i % 2);
      return j + 1 < over.length && on(over[j + 1]!, mid) - on(over[j]!, mid) > VERTEX_EPS;
    });
    if (solid.length === 0) {
      close();
      continue;
    }
    // Edges keep their order between corners. Compare the two sections at the
    // shared cut, so a sloping edge doesn't acquire a step at an unrelated vertex.
    const first = solid[0]!;
    const final = solid[solid.length - 1]!;
    const lo = on(first, from);
    const hi = on(final, from);
    if (last && (Math.abs(last.endLo - lo) > VERTEX_EPS || Math.abs(last.endHi - hi) > VERTEX_EPS)) close();
    const endLo = on(first, to);
    const endHi = on(final, to);
    last = {
      from: last?.from ?? from,
      to,
      lo: Math.min(last?.lo ?? lo, lo, endLo),
      hi: Math.max(last?.hi ?? hi, hi, endHi),
      endLo,
      endHi,
    };
  }
  close();
  return out;
}

const MIDS = new WeakMap<object, Point>();

/** A point on the piece that says which room it is in: a rectangle's centre, or the point of an
 *  outline its label would stand at, never the middle of its bounding box. */
export function pieceMid(f: Pick<RFurniture, "at" | "size" | "poly">): Point {
  if (!f.poly) {
    const { x, y, w, h } = rectOf(f);
    return { x: x + w / 2, y: y + h / 2 };
  }
  let mid = MIDS.get(f.poly);
  if (!mid) {
    mid = polygonLabelPoint(f.poly);
    MIDS.set(f.poly, mid);
  }
  return mid;
}
