/**
 * Which drawn ground is closed off from the street: whether a door onto a lawn is a way in
 * (card RM1.3e, ruling RM-D438).
 *
 * **What closes ground.** The lines of the kinds whose `barrier` facet is set (a `wall`, a `fence`)
 * and the edge of visible `water`. A fixture whose catalogue entry says `passage` (a `garden_gate`)
 * opens the barriers that are not walls and run along its leaf inside its footprint. A door or cased
 * opening with no room on either side (one in a garden wall) opens its wall. A gap narrower than a
 * body ({@link MIN_GAP_MM}) is no way through. Ground nobody drew is not closed: a person may cross it.
 *
 * **When a door loses its way in.** The storey draws a street or a path (a surface whose kind is a
 * `route`: `paving`, `driveway`, `gravel`), the door opens onto drawn ground, and the barriers shut
 * that ground in, all round, in a region where no route is seen. The unbounded region is never
 * closed: past the drawing's edge nothing is known. A storey with no route drawn has no closed ground.
 *
 * **How.** Every surface edge and barrier is cut at every other, which divides the plane into faces.
 * Faces that share a piece no barrier stands on are one region. Exact on straight edges; an arc is
 * walked as chords within a quarter of its wall's thickness. The surface seen in a face is the topmost
 * one, the reading `unwalkableGroundAt` has. The work is counted before it is done
 * ({@link MAX_GROUND_WORK}); past the cap no ground is closed, so every door is read as it always was.
 */

import type { Point } from "../ast.js";
import { backEdgeForRotate } from "../fixture-orientation.js";
import { fixtureSpec } from "../fixtures-catalog.js";
import { kindsWith } from "../elements/facets.js";
import { groundRoute, groundWalkable, outdoorRing } from "../elements/outdoor.js";
import { segmentLength, segmentPointAlong, segmentsOfWall, type WallLike, wallFaceProbes } from "../geometry.js";
import type { BBox } from "../geometry/rect.js";
import { pointInPolygon, polygonBounds } from "../geometry/polygon.js";
import type { RDoor, RFurniture, ROpening, ROutdoor, RRoom, ResolvedElement, ResolvedPlan } from "../ir.js";
import { pointInRoomBox, roomBox } from "./rooms.js";

/** What the access graph reads off a storey's ground. */
export interface StoreyGround {
  /** The `outdoor` surfaces, in element (draw) order. */
  readonly outdoors: readonly ROutdoor[];
  /**
   * The closed ground `p` lies on, named by the first of its surfaces in element order, or
   * `undefined` where the ground is open, undrawn, a balcony, water, or not read (past the cap).
   */
  closedAt(p: Point): string | undefined;
}

export const NO_GROUND: StoreyGround = { outdoors: [], closedAt: () => undefined };

/** A gap a body does not fit through (mm): twice `DEFAULT_BODY_RADIUS_MM`, the body the circulation
 *  walk uses (`src/analyze/nav-grid.ts`, not imported: it reads the access graph's own module). */
export const MIN_GAP_MM = 600;

/** The most work (pair tests, side probes and ray reads, counted) one storey's ground may cost. */
export const MAX_GROUND_WORK = 1_000_000;

/** Two points this near (mm) are one corner. */
const SNAP_MM = 0.01;
/** How far (mm) off a piece its two sides are probed. */
const SIDE_MM = 0.05;

interface Seg {
  a: Point;
  b: Point;
  /** A person cannot cross it. */
  bar: boolean;
  /** A wall's half thickness, which its face stands off this line; 0 for the rest. */
  half: number;
  /** The wall it is part of, which a door in it opens. */
  wallId?: string;
}

const memo = new WeakMap<ResolvedPlan, StoreyGround>();
const uses = { work: 0 };

/** The work the grounds measured since the last call counted (for the bound's test). */
export function takeGroundWork(): number {
  const n = uses.work;
  uses.work = 0;
  return n;
}

