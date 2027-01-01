/**
 * The clear height over an arriving stair under a roof that is not carried up as rectangles (card RM9.572): one with
 * hips, or a `roof polygon`, of the storey the stair arrives on or of one below. `./stair-headroom.ts` asks it only where
 * the carried roofs (`./carried-roof.ts`) give no reading, so a stair under one of those reads as it did.
 *
 * A room under such a roof of a lower storey stays `roof-not-carried`: its floor runs to the wall centrelines, past the
 * lining. A stair is read where the declared faces cover all of it, and its void: nothing is prolonged. The faces are the
 * lining where some of it is above this floor, else the outer planes (`unlined`, an upper limit), lowered by the
 * difference of the two storeys' elevations, so every storey between must write its `height`.
 *
 * The nearest storey with a roof with planes over some of the stair settles it. One roof must stand over all of it, by its
 * wall ring's centreline (`overhang`) or its outline (`polygon`), and no other over any of it down to there: else the
 * reason is given, never a guess.
 *
 * A wing's roof that runs into that one on its storey is run in as `./roof-valleys.ts` runs it into a carried one, the
 * higher of the two standing over each place ({@link joinCarried}). One that may run in and is not settled there (its valleys
 * cross a hip, a third roof stands in the way, either is a `polygon`) gives the reason instead wherever it would stand higher
 * over the stair than what is read.
 *
 * @budget charges the step meter: each roof's ring and each face's, once per box of the stair and its void, before it is cut;
 * the wings of a storey and what each roof reads once per roof asked for, however many stairs stand under it
 */

import type { Point } from "../ast.js";
import { convexParts, offsetRingOutward, offsetSupport } from "../elements/roof-body.js";
import { hasClosingSegment } from "../geometry.js";
import { arcContainsRay, polarPoint } from "../geometry/arc.js";
import { type EdgeLoop, edgeStart, loopWinding, PointInterner, wallBand } from "../geometry/band.js";
import { clipHalfPlane, clipToConvex, pointInPolygon } from "../geometry/polygon.js";
import { planeOf, zAt } from "../geometry/roof-plane.js";
import { roomRing } from "../geometry/room-ring.js";
import { clipToBox, ringArea2 } from "../geometry/slab-area.js";
import type { ResolvedPlan, RRoof, RRoofSurface, RRoom } from "../ir.js";
import { maxOf, minOf } from "../many.js";
import { type PlanBox, type RoofLayers, SLIVER } from "./carried-roof.js";
import { curveCrossings, curvesOfLoop, lineBox } from "./net-area.js";
import { charge } from "./ring-charge.js";
import { type Found, joinCarried, wingEnds } from "./roof-valleys.js";

/** What {@link readPlainRoof} finds over a stair. */
export interface StairUnderPlainRoof {
  /** Its roof, the index of the storey that writes it and of the one the stair arrives on, as `CarriedRoof` has them. */
  roof: { roof: RRoof; from: number; onto: number; unlined: boolean };
  /** The least height along the head's edge, mm above this storey's floor; 0 where the roof is below it. */
  headUnderRoof: number;
  /** {@link headUnderRoof} limited by the storey's headroom cap. */
  head: number;
  /** The least over the flights and landings, capped as {@link head} is. */
  flight: number;
  /** The roof's greatest height, mm above this floor: `inside` the walls' inner faces, or anywhere where no walls close. */
  highest: number;
  inside: boolean;
  /** The roof is {@link roof.unlined}, but a wing run into it is read by its lining. */
  wingLined?: true;
  /** What reaches more than 1 mm in under floor the roof is below. */
  below?: "stair" | "void" | "both";
}

/** Why it is not measured. `roof-not-carried`: a storey between writes no `height`, or a face has no plane. */
export type PlainRoofOmitted = "roof-outline" | "overlapping-ceilings" | "partly-uncovered" | "roof-not-carried";

/** Float noise on a height, mm. */
const LEVEL = 1e-6;
/** How far in under the floor a stair may reach unreported, mm, as past a carried roof's line; how near two roofs touch. */
const REACH = 1;

type Standing = RoofLayers[number][number];
type Plane = NonNullable<ReturnType<typeof planeOf>>;
interface Face {
  /** Convex. */
  ring: readonly Point[];
  plane: Plane;
}
/** The end of a roof that may run into another: its surface there, and the strip it would run on over. */
interface RunOn {
  plane: Plane;
  /** Not negative over that strip. */
  sides: ((p: Point) => number)[];
}
/** What is read of one roof, whatever stair stands under it. */
interface Read {
  unlined: boolean;
  wingLined: boolean;
  faces: Face[];
  runOns: RunOn[];
  highest: number;
  inside: boolean;
}

