/** Which side of a ring a point is on (moved from `extrude.ts`, which still exports both, so that `plan-index.ts` and it can read each other). */
import type { Pt } from "../scene3d/types.js";

/** Even-odd containment, `null` when `p` lies ON the ring (a vertex or an edge). */
export function where(p: Pt, r: readonly Pt[]): boolean | null {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const past = passes(p, r[i] as Pt, r[j] as Pt);
    if (past === null) return null;
    if (past) c = !c;
  }
  return c;
}

/** One edge of {@link where}: whether it is crossed going from `p` along x, `null` when `p` lies on it. */
export function passes(p: Pt, a: Pt, b: Pt): boolean | null {
  const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const within =
    Math.min(a[0], b[0]) <= p[0] &&
    p[0] <= Math.max(a[0], b[0]) &&
    Math.min(a[1], b[1]) <= p[1] &&
    p[1] <= Math.max(a[1], b[1]);
  if (cross === 0 && within) return null;
  return a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0];
}