/** One storey's ground, measured on the first question that needs it. */
export function storeyGroundOf(ir: ResolvedPlan): StoreyGround {
  let g = memo.get(ir);
  if (g) return g;
  const outdoors = ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor");
  if (!outdoors.some((o) => groundRoute(o.surface))) g = { outdoors, closedAt: () => undefined };
  else {
    const surfaces = outdoors.map((o) => {
      const ring = outdoorRing(o);
      return { o, ring, box: polygonBounds(ring) };
    });
    let regions: ((p: Point) => string | undefined) | undefined;
    const known = new Map<string, string | undefined>();
    g = {
      outdoors,
      closedAt(p) {
        const key = `${p.x},${p.y}`;
        if (known.has(key)) return known.get(key);
        const top = topmost(surfaces, p);
        let id: string | undefined;
        // A door onto a route is on the way in; onto a balcony or water, another rule reads it.
        if (top !== undefined && isPlainGround(surfaces[top]!.o)) {
          regions ??= closedRegions(ir, surfaces);
          id = regions(p);
        }
        known.set(key, id);
        return id;
      },
    };
  }
  memo.set(ir, g);
  return g;
}

interface Surface {
  o: ROutdoor;
  ring: Point[];
  box: BBox;
}

const isPlainGround = (o: ROutdoor): boolean =>
  groundWalkable(o.surface) && !groundRoute(o.surface) && o.surface !== "balcony";

/** The index of the last-drawn surface that holds `p`. */
function topmost(surfaces: readonly Surface[], p: Point): number | undefined {
  for (let i = surfaces.length - 1; i >= 0; i--) {
    const { box, ring } = surfaces[i]!;
    if (p.x < box.x || p.x > box.x + box.w || p.y < box.y || p.y > box.y + box.h) continue;
    if (pointInPolygon(p.x, p.y, ring)) return i;
  }
  return undefined;
}

/** The kinds a person cannot cross the line of (`KIND_FACETS.barrier`); each is a run of points. */
const BARRIERS: ReadonlySet<string> = /* @__PURE__ */ new Set(kindsWith("barrier"));
const lineOf = (e: ResolvedElement): WallLike => e as unknown as WallLike;

/** The storey's barriers, after its gates and garden-wall doors opened them. */
function barriers(ir: ResolvedPlan): Seg[] {
  const lines: Array<{ el: WallLike; thickness: number; wall: boolean }> = ir.walls.map((w) => ({
    el: w,
    thickness: w.thickness,
    wall: true,
  }));
  for (const e of ir.elements)
    if (e.kind !== "wall" && BARRIERS.has(e.kind)) lines.push({ el: lineOf(e), thickness: 0, wall: false });
  let segs: Seg[] = [];
  for (const { el, thickness, wall } of lines)
    for (const s of segmentsOfWall(el)) {
      const seg = (a: Point, b: Point): Seg => ({
        a,
        b,
        bar: true,
        half: thickness / 2,
        ...(wall ? { wallId: el.id } : {}),
      });
      if (!s.arc) {
        segs.push(seg(s.a, s.b));
        continue;
      }
      // Chords whose sagitta stays inside the wall, so a probe one thickness off never crosses one.
      const step = 2 * Math.acos(Math.max(0, 1 - Math.max(thickness, 1) / 4 / s.arc.r));
      const n = Math.min(MAX_CHORDS, Math.max(1, Math.ceil(Math.abs(s.arc.sweep) / step)));
      const len = segmentLength(s);
      let a = s.a;
      for (let k = 1; k <= n; k++) {
        const b = k === n ? s.b : segmentPointAlong(s, (len * k) / n);
        segs.push(seg(a, b));
        a = b;
      }
    }
  const boxes = ir.elements.filter((e): e is RRoom => e.kind === "room").map(roomBox);
  const onFloor = (p: Point): boolean => boxes.some((b) => pointInRoomBox(p, b));
  for (const e of ir.elements) {
    if (e.kind !== "door" && e.kind !== "opening") continue;
    const c = e as RDoor | ROpening;
    if (!c.host) continue;
    const { plus, minus } = wallFaceProbes(c.host, c.at, Math.max(c.host.thickness, 1));
    if (onFloor(plus) || onFloor(minus)) continue;
    const host = c.host.wallId;
    segs = segs.flatMap((s) => (s.wallId === host ? outsideDisc(s, c.at, c.width / 2) : [s]));
  }
  return segs;
}

