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
import type { Assumption, Floor, Level, Polygon, Pt, Ring3, Wall } from "../scene3d/types.js";
import { rect, tidyRings, where } from "./extrude.js";
import { BoxIndex, rectReader, ringReader, SnapPoints } from "./plan-index.js";
import { DEFAULT_CURVE_TOL_MM } from "../curves.js";

/** Micrometres in a millimetre. */
const MM = 1000;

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

export const boxOf = (r: readonly Pt[]): Rect =>
  r.reduce<Rect>(
    ([x0, y0, x1, y1], [x, y]) => [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)],
    [Infinity, Infinity, -Infinity, -Infinity],
  );

const inside = (a: Rect, b: Rect): boolean => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];

/** Whether `room` lies in (or on) one of `rings`: its vertices and edge midpoints, and no ring vertex strictly inside it. */
function covered(room: readonly Pt[], rings: readonly Ring3[]): boolean {
  const probes = room.flatMap((p, i) => {
    const q = room[(i + 1) % room.length] as Pt;
    return [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as Pt];
  });
  const own = boxOf(room);
  return rings.some(
    (r) =>
      inside(own, boxOf(r)) && probes.every((p) => where(p, r) !== false) && !r.some((p) => where(p, room) === true),
  );
}

/** Whether `room` and every ring are apart: no vertex of either strictly inside the other. */
function apart(room: readonly Pt[], rings: readonly Ring3[]): boolean {
  if (rings.length === 0) return true;
  const inRoom = ringReader(room);
  const [x0, y0, x1, y1] = boxOf(room);
  return rings.every((r) => {
    const b = boxOf(r);
    if (b[0] >= x1 || b[2] <= x0 || b[1] >= y1 || b[3] <= y0) return true;
    const inRing = ringReader(r);
    return room.every((p) => inRing(p) !== true) && r.every((p) => inRoom(p) !== true);
  });
}

/**
 * What laying one storey's slab may spend: a rectangle or a corner read for a piece of a room counts as one. A room
 * with 300 teeth of different depths and two rooms over it take about half of it.
 */
export const MAX_SLAB_REGION_WORK = 100_000_000;

/**
 * `whole` less each of `taken` in turn, in the order that gives; `undefined` once `pay` refuses. A piece is followed
 * to its end before the next, and hands on only the rectangles that overlap it: one large room over many small
 * rectangles would otherwise read all its pieces again for each of them.
 */
function rectLess(whole: Rect, taken: readonly Rect[], pay: (n: number) => boolean): Rect[] | undefined {
  const out: Rect[] = [];
  const open: Array<{ piece: Rect; by: readonly Rect[]; from: number }> = [{ piece: whole, by: taken, from: 0 }];
  for (let at = open.pop(); at; at = open.pop()) {
    const { piece, by, from } = at;
    if (!pay(1 + by.length - from)) return undefined;
    const left: Rect[] = [];
    for (let k = from; k < by.length; k++) {
      const t = by[k] as Rect;
      if (t[0] < piece[2] && piece[0] < t[2] && t[1] < piece[3] && piece[1] < t[3]) left.push(t);
    }
    const first = left[0];
    if (!first) out.push(piece);
    else for (const p of rectMinus(piece, first).reverse()) open.push({ piece: p, by: left, from: 1 });
  }
  return out;
}

/** What making a ring to compare a room with costs, against reading one corner. Measured. */
const RING_WORK = 40;

/** What of a slab lies in a box: one of its rectangles, or a `ring`, of the outline or of a room `added` whole. */
interface Laid {
  box: Rect;
  ring?: Ring3;
  added?: true;
}

/**
 * The slab's region on a storey: the wall outline's rings, then each room's part outside them
 * (declaration order), as polygons ready for the voids. Each room reads only what of the slab lies near it, and pays
 * before it reads: the first that {@link MAX_SLAB_REGION_WORK} does not reach to fit in, and every one after it, is
 * added whole, with a row.
 */
export function slabRegion(footprint: readonly Ring3[], floors: readonly Floor[], ledger: Assumption[]): Polygon[] {
  const out: Polygon[] = footprint.map((r) => ({ outer: [...r] }));
  const exact = footprint.every(rectilinear);
  let left = MAX_SLAB_REGION_WORK;
  let spent = false;
  const pay = (n: number): boolean => {
    spent ||= n > left;
    if (!spent) left -= n;
    return !spent;
  };
  const laid = new BoxIndex<Laid>(pay);
  for (const ring of footprint) laid.add({ box: boxOf(ring), ring });
  if (exact) for (const box of footprint.flatMap(rectsOf)) laid.add({ box });
  const cornersIn = (rings: readonly Ring3[]): number => rings.reduce((n, r) => n + r.length, 0);
  /** A room's rectangles less those of the slab `near` it, `undefined` when the allowance does not reach. */
  const fitted = (room: readonly Pt[], near: readonly Laid[]): Rect[] | undefined => {
    // `rectsOf` reads every corner for each of its bands.
    if (!pay(room.length) || !pay(4 * room.length * new Set(room.map((p) => p[1])).size)) return undefined;
    // Only what overlaps a rectangle takes any of it: the rest of the slab is passed over.
    const rects = near.flatMap((l) => (l.ring ? [] : [l.box]));
    const meeting = rectReader(rects, boxOf(room), pay);
    const pieces: Rect[] = [];
    for (const r of rectsOf(room)) {
      const by = meeting(r);
      const some = by && rectLess(r, by, pay);
      if (!some) return undefined;
      for (const p of some) pieces.push(p);
    }
    return pieces;
  };
  for (const f of floors) {
    const room = f.polygon.outer;
    const unsplit = (why = "room overlaps the outline or an earlier room: added whole"): void => {
      ledger.push({
        kind: "slab",
        id: f.id,
        field: "union",
        value: why,
        provenance: "default",
        rule: "slab-room-unsplit",
      });
    };
    const whole = (): void => {
      out.push({ outer: [...room] });
      if (!spent) laid.add({ box: boxOf(room), ring: room, added: true });
    };
    const box = boxOf(room);
    const near = spent ? undefined : laid.near(box);
    if (near && exact && rectilinear(room)) {
      const pieces = fitted(room, near);
      if (pieces) {
        for (const p of pieces) {
          laid.add({ box: p });
          out.push(rectPolygon(p));
        }
        // Exact against every rectangle; an earlier room added whole is not one of them.
        const added = near.flatMap((l) => (l.added && l.ring ? [l.ring] : []));
        const checked = added.length === 0 || pay(pieces.length * cornersIn(added));
        if (!checked) unsplit("not compared with an earlier room added whole: past the limit on the work");
        else if (!pieces.every((p) => apart(rectPolygon(p).outer, added))) unsplit();
        continue;
      }
    } else if (near) {
      // Against everything already in the slab near the room: the outline, the rooms added whole and the exact
      // rectangles (red-team round 1: a room over an earlier room's rectangles was added unledgered). What could
      // cover the room is read whole for each of its corners and edges; for the rest a corner costs no more than its
      // share of the bands of `ringReader`.
      const band = Math.ceil(Math.sqrt(room.length));
      const work = near.reduce((n, l) => {
        const corners = l.ring?.length ?? 4;
        return n + RING_WORK + room.length + corners * (1 + band + (inside(box, l.box) ? 3 * room.length : 0));
      }, 0);
      if (pay(work)) {
        const others = near.map((l) => l.ring ?? rectPolygon(l.box).outer);
        if (covered(room, others)) continue;
        if (!apart(room, others)) unsplit();
        whole();
        continue;
      }
    }
    unsplit("room not fitted to the slab, added whole: past the limit on the work");
    whole();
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
 * `pay` is asked before each round over the edges, with their number; once it refuses, the answer is `false`.
 */
export function coveredBy(
  ring: readonly Pt[],
  region: readonly Polygon[],
  pay: (n: number) => boolean = () => true,
): boolean {
  if (region.length === 0 || ring.length < 3) return false;
  const ringEdges = edgesOf(ring);
  const regionEdges = region.flatMap((s) => [s.outer, ...(s.holes ?? [])].flatMap(edgesOf));
  const inRegion = (p: Pt): boolean =>
    pay(regionEdges.length) &&
    region.some((s) => where(p, s.outer) !== false && !(s.holes ?? []).some((h) => where(p, h) === true));
  for (const [a, b] of ringEdges) {
    if (!inRegion(a) || !pay(regionEdges.length)) return false;
    if (!stretches(a, b, regionEdges).every(inRegion)) return false;
  }
  for (const [a, b] of regionEdges) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len === 0) continue;
    if (!pay(ring.length)) return false;
    const nx = (-(b[1] - a[1]) / len) * PROBE_OFF;
    const ny = ((b[0] - a[0]) / len) * PROBE_OFF;
    for (const m of stretches(a, b, ringEdges)) {
      if (!pay(ring.length)) return false;
      if (where(m, ring) !== true) continue;
      if (!inRegion([m[0] + nx, m[1] + ny]) || !inRegion([m[0] - nx, m[1] - ny])) return false;
    }
  }
  return true;
}

