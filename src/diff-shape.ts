/**
 * The shape tests and phrases `diffPlans` reads rooms, walls and roofs with (`src/diff.ts`,
 * `src/diff-roofs.ts`), moved verbatim from `src/diff.ts`: whether one translation carries a ring
 * or a line onto another, and how a move is worded. Pure.
 */

type Pt = { x: number; y: number };

/** A bbox edge may drift by this much (mm) before it counts as resized. */
export const EDGE_EPS_MM = 10;

export const sameCoordinate = (a: number, b: number): boolean => Math.abs(b - a) < 1e-6;

/** In a pair of simple rings the lowest vertex can change on a near-tie. Locate
 *  the other ring's start by its two coordinates, without binning either one. */
export function matchingVertex(ring: readonly Pt[], p: Pt): number {
  return ring.findIndex((q) => sameCoordinate(p.x, q.x) && sameCoordinate(p.y, q.y));
}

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
 *  the other direction: tried as written, from a shared point, then with both rings read from their
 *  lowest vertex (both windings). The offset is vertex 0's (of the order that matched). Still
 *  the shape's own vertices, never a bbox or a centroid. Linear in the vertex count. */
export function ringTranslationOf(a: readonly Pt[], b: readonly Pt[]): { dx: number; dy: number } | null {
  if (a.length === 0 || a.length !== b.length) return null;
  // As written first (both windings): a lowest vertex chosen within the 10 mm noise floor can
  // flip between two near-tied vertices, so the canonical start is only the fallback.
  const written = translationOf(a, b) ?? translationOf(a, startAt(b, 0, true));
  if (written) return written;
  const sameStart = matchingVertex(b, a[0]!);
  if (sameStart > 0) {
    const aligned = translationOf(a, startAt(b, sameStart, false)) ?? translationOf(a, startAt(b, sameStart, true));
    if (aligned) return aligned;
  }
  const ca = startAt(a, lowestVertex(a), false);
  const kb = lowestVertex(b);
  return translationOf(ca, startAt(b, kb, false)) ?? translationOf(ca, startAt(b, kb, true));
}

type ArcLike = { from: Pt; to: Pt; r: number; sweep: number };

/** `r` without a vertex written twice in a row (the last and the first too): a point repeated is no
 *  corner, and it must go before {@link withoutCollinear} reads a vertex's neighbours. Linear. */
function withoutRepeats(r: readonly Pt[]): Pt[] {
  const same = (p: Pt, q: Pt): boolean => Math.abs(p.x - q.x) <= 1e-3 && Math.abs(p.y - q.y) <= 1e-3;
  const out: Pt[] = [];
  for (const p of r) if (out.length === 0 || !same(out[out.length - 1]!, p)) out.push(p);
  while (out.length > 1 && same(out[0]!, out[out.length - 1]!)) out.pop();
  return out;
}

/** `r` without the vertices that stand on the straight line through their neighbours: the same floor
 *  written with one point more is the same floor. An end of a curved edge (`kept`) stays. Linear. */
function withoutCollinear(r: readonly Pt[], kept?: ReadonlySet<string>): Pt[] {
  const n = r.length;
  const out = r.filter((p, i) => {
    if (kept?.has(`${p.x},${p.y}`)) return true;
    const a = r[(i + n - 1) % n]!;
    const b = r[(i + 1) % n]!;
    const [ux, uy, vx, vy] = [p.x - a.x, p.y - a.y, b.x - p.x, b.y - p.y];
    // Kept unless it lies between its neighbours on their line (0.001 mm off it at most).
    return Math.abs(ux * vy - uy * vx) > 1e-3 * Math.hypot(b.x - a.x, b.y - a.y) || ux * vx + uy * vy < 0;
  });
  return out.length >= 3 ? out : [...r];
}

/** The ring as {@link sameRingInPlace} compares it: no repeated vertex, no point on a straight edge. */
export function plainRing(r: readonly Pt[], arcs: readonly ArcLike[]): Pt[] {
  const ends =
    arcs.length > 0 ? new Set(arcs.flatMap((a) => [`${a.from.x},${a.from.y}`, `${a.to.x},${a.to.y}`])) : undefined;
  return withoutCollinear(withoutRepeats(r), ends);
}

/** Normalise winding and redundant vertices. The exact arc belongs to its
 *  outgoing edge. Endpoints, centre, radius and direction specify the arc without
 *  an angle that changes when computed from the other end. Use the tessellation
 *  for winding only: a pair of arcs can enclose area with just two endpoints. */
