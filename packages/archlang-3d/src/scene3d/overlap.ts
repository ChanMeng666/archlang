/**
 * V-GEO-05 (archlang-3d plan §4.2, §8.1; card A2b): rooms whose floors overlap by more than 1 cm²
 * would draw two coplanar floor finishes that fight in depth. Each such pair is reported
 * (`W3D_FLOOR_OVERLAP`; the core warns `W_ROOM_OVERLAP` on the same plans) and the later room in
 * declaration order is lifted 0.5 mm, deterministically: a room is lifted one step above the
 * highest earlier room it overlaps, so a stack of three overlapping rooms takes 0, 0.5 and 1 mm.
 *
 * Axis-aligned rectangles use integer intervals. Otherwise, up to float rounding,
 * each floor is triangulated (earcut, which adds no
 * vertex) and every pair of triangles is intersected as two convex polygons.
 */
import earcut from "earcut";
import type { Floor, Polygon, Pt } from "./types.js";
import { maxOf, minOf } from "../many.js";
import { BoxTree } from "../mesh/box-tree.js";

/** More than this much overlap (µm², i.e. 1 cm²) is reported and lifted (plan §4.2). */
export const FLOOR_OVERLAP_MIN_UM2 = 1e8;
/** The lift per step (µm): 0.5 mm. */
export const FLOOR_LIFT_UM = 500;

export interface FloorOverlap {
  code: "W3D_FLOOR_OVERLAP";
  /** The earlier room, then the later (lifted) one, in declaration order. */
  rooms: [string, string];
  /** Overlap area, mm², rounded. */
  areaMm2: number;
  message: string;
}

export type Tri = [Pt, Pt, Pt];

/** A polygon less its holes, in triangles (earcut). */
export function triangles(p: Polygon): Tri[] {
  const rings = [p.outer, ...(p.holes ?? [])];
  const flat: number[] = [];
  const holes: number[] = [];
  rings.forEach((r, i) => {
    if (i > 0) holes.push(flat.length / 2);
    for (const q of r) flat.push(q[0], q[1]);
  });
  const ix = earcut(flat, holes, 2);
  const pt = (i: number): Pt => [flat[2 * i] as number, flat[2 * i + 1] as number];
  const out: Tri[] = [];
  for (let t = 0; t < ix.length; t += 3)
    out.push([pt(ix[t] as number), pt(ix[t + 1] as number), pt(ix[t + 2] as number)]);
  return out;
}

const cross = (o: readonly number[], a: readonly number[], b: readonly number[]): number =>
  ((a[0] as number) - (o[0] as number)) * ((b[1] as number) - (o[1] as number)) -
  ((a[1] as number) - (o[1] as number)) * ((b[0] as number) - (o[0] as number));

const areaOf = (r: ReadonlyArray<readonly number[]>): number => {
  let s = 0;
  for (let i = 0; i < r.length; i++) s += cross([0, 0], r[i] as number[], r[(i + 1) % r.length] as number[]);
  return Math.abs(s) / 2;
};

/** Area of two triangles' intersection (Sutherland–Hodgman, both convex). */
function triOverlap(a: Tri, b: Tri): number {
  const clip: Pt[] = cross(b[0], b[1], b[2]) > 0 ? b : [b[0], b[2], b[1]];
  let poly: number[][] = a.map((p) => [p[0], p[1]]);
  for (let k = 0; k < 3 && poly.length > 0; k++) {
    const e0 = clip[k] as Pt;
    const e1 = clip[(k + 1) % 3] as Pt;
    const input = poly;
    poly = [];
    for (let i = 0; i < input.length; i++) {
      const p = input[i] as number[];
      const q = input[(i + 1) % input.length] as number[];
      const sp = cross(e0, e1, p);
      const sq = cross(e0, e1, q);
      if (sp >= 0) poly.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        poly.push([
          (p[0] as number) + ((q[0] as number) - (p[0] as number)) * t,
          (p[1] as number) + ((q[1] as number) - (p[1] as number)) * t,
        ]);
      }
    }
  }
  return poly.length >= 3 ? areaOf(poly) : 0;
}

type BBox = [number, number, number, number];
const bboxOf = (ps: readonly Pt[]): BBox => [
  minOf(ps.map((p) => p[0])),
  minOf(ps.map((p) => p[1])),
  maxOf(ps.map((p) => p[0])),
  maxOf(ps.map((p) => p[1])),
];
const apart = (a: BBox, b: BBox): boolean => a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];

/** A simple ring following its box, including straight runs with extra vertices.
 * A notch, diagonal or hole must still take the polygon path. */
function rectangular(p: Polygon, [x0, y0, x1, y1]: BBox): boolean {
  return (
    !p.holes?.length &&
    p.outer.every(([x, y], i) => {
      const [u, v] = p.outer[(i + 1) % p.outer.length]!;
      return (x === u && (x === x0 || x === x1)) || (y === v && (y === y0 || y === y1));
    })
  );
}