/** Two points this near (µm) are one, and a point this near an edge lies on it: no cut leaves a sliver. */
const SNAP_UM = 2;
/** How far off an edge (µm) a side is looked at: only its own points bound it there, so a hair will do. */
const SIDE_UM = 0.01;

/** A plan region as the slab above divides it: the part under the slab and the part clear of it. */
export interface SlabSplit {
  under: Polygon[];
  clear: Polygon[];
  /** Pieces under a slab whose wall boundary includes a tessellated chord. */
  arcUnder?: ReadonlySet<Polygon>;
}

/** The plan point where `ab` crosses `cd` at a point inside both, whichever way either is written. */
function crossing(a: Pt, b: Pt, c: Pt, d: Pt): Pt | undefined {
  const forth = (p: Pt, q: Pt): readonly [Pt, Pt] => (p[0] < q[0] || (p[0] === q[0] && p[1] < q[1]) ? [p, q] : [q, p]);
  const [p, q] = forth(a, b);
  const [r, s] = forth(c, d);
  const [dx, dy, ex, ey] = [q[0] - p[0], q[1] - p[1], s[0] - r[0], s[1] - r[1]];
  const den = dx * ey - dy * ex;
  if (den === 0) return undefined;
  const t = ((r[0] - p[0]) * ey - (r[1] - p[1]) * ex) / den;
  const u = ((r[0] - p[0]) * dy - (r[1] - p[1]) * dx) / den;
  return t > 0 && t < 1 && u > 0 && u < 1 ? [Math.round(p[0] + dx * t), Math.round(p[1] + dy * t)] : undefined;
}

/** How far along `ab` (0…1) `p` lies, when it lies on it by `off` µm and is neither of its ends. */
function onEdge(p: Pt, a: Pt, b: Pt, off: number = SNAP_UM): number | undefined {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy);
  if (Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) > off * len) return undefined;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (len * len);
  return t > 0 && t < 1 && (p[0] !== a[0] || p[1] !== a[1]) && (p[0] !== b[0] || p[1] !== b[1]) ? t : undefined;
}

/**
 * How much (whole µm) of a wall's `line` lies in `ring` or on it, and the whole length of it. Each stretch is read
 * where it is and `side` to either hand, and the most of the three counts, so an outline drawn within the wall's
 * thickness still has the wall. A point within {@link SNAP_UM} of an edge is on it, whichever way the corners of
 * a slanted wall were rounded. `charge` is asked before each scan; `undefined` when it refuses.
 */
export function lengthInside(
  line: readonly Pt[],
  side: number,
  ring: readonly Pt[],
  charge: (n: number) => boolean,
): { inside: number; length: number } | undefined {
  if (!charge(ring.length)) return undefined;
  const sides = edgesOf(ring);
  const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const within = (p: Pt): boolean =>
    where(p, ring) !== false ||
    sides.some(([c, d]) => onEdge(p, c, d) !== undefined || Math.hypot(p[0] - c[0], p[1] - c[1]) <= SNAP_UM);
  /** The length of p to q inside; `null` past the allowance. */
  const read = (p: Pt, q: Pt, len: number): number | null => {
    if (!charge(1)) return null;
    if (Math.max(p[0], q[0]) < x0 || Math.min(p[0], q[0]) > x1) return 0;
    if (Math.max(p[1], q[1]) < y0 || Math.min(p[1], q[1]) > y1) return 0;
    if (!charge(ring.length)) return null;
    const at = [0, 1];
    for (const [c, d] of sides) at.push(...meets(p, q, c, d), ...[onEdge(c, p, q)].flatMap((t) => t ?? []));
    if (!charge(at.length * ring.length)) return null;
    at.sort((x, y) => x - y);
    let run = 0;
    for (let i = 1; i < at.length; i++) {
      const [t0, t1] = [at[i - 1] as number, at[i] as number];
      const t = (t0 + t1) / 2;
      if (t1 > t0 && within([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])) run += (t1 - t0) * len;
    }
    return run;
  };
  let [inside, length] = [0, 0];
  for (let k = 1; k < line.length; k++) {
    const [p, q] = [line[k - 1] as Pt, line[k] as Pt];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len === 0) continue;
    const [nx, ny] = [(p[1] - q[1]) / len, (q[0] - p[0]) / len];
    let most = 0;
    for (const off of side > 0 ? [0, side, -side] : [0]) {
      const run = read([p[0] + nx * off, p[1] + ny * off], [q[0] + nx * off, q[1] + ny * off], len);
      if (run === null) return undefined;
      most = Math.max(most, run);
    }
    inside += most;
    length += len;
  }
  return { inside: Math.round(inside), length };
}

const keyOf = (p: Pt): string => `${p[0]},${p[1]}`;

/** Directed edges, the region on the left of each, chained into rings; `null` when one does not close. */
export function chained(edges: ReadonlyArray<readonly [Pt, Pt]>): Pt[][] | null {
  const from = new Map<string, Array<readonly [Pt, Pt]>>();
  for (const e of edges) from.set(keyOf(e[0]), [...(from.get(keyOf(e[0])) ?? []), e]);
  const rings: Pt[][] = [];
  const used = new Set<readonly [Pt, Pt]>();
  for (const start of edges) {
    if (used.has(start)) continue;
    const ring: Pt[] = [];
    let at = start;
    do {
      used.add(at);
      ring.push(at[0]);
      const back = Math.atan2(at[0][1] - at[1][1], at[0][0] - at[1][0]);
      // Where several rings meet at a point, the next edge is the first one met turning through the region.
      const turn = ([p, q]: readonly [Pt, Pt]): number => {
        const x = back - Math.atan2(q[1] - p[1], q[0] - p[0]);
        return x > 0 ? x : x + 2 * Math.PI;
      };
      const next = (from.get(keyOf(at[1])) ?? []).filter((e) => e === start || !used.has(e));
      if (next.length === 0) return null;
      at = next.reduce((best, e) => (turn(e) < turn(best) ? e : best));
    } while (at !== start);
    rings.push(ring);
  }
  return rings;
}

const area2 = (r: readonly Pt[]): number =>
  r.reduce((s, a, k) => {
    const b = r[(k + 1) % r.length] as Pt;
    const o = r[0] as Pt;
    return s + (a[0] - o[0]) * (b[1] - o[1]) - (b[0] - o[0]) * (a[1] - o[1]);
  }, 0);