export function canonicalRing(r: readonly Pt[], arcs: readonly (ArcLike & { center: Pt })[], winding: readonly Pt[]) {
  const plain = plainRing(r, arcs);
  let twice = 0;
  for (let i = 0; i < winding.length; i++) {
    const [p, q] = [winding[i]!, winding[(i + 1) % winding.length]!];
    twice += p.x * q.y - q.x * p.y;
  }
  const reverse = twice < 0;
  // Exact keys only connect an edge to its endpoint on this side. The paired
  // fingerprints compare numeric points, including the centre, across sides.
  const outgoing = new Map<string, (typeof arcs)[number]>();
  for (const arc of arcs) {
    const p = reverse ? arc.to : arc.from;
    outgoing.set(`${p.x},${p.y}`, arc);
  }
  return startAt(plain, lowestVertex(plain), reverse).map(({ x, y }) => {
    const arc = outgoing.size ? outgoing.get(`${x},${y}`) : undefined;
    return arc ? { x, y, center: arc.center, r: arc.r, clockwise: arc.sweep > 0 !== reverse } : { x, y };
  });
}

/** The most curved edges one edge is compared with in {@link sameArcs}. A count. */
const ARC_SCAN_MAX = 64;

/**
 * Whether the curved edges of two rings are the same, each end within the edge noise floor, read from
 * either end. `b`'s are indexed by the cell of each end, and an edge of `a` reads the nine cells around
 * its `from`: linear in the edges where a cell (20 mm square) holds a few ends. Edges shorter than
 * that crowd a cell, so each edge of `a` reads at most {@link ARC_SCAN_MAX} of `b`'s; past that the
 * rings are called different (a row more, never a change missed).
 */
function sameArcs(as: readonly ArcLike[], bs: readonly ArcLike[]): boolean {
  const cell = (v: number): number => Math.floor(v / (2 * EDGE_EPS_MM));
  const near = (p: Pt, q: Pt): boolean => Math.abs(p.x - q.x) <= EDGE_EPS_MM && Math.abs(p.y - q.y) <= EDGE_EPS_MM;
  const at = new Map<string, ArcLike[]>();
  for (const b of bs)
    for (const p of [b.from, b.to]) {
      const k = `${cell(p.x)}:${cell(p.y)}`;
      const list = at.get(k);
      if (list) list.push(b);
      else at.set(k, [b]);
    }
  const taken = new Set<ArcLike>();
  for (const a of as) {
    let found: ArcLike | undefined;
    let scanned = 0;
    for (let dx = -1; dx <= 1 && !found; dx++)
      for (let dy = -1; dy <= 1 && !found; dy++)
        found = at.get(`${cell(a.from.x) + dx}:${cell(a.from.y) + dy}`)?.find((b) => {
          if (++scanned > ARC_SCAN_MAX) return false;
          if (taken.has(b) || Math.abs(a.r - b.r) > EDGE_EPS_MM) return false;
          // The swept angle by the length it is on the curve, so an end 2 mm off is the same edge.
          const along = near(a.from, b.from) && near(a.to, b.to) && Math.abs(a.sweep - b.sweep) * a.r <= EDGE_EPS_MM;
          const back = near(a.from, b.to) && near(a.to, b.from) && Math.abs(a.sweep + b.sweep) * a.r <= EDGE_EPS_MM;
          return along || back;
        });
    if (!found) return false;
    taken.add(found);
  }
  return true;
}

/**
 * Whether two floor rings are the same floor where it stands (PS0.22): the same vertices within the
 * edge noise floor, written from any vertex in either direction, a vertex written twice or a point on a
 * straight edge not counted, and the same curved edges within that floor. Two rings with the same area
 * and the same bounding box can still differ (an L turned inside its box); this reads the shape's own
 * vertices. Linear in the vertices and the curved edges.
 */
export function sameRingInPlace(
  a: readonly Pt[],
  b: readonly Pt[],
  arcsA: readonly ArcLike[] = [],
  arcsB: readonly ArcLike[] = [],
): boolean {
  if (arcsA.length !== arcsB.length) return false;
  const off = ringTranslationOf(plainRing(a, arcsA), plainRing(b, arcsB));
  if (!off || isMove(off)) return false;
  return arcsA.length === 0 || sameArcs(arcsA, arcsB);
}

export const isMove = (o: { dx: number; dy: number }) => Math.abs(o.dx) > EDGE_EPS_MM || Math.abs(o.dy) > EDGE_EPS_MM;

/** `500 mm right, 200 mm down` (plan +y runs down the page). */
export function offsetPhrase(o: { dx: number; dy: number }): string {
  const parts: string[] = [];
  if (Math.abs(o.dx) > EDGE_EPS_MM) parts.push(`${Math.round(Math.abs(o.dx))} mm ${o.dx > 0 ? "right" : "left"}`);
  if (Math.abs(o.dy) > EDGE_EPS_MM) parts.push(`${Math.round(Math.abs(o.dy))} mm ${o.dy > 0 ? "down" : "up"}`);
  return parts.join(", ");
}
