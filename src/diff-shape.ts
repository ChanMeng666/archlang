/**
 * The shape tests and phrases `diffPlans` reads rooms, walls and roofs with (`src/diff.ts`,
 * `src/diff-roofs.ts`), moved verbatim from `src/diff.ts`: whether one translation carries a ring
 * or a line onto another, and how a move is worded. Pure.
 */

type Pt = { x: number; y: number };

/** A bbox edge may drift by this much (mm) before it counts as resized. */
export const EDGE_EPS_MM = 10;

/** The translation that carries `a`'s points onto `b`'s, vertex for vertex within the edge
 *  noise floor, or null when no single one does (another shape, or another vertex count).
 *  Read off the vertices themselves, never a bounding box or a centroid. */
export function translationOf(a: readonly Pt[], b: readonly Pt[]): { dx: number; dy: number } | null {
  if (a.length === 0 || a.length !== b.length) return null;
  const dx = b[0]!.x - a[0]!.x;
  const dy = b[0]!.y - a[0]!.y;
  for (let i = 1; i < a.length; i++)
    if (Math.abs(b[i]!.x - a[i]!.x - dx) > EDGE_EPS_MM || Math.abs(b[i]!.y - a[i]!.y - dy) > EDGE_EPS_MM) return null;
  return { dx, dy };
}

/** Index of the lexicographically smallest vertex (x, then y): a start every rewriting of the
 *  same ring agrees on, since a translation keeps the order of its vertices. */
function lowestVertex(r: readonly Pt[]): number {
  let k = 0;
  for (let i = 1; i < r.length; i++) {
    const p = r[i]!;
    const q = r[k]!;
    if (p.x < q.x || (p.x === q.x && p.y < q.y)) k = i;
  }
  return k;
}

/** `r` read from vertex `k`, forwards, or backwards (the other winding). */
function startAt(r: readonly Pt[], k: number, reverse: boolean): Pt[] {
  const n = r.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) out.push(r[(k + (reverse ? n - i : i)) % n]!);
  return out;
}

/** {@link translationOf} for a closed ring, also when it is written from another vertex or in
 *  the other direction: tried as written (both windings), then with both rings read from their
 *  lowest vertex (both windings). The offset is vertex 0's (of the order that matched). Still
 *  the shape's own vertices, never a bbox or a centroid. Linear in the vertex count. */
export function ringTranslationOf(a: readonly Pt[], b: readonly Pt[]): { dx: number; dy: number } | null {
  if (a.length === 0 || a.length !== b.length) return null;
  // As written first (both windings): a lowest vertex chosen within the 10 mm noise floor can
  // flip between two near-tied vertices, so the canonical start is only the fallback.
  const written = translationOf(a, b) ?? translationOf(a, startAt(b, 0, true));
  if (written) return written;
  const ca = startAt(a, lowestVertex(a), false);
  const kb = lowestVertex(b);
  return translationOf(ca, startAt(b, kb, false)) ?? translationOf(ca, startAt(b, kb, true));
}

export const isMove = (o: { dx: number; dy: number }) => Math.abs(o.dx) > EDGE_EPS_MM || Math.abs(o.dy) > EDGE_EPS_MM;

/** `500 mm right, 200 mm down` (plan +y runs down the page). */
export function offsetPhrase(o: { dx: number; dy: number }): string {
  const parts: string[] = [];
  if (Math.abs(o.dx) > EDGE_EPS_MM) parts.push(`${Math.round(Math.abs(o.dx))} mm ${o.dx > 0 ? "right" : "left"}`);
  if (Math.abs(o.dy) > EDGE_EPS_MM) parts.push(`${Math.round(Math.abs(o.dy))} mm ${o.dy > 0 ? "down" : "up"}`);
  return parts.join(", ");
}