/** Rings (outer counter-clockwise in plan numbers, holes the other way) as polygons; `null` when a hole has no outer. */
export function polygonsOf(rings: readonly Pt[][]): Polygon[] | null {
  const out: Polygon[] = rings.filter((r) => area2(r) > 0).map((outer) => ({ outer }));
  const holes = rings.filter((r) => area2(r) < 0);
  const homes = holes.length ? out.map((p) => ({ p, reads: ringReader(p.outer), area: area2(p.outer) })) : [];
  for (const hole of holes) {
    const home = homes
      .filter(({ reads }) => hole.every((q) => reads(q) !== false))
      .sort((a, b) => a.area - b.area)[0]?.p;
    if (!home) return null;
    home.holes = [...(home.holes ?? []), hole];
  }
  return out;
}

/** A strip's area is half its outline times its width. Chords of the same arc on two
 * storeys can differ by the scene's curve tolerance, even at the same radius. */
export const isSliver = (p: Polygon, curveTolMm = DEFAULT_CURVE_TOL_MM): boolean =>
  2 * planArea([p]) <=
  curveTolMm *
    MM *
    [p.outer, ...(p.holes ?? [])].flatMap(edgesOf).reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);

/** The plan area (µm²) of `polys`, their holes left out. */
export const planArea = (polys: readonly Polygon[]): number =>
  polys.reduce(
    (s, p) => s + Math.abs(area2(p.outer)) / 2 - (p.holes ?? []).reduce((h, r) => h + Math.abs(area2(r)) / 2, 0),
    0,
  );

/** Whether the boxes of two edges, each grown by `by`, are apart (`x0 y0 x1 y1`, four numbers an edge). */
const boxesApart = (at: Float64Array, i: number, j: number): boolean =>
  (at[4 * i] as number) > (at[4 * j + 2] as number) ||
  (at[4 * j] as number) > (at[4 * i + 2] as number) ||
  (at[4 * i + 1] as number) > (at[4 * j + 3] as number) ||
  (at[4 * j + 1] as number) > (at[4 * i + 3] as number);
const edgeBoxes = (edges: ReadonlyArray<readonly [Pt, Pt]>, by = 0): Float64Array =>
  Float64Array.from(
    edges.flatMap(([a, b]) => [
      Math.min(a[0], b[0]) - by,
      Math.min(a[1], b[1]) - by,
      Math.max(a[0], b[0]) + by,
      Math.max(a[1], b[1]) + by,
    ]),
  );

/**
 * How often the edges {@link cutUnder} splits cross one another, counted no further than past `most`. A crossing
 * splits two edges; a corner of one that lies on another, as where many run along one line, splits one: a half.
 * `met` is told, after each edge, how many others had a box that meets its own, each of which was read in full;
 * once it refuses, the answer is past any `most`.
 */
export function crossingCount(
  poly: Polygon,
  region: readonly Polygon[],
  most: number,
  met: (pairs: number) => boolean = () => true,
): number {
  const edges = (p: Polygon) => [p.outer, ...(p.holes ?? [])].flatMap(edgesOf);
  const own = edges(poly);
  const all = [...own, ...region.flatMap(edges)];
  const boxes = edgeBoxes(all, SNAP_UM / 2);
  let n = 0;
  for (let i = 0; i < all.length; i++) {
    let pairs = 0;
    for (let j = Math.max(i + 1, own.length); j < all.length; j++)
      if (!boxesApart(boxes, i, j)) {
        pairs++;
        const [[a, b], [c, d]] = [all[i] as readonly [Pt, Pt], all[j] as readonly [Pt, Pt]];
        if (crossing(a, b, c, d)) n++;
        else n += (onEdge(a, c, d) === undefined ? 0 : 0.5) + (onEdge(c, a, b) === undefined ? 0 : 0.5);
        if (n > most) return n;
      }
    if (pairs > 0 && !met(pairs)) return Infinity;
  }
  return n;
}

/**
 * `poly` cut along the edges of `region` (the union of its polygons, each less its holes): the part
 * under it and the part clear of it, which share every point of the cut. The only points added are the
 * cut's own corners: a point either outline only passes through (where two polygons of the region
 * meet, where an edge of the region ran along one of `poly`'s) is left out when it is within
 * {@link SNAP_UM} of the straight line, as a point rounded to the micrometre on a slanted wall is.
 * Both outlines are first split at one set of points, and a side is read off the outlines so split,
 * so no gap between them is ever read two ways. A clear piece no wider than 2 mm (the selected tolerance on chords) goes
 * with the part under the slab. Roof cuts keep even narrow strips. For a chimney opening
 * also bound the crossings before stretching the edges.
 * `null` when the pieces do not add up to `poly` (never a guess: the
 * caller keeps it whole and ledgers it).
 */