const areaOf = ([x0, y0, x1, y1]: PlanBox): number => (x1 - x0) * (y1 - y0);
const cut = (ring: readonly Point[], [x0, y0, x1, y1]: PlanBox): Point[] => clipToBox(ring, x0, y0, x1, y1);
const areaIn = (ring: readonly Point[], box: PlanBox): number => {
  charge(4 * (ring.length + 4));
  return Math.abs(ringArea2(cut(ring, box))) / 2;
};
const outlineOf = ({ roof: { ring } }: Standing): PlanBox => {
  charge(ring.length);
  const [xs, ys] = [ring.map((p) => p.x), ring.map((p) => p.y)];
  return [minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)];
};
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
const rises = (s: RRoofSurface, drop: number): boolean => s.kind === "ceiling" && s.z.some((z) => z > drop + LEVEL);

/** The faces as convex pieces with their planes, or undefined where one has none. */
function facesOf(surfaces: readonly RRoofSurface[]): Face[] | undefined {
  charge(8 * surfaces.reduce((n, s) => n + s.ring.length, 0));
  const out: Face[] = [];
  for (const s of surfaces) {
    const plane = planeOf(s);
    const parts = convexParts(s.ring);
    if (!plane || parts.length === 0) return undefined;
    for (const ring of parts) out.push({ ring, plane });
  }
  return out;
}

/**
 * Where roof `o` may run into `main`: the edges of its surface that nothing of its own goes on from, that lie in or at the
 * other's outline and that it does not fall toward. A hipped end falls to its wall and runs into nothing. A surface that
 * would not reach over the other's top ends at that top.
 */
function runOnsOf(o: Standing, main: Standing, kind: RRoofSurface["kind"], drop: number, top: number): RunOn[] {
  const surfaces = o.roof.surfaces!;
  // As `joinCarried` picks it: the wing's lining where it has one above this floor, else what the main roof is read by.
  const by = surfaces.some((s) => rises(s, drop)) ? "ceiling" : kind;
  const own = surfaces.filter((s) => s.kind === by && s.z.some((z) => z > drop));
  const edges = own.flatMap((s) => {
    const turn = ringArea2(s.ring) > 0 ? 1 : -1;
    return s.ring.flatMap((p, i) => {
      const q = s.ring[(i + 1) % s.ring.length]!;
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      if (len <= REACH) return [];
      const d = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
      return [{ s, p, len, d, e: { x: turn * d.y, y: -turn * d.x } }];
    });
  });
  const outline = main.roof.ring;
  charge(edges.length * (4 + 2 * edges.length + 6 * outline.length));
  const tops = main.roof.surfaces!.flatMap((s) =>
    s.kind === kind ? s.ring.filter((_, i) => top - s.z[i]! <= LEVEL) : [],
  );
  charge(tops.length * edges.length);
  return edges.flatMap(({ s, p, len, d, e }): RunOn[] => {
    const plane = planeOf(s);
    if (!plane || plane.gx * e.x + plane.gy * e.y < -1e-9) return [];
    const from = (c: Point): Point => ({ x: c.x - p.x, y: c.y - p.y });
    const at = (u: number, t: number): Point => ({ x: p.x + d.x * u + e.x * t, y: p.y + d.y * u + e.y * t });
    const goesOn = edges.some((g) => {
      if (g.s === s || dot(g.e, e) > -1 + 1e-9 || Math.abs(dot(from(g.p), e)) > REACH) return false;
      const u = dot(from(g.p), d);
      return Math.min(len, u) - Math.max(0, u - g.len) > REACH;
    });
    if (goesOn) return [];
    // A lining ends at the wall's inner face, up to a wall short of the other roof.
    let width = 2 * o.half;
    const circuit = o.roof._wallRing;
    if (circuit) {
      // Match this patch boundary to its parallel wall over the middle of the run.
      charge(circuit.points.length);
      let best = Infinity;
      for (const [i, a] of circuit.points.entries()) {
        const b = circuit.points[(i + 1) % circuit.points.length]!;
        const u = from(a),
          v = from(b);
        if (Math.abs(dot(u, e) - dot(v, e)) > REACH || (dot(u, d) - len / 2) * (dot(v, d) - len / 2) > 0) continue;
        const delta = Math.abs(dot(u, e));
        if (delta < best) {
          best = delta;
          width = circuit.segments[i]!.thickness;
        }
      }
    }
    const near = [0, width + REACH].flatMap((t) => [at(0, t), at(len / 2, t), at(len, t)]);
    if (!near.some((c) => pointInPolygon(c.x, c.y, outline, REACH))) return [];
    const far = maxOf(tops.map((c) => dot(from(c), e)));
    const over = [at(0, far), at(len, far)].some((c) => zAt(plane, c) > top + LEVEL);
    return [
      {
        plane,
        sides: [
          (c) => dot(from(c), e),
          (c) => dot(from(c), d),
          (c) => len - dot(from(c), d),
          ...(over ? [] : [(c: Point) => far - dot(from(c), e)]),
        ],
      },
    ];
  });
}

