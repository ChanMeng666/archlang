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
 * a straight edge leaves the run whole. By default read past the same 1 mm allowance
 * as rectsOverlap. On a shared room edge the two inset faces coincide, so only
 * solid crossings count. Use "full" for a projection, or a window's reach to
 * record the nearest solid part. `null` on refused work.
 */
export function outlineSpans(
  poly: readonly Point[],
  r: BBox,
  axis: "x" | "y",
  take: (steps: number) => boolean,
  band?: "full" | { reach: number; nearest: number },
): BBox[] | null {
  if (!take(clipSteps(poly))) return null;
  const other = axis === "x" ? "y" : "x";
  const ring = clipToRect(poly, r);
  if (!take(Math.ceil((ring.length * ring.length) / RING_READS_PER_STEP))) return null;
  const edges = polygonEdges(ring);
  const cuts = new Set(ring.map((p) => p[axis]));
  const contact = typeof band === "object" ? band : undefined;
  const lower = band ? -(contact?.reach ?? Infinity) : r[other] + 1;
  const upper = band ? -lower : r[other] + (other === "x" ? r.w : r.h) - 1;
  if (Number.isFinite(lower)) {
    // An oblique edge can enter or leave the allowance between two corners.
    if (!take(2 * edges.length)) return null;
    for (const face of [lower, upper]) {
      for (const [a, b] of edges) {
        if (a[other] < face !== b[other] < face) {
          const t = (face - a[other]) / (b[other] - a[other]);
          cuts.add(a[axis] + t * (b[axis] - a[axis]));
        }
      }
    }
    const extra = Math.max(0, cuts.size - ring.length);
    if (!take(Math.ceil((extra * ring.length) / RING_READS_PER_STEP))) return null;
  }
  if (!take(Math.max(0, cuts.size - 1))) return null;
  const at = [...cuts].sort((a, b) => a - b);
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
    let first: (typeof over)[number] | undefined;
    let final: (typeof over)[number] | undefined;
    for (let i = 0; i + 1 < over.length; i += 2) {
      const a = over[i]!;
      const b = over[i + 1]!;
      const low = on(a, mid);
      const high = on(b, mid);
      if (high - low <= VERTEX_EPS) continue;
      // Test each solid interval separately. Two returns can leave air between them.
      // A landing needs overlap beyond the allowance. Contact at a window is inclusive.
      if (!band && (low >= upper - VERTEX_EPS || high <= lower + VERTEX_EPS)) continue;
      if (contact) {
        if (low > upper + VERTEX_EPS || high < lower - VERTEX_EPS) continue;
        const near = Math.max(0, Math.min(on(a, from), on(a, to)), -Math.max(on(b, from), on(b, to)));
        contact.nearest = Math.min(contact.nearest, near);
      }
      first ??= a;
      final = b;
    }
    if (!first || !final) {
      close();
      continue;
    }
    // Edges keep their order between corners. Compare the two sections at the
    // shared cut, so a sloping edge doesn't acquire a step at an unrelated vertex.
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

/** An upper bound on the steps {@link outlineBoxes} spends on an outline of `n` corners, and on the boxes it gives. */
export const boxSteps = (n: number): number => n + Math.ceil((n * n) / RING_READS_PER_STEP);

/**
 * The rectangles an outline is made of, for a read that takes furniture as a list of boxes: the
 * empty corner of an L and the middle of a U are in none of them. Cut at every corner's `x`, each
 * solid stretch between two cuts is one box, and boxes of one height that meet are joined, so an
 * outline with square corners comes back as the rectangles it could have been written as. Under a
 * sloping edge the box is the one around that stretch: never less than the piece, and the whole
 * bounding box only for a shape with no cut inside it. `null` on refused work ({@link boxSteps}).
 */
export function outlineBoxes(poly: readonly Point[], take: (steps: number) => boolean): BBox[] | null {
  if (!take(boxSteps(poly.length))) return null;
  const edges = polygonEdges(poly);
  const at = [...new Set(poly.map((p) => p.x))].sort((a, b) => a - b);
  const on = ([a, b]: readonly [Point, Point], x: number): number => a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
  const out: BBox[] = [];
  /** The boxes that end at the cut being read, by their top and bottom. */
  let open = new Map<string, BBox>();
  for (let k = 1; k < at.length; k++) {
    const [from, to] = [at[k - 1]!, at[k]!];
    const mid = (from + to) / 2;
    // No edge starts or ends between two cuts, so the edges over the middle bound every stretch.
    const over = edges.filter(([a, b]) => a.x <= from !== b.x <= from).sort((a, b) => on(a, mid) - on(b, mid));
    const next = new Map<string, BBox>();
    for (let i = 0; i + 1 < over.length; i += 2) {
      const [top, bottom] = [over[i]!, over[i + 1]!];
      const y = Math.min(on(top, from), on(top, to));
      const h = Math.max(on(bottom, from), on(bottom, to)) - y;
      if (h <= VERTEX_EPS) continue;
      const key = `${y}:${h}`;
      const level = on(top, from) === on(top, to) && on(bottom, from) === on(bottom, to);
      const before = level ? open.get(key) : undefined;
      if (before) before.w = to - before.x;
      else out.push({ x: from, y, w: to - from, h });
      if (level) next.set(key, before ?? out[out.length - 1]!);
    }
    open = next;
  }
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