export function cutUnder(
  poly: Polygon,
  region: readonly Polygon[],
  mode: "slab" | "roof" | "roof-opening" = "slab",
  curveTolMm = DEFAULT_CURVE_TOL_MM,
  arcPoints?: ReadonlySet<string>,
): SlabSplit | null {
  const rings = tidyRings(poly);
  if (!rings) return null;
  const outer = rings[0] as Pt[];
  const xs = outer.map((p) => p[0]);
  const ys = outer.map((p) => p[1]);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
  const near = ([a, b]: readonly [Pt, Pt]): boolean =>
    Math.max(a[0], b[0]) >= box[0] - SNAP_UM &&
    Math.min(a[0], b[0]) <= box[2] + SNAP_UM &&
    Math.max(a[1], b[1]) >= box[1] - SNAP_UM &&
    Math.min(a[1], b[1]) <= box[3] + SNAP_UM;
  const ownRings = rings.map(edgesOf);
  const own = ownRings.flat();
  const points = new SnapPoints(
    own.map(([a]) => a),
    SNAP_UM,
  );
  /** The point already there within {@link SNAP_UM} of `p`, else `p` itself. */
  const snap = (p: Pt): Pt => points.snap(p);
  // The region's rings with every point near `poly` snapped; only the edges near it are split or cut.
  const slab = region.map((s) =>
    [s.outer, ...(s.holes ?? [])].map((r) => {
      const by = edgesOf(r).map(near);
      const at = r.map((p, k) => (by[k] || by[(k + r.length - 1) % r.length] ? snap(p) : p));
      return edgesOf(at).flatMap((e, k) => (e[0] === e[1] ? [] : [{ e, near: by[k] === true }]));
    }),
  );
  const theirs = slab.flatMap((s) => s.flatMap((r) => r.flatMap((x) => (x.near ? [x.e] : []))));
  const all = [...own, ...theirs];
  /** The points two edges cross at, for each: on both by that, however far snapping moved them. */
  const crossed = new Map<readonly [Pt, Pt], Set<Pt>>(all.map((e) => [e, new Set()]));
  // A straight edge of a simple flue can enter and leave a convex slab or board once
  // each. Thus two nearby edges per rectangular flue across a board give four crossings,
  // even when none of its corners lies on the board. Use that linear allowance for all
  // proper crossings combined: re-entry on a concavity or intersections between flues
  // can exhaust it. Count before snapping or storing either edge's split points.
  let crossings = 0;
  const boxes = edgeBoxes(all);
  for (let i = 0; i < all.length; i++)
    for (let j = Math.max(i + 1, own.length); j < all.length; j++) {
      if (boxesApart(boxes, i, j)) continue;
      const [d, e] = [all[i] as readonly [Pt, Pt], all[j] as readonly [Pt, Pt]];
      const p = crossing(...d, ...e);
      if (!p) continue;
      if (mode === "roof-opening" && ++crossings > 2 * theirs.length) return null;
      const at = snap(p);
      for (const x of [d, e]) crossed.get(x)?.add(at);
    }
  /** An edge in its stretches between the points that lie on it. */
  const chords = mode === "slab" && arcPoints ? new Map<Pt, Pt>() : undefined;
  const stretched = (e: readonly [Pt, Pt], wall = false): Array<readonly [Pt, Pt]> => {
    const [a, b] = e;
    // No point {@link onEdge} finds is farther from the edge than twice {@link SNAP_UM}.
    const on = points.near(a, b, 3 * SNAP_UM).flatMap((p) => {
      const t = onEdge(p, a, b, crossed.get(e)?.has(p) ? 2 * SNAP_UM : SNAP_UM);
      return t === undefined ? [] : [[t, p] as const];
    });
    const at = [a, ...on.sort((p, q) => p[0] - q[0]).map(([, p]) => p), b];
    // Keep the provenance of every stretch, even one between two crossings.
    const chord = wall && chords && (arcPoints?.has(keyOf(a)) || arcPoints?.has(keyOf(b)));
    return at.slice(1).map((p, k) => {
      const start = at[k] as Pt;
      if (chord) chords.set(start, p);
      return [start, p] as const;
    });
  };
  const ownSplit = ownRings.map((r) => r.flatMap((edge) => stretched(edge, true)));
  const slabSplit = slab.map((s) => s.map((r) => r.flatMap((x) => (x.near ? stretched(x.e) : [x.e]))));
  const ringOf = (es: ReadonlyArray<readonly [Pt, Pt]>): Pt[] => es.map(([a]) => a);
  const slabRings = slabSplit.map((s) => {
    const [o, ...holes] = s.map((r) => ringReader(ringOf(r)));
    return { o: o as ReturnType<typeof ringReader>, holes };
  });
  const inRegion = (p: Pt): boolean =>
    slabRings.some(({ o, holes }) => o(p) !== false && !holes.some((h) => h(p) === true));
  const [ownOuter, ...ownHoles] = ownSplit.map((r) => ringReader(ringOf(r)));
  const inPoly = (p: Pt): boolean =>
    (ownOuter as ReturnType<typeof ringReader>)(p) === true && !ownHoles.some((h) => h(p) !== false);
  /** The point beside the middle of `ab`, on its left in plan numbers (`by` > 0) or its right. */
  const beside = ([a, b]: readonly [Pt, Pt], by: number): Pt => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(a[0] + b[0]) / 2 - ((b[1] - a[1]) / len) * by, (a[1] + b[1]) / 2 + ((b[0] - a[0]) / len) * by];
  };
  const under: Array<readonly [Pt, Pt]> = [];
  const clear: Array<readonly [Pt, Pt]> = [];
  const seen = new Set<string>();
  const name = ([a, b]: readonly [Pt, Pt]): string => [keyOf(a), keyOf(b)].sort().join(" ");
  for (const e of ownSplit.flat()) {
    seen.add(name(e));
    (inRegion(beside(e, SIDE_UM)) ? under : clear).push(e);
  }
  for (const e of slabSplit.flat(2)) {
    const [a, b] = e;
    if (seen.has(name(e)) || !inPoly(beside(e, 0))) continue;
    seen.add(name(e));
    const [left, right] = [inRegion(beside(e, SIDE_UM)), inRegion(beside(e, -SIDE_UM))];
    if (left === right) continue;
    (left ? under : clear).push(e);
    (left ? clear : under).push([b, a]);
  }
  const pieces = (edges: ReadonlyArray<readonly [Pt, Pt]>): Polygon[] | null => {
    const rs = chained(edges);
    return rs && polygonsOf(rs);
  };
  let [u, c] = [pieces(under), pieces(clear)];
  if (!u || !c) return null;
  const curved = (p: Polygon) => chords?.size && p.outer.some((a, i, r) => chords.get(a) === r[(i + 1) % r.length]);
  const slivers = mode === "slab" ? c.filter((p) => isSliver(p, curved(p) ? curveTolMm : DEFAULT_CURVE_TOL_MM)) : [];
  if (u.length > 0 && slivers.length > 0) {
    // Joined to the part under the slab: the edges the two share, written once each way, go.
    const edges = [...u, ...slivers].flatMap((p) => [p.outer, ...(p.holes ?? [])].flatMap(edgesOf));
    const ways = new Set(edges.map(([a, b]) => `${keyOf(a)} ${keyOf(b)}`));
    u = pieces(edges.filter(([a, b]) => !ways.has(`${keyOf(b)} ${keyOf(a)}`)));
    c = c.filter((p) => !slivers.includes(p));
    if (!u) return null;
  }
  const corners = new Set(own.map(([a]) => keyOf(a)));
  const ringsOf = (ps: readonly Polygon[]): Pt[][] => ps.flatMap((p) => [p.outer, ...(p.holes ?? [])]);
  for (const r of ringsOf([...u, ...c]))
    r.forEach((p, k) => {
      const [a, b] = [r[(k + r.length - 1) % r.length] as Pt, r[(k + 1) % r.length] as Pt];
      if (onEdge(p, a, b) === undefined) corners.add(keyOf(p));
    });
  const tidy = (ps: readonly Polygon[], remember?: Set<Polygon>): Polygon[] => {
    const at = (r: readonly Pt[]): Pt[] => r.filter((p) => corners.has(keyOf(p)));
    return ps.map((p) => {
      const piece = { outer: at(p.outer), ...(p.holes ? { holes: p.holes.map(at) } : {}) };
      if (remember && curved(p)) remember.add(piece);
      return piece;
    });
  };
  const arcUnder = chords?.size ? new Set<Polygon>() : undefined;
  const split: SlabSplit = { under: tidy(u, arcUnder), clear: tidy(c), ...(arcUnder ? { arcUnder } : {}) };
  // Off by no more than its own edges can have moved to the points on them.
  const round = own.reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0) * SNAP_UM;
  return Math.abs(planArea(split.under) + planArea(split.clear) - planArea([poly])) <= round ? split : null;
}

/** How far (µm) from `m`, inside `rings`, the outline is along the unit direction `d`. */
function reach(m: Pt, d: Pt, rings: ReadonlyArray<readonly Pt[]>): number {
  let best = Number.POSITIVE_INFINITY;
  for (const [a, b] of rings.flatMap(edgesOf)) {
    const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
    const den = d[0] * ey - d[1] * ex;
    if (den === 0) continue;
    const t = ((a[0] - m[0]) * ey - (a[1] - m[1]) * ex) / den;
    const u = ((a[0] - m[0]) * d[1] - (a[1] - m[1]) * d[0]) / den;
    if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t);
  }
  return best;
}

/**
 * A line across a wall within this of its thickness runs square across it: the edge it is square to runs along.
 * That takes an edge up to 24.6° off the wall for one along it, as a curve's chords are.
 */
const ALONG = 1.1;

/** An edge of the storey above's wall outline: its outward normal, a wall's thickness long, and what of it leaves a ledge. */
interface Side {
  a: Pt;
  b: Pt;
  n: Pt;
  on: Array<readonly [Pt, Pt]>;
  /** The stretches of a wall's end, which leaves no ledge but where both its sides do. */
  end?: Array<readonly [Pt, Pt]>;
}

/** How far (µm) past the corner of an upper wall's end the wall below is looked at: more than a corner is rounded by. */
const BESIDE_UM = 10;

/**
 * The storey above (`region`) as a wall below it meets it (card RM9.418): the region, and past each edge of
 * its walls' outlines (`upper`) that runs along inside the wall (`polys`, `thickness` µm), the rest of the
 * wall's thickness. A 300 mm wall under a 200 mm one is all under the storey above; the 50 mm it shows past
 * the upper wall is a ledge, not a wall that could go on up to a roof beside it, but only where the upper wall stands
 * on the lower one, by half of the thinner of the two at the least. A room's edge without a wall
 * on it adds nothing: the wall below goes up beside it. Nor does an edge that crosses the wall, at 25° or more, nor
 * the end of one of the storey's `walls` that meets the wall below square on, unless the wall below stays down
 * beside that end and goes up on neither side of it, as at a corner whose other wall is thinner: a post would stand
 * up alone there. `undefined` once `pay`, asked before
 * each round over the wall's edges with their number, refuses.
 */
