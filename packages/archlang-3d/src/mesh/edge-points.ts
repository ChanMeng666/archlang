/**
 * Which vertex lies strictly inside a segment between two others, asked for every edge of a cap's triangles
 * (`splitTJunctions` in `extrude.ts`, card RM9.570). The plain scan reads every vertex for every edge; here the
 * vertices are filed once in a tree of boxes (`box-tree.ts`), and a question reads only the boxes the segment's line passes through.
 *
 * The answer is the plain scan's own, vertex for vertex: a vertex is tested with the same two expressions, and a box
 * is passed over only when those expressions rule out every point in it. Each is a rounded sum of two products, one
 * of `x` alone and one of `y` alone, so it never falls (or never rises) as either grows: over a box it is least and
 * greatest at the corners, however large the coordinates.
 *
 * The vertices are filed with the boxes divided across x and y in turn (`fileBoxes`' `turns`), so that the two
 * sides of a long thin outline along an axis come apart: a line along it then passes through few boxes. Where
 * such an outline runs at an angle no box along the axes tells its sides apart, and an edge that runs its length
 * reads every vertex, as the plain scan did (`MAX_CAP_SPLIT_WORK` says how far that reaches).
 */

import { fileBoxes } from "./box-tree.js";

/** A set of vertices with fewer than this is read whole: filing them would cost more than it saves. */
const SMALL = 32;

/**
 * The lowest-numbered vertex strictly inside segment `ab`, other than `a`, `b` and `skip`, or -1; `undefined` once
 * `pay` refuses. `flat` is `[x0, y0, x1, y1, …]`. Every read is paid for first, one a vertex or a box.
 */
export type OnEdge = (a: number, b: number, skip: number) => number | undefined;

export function edgePoints(flat: readonly number[], pay: (n: number) => boolean): OnEdge {
  const n = flat.length / 2;
  const x = (i: number): number => flat[2 * i] as number;
  const y = (i: number): number => flat[2 * i + 1] as number;
  if (n < SMALL)
    return (a, b, skip) => {
      if (!pay(n)) return undefined;
      const [ax, ay] = [x(a), y(a)];
      const dx = x(b) - ax;
      const dy = y(b) - ay;
      const len = dx * dx + dy * dy;
      for (let p = 0; p < n; p++) {
        if (p === a || p === b || p === skip) continue;
        if (dx * (y(p) - ay) - dy * (x(p) - ax) !== 0) continue;
        const t = (x(p) - ax) * dx + (y(p) - ay) * dy;
        if (t > 0 && t < len) return p;
      }
      return -1;
    };

  // Filing sorts each stretch once a halving: about `n` reads a halving.
  if (!pay(n * Math.ceil(Math.log2(n)))) return () => undefined;
  const { order, from, to, kids, x0, y0, x1, y1 } = fileBoxes(n, (i) => [x(i), y(i), x(i), y(i)], true);
  // The lowest number in each box; a half comes after the box it halves, so the halves are known first.
  const least: number[] = [];
  for (let k = from.length - 1; k >= 0; k--) {
    const kid = kids[k] as number;
    if (kid > 0) least[k] = Math.min(least[kid] as number, least[kid + 1] as number);
    else {
      let low = n;
      for (let j = from[k] as number; j < (to[k] as number); j++) low = Math.min(low, order[j] as number);
      least[k] = low;
    }
  }

  const stack: number[] = [];
  return (a, b, skip) => {
    const ax = x(a);
    const ay = y(a);
    const dx = x(b) - ax;
    const dy = y(b) - ay;
    const len = dx * dx + dy * dy;
    let best = n;
    stack.length = 0;
    stack.push(0);
    while (stack.length > 0) {
      const k = stack.pop() as number;
      if (!pay(1)) return undefined;
      if ((least[k] as number) >= best) continue;
      // The plain scan's two expressions at the box's corners: `off` is 0 on the line, `along` runs from 0 at `a`
      // to `len` at `b`. Each is a sum of a part in x and a part in y, written out as the scan writes them.
      const ux0 = dy * ((x0[k] as number) - ax);
      const ux1 = dy * ((x1[k] as number) - ax);
      const uy0 = dx * ((y0[k] as number) - ay);
      const uy1 = dx * ((y1[k] as number) - ay);
      const o0 = uy0 - ux0;
      const o1 = uy0 - ux1;
      const o2 = uy1 - ux0;
      const o3 = uy1 - ux1;
      // No point of the box is on the line: all four corners lie strictly to one side of it.
      if ((o0 > 0 && o1 > 0 && o2 > 0 && o3 > 0) || (o0 < 0 && o1 < 0 && o2 < 0 && o3 < 0)) continue;
      const vx0 = ((x0[k] as number) - ax) * dx;
      const vx1 = ((x1[k] as number) - ax) * dx;
      const vy0 = ((y0[k] as number) - ay) * dy;
      const vy1 = ((y1[k] as number) - ay) * dy;
      const t0 = vx0 + vy0;
      const t1 = vx1 + vy0;
      const t2 = vx0 + vy1;
      const t3 = vx1 + vy1;
      // Nor between the two ends: every corner lies at or before `a`, or at or past `b`.
      if ((t0 <= 0 && t1 <= 0 && t2 <= 0 && t3 <= 0) || (t0 >= len && t1 >= len && t2 >= len && t3 >= len)) continue;
      const kid = kids[k] as number;
      if (kid > 0) {
        // The half that holds the lower number first: what it finds spares the other.
        if ((least[kid] as number) < (least[kid + 1] as number)) stack.push(kid + 1, kid);
        else stack.push(kid, kid + 1);
        continue;
      }
      const lo = from[k] as number;
      const hi = to[k] as number;
      if (!pay(hi - lo)) return undefined;
      for (let j = lo; j < hi; j++) {
        const p = order[j] as number;
        if (p >= best || p === a || p === b || p === skip) continue;
        if (dx * (y(p) - ay) - dy * (x(p) - ax) !== 0) continue;
        const t = (x(p) - ax) * dx + (y(p) - ay) * dy;
        if (t > 0 && t < len) best = p;
      }
    }
    return best < n ? best : -1;
  };
}
