/**
 * The storey slab's plan region (archlang-3d plan §4.2; card A2b): the rooms ∪ the wall outline,
 * before the voids are cut. The wall outline (its outer rings, holes dropped) already covers every
 * room the walls enclose; what a room adds is its part outside it (a room outside every wall had no
 * slab under it before A2b).
 *
 * Exact when the outline and the room are rectilinear (every edge along an axis, every coordinate
 * an integer): the room is cut into rectangles and the outline and every earlier addition are
 * subtracted, so the additions never overlap anything. Otherwise a room that one ring already in the
 * slab covers adds nothing, a room apart from all of them adds itself, and a room that crosses any
 * (the outline, an earlier room's rectangles, a room added whole) adds itself whole, the solids
 * overlapping, and the ledger says so (no boolean is guessed).
 */
import type { Assumption, Floor, Polygon, Pt, Ring3 } from "../scene3d/types.js";
import { where } from "./extrude.js";

/** An axis-aligned plan rectangle `[x0, y0, x1, y1]` (µm), x0 < x1, y0 < y1. */
export type Rect = [number, number, number, number];

export const rectPolygon = (r: Rect): Polygon => ({
  outer: [
    [r[0], r[1]],
    [r[2], r[1]],
    [r[2], r[3]],
    [r[0], r[3]],
  ],
});

/** `a` less `b`: at most four rectangles, exact, tiling `a` outside `b`. */
export function rectMinus(a: Rect, b: Rect): Rect[] {
  const [x0, y0, x1, y1] = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  if (!(x0 < x1 && y0 < y1)) return [a];
  const out: Rect[] = [];
  if (a[1] < y0) out.push([a[0], a[1], a[2], y0]);
  if (y1 < a[3]) out.push([a[0], y1, a[2], a[3]]);
  if (a[0] < x0) out.push([a[0], y0, x0, y1]);
  if (x1 < a[2]) out.push([x1, y0, a[2], y1]);
  return out;
}

/** Whether every edge of `r` runs along an axis. */
export const rectilinear = (r: readonly Pt[]): boolean =>
  r.every((p, i) => {
    const q = r[(i + 1) % r.length] as Pt;
    return p[0] === q[0] || p[1] === q[1];
  });

/** A rectilinear ring as rectangles, band by band between its distinct y's (even-odd). */
export function rectsOf(r: readonly Pt[]): Rect[] {
  const ys = [...new Set(r.map((p) => p[1]))].sort((a, b) => a - b);
  const out: Rect[] = [];
  for (let k = 0; k + 1 < ys.length; k++) {
    const [y0, y1] = [ys[k] as number, ys[k + 1] as number];
    const xs: number[] = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i] as Pt;
      const b = r[(i + 1) % r.length] as Pt;
      if (a[0] === b[0] && Math.min(a[1], b[1]) <= y0 && Math.max(a[1], b[1]) >= y1) xs.push(a[0]);
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2)
      if ((xs[i] as number) < (xs[i + 1] as number)) out.push([xs[i] as number, y0, xs[i + 1] as number, y1]);
  }
  return out;
}

/**
 * The outline of a union of rectangles, as one ring, or null when the union is not one simple ring
 * (apart pieces, a hole, or two corners meeting at a point). Exact: the rectangles are laid on the
 * grid of their own coordinates, each filled cell's sides that face no filled cell are the boundary,
 * chained in turn and with the vertices along a straight run dropped. Card SR8.1 (finding SR7.29):
 * a `void … polygon` reaches the Scene3D as its grid cells (`<id>#<k>`), and a cell touching the
 * one before it is no hole of its own, so a cross cut into a round room lost its middle and arms.
 */