export function overWall(
  region: readonly Polygon[],
  upper: readonly Polygon[],
  walls: ReadonlyArray<{ footprint: readonly Polygon[]; thickness: number }>,
  polys: readonly Polygon[],
  thickness: number,
  pay: (n: number) => boolean,
): Polygon[] | undefined {
  const out: Polygon[] = [...region];
  const below = polys.map((p) => [p.outer, ...(p.holes ?? [])]);
  const wallEdges = below.flatMap((w) => w.flatMap(edgesOf));
  const [xs, ys] = [0, 1].map((k) => polys.flatMap((p) => p.outer.map((q) => q[k] as number))) as [number[], number[]];
  const box = [xs, ys].map((v) => [v.reduce((m, n) => Math.min(m, n)), v.reduce((m, n) => Math.max(m, n))] as const);
  const apart = (a: Pt, b: Pt): boolean =>
    box.some(
      ([lo, hi], k) => Math.max(a[k] as number, b[k] as number) < lo || Math.min(a[k] as number, b[k] as number) > hi,
    );
  let paid = true;
  /** Whether `ab`, facing `d`, is a wall's end: no longer than the wall is thick, with more than that behind it. */
  const isEnd = (a: Pt, b: Pt, d: Pt): boolean =>
    walls.some((w) => {
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > ALONG * w.thickness) return false;
      const m: Pt = [(a[0] + b[0]) / 2 - d[0], (a[1] + b[1]) / 2 - d[1]];
      return w.footprint.some((p) => {
        const rings = [p.outer, ...(p.holes ?? [])];
        paid &&= pay(rings.reduce((n, r) => n + r.length, 0));
        return (
          paid &&
          where(m, p.outer) === true &&
          !rings.slice(1).some((h) => where(m, h) !== false) &&
          reach(m, [-d[0], -d[1]], rings) > ALONG * w.thickness
        );
      });
    });
  /**
   * Whether the wall of the storey above behind its edge at `m`, facing `d`, stands on the wall below, which goes `on`
   * under it so far: half of the thinner of the two. One that laps it by less stands beside it, and the
   * wall below is no ledge there (card RM9.471). An outline with no wall behind the edge is taken to stand.
   */
  const standsOn = (m: Pt, d: Pt, on: number): boolean => {
    const twice = 2 * (on + SNAP_UM);
    if (twice >= thickness) return true;
    const q: Pt = [m[0] - d[0] * BESIDE_UM, m[1] - d[1] * BESIDE_UM];
    const behind = walls.filter((w) =>
      w.footprint.some((p) => {
        paid &&= pay(cornersOf([p]));
        return paid && where(q, p.outer) === true && !(p.holes ?? []).some((h) => where(q, h) !== false);
      }),
    );
    return behind.length === 0 || behind.some((w) => twice >= w.thickness);
  };
  const all = upper.map(({ outer }) => {
    const turn = Math.sign(area2(outer));
    /** Each edge's outward normal, a wall's thickness long, and the stretches of it that run along the wall. */
    const sides = edgesOf(outer).map(([a, b]): Side => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len === 0) return { a, b, n: [0, 0] as Pt, on: [] };
      const d: Pt = [((b[1] - a[1]) / len) * turn, (-(b[0] - a[0]) / len) * turn];
      if (apart(a, b)) return { a, b, n: [d[0] * thickness, d[1] * thickness] as Pt, on: [] };
      paid &&= pay(wallEdges.length);
      if (!paid) return { a, b, n: [0, 0] as Pt, on: [] };
      const end = isEnd(a, b, d);
      const cuts = wallEdges.flatMap(([c, e]) => {
        const p = crossing(a, b, c, e);
        return p ? [p] : [];
      });
      const along = (p: Pt): number => (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]);
      const at = [a, ...cuts.sort((p, q) => along(p) - along(q)), b];
      const on = at.slice(1).flatMap((q, k) => {
        const p = at[k] as Pt;
        paid &&= pay(3 * wallEdges.length);
        if (!paid) return [];
        const runs = [0.25, 0.5, 0.75].some((f) => {
          const m: Pt = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
          const wall = below.find(
            ([o, ...hs]) => where(m, o as Pt[]) === true && !hs.some((h) => where(m, h) !== false),
          );
          if (wall === undefined) return false;
          // Behind an end is the whole of its own wall, so only what lies before it is asked.
          if (end) return reach(m, d, wall) <= ALONG * thickness;
          const behind = reach(m, [-d[0], -d[1]], wall);
          return reach(m, d, wall) + behind <= ALONG * thickness && standsOn(m, d, behind);
        });
        return runs ? [[p, q] as const] : [];
      });
      return { a, b, n: [d[0] * thickness, d[1] * thickness] as Pt, on: end ? [] : on, ...(end ? { end: on } : {}) };
    });
    return { turn, sides };
  });
  const by = (p: Pt, n: Pt): Pt => [Math.round(p[0] + n[0]), Math.round(p[1] + n[1])];
  /** What the storey above covers near the wall, its ledges but for those of an end included; worked out for the first end. */
  let covers: Polygon[] | undefined;
  const coversHere = (): Polygon[] => {
    paid &&= pay(region.length + all.reduce((n, { sides }) => n + sides.length, 0));
    if (!paid) return [];
    const [[x0, x1], [y0, y1]] = box as [readonly [number, number], readonly [number, number]];
    const near = region.filter(({ outer }) => {
      const b = boxOf(outer);
      return b[0] <= x1 && b[2] >= x0 && b[1] <= y1 && b[3] >= y0;
    });
    const strips = all.flatMap(({ sides }) =>
      sides.flatMap((s) => s.on.map(([p, q]) => ({ outer: [p, q, by(q, s.n), by(p, s.n)] }))),
    );
    return [...near, ...strips];
  };
  /**
   * What the wall below does past the corner `c` of an end facing `d`, away from `from`, from there out to its face: all
   * of it stays `down` under the storey above or a ledge, some is `clear` of both (a room of the storey above ends
   * inside it), or there is `none` of it. `flanked`: the end's own side runs along
   * the wall below up to `c`; where that wall does no more than turn a corner there, nothing of it goes on either.
   */
  const beside = (c: Pt, from: Pt, d: Pt, flanked: boolean): "down" | "clear" | "none" => {
    const len = Math.hypot(c[0] - from[0], c[1] - from[1]);
    const t: Pt = [(c[0] - from[0]) / len, (c[1] - from[1]) / len];
    const m: Pt = [c[0] + (t[0] + d[0]) * BESIDE_UM, c[1] + (t[1] + d[1]) * BESIDE_UM];
    paid &&= pay(wallEdges.length);
    const wall = below.find(([o, ...hs]) => where(m, o as Pt[]) === true && !hs.some((h) => where(m, h) !== false));
    if (!paid || !wall || (flanked && reach(m, t, wall) <= ALONG * thickness)) return "none";
    covers ??= coversHere();
    const far = reach(m, d, wall);
    const cutters = covers.flatMap((p) => [p.outer, ...(p.holes ?? [])].flatMap(edgesOf));
    paid &&= pay(cutters.length);
    if (!paid) return "none";
    const out = stretches(m, [m[0] + d[0] * far, m[1] + d[1] * far], cutters);
    paid &&= pay(out.length * cutters.length);
    if (!paid) return "none";
    const over = covers;
    const isDown = (q: Pt): boolean =>
      over.some((p) => where(q, p.outer) !== false && !(p.holes ?? []).some((h) => where(q, h) === true));
    return out.every(isDown) ? "down" : "clear";
  };
  for (const { sides } of all) {
    const held = sides.map((s, k): boolean => {
      if (!s.end?.length) return false;
      const [prev, next] = [sides[(k + sides.length - 1) % sides.length], sides[(k + 1) % sides.length]] as [
        Side,
        Side,
      ];
      const d: Pt = [s.n[0] / thickness, s.n[1] / thickness];
      const [before, after] = [prev.on.some(([, q]) => q === s.a), next.on.some(([p]) => p === s.b)];
      const at = [beside(s.a, s.b, d, before), beside(s.b, s.a, d, after)];
      return at.includes("down") && !at.includes("clear");
    });
    sides.forEach((s, k) => {
      if (held[k]) s.on = s.end ?? [];
    });
  }
  for (const { turn, sides } of all) {
    sides.forEach((s, k) => {
      for (const [p, q] of s.on) out.push({ outer: [p, q, by(q, s.n), by(p, s.n)] });
      // Round a corner both of whose sides run along the wall, out to where the two strips' far edges meet.
      const t = sides[(k + 1) % sides.length] as (typeof sides)[number];
      if (!s.on.some(([, q]) => q === s.b) || !t.on.some(([p]) => p === t.a)) return;
      const dot = (s.n[0] * t.n[0] + s.n[1] * t.n[1]) / (thickness * thickness);
      if ((s.n[0] * t.n[1] - s.n[1] * t.n[0]) * turn <= 0 || dot < -0.9) return;
      const mitre: Pt = [(s.n[0] + t.n[0]) / (1 + dot), (s.n[1] + t.n[1]) / (1 + dot)];
      out.push({ outer: [s.b, by(s.b, s.n), by(s.b, mitre), by(s.b, t.n)] });
    });
  }
  return paid ? out : undefined;
}