/** The most chords one arc is walked as. */
const MAX_CHORDS = 64;

/** What of `s` stands outside the disc. */
function outsideDisc(s: Seg, c: Point, r: number): Seg[] {
  const [dx, dy, fx, fy] = [s.b.x - s.a.x, s.b.y - s.a.y, s.a.x - c.x, s.a.y - c.y];
  const A = dx * dx + dy * dy;
  const B = fx * dx + fy * dy;
  const D = B * B - A * (fx * fx + fy * fy - r * r);
  if (!(A > 0) || D <= 0) return [s];
  const q = Math.sqrt(D);
  return without(s, (-B - q) / A, (-B + q) / A);
}

/** `s` without the part between the parameters `t0` and `t1`. */
function without(s: Seg, t0: number, t1: number): Seg[] {
  if (t1 <= 0 || t0 >= 1 || t1 <= t0) return [s];
  const at = (t: number): Point => ({ x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t });
  return [...(t0 > 0 ? [{ ...s, b: at(t0) }] : []), ...(t1 < 1 ? [{ ...s, a: at(t1) }] : [])];
}

/** What of `s` a gate leaves standing: a barrier that is no wall and runs along the gate's leaf is
 *  open where it lies in the footprint (closed bounds: the leaf stands on the back edge). */
function outsideGate(s: Seg, gate: RFurniture): Seg[] {
  if (s.wallId !== undefined) return [s];
  const [dx, dy] = [s.b.x - s.a.x, s.b.y - s.a.y];
  const back = backEdgeForRotate(gate.rotate);
  const alongX = back === "top" || back === "bottom";
  if (alongX ? Math.abs(dx) <= Math.abs(dy) : Math.abs(dy) <= Math.abs(dx)) return [s];
  let [t0, t1] = [0, 1];
  for (const [p, d, lo, hi] of [
    [s.a.x, dx, gate.at.x, gate.at.x + gate.size.w],
    [s.a.y, dy, gate.at.y, gate.at.y + gate.size.h],
  ] as const) {
    if (Math.abs(d) < 1e-9) {
      if (p < lo - 1 || p > hi + 1) return [s];
      continue;
    }
    // A millimetre of slack across the leaf, so a fence drawn on the back edge is on it; none along.
    const slack = (d === dx) === alongX ? 0 : 1;
    const [u, v] = [(lo - slack - p) / d, (hi + slack - p) / d];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return without(s, t0, t1);
}

/** The point of `s` nearest `p`. */
function nearestOn(s: Seg, p: Point): Point {
  const [dx, dy] = [s.b.x - s.a.x, s.b.y - s.a.y];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / l2)) : 0;
  return { x: s.a.x + dx * t, y: s.a.y + dy * t };
}

const cornerKey = (p: Point): string => `${Math.round(p.x / SNAP_MM)},${Math.round(p.y / SNAP_MM)}`;