export function unionRing(rects: readonly Rect[]): Pt[] | null {
  const xs = [...new Set(rects.flatMap((r) => [r[0], r[2]]))].sort((a, b) => a - b);
  const ys = [...new Set(rects.flatMap((r) => [r[1], r[3]]))].sort((a, b) => a - b);
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  if (nx < 1 || ny < 1) return null;
  const xi = new Map(xs.map((x, i) => [x, i] as const));
  const yi = new Map(ys.map((y, j) => [y, j] as const));
  const filled = new Uint8Array(nx * ny);
  for (const r of rects) {
    for (let j = yi.get(r[1]) as number; j < (yi.get(r[3]) as number); j++)
      for (let i = xi.get(r[0]) as number; i < (xi.get(r[2]) as number); i++) filled[j * nx + i] = 1;
  }
  const at = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < nx && j < ny && filled[j * nx + i] === 1;
  // Grid node (i, j) is id j·(nx+1)+i; each boundary side runs with its cell on the same hand.
  const node = (i: number, j: number): number => j * (nx + 1) + i;
  const next = new Map<number, number>();
  let clash = false;
  const side = (a: number, b: number): void => {
    if (next.has(a)) clash = true;
    next.set(a, b);
  };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      if (!at(i, j)) continue;
      if (!at(i, j - 1)) side(node(i, j), node(i + 1, j));
      if (!at(i + 1, j)) side(node(i + 1, j), node(i + 1, j + 1));
      if (!at(i, j + 1)) side(node(i + 1, j + 1), node(i, j + 1));
      if (!at(i - 1, j)) side(node(i, j + 1), node(i, j));
    }
  }
  if (clash || next.size === 0) return null;
  const start = next.keys().next().value as number;
  const chain: number[] = [];
  for (let n = start; ; ) {
    chain.push(n);
    const m = next.get(n);
    if (m === undefined || chain.length > next.size) return null;
    if (m === start) break;
    n = m;
  }
  if (chain.length !== next.size) return null;
  const pt = (n: number): Pt => [xs[n % (nx + 1)] as number, ys[Math.floor(n / (nx + 1))] as number];
  const ring = chain.map(pt);
  return ring.filter((p, k) => {
    const a = ring[(k + ring.length - 1) % ring.length] as Pt;
    const b = ring[(k + 1) % ring.length] as Pt;
    return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
  });
}

/** Whether `room` lies in (or on) one of `rings`: its vertices and edge midpoints, and no ring vertex strictly inside it. */
function covered(room: readonly Pt[], rings: readonly Ring3[]): boolean {
  const probes = room.flatMap((p, i) => {
    const q = room[(i + 1) % room.length] as Pt;
    return [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as Pt];
  });
  return rings.some((r) => probes.every((p) => where(p, r) !== false) && !r.some((p) => where(p, room) === true));
}

/** Whether `room` and every ring are apart: no vertex of either strictly inside the other. */
function apart(room: readonly Pt[], rings: readonly Ring3[]): boolean {
  return rings.every((r) => room.every((p) => where(p, r) !== true) && r.every((p) => where(p, room) !== true));
}

/**
 * The slab's region on a storey: the wall outline's rings, then each room's part outside them
 * (declaration order), as polygons ready for the voids.
 */
export function slabRegion(footprint: readonly Ring3[], floors: readonly Floor[], ledger: Assumption[]): Polygon[] {
  const out: Polygon[] = footprint.map((r) => ({ outer: [...r] }));
  const exact = footprint.every(rectilinear);
  let taken: Rect[] = exact ? footprint.flatMap(rectsOf) : [];
  const added: Ring3[] = [];
  for (const f of floors) {
    const room = f.polygon.outer;
    const unsplit = (): void => {
      ledger.push({
        kind: "slab",
        id: f.id,
        field: "union",
        value: "room overlaps the outline or an earlier room: added whole",
        provenance: "default",
        rule: "slab-room-unsplit",
      });
    };
    if (exact && rectilinear(room)) {
      let pieces = rectsOf(room);
      for (const t of taken) pieces = pieces.flatMap((p) => rectMinus(p, t));
      taken = [...taken, ...pieces];
      for (const p of pieces) out.push(rectPolygon(p));
      // Exact against every rectangle; an earlier room added whole is not one of them.
      if (!pieces.every((p) => apart(rectPolygon(p).outer, added))) unsplit();
      continue;
    }
    // Against everything already in the slab: the outline, the rooms added whole and the exact
    // rectangles (red-team round 1: a room over an earlier room's rectangles was added unledgered).
    const others = [...footprint, ...added, ...taken.map((t) => rectPolygon(t).outer)];
    if (covered(room, others)) continue;
    if (!apart(room, others)) unsplit();
    out.push({ outer: [...room] });
    added.push(room);
  }
  return out;
}