type Floor = readonly Point[] | { inner: EdgeLoop };

/** A plane peaks at a corner, a crossing or the point of an arc in the uphill direction. */
function highestIn(faces: readonly Face[], region: Floor, drop: number): number {
  let out = Number.NEGATIVE_INFINITY;
  for (const { ring, plane } of faces) {
    const at = (p: Point): void => {
      out = Math.max(out, zAt(plane, p) - drop);
    };
    if ("inner" in region) {
      const { inner } = region;
      charge(32 * ring.length * inner.length);
      const curves = curvesOfLoop(inner);
      for (const [i, a] of ring.entries()) {
        if (loopWinding(inner, a)) at(a);
        const b = ring[(i + 1) % ring.length]!;
        const line = { t: "line" as const, a, b, box: lineBox(a, b) };
        for (const curve of curves) curveCrossings(line, curve, at, at);
      }
      const uphill = Math.atan2(plane.gy, plane.gx);
      for (const e of inner) {
        const a = edgeStart(e);
        if (pointInPolygon(a.x, a.y, ring, LEVEL)) at(a);
        if (e.t !== "arc") continue;
        const p = polarPoint(e.arc.center, uphill, e.arc.r);
        if (arcContainsRay(e.arc, p) && pointInPolygon(p.x, p.y, ring, LEVEL)) at(p);
      }
      continue;
    }
    charge(16 * ring.length * region.length);
    for (const p of ring) if (pointInPolygon(p.x, p.y, region, LEVEL)) at(p);
    for (const p of region) if (pointInPolygon(p.x, p.y, ring, LEVEL)) at(p);
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length]!;
      for (const [j, p] of region.entries()) {
        const q = region[(j + 1) % region.length]!;
        const [r, s] = [
          { x: b.x - a.x, y: b.y - a.y },
          { x: q.x - p.x, y: q.y - p.y },
        ];
        const by = r.x * s.y - r.y * s.x;
        if (by === 0) continue;
        const u = ((p.x - a.x) * s.y - (p.y - a.y) * s.x) / by;
        const v = ((p.x - a.x) * r.y - (p.y - a.y) * r.x) / by;
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1) at({ x: a.x + u * r.x, y: a.y + u * r.y });
      }
    }
  }
  return out;
}

/** The floor inside a storey's closed walls, to their inner faces, or its rooms' where none closes. */
function insideOf(ir: ResolvedPlan): Floor[] {
  charge(ir.elements.length + ir.walls.reduce((n, w) => n + 4 * w.points.length, 0));
  const rings = ir.walls.flatMap<Floor>((w) => {
    if (!hasClosingSegment(w)) return [];
    if (!w.arcs) return [offsetRingOutward(w.points, -w.thickness / 2)];
    // Offsetting the chords can invert the floor side or collapse a semicircle.
    // wallBand orders the actual faces by signed loop area, including every sweep.
    charge(64 * w.points.length);
    const [, inner] = wallBand(w, new PointInterner());
    return inner ? [{ inner }] : [];
  });
  if (rings.length > 0) return rings;
  return ir.elements.filter((e): e is RRoom => e.kind === "room").map((r) => roomRing(r));
}

/**
 * The reader of the roofs over the stairs of the last of `storeys`. `layers`: their roofs from that storey down
 * (`layersDown`). Asked for a stair of `pieces` (its flights and landings) and `holes` (the voids over it) whose top step
 * runs along `head`, it gives undefined when no roof with planes that rises above this floor is over any of it.
 */