/** The regions of the storey, as the answer {@link StoreyGround.closedAt} gives on plain ground. */
function closedRegions(ir: ResolvedPlan, surfaces: readonly Surface[]): (p: Point) => string | undefined {
  const none = (): undefined => undefined;
  let left = MAX_GROUND_WORK;
  const spend = (n: number): boolean => {
    left -= n;
    if (left < 0) return false;
    uses.work += n;
    return true;
  };
  const edges = surfaces.reduce((n, s) => n + s.ring.length, 0);
  const lines =
    ir.walls.reduce((n, w) => n + w.points.length, 0) +
    ir.elements.reduce((n, e) => n + (e.kind !== "wall" && BARRIERS.has(e.kind) ? lineOf(e).points.length : 0), 0);
  const gates = ir.elements.filter(
    (e): e is RFurniture => e.kind === "furniture" && fixtureSpec(e.category)?.passage === true,
  );
  const ways = ir.elements.filter((e) => e.kind === "door" || e.kind === "opening").length;
  const rooms = ir.elements.filter((e) => e.kind === "room").length;
  // Before anything is built: every door's walls and rooms, every gate's lines.
  if (!spend(edges + lines + ways * (lines + 2 * rooms) + gates.length * lines)) return none;

  let bars = barriers(ir);
  for (const g of gates) {
    if (!spend(bars.length)) return none;
    bars = bars.flatMap((s) => outsideGate(s, g));
  }
  const water: Seg[] = [];
  const soft: Seg[] = [];
  for (const { o, ring } of surfaces)
    for (let i = 0; i < ring.length; i++)
      (groundWalkable(o.surface) ? soft : water).push({
        a: ring[i]!,
        b: ring[(i + 1) % ring.length]!,
        bar: false,
        half: 0,
      });
  // The gaps no body fits through: from each loose end of a barrier to every line within reach.
  const degree = new Map<string, number>();
  for (const s of bars) for (const p of [s.a, s.b]) degree.set(cornerKey(p), (degree.get(cornerKey(p)) ?? 0) + 1);
  const stops = [...bars, ...water];
  let bridges: Seg[] = [];
  for (const s of bars)
    for (const p of [s.a, s.b]) {
      if (degree.get(cornerKey(p)) !== 1) continue;
      if (!spend(stops.length)) return none;
      for (const t of stops) {
        if (t === s) continue;
        const q = nearestOn(t, p);
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d > SNAP_MM && d - s.half - t.half < MIN_GAP_MM) bridges.push({ a: p, b: q, bar: true, half: 0 });
      }
    }
  for (const g of gates) {
    if (!spend(bridges.length)) return none;
    bridges = bridges.flatMap((s) => outsideGate(s, g));
  }
  const segs = [...stops, ...soft, ...bridges];
  if (!spend((segs.length * (segs.length - 1)) / 2)) return none;

  // Cut every line at every other, and merge the pieces that lie on one another.
  const cuts = segs.map(() => [0, 1]);
  const boxes = segs.map((s) => [
    Math.min(s.a.x, s.b.x) - SNAP_MM,
    Math.min(s.a.y, s.b.y) - SNAP_MM,
    Math.max(s.a.x, s.b.x) + SNAP_MM,
    Math.max(s.a.y, s.b.y) + SNAP_MM,
  ]);
  for (let i = 0; i < segs.length; i++) {
    const A = boxes[i]!;
    for (let j = i + 1; j < segs.length; j++) {
      const B = boxes[j]!;
      if (A[0]! > B[2]! || B[0]! > A[2]! || A[1]! > B[3]! || B[1]! > A[3]!) continue;
      crossings(segs[i]!, segs[j]!, cuts[i]!, cuts[j]!);
    }
  }
  const nodes: Point[] = [];
  const nodeAt = new Map<string, number>();
  const nodeOf = (p: Point): number => {
    const k = cornerKey(p);
    let n = nodeAt.get(k);
    if (n === undefined) {
      // A corner that rounds to the next cell over is the same corner.
      const [x, y] = [Math.round(p.x / SNAP_MM), Math.round(p.y / SNAP_MM)];
      for (let i = -1; i <= 1 && n === undefined; i++)
        for (let j = -1; j <= 1 && n === undefined; j++) n = nodeAt.get(`${x + i},${y + j}`);
      if (n === undefined) n = nodes.push(p) - 1;
      nodeAt.set(k, n);
    }
    return n;
  };
  const pieces = new Map<string, { u: number; v: number; bar: boolean }>();
  segs.forEach((s, i) => {
    const ts = cuts[i]!.sort((a, b) => a - b);
    let u = nodeOf(s.a);
    for (const t of ts.slice(1)) {
      const v = t === 1 ? nodeOf(s.b) : nodeOf({ x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t });
      if (v === u) continue;
      const key = u < v ? `${u},${v}` : `${v},${u}`;
      const old = pieces.get(key);
      if (old) old.bar ||= s.bar;
      else pieces.set(key, { u: Math.min(u, v), v: Math.max(u, v), bar: s.bar });
      u = v;
    }
  });
  const list = [...pieces.values()];
  // Both sides of every piece against every surface edge; a ray over every piece from each
  // separate drawing and from each door.
  if (!spend(2 * list.length * edges)) return none;

  // Half-edge 2k runs u→v and 2k+1 back; its face is on the side its direction turned by +90° points to.
  const from = (h: number): number => (h % 2 === 0 ? list[h >> 1]!.u : list[h >> 1]!.v);
  const to = (h: number): number => from(h ^ 1);
  const angle = (h: number): number => {
    const [p, q] = [nodes[from(h)]!, nodes[to(h)]!];
    return Math.atan2(q.y - p.y, q.x - p.x);
  };
  const out: number[][] = nodes.map(() => []);
  for (let h = 0; h < 2 * list.length; h++) out[from(h)]!.push(h);
  const angles = new Map<number, number>();
  const next = new Array<number>(2 * list.length);
  for (const hs of out) {
    for (const h of hs) angles.set(h, angle(h));
    hs.sort((a, b) => angles.get(a)! - angles.get(b)!);
    // Arriving by the twin of `hs[k]`, the face goes on by the piece before it in angle.
    hs.forEach((h, k) => {
      next[h ^ 1] = hs[(k + hs.length - 1) % hs.length]!;
    });
  }
  const cycle = new Array<number>(2 * list.length).fill(-1);
  let cycles = 0;
  for (let h = 0; h < cycle.length; h++) {
    if (cycle[h] !== -1) continue;
    for (let k = h; cycle[k] === -1; k = next[k]!) cycle[k] = cycles;
    cycles++;
  }
  const OUTER = cycles;
  const parent = Array.from({ length: cycles + 1 }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const join = (a: number, b: number): void => {
    parent[find(a)] = find(b);
  };

  // The separate drawings: each one's outline faces what lies to the left of its leftmost corner.
  const part = nodes.map((_, i) => i);
  const partOf = (i: number): number => {
    while (part[i] !== i) i = part[i] = part[part[i]!]!;
    return i;
  };
  for (const e of list) part[partOf(e.u)] = partOf(e.v);
  const leftmost = new Map<number, number>();
  nodes.forEach((p, i) => {
    if (out[i]!.length === 0) return;
    const c = partOf(i);
    const m = leftmost.get(c);
    const q = m === undefined ? undefined : nodes[m]!;
    if (!q || p.x < q.x || (p.x === q.x && p.y < q.y)) leftmost.set(c, i);
  });
  if (!spend((leftmost.size + 2 * ways) * list.length)) return none;
  /** The cycle a ray running left from `p` meets first, past the drawing `own`; else the outside. */
  const leftOf = (p: Point, own?: number): number => {
    let best = -1;
    let bx = Number.NEGATIVE_INFINITY;
    let lean = 0;
    list.forEach((e, k) => {
      const [a, b] = [nodes[e.u]!, nodes[e.v]!];
      if (a.y > p.y === b.y > p.y || (own !== undefined && partOf(e.u) === own)) return;
      const l = (b.x - a.x) / (b.y - a.y);
      const x = a.x + (p.y - a.y) * l;
      // Two pieces met at one corner: the ray reads just below it, so the one leaning right is nearer.
      if (x > p.x || x < bx - 1e-9 || (x <= bx + 1e-9 && l <= lean)) return;
      [best, bx, lean] = [k, x, l];
    });
    if (best < 0) return OUTER;
    // The half-edge whose face lies to its right in x is the one that runs up the page.
    const e = list[best]!;
    return cycle[nodes[e.u]!.y > nodes[e.v]!.y ? 2 * best : 2 * best + 1]!;
  };
  for (const [c, i] of leftmost) {
    // Of the pieces leaving the leftmost corner, the last by angle has the outside on its left.
    join(cycle[out[i]!.at(-1)!]!, leftOf(nodes[i]!, c));
  }

  // A face is what its pieces see on that side: the topmost surface there.
  const seen: Array<{ cycle: number; top: number | undefined }> = [];
  list.forEach((e, k) => {
    const [a, b] = [nodes[e.u]!, nodes[e.v]!];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const [nx, ny] = [(-(b.y - a.y) / len) * SIDE_MM, ((b.x - a.x) / len) * SIDE_MM];
    const [mx, my] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    const side = [topmost(surfaces, { x: mx + nx, y: my + ny }), topmost(surfaces, { x: mx - nx, y: my - ny })];
    side.forEach((top, i) => {
      seen.push({ cycle: cycle[2 * k + i]!, top });
    });
    const wet = side.map((t) => t !== undefined && !groundWalkable(surfaces[t]!.o.surface));
    if (!e.bar && wet[0] === wet[1]) join(cycle[2 * k]!, cycle[2 * k + 1]!);
  });
  const open = new Set<number>([find(OUTER)]);
  const name = new Map<number, number>();
  for (const { cycle: c, top } of seen) {
    if (top === undefined) continue;
    const r = find(c);
    const o = surfaces[top]!.o;
    if (groundRoute(o.surface)) open.add(r);
    else if (isPlainGround(o)) name.set(r, Math.min(name.get(r) ?? top, top));
  }
  return (p) => {
    const r = find(leftOf(p));
    const first = open.has(r) ? undefined : name.get(r);
    return first === undefined ? undefined : surfaces[first]!.o.id;
  };
}