/** A piece longer than this many times its wall's thickness, corner to corner, is a stretch of wall, not a post. */
export const POST_REACH = 3;
/** How far (µm) a piece reaches, corner to corner of its box. */
export const extentOf = ({ outer }: Polygon): number => {
  const [x0, y0, x1, y1] = boxOf(outer);
  return Math.hypot(x1 - x0, y1 - y0);
};
/** Do two boxes come within `by` µm of each other? */
export const boxesNear = (a: readonly number[], b: readonly number[], by: number): boolean =>
  (a[0] as number) <= (b[2] as number) + by &&
  (a[2] as number) >= (b[0] as number) - by &&
  (a[1] as number) <= (b[3] as number) + by &&
  (a[3] as number) >= (b[1] as number) - by;
/** The corners of `ps`, holes included: what reading them all takes. */
export const cornersOf = (ps: readonly Polygon[]): number =>
  ps.reduce((n, p) => n + p.outer.length + (p.holes ?? []).reduce((m, h) => m + h.length, 0), 0);
/** Two walls less than this apart in direction (as a sine) run on as one: about 1.7 degrees. */
const SAME_WAY = 0.03;

/** What of the walls that take their height from the storey is clear of the storey above, and what of them stays down. */
export interface ClearWall {
  plan: readonly Polygon[];
  thickness: number;
  down: readonly Polygon[];
  free: readonly Polygon[];
}

/** A wall seen from its faces: its centreline through `at`, its unit direction and half its thickness. */
interface Arm {
  at: Pt;
  u: Pt;
  half: number;
}

/** Two arms of a lower corner, and what of the plan round it is no more than that corner. */
interface Corner {
  at: Pt;
  arms: readonly [Arm, Arm];
  /** How far from `at` two walls cut off square can leave anything beside them. */
  far: number;
}

/**
 * The corners `walls` turn under the storey above: where two of them, or two runs of one, meet at an angle and both go
 * on under it. A run is read from a wall's two faces, a thickness apart; a piece no longer than the wall is thick has
 * no direction of its own. `under` says whether a point lies in a wall below and under the storey above.
 */
function cornersUnder(
  walls: readonly ClearWall[],
  near: (e: readonly [Pt, Pt]) => boolean,
  under: (q: Pt) => boolean,
  pay: (n: number) => boolean,
): Corner[] {
  const lines: Arm[] = [];
  const dot = (a: Pt, b: Pt): number => a[0] * b[0] + a[1] * b[1];
  const cross = (a: Pt, b: Pt): number => a[0] * b[1] - a[1] * b[0];
  for (const { plan, thickness } of walls) {
    if (!pay(cornersOf(plan))) return [];
    const edges = plan
      .flatMap((p) => [p.outer, ...(p.holes ?? [])].flatMap(edgesOf))
      .filter((e) => Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]) > MM && near(e));
    if (!pay(edges.length ** 2)) return [];
    edges.forEach((e, i) => {
      const len = Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]);
      const u: Pt = [(e[1][0] - e[0][0]) / len, (e[1][1] - e[0][1]) / len];
      for (const f of edges.slice(i + 1)) {
        const [a, b] = f.map((q): Pt => [q[0] - e[0][0], q[1] - e[0][1]]) as [Pt, Pt];
        const [off, end] = [cross(u, a), cross(u, b)];
        if (Math.abs(Math.abs(off) - thickness) > MM || Math.abs(end - off) > MM) continue;
        const run = Math.min(len, Math.max(dot(u, a), dot(u, b))) - Math.max(0, Math.min(dot(u, a), dot(u, b)));
        if (run <= thickness) continue;
        const at: Pt = [e[0][0] - (u[1] * off) / 2, e[0][1] + (u[0] * off) / 2];
        // The two faces of one wall can be in several stretches.
        const same = (l: Arm): boolean =>
          Math.abs(cross(l.u, u)) < 1e-3 && Math.abs(cross(l.u, [at[0] - l.at[0], at[1] - l.at[1]])) <= MM;
        if (!lines.some(same)) lines.push({ at, u, half: thickness / 2 });
      }
    });
  }
  const out: Corner[] = [];
  if (!pay(lines.length ** 2)) return [];
  lines.forEach((l, i) => {
    for (const m of lines.slice(i + 1)) {
      const sine = cross(l.u, m.u);
      if (Math.abs(sine) <= SAME_WAY) continue;
      const s = cross([m.at[0] - l.at[0], m.at[1] - l.at[1]], m.u) / sine;
      const at: Pt = [l.at[0] + l.u[0] * s, l.at[1] + l.u[1] * s];
      // Where the corner itself is clear, the storey above is cut back from it, and the wall there goes up.
      if (!under(at)) continue;
      const half = Math.max(l.half, m.half);
      for (const a of [1, -1])
        for (const b of [1, -1]) {
          const ways = [
            [l.u[0] * a, l.u[1] * a],
            [m.u[0] * b, m.u[1] * b],
          ] as [Pt, Pt];
          // The mitre of the inner faces, and never less than the corner of a square end is from the walls' own.
          const along = half * Math.max(Math.SQRT2, (1 + dot(...ways)) / Math.abs(sine));
          const goesOn = ([x, y]: Pt): boolean => under([at[0] + x * (along + MM), at[1] + y * (along + MM)]);
          if (!ways.every(goesOn)) continue;
          out.push({
            at,
            arms: [
              { at, u: ways[0], half: l.half },
              { at, u: ways[1], half: m.half },
            ],
            far: Math.hypot(along, half),
          });
        }
    }
  });
  return out;
}

/** Whether `q` lies in the corner itself: between the outer faces up to where they meet, or in a wall's square end. */
function inCorner({ at, arms, far }: Corner, q: Pt): boolean {
  const d: Pt = [q[0] - at[0], q[1] - at[1]];
  if (Math.hypot(...d) > far + MM) return false;
  const across = arms.map(({ u }) => u[0] * d[1] - u[1] * d[0]) as [number, number];
  const [a, b] = arms;
  // The other arm lies to the left of the first, or to its right: the outer face is on the other side.
  const turn = Math.sign(a.u[0] * b.u[1] - a.u[1] * b.u[0]);
  if (-turn * across[0] <= a.half + MM && turn * across[1] <= b.half + MM) return true;
  return arms.some(
    ({ u, half }, k) => Math.abs(across[k] as number) <= half + MM && u[0] * d[0] + u[1] * d[1] >= -half - MM,
  );
}