/** The shortest stretch of an edge (µm) `coveredBy` probes, and how far off an edge it looks. */
const PROBE_MIN = 2;
const PROBE_OFF = 1;

/** Where segment `ab` meets segment `cd`, as fractions of `ab` (a crossing, a touch, or an overlap's ends). */
function meets(a: Pt, b: Pt, c: Pt, d: Pt): number[] {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const qx = c[0] - a[0];
  const qy = c[1] - a[1];
  const den = rx * sy - ry * sx;
  if (den !== 0) {
    const t = (qx * sy - qy * sx) / den;
    const u = (qx * ry - qy * rx) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t] : [];
  }
  if (qx * ry - qy * rx !== 0) return []; // parallel and apart
  const rr = rx * rx + ry * ry;
  return [qx * rx + qy * ry, (d[0] - a[0]) * rx + (d[1] - a[1]) * ry].map((x) => x / rr).filter((t) => t > 0 && t < 1);
}

/** The middle of each stretch of `ab` between the points where `cutters` meet it (one under {@link PROBE_MIN} skipped). */
function stretches(a: Pt, b: Pt, cutters: ReadonlyArray<readonly [Pt, Pt]>): Pt[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ts = [0, 1, ...cutters.flatMap(([c, d]) => meets(a, b, c, d))].sort((x, y) => x - y);
  const out: Pt[] = [];
  for (let i = 1; i < ts.length; i++) {
    const t0 = ts[i - 1] as number;
    const t1 = ts[i] as number;
    if ((t1 - t0) * len < PROBE_MIN) continue;
    const t = (t0 + t1) / 2;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

const edgesOf = (r: readonly Pt[]): Array<readonly [Pt, Pt]> =>
  r.map((p, i) => [p, r[(i + 1) % r.length] as Pt] as const);

/**
 * Whether `ring` lies wholly within `region` (the union of its polygons, each less its holes), its
 * boundary included: the storey joint stops a wall only where slab covers its whole footprint,
 * never across a notch of the storey above or a void between slab corners. Exact up to
 * {@link PROBE_MIN}:
 * 1. the ring's boundary: every vertex, and the middle of every stretch of its edges between the
 *    points where a region edge meets them, lies in or on some polygon and not strictly in its holes;
 * 2. its inside: every stretch of a region edge strictly inside the ring has the region on both
 *    sides ({@link PROBE_OFF} off it). An edge two polygons share does; the edge of a gap, or of a
 *    hole wholly inside the ring, does not.
 */
export function coveredBy(ring: readonly Pt[], region: readonly Polygon[]): boolean {
  if (region.length === 0 || ring.length < 3) return false;
  const inRegion = (p: Pt): boolean =>
    region.some((s) => where(p, s.outer) !== false && !(s.holes ?? []).some((h) => where(p, h) === true));
  const ringEdges = edgesOf(ring);
  const regionEdges = region.flatMap((s) => [s.outer, ...(s.holes ?? [])].flatMap(edgesOf));
  for (const [a, b] of ringEdges) {
    if (!inRegion(a)) return false;
    if (!stretches(a, b, regionEdges).every(inRegion)) return false;
  }
  for (const [a, b] of regionEdges) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len === 0) continue;
    const nx = (-(b[1] - a[1]) / len) * PROBE_OFF;
    const ny = ((b[0] - a[0]) / len) * PROBE_OFF;
    for (const m of stretches(a, b, ringEdges)) {
      if (where(m, ring) !== true) continue;
      if (!inRegion([m[0] + nx, m[1] + ny]) || !inRegion([m[0] - nx, m[1] - ny])) return false;
    }
  }
  return true;
}