/** Where `s` and `t` meet, as parameters on each: their crossing, or the ends of one on the other. */
function crossings(s: Seg, t: Seg, cs: number[], ct: number[]): void {
  const [dx, dy, ex, ey] = [s.b.x - s.a.x, s.b.y - s.a.y, t.b.x - t.a.x, t.b.y - t.a.y];
  const [ls, lt] = [Math.hypot(dx, dy), Math.hypot(ex, ey)];
  if (!(ls > 0) || !(lt > 0)) return;
  // An end that lies on the other line cuts it there, whatever the angle between them.
  const onto = (p: Point, a: Point, x: number, y: number, l: number, cuts: number[]): void => {
    if (Math.abs((p.x - a.x) * y - (p.y - a.y) * x) / l > SNAP_MM) return;
    const u = ((p.x - a.x) * x + (p.y - a.y) * y) / (l * l);
    if (u > 0 && u < 1) cuts.push(u);
  };
  onto(t.a, s.a, dx, dy, ls, cs);
  onto(t.b, s.a, dx, dy, ls, cs);
  onto(s.a, t.a, ex, ey, lt, ct);
  onto(s.b, t.a, ex, ey, lt, ct);
  const det = dx * ey - dy * ex;
  if (Math.abs(det) <= 1e-9 * ls * lt) return;
  const [fx, fy] = [t.a.x - s.a.x, t.a.y - s.a.y];
  const u = (fx * ey - fy * ex) / det;
  const v = (fx * dy - fy * dx) / det;
  if (u > 0 && u < 1 && v > 0 && v < 1) {
    cs.push(u);
    ct.push(v);
  }
}