/**
 * Whether `piece`, one of a wall's `free` pieces, would stand up alone past the storey above: a post at a corner of
 * the storey above, where its two walls are cut off square and the wall below turns round them. With the free pieces
 * it adjoins it is small, a wall that stays down is beside it, and all of it lies in one corner that the walls below
 * turn under that storey (`cornersUnder`): a wall that runs on past the storey above, ends past it or turns away from
 * it there leaves that corner. `walls` are those near it, its own first. `pay` is asked before each reading of their
 * edges with the number of them; once it refuses, nothing is a post.
 */
export function isPost(piece: Polygon, walls: readonly ClearWall[], pay: (n: number) => boolean): boolean {
  const reach = POST_REACH * (walls[0]?.thickness ?? 0);
  if (extentOf(piece) > reach) return false;
  if (!pay(walls.reduce((n, w) => n + cornersOf(w.plan) + cornersOf(w.down) + cornersOf(w.free), 0))) return false;
  const box = boxOf(piece.outer);
  const near = (ps: readonly Polygon[]): Polygon[] => ps.filter(({ outer }) => boxesNear(boxOf(outer), box, reach));
  const here = walls.map((w) => ({ plan: near(w.plan), down: near(w.down), free: near(w.free) }));
  const ringsOf = (p: Polygon): Ring3[] => [p.outer, ...(p.holes ?? [])];
  const cutters = here.flatMap((w) => [...w.plan, ...w.down, ...w.free].flatMap(ringsOf)).flatMap(edgesOf);
  const within = (q: Pt, p: Polygon): boolean =>
    where(q, p.outer) !== false && !(p.holes ?? []).some((h) => where(q, h) === true);
  let joined = false;
  const group = new Set([piece]);
  for (const own of group) {
    if (own.holes?.length) return false;
    const turn = Math.sign(area2(own.outer));
    for (const [a, b] of edgesOf(own.outer)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [dx, dy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      if (!pay(cutters.length)) return false;
      const beside = stretches(a, b, cutters).map(
        (m): Pt => [m[0] + dy * turn * BESIDE_UM, m[1] - dx * turn * BESIDE_UM],
      );
      if (!pay(beside.length * cutters.length)) return false;
      for (const q of beside) {
        if (!here.some((w) => w.plan.some((p) => within(q, p)))) continue;
        // What is in a wall and in none of its free pieces stays down, a sliver left with them included.
        const next = here.flatMap((w) => w.free).find((p) => within(q, p));
        if (next) group.add(next);
        else joined = true;
      }
    }
    if (extentOf({ outer: [...group].flatMap((p) => p.outer) }) > reach) return false;
  }
  if (!joined) return false;
  const under = (q: Pt): boolean =>
    pay(cutters.length) &&
    here.some((w) => w.plan.some((p) => within(q, p))) &&
    here.some((w) => w.down.some((p) => within(q, p)));
  // Both faces of a wall: at a sharp corner the inner ones begin a mitre further in, nearly four walls' thickness from
  // the point (card RM9.471).
  const beside = (e: readonly [Pt, Pt]): boolean => boxesNear(boxOf(e), box, 2 * reach);
  const corners = cornersUnder(
    here.map((w, k) => ({ ...w, thickness: walls[k]?.thickness ?? 0 })),
    beside,
    under,
    pay,
  );
  return corners.some((c) => [...group].every((p) => p.outer.every((q) => inCorner(c, q))));
}

export const inRing = (p: Pt, r: readonly Pt[]): boolean => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i] as Pt;
    const b = r[j] as Pt;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};

/** `ring` as a Rect when it is exactly an axis-aligned rectangle, else null. */
function asRect(ring: readonly Pt[]): Rect | null {
  if (ring.length !== 4) return null;
  const xs = [...new Set(ring.map((p) => p[0]))];
  const ys = [...new Set(ring.map((p) => p[1]))];
  if (xs.length !== 2 || ys.length !== 2) return null;
  const axis = ring.every((p, i) => {
    const q = ring[(i + 1) % 4] as Pt;
    return p[0] === q[0] || p[1] === q[1];
  });
  return axis ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : null;
}

/** Whether the closed rectangle `r` overlaps `ring`'s interior at all (a corner inside, or crossing). */
function rectTouches(r: Rect, ring: readonly Pt[]): boolean {
  const corners: Pt[] = [
    [r[0], r[1]],
    [r[2], r[1]],
    [r[2], r[3]],
    [r[0], r[3]],
  ];
  if (corners.some((c) => inRing(c, ring))) return true;
  return ring.some((p) => p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3]);
}

/**
 * A plan region less this storey's voids, as prism-ready polygons. An axis-aligned rectangle (most
 * rooms, many footprints) is cut exactly, so a void flush with a wall or straddling two rooms cuts
 * each one. Any other shape keeps a void as a hole only when it lies strictly inside, apart from
 * every other hole; otherwise the void is not cut there and the ledger says so (never silently).
 */
export function lessVoids(outer: readonly Pt[], voids: Level["voids"], where: string, ledger: Assumption[]): Polygon[] {
  return voidPieces(outer, voids, where, ledger)!;
}

/** Only the extra scene-side read can refuse work. Charge the cells and current
 * pieces before each pass. A refusal discards the entire preview of the slab. */
function voidPieces(
  outer: readonly Pt[],
  voids: Level["voids"],
  where: string,
  ledger: Assumption[],
  pay?: (n: number) => boolean,
): Polygon[] | null {
  if (pay && !pay(outer.length + voids.length)) return null;
  const rects = voids.map((v) => ({ id: v.id, r: [v.at[0], v.at[1], v.at[0] + v.size.w, v.at[1] + v.size.h] as Rect }));
  const box = asRect(outer);
  if (box) {
    let pieces: Rect[] = [box];
    for (const v of rects) {
      if (pay && !pay(pieces.length)) return null;
      pieces = pieces.flatMap((p) => rectMinus(p, v.r));
    }
    return pieces.map((p) => rect(p[0], p[1], p[2], p[3]));
  }
  // Each cell can scan the outline and all earlier holes. A group of k
  // cells spans at most (2k)² grid boxes for unionRing.
  if (pay && !pay(rects.length * (outer.length + rects.length))) return null;
  const holes: Pt[][] = [];
  const taken: Rect[] = [];
  const apart = (r: Rect): boolean => taken.every((t) => t[2] < r[0] || r[2] < t[0] || t[3] < r[1] || r[3] < t[1]);
  const cutCell = (v: { id: string; r: Rect }): void => {
    if (!rectTouches(v.r, outer)) return;
    const corners = rect(v.r[0], v.r[1], v.r[2], v.r[3]).outer;
    const strict =
      corners.every((c) => inRing(c, outer)) &&
      !outer.some((p) => p[0] >= v.r[0] && p[0] <= v.r[2] && p[1] >= v.r[1] && p[1] <= v.r[3]) &&
      apart(v.r);
    if (strict) {
      holes.push(corners);
      taken.push(v.r);
    } else {
      ledger.push({
        kind: "void",
        id: v.id,
        field: "cut",
        value: where,
        provenance: "default",
        rule: "void-not-cut-non-rect",
      });
    }
  };
  // A `void … polygon` arrives as its grid cells, consecutive and naming it as their `source` (card
  // SR8.1, findings SR7.28/SR7.29). Cells touching one another are no holes apart, so a cross cut
  // cell by cell lost its middle and its arms, and a stepped well cut in alternate cells left the
  // floor open. A void of several cells is cut as ONE hole, its outline (`unionRing`), when that
  // lies strictly inside, crosses no edge and stands apart from every other hole; otherwise each
  // cell is taken alone, as before. A void of one cell is taken alone.
  for (let k = 0; k < rects.length; ) {
    let end = k + 1;
    while (end < rects.length && voids[end]!.source.id === voids[k]!.source.id) end++;
    const group = rects.slice(k, end);
    k = end;
    if (pay && group.length > 1 && !pay((2 * group.length) ** 2)) return null;
    const ring = group.length > 1 ? unionRing(group.map((v) => v.r)) : null;
    if (ring) {
      if (pay && !pay(ring.length * outer.length)) return null;
      const box: Rect = [
        Math.min(...ring.map((p) => p[0])),
        Math.min(...ring.map((p) => p[1])),
        Math.max(...ring.map((p) => p[0])),
        Math.max(...ring.map((p) => p[1])),
      ];
      if (holeInside(ring, outer) && apart(box)) {
        holes.push(ring);
        taken.push(box);
        continue;
      }
    }
    for (const v of group) cutCell(v);
  }
  return [{ outer: [...outer], ...(holes.length ? { holes } : {}) }];
}