export function plainRoofs(
  layers: RoofLayers,
  storeys: readonly ResolvedPlan[],
): (
  pieces: readonly PlanBox[],
  holes: readonly PlanBox[],
  head: PlanBox,
  cap: number,
) => StairUnderPlainRoof | { omitted: PlainRoofOmitted } | undefined {
  const onto = storeys.length - 1;
  const ends = new Map<RoofLayers[number], readonly Found[]>();
  const reads = new Map<Standing, Read | undefined>();
  let floor: Floor[] | undefined;
  const boxed = new Map<Standing, PlanBox>();
  const outlines = (o: Standing): PlanBox => {
    const box = boxed.get(o) ?? outlineOf(o);
    boxed.set(o, box);
    return box;
  };
  const readOf = (s: Standing, layer: RoofLayers[number], from: number, drop: number): Read | undefined => {
    if (reads.has(s)) return reads.get(s);
    const read = readRoof(s, layer, drop, outlines, () => {
      if (!ends.has(layer))
        ends.set(
          layer,
          wingEnds(
            layer.map((o) => o.roof),
            layer.flatMap((o) => (o.wall && "thickness" in o.wall ? [o.wall] : [])),
          ).alone,
        );
      return ends.get(layer)!;
    });
    if (read) {
      if (s.wall) floorIn(read, [offsetSupport(s.wall, 0, true)], drop);
      else {
        floor ??= insideOf(storeys[onto]!);
        floorIn(read, floor.length > 0 ? floor : insideOf(storeys[from]!), drop);
      }
    }
    reads.set(s, read);
    return read;
  };
  return (pieces, holes, head, cap) => {
    const boxes = [...pieces, ...holes];
    const total = boxes.reduce((n, b) => n + areaOf(b), 0);
    let [outlined, partial] = [false, false];
    for (const [down, layer] of layers.entries()) {
      const over = layer
        .map((s) => ({ s, covers: boxes.reduce((n, b) => n + areaIn(s.ring, b), 0) }))
        .filter((o) => o.covers > SLIVER);
      const whole = over.reduce((n, o) => n + o.covers, 0) >= total - SLIVER;
      const planed = over.filter(({ s }) => s.roof.surfaces);
      if (planed.length === 0) {
        if (over.length > 0) {
          if (whole) outlined = true;
          else partial = true;
        }
        continue;
      }
      const drop = down === 0 ? 0 : planed[0]!.s.drop;
      if (drop !== undefined && planed.every(({ s }) => s.top <= drop)) {
        // The stair stands on that roof: the one further down is not its ceiling.
        if (whole) return undefined;
        partial = true;
        continue;
      }
      if (outlined) return { omitted: "roof-outline" };
      const { s, covers } = planed[0]!;
      if (partial || !whole) return { omitted: "partly-uncovered" };
      if (over.length > 1) return { omitted: covers >= total - SLIVER ? "overlapping-ceilings" : "partly-uncovered" };
      if (drop === undefined || s.roof.dormers) return { omitted: "roof-not-carried" };
      const read = readOf(s, layer, onto - down, drop);
      if (!read) return { omitted: "roof-not-carried" };
      return overStair(read, drop, { roof: s.roof, onto, from: onto - down }, pieces, holes, head, cap);
    }
    return undefined;
  };
}

/** `read`'s greatest height, inside `region` where there is one under it. */
function floorIn(read: Read, region: readonly Floor[], drop: number): void {
  const inside = region.reduce((m, r) => Math.max(m, highestIn(read.faces, r, drop)), Number.NEGATIVE_INFINITY);
  if (inside === Number.NEGATIVE_INFINITY) return;
  read.highest = inside;
  read.inside = true;
}