/** Caller has excluded disjoint boxes. Avoid a fractional µm² at the strict threshold. */
function rectangleOverlap(p: Polygon, a: BBox, q: Polygon, b: BBox): number | undefined {
  if (!rectangular(p, a) || !rectangular(q, b)) return;
  return (Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * (Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
}

/** Overlap area of two polygons (µm²). */
export function overlapArea(p: Polygon, q: Polygon): number {
  const a = bboxOf(p.outer);
  const b = bboxOf(q.outer);
  if (apart(a, b)) return 0;
  return rectangleOverlap(p, a, q, b) ?? trianglesOverlap(triangles(p), triangles(q));
}

/** {@link overlapArea} for a `q` asked about many times over: each is cut into triangles once. */
export function overlapWith(): (p: Polygon, q: Polygon) => number {
  const known = new Map<Polygon, { box: BBox; tris?: BoxedTri[] }>();
  return (p, q) => {
    const at = known.get(q) ?? { box: bboxOf(q.outer) };
    known.set(q, at);
    const box = bboxOf(p.outer);
    if (apart(box, at.box)) return 0;
    const area = rectangleOverlap(p, box, q, at.box);
    if (area !== undefined) return area;
    at.tris ??= boxed(triangles(q));
    return boxedOverlap(triangles(p), at.tris);
  };
}

type BoxedTri = readonly [Tri, BBox];
const boxed = (tris: readonly Tri[]): BoxedTri[] => tris.map((t) => [t, bboxOf(t)] as const);

/** {@link overlapArea} of two polygons already in triangles. */
export const trianglesOverlap = (p: readonly Tri[], q: readonly Tri[]): number => boxedOverlap(p, boxed(q));

function boxedOverlap(p: readonly Tri[], tq: readonly BoxedTri[]): number {
  let s = 0;
  for (const t of p) {
    const bt = bboxOf(t);
    for (const [u, bu] of tq) if (!apart(bt, bu)) s += triOverlap(t, u);
  }
  return s;
}

/**
 * Whether two polygons share more than {@link FLOOR_OVERLAP_MIN_UM2}, for polygons asked about many times over: each is
 * cut into triangles once, and the sum stops as soon as it is past that (every term is positive).
 */
export function overlapTest(): (p: Polygon, q: Polygon) => boolean {
  const known = new Map<Polygon, { box: BBox; tris?: Array<readonly [Tri, BBox]> }>();
  const read = (p: Polygon) => {
    const at = known.get(p) ?? { box: bboxOf(p.outer) };
    known.set(p, at);
    return at;
  };
  const cutUp = (p: Polygon) => {
    const at = read(p);
    at.tris ??= triangles(p).map((t) => [t, bboxOf(t)] as const);
    return at.tris;
  };
  return (p, q) => {
    const a = read(p).box;
    const b = read(q).box;
    if (apart(a, b)) return false;
    const area = rectangleOverlap(p, a, q, b);
    if (area !== undefined) return area > FLOOR_OVERLAP_MIN_UM2;
    let s = 0;
    for (const [t, bt] of cutUp(p))
      for (const [u, bu] of cutUp(q)) {
        if (!apart(bt, bu)) s += triOverlap(t, u);
        if (s > FLOOR_OVERLAP_MIN_UM2) return true;
      }
    return false;
  };
}

/** Every pair of a storey's floors overlapping by more than 1 cm², in declaration order. */
export function floorOverlaps(floors: readonly Floor[]): FloorOverlap[] {
  const out: FloorOverlap[] = [];
  // Only the earlier floors whose box meets this one's are read, in their order: `overlapArea` is 0 for the rest.
  // All are filed before the first is asked about: filed one by one as they are asked, the tree reads the newest
  // of them in a row, which is a sixth of every pair again.
  const filed = new BoxTree<{ box: BBox; floor: Floor; at: number }>();
  for (const [at, floor] of floors.entries()) filed.add({ box: bboxOf(floor.polygon.outer), floor, at });
  floors.forEach((b, at) => {
    for (const { floor: a, at: before } of filed.near(bboxOf(b.polygon.outer))) {
      if (before >= at) continue;
      const area = overlapArea(a.polygon, b.polygon);
      if (!(area > FLOOR_OVERLAP_MIN_UM2)) continue;
      out.push({ code: "W3D_FLOOR_OVERLAP", rooms: [a.id, b.id], areaMm2: Math.round(area / 1e6), message: "" });
    }
  });
  // A later predecessor can raise the same floor again. Name each pair's final distance.
  const lifts = floorLifts(floors, out);
  for (const pair of out) {
    const [a, b] = pair.rooms;
    const delta = (lifts.get(b)! - (lifts.get(a) ?? 0)) / 1000;
    pair.message = `Rooms ${a} and ${b} overlap by ${pair.areaMm2} mm²; ${b}'s floor is lifted ${delta} mm above ${a}'s so the two never draw in the same plane.`;
  }
  return out;
}

/** Each lifted floor's lift (µm), from its overlaps: one step above the highest earlier room it overlaps. */
export function floorLifts(floors: readonly Floor[], overlaps: readonly FloorOverlap[]): Map<string, number> {
  const below = new Map<string, string[]>();
  for (const {
    rooms: [a, b],
  } of overlaps) {
    const earlier = below.get(b) ?? [];
    earlier.push(a);
    below.set(b, earlier);
  }
  const lifts = new Map<string, number>();
  for (const { id } of floors) {
    const earlier = below.get(id);
    if (earlier) lifts.set(id, maxOf(earlier.map((a) => lifts.get(a) ?? 0)) + FLOOR_LIFT_UM);
  }
  return lifts;
}