/** Whether ring `hole` lies strictly inside ring `outer`: every vertex strictly in, no vertex of `outer` in or on it, no edges meeting. */
function holeInside(hole: readonly Pt[], outer: readonly Pt[]): boolean {
  if (!hole.every((p) => where(p, outer) === true)) return false;
  if (!outer.every((p) => where(p, hole) === false)) return false;
  for (let i = 0; i < hole.length; i++) {
    const a = hole[i] as Pt;
    const b = hole[(i + 1) % hole.length] as Pt;
    for (let j = 0; j < outer.length; j++) {
      if (segmentsMeet(a, b, outer[j] as Pt, outer[(j + 1) % outer.length] as Pt)) return false;
    }
  }
  return true;
}

/** Whether closed segments `ab` and `cd` share a point. */
function segmentsMeet(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt): number => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const on = (p: Pt, q: Pt, r: Pt): boolean =>
    Math.min(p[0], q[0]) <= r[0] &&
    r[0] <= Math.max(p[0], q[0]) &&
    Math.min(p[1], q[1]) <= r[1] &&
    r[1] <= Math.max(p[1], q[1]);
  const [o1, o2, o3, o4] = [o(a, b, c), o(a, b, d), o(c, d, a), o(c, d, b)];
  if (o1 !== o2 && o3 !== o4) return true;
  return (
    (o1 === 0 && on(a, b, c)) || (o2 === 0 && on(a, b, d)) || (o3 === 0 && on(c, d, a)) || (o4 === 0 && on(c, d, b))
  );
}

/** Use the same accepted holes in the model and the slab mesh. In particular, two
 * touching rectangular voids need not both be cut from a non-rectangular outline. */
export function slabPlan(lv: Level, ledger: Assumption[], pay?: (n: number) => boolean) {
  const region = slabRegion(lv.footprint, lv.floors, ledger);
  const pieces: Polygon[] = [];
  for (const r of region) {
    const cut = voidPieces(r.outer, lv.voids, "slab", ledger, pay);
    if (!cut) return null;
    for (const part of cut) pieces.push(part);
  }
  return { region, pieces };
}

/** A neighbour can own the common side of a flue. The two contacts
 * leave two chains. Only the larger enclosure is the outside, even when
 * the empty middle has more area than the masonry. */
export function outsideChain(ring: readonly Pt[], first: number, last: number): Polygon | undefined {
  const chain = (i: number, j: number) => ({
    outer: ring.concat(ring).slice(i + 1, (j > i ? j : j + ring.length) + 1),
  });
  const a = chain(first, last);
  const b = chain(last, first);
  const outer = planArea([a]) > planArea([b]) ? a : b;
  if (outer.outer.length >= 3 && planArea([outer]) > planArea([{ outer: [...ring] }])) return outer;
  return;
}

/** A room can be drawn to the centreline of the common wall. Extend
 * just the missing side to it for the room test, never for a roof cut. */
export function toCentre({ outer }: Polygon, thickness: number): Polygon {
  const a = outer[0] as Pt;
  const b = outer[outer.length - 1] as Pt;
  const [dx, dy] = [a[0] - b[0], a[1] - b[1]];
  const len = Math.hypot(dx, dy);
  if (!len) return { outer };
  const along = ([x, y]: Pt): Pt => [
    x + Math.round((dy * thickness) / (2 * len)),
    y - Math.round((dx * thickness) / (2 * len)),
  ];
  return { outer: [...outer, along(b), along(a)] };
}

function sharedLoop(ring: Pt[], neighbour: Pt[]): Polygon | undefined {
  for (const [i, a] of neighbour.entries()) {
    const edge = [a, neighbour[(i + 1) % neighbour.length] as Pt];
    const on = ring.map((p) => where(p, edge) === null);
    const contacts = on.flatMap((touch, k) => (touch && on[(k + 1) % ring.length] ? [k] : []));
    if (contacts.length !== 2) continue;
    const loop = outsideChain(ring, contacts[0] as number, contacts[1] as number);
    if (loop) return loop;
  }
  return;
}

type Meter = { charge(n: number): boolean };

/** An exterior flue has another exterior ring around it. The building
 * shell itself cannot supply the missing side of a flue. */
export function nestedExterior(w: Wall, lv: Level, cuts: Meter): boolean | undefined {
  const piece = w.footprint[0];
  if (!piece || !cuts.charge(lv.walls.length)) return;
  for (const other of lv.walls) {
    const p = other.footprint[0];
    if (other === w || other.category !== "exterior" || p?.holes?.length !== 1) continue;
    const nested = stackCovers(piece.outer, { outer: p.holes[0] as Pt[] }, cuts);
    if (nested !== false) return nested;
  }
  return false;
}

/** Follow the missing sides back to a closed stack. Two open walls
 * alone cannot establish a chimney. No recursion on the length of a row. */
export function sharedStack(
  w: Wall,
  lv: Level,
  cuts: Meter,
): { plan: Polygon; on: string; reason: string } | undefined {
  let next = w;
  const seen = new Set<Wall>();
  let first: { plan: Polygon; on: string; reason: string } | undefined;
  while (cuts.charge(1 + lv.walls.length) && !seen.has(next)) {
    seen.add(next);
    const piece = next.footprint[0];
    if (!piece) return;
    if (piece.holes?.length === 1) return first;
    if (!cuts.charge(piece.outer.length)) return;
    const bounds = boxOf(piece.outer);
    let owner: Wall | undefined;
    for (const other of lv.walls) {
      const p = other.footprint[0];
      if (seen.has(other) || !other.heightAuthored || other.cuts.length || other.footprint.length !== 1 || !p) continue;
      if ((p.holes?.length ?? 0) > 1) continue;
      // Sharing a side requires touching boxes. Distant low partitions
      // should cost a scan, never a full comparison of their edges.
      if (!cuts.charge(p.outer.length)) return;
      if (!boxesNear(bounds, boxOf(p.outer), 0)) continue;
      if (!cuts.charge((piece.outer.length + p.outer.length) ** 2)) return;
      const loop = sharedLoop(piece.outer, p.outer);
      if (!loop) continue;
      if (other.category === "exterior") {
        const nested = nestedExterior(other, lv, cuts);
        if (nested === undefined) return;
        if (!nested) continue;
      }
      if (!cuts.charge(lv.floors.length + loop.outer.length)) return;
      const enclosure = toCentre(loop, other.thickness);
      first ??= { plan: loop, on: other.id, reason: "shared wall leaves no independent loop" };
      for (const f of lv.floors) {
        const room = stackCovers(f.polygon.outer, enclosure, cuts);
        if (room === undefined) return { ...first, reason: "room check exceeds geometry budget" };
        if (room) return;
      }
      owner = other;
      break;
    }
    if (!owner) return;
    next = owner;
  }
  return;
}

/** Keep the original edge-pair reservation for a stack check. A comb can need
 * more than that: pay for every further stretch before asking about it. */
export function stackCovers(ring: Pt[], plan: Polygon, cuts: Meter): boolean | undefined {
  const edges = ring.length + plan.outer.length;
  if (!cuts.charge(edges ** 2)) return;
  let left = edges ** 2 - edges;
  let paid = true;
  const covered = coveredBy(ring, [plan], (n) => {
    if (left < n) paid = cuts.charge(n - left);
    left = Math.max(0, left - n);
    return paid;
  });
  return paid ? covered : undefined;
}