/** The surface read of roof `s` with the wings of its storey run in, or undefined where a face has no plane. */
function readRoof(
  s: Standing,
  layer: RoofLayers[number],
  drop: number,
  outlines: (o: Standing) => PlanBox,
  ends: () => readonly Found[],
): Read | undefined {
  const surfaces = s.roof.surfaces!;
  charge(2 * surfaces.reduce((n, f) => n + f.ring.length, 0));
  const unlined = !surfaces.some((f) => rises(f, drop));
  const kind = unlined ? "roof" : "ceiling";
  const own = surfaces.filter((f) => f.kind === kind);
  let faces = facesOf(own);
  if (!faces) return undefined;
  const top = maxOf(own.flatMap((f) => f.z));
  // A roof whose outline is further off than a wall's thickness reaches nothing here.
  const mine = outlines(s);
  charge(layer.length);
  const others = layer.filter((o) => {
    if (o === s || !o.roof.surfaces || o.top <= drop) return false;
    const [b, by] = [outlines(o), 2 * o.half + REACH];
    return mine[0] <= b[2] + by && b[0] - by <= mine[2] && mine[1] <= b[3] + by && b[1] - by <= mine[3];
  });
  let runOns: RunOn[] = [];
  let wingLined = false;
  if (others.length > 0) {
    // The join cuts by half-planes: each piece is convex, with its own corners' heights.
    const parts = own.flatMap((f): RRoofSurface[] => {
      const rings = convexParts(f.ring);
      return rings.length === 1 ? [f] : rings.map((ring) => ({ ...f, ring, z: ring.map((p) => zAt(planeOf(f)!, p)) }));
    });
    const joined = joinCarried(s.roof, kind, parts, [], ends(), drop);
    if (joined) {
      const run = facesOf(joined.patches.map((p) => p.face));
      if (!run) return undefined;
      faces = run;
      wingLined = unlined && [...joined.wings].some((w) => w.surfaces!.some((f) => rises(f, drop)));
    }
    runOns = others.flatMap((o) => (joined?.wings.has(o.roof) ? [] : runOnsOf(o, s, kind, drop, top)));
  }
  const highest = faces.reduce((m, f) => f.ring.reduce((n, p) => Math.max(n, zAt(f.plane, p) - drop), m), 0);
  return { unlined, wingLined, faces, runOns, highest, inside: false };
}

function overStair(
  { unlined, wingLined, faces, runOns, highest, inside }: Read,
  drop: number,
  of: { roof: RRoof; from: number; onto: number },
  pieces: readonly PlanBox[],
  holes: readonly PlanBox[],
  head: PlanBox,
  cap: number,
): StairUnderPlainRoof | { omitted: PlainRoofOmitted } {
  const boxes = [...pieces, ...holes];
  const covered = (b: PlanBox): boolean =>
    areaOf(b) - faces.reduce((n, f) => n + areaIn(f.ring, b), 0) <= Math.max(SLIVER, 1e-6 * areaOf(b));
  if (!boxes.every(covered)) return { omitted: "partly-uncovered" };
  /** Whether a roof that is not run in would stand higher over some of `b` than the one read, and above this floor. */
  const hidden = (b: PlanBox): boolean =>
    runOns.some(({ plane, sides }) => {
      charge(8 * sides.length);
      const [x0, y0, x1, y1] = b;
      const box = [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
      ];
      const part = sides.reduce<Point[]>((r, side) => clipHalfPlane(r, side), box);
      if (part.length < 3) return false;
      return faces.some((f) => {
        const both = clipToConvex(part, f.ring, charge);
        if (both.length < 3 || Math.abs(ringArea2(both)) / 2 <= SLIVER) return false;
        return both.some((p) => zAt(plane, p) > Math.max(zAt(f.plane, p), drop) + 1e-3);
      });
    });
  if (boxes.some(hidden)) return { omitted: "partly-uncovered" };
  /** A face is flat, so the least over what of the box, or of the segment, it covers is at a corner of that. */
  const least = (b: PlanBox): number =>
    faces.reduce((m, f) => {
      charge(4 * (f.ring.length + 4));
      return cut(f.ring, b).reduce((n, p) => Math.min(n, zAt(f.plane, p) - drop), m);
    }, Number.POSITIVE_INFINITY);
  const isBelow = ([x0, y0, x1, y1]: PlanBox): boolean =>
    x1 - x0 > 2 * REACH && y1 - y0 > 2 * REACH && least([x0 + REACH, y0 + REACH, x1 - REACH, y1 - REACH]) < -LEVEL;
  const [stair, hole] = [pieces.some(isBelow), holes.some(isBelow)];
  const headUnderRoof = Math.max(least(head), 0);
  return {
    roof: { ...of, unlined },
    headUnderRoof,
    head: Math.min(headUnderRoof, cap),
    flight: Math.min(Math.max(minOf(pieces.map(least)), 0), cap),
    highest,
    inside,
    ...(wingLined ? { wingLined } : {}),
    ...(stair || hole
      ? { below: stair && hole ? ("both" as const) : stair ? ("stair" as const) : ("void" as const) }
      : {}),
  };
}
