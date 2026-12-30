/**
 * A stair that arrives under the roof of a storey below (card RM9.298) or of its own storey (card RM9.533, read as one
 * carried up by nothing: `withOwnRoofs`): the clear height over it on the storey
 * where it arrives, read off the carried roof `describe --facts headroom` reads (`./carried-roof.ts`), so its lines are
 * that fact's. `W_ROOM_PAST_ROOF` reads them too, a wing's roof that runs into it included. `describe --facts stairs` prints it and the stair rule
 * `stair-under-roof` (`src/lint/rules/stair-under-roof.ts`) judges it; both call {@link readStairUnderRoof}.
 *
 * **Which stairs.** On storey `i`, a stair arrives when the first run of its id on the nearest storey below
 * that has one (the shaft's stop below, as `BuildingContext.shaftNeighbours` reads it) is a stair that climbs
 * (`dir up`): the run is that stop, whatever this one draws. A stop drawn `dir down` with no such stop below
 * arrives on its own. The climb ends on the run's last flight, at its head (`flightEnd`). Which stairs arrive
 * is read uncharged, off a table of each storey's first runs built in one pass over its verticals, as the
 * shaft's stops are (`src/lint/storeys.ts`): `lint()` reads them off those stops, `describe()` off
 * {@link stairArrivalsByStorey}, and a storey none arrives on costs nothing more.
 *
 * **What is measured**, in mm above this storey's floor: at the HEAD, along the head edge of that flight across
 * the flight's width, where the top step meets this floor; over the FLIGHT, over every piece of the run's
 * footprint (flights and landings), as it stands on this storey. Not from the pitch line: the flight is below
 * this floor, so over it the figure is the roof's height above the floor's plane. Each is the least height of
 * the carried surface there, limited by the same clear or written height as room headroom. Floor
 * past a line where the roof meets this floor has none (0). The surface is the declared lining where some of it
 * is above this floor, else the roof's outer planes (`unlined`): nobody declared how thick the roof is, so the
 * figure is then an upper limit, and the clear height is lower by the roof's build-up. Where a wing's roof runs into the
 * carried one, the surface is the higher of the two (`joinedOf`), as the clear-height facts read it.
 *
 * **What is not.** The nearest storey with a roof over the run settles it, its own first. A roof that names no wall
 * ring, or has hips, is not in that record: `./stair-plain-roof.ts` reads it by its faces (RM9.572), or says why not. On
 * the lowest storey only a stair drawn `dir down` that no storey above draws arrives. Where that roof is
 * an outline (no planes: an eaves line) and a roof below would be over the run without it, the run is named
 * `roof-outline`, the reason `describe --facts headroom` gives a room there (`settledOver`). One two carried
 * roofs stand over (`overlapping-ceilings`), and one some of which no single carried surface covers, outside the
 * roof's ring, by another roof's eaves or under another roof (`partly-uncovered`), are named, not measured. The
 * roof must cover the run and the cells of a void that overlap it. Only the floor-line check
 * ({@link StairUnderRoof.past}) reads the rest of that opening. Heights use the run alone.
 *
 * Every ring read is charged to the caller's step meter before it runs, as the carried record charges its own.
 *
 * `lint()` and `describe()` call the same {@link stairsUnderRoof}, so away from the step budget the finding and the
 * fact are one reading. At its edge they can part: `lint()` reads the roofs under the meter its roof rules
 * share (`src/lint/roofs-above.ts`) and the stairs under one of their own, `describe()` both under one.
 *
 * @budget charges the step meter
 */

import type { Point } from "../ast.js";
import type { BBox } from "../geometry/rect.js";
import { standingRoof } from "../elements/standing-roof.js";
import type { ResolvedPlan, RStair, RVoid } from "../ir.js";
import { headroomCap, type HeadroomCap } from "./headroom-cap.js";
import { beyond } from "../lint/stair-facts.js";
import { analysisMeter } from "../describe/analysis-meter.js";
import { clipToConvex } from "../geometry/polygon.js";
import { planeOf, zAt } from "../geometry/roof-plane.js";
import { clipToBox, ringArea2 } from "../geometry/slab-area.js";
import { atMicron } from "../datum.js";
import type { StairRoofReading } from "../lint/stair-step-facts.js";
import { flightEnd, isBlockStair, isVertical, piecesOf, type RVertical, verticalsOf } from "../vertical.js";
import {
  type CarriedRoof,
  carrier,
  dormered,
  type FloorLine,
  joinedOf,
  type JoinedRoof,
  layersDown,
  type PlanBox,
  type RoofLayers,
  roofedOver,
  runsPast,
  settledOver,
  SLIVER,
  underDormerLining,
  withOwnRoofs,
} from "./carried-roof.js";
import { charge } from "./ring-charge.js";
import { type PlainRoofOmitted, plainRoofs, type StairUnderPlainRoof } from "./stair-plain-roof.js";
import { maxOf, minOf } from "../many.js";

/** A stair that arrives on a storey. */
export interface StairArrival {
  /** The stop drawn on this storey. */
  v: RStair;
  /** The run that climbs to it: the stop below, or {@link v} itself. */
  run: RStair;
  /** How deep a landing it needs at its head and at its foot, mm, for {@link StairUnderRoof.reach} and
   *  {@link StairUnderRoof.level}: read only where the head is lower than `below`, as only then is it told where to go. */
  landing?: { depth: number; below: number };
}

/** A line the run or its void goes past, and how far past it the farthest of it is, mm. */
export interface PastLine {
  line: FloorLine;
  mm: number;
}

/** What {@link readStairUnderRoof} finds over a stair that arrives under a carried roof. */
export interface StairUnderRoof {
  roof: CarriedRoof;
  /** The least height at the head, mm above this storey's floor; 0 where it is past a line. Limited by
   *  {@link headroomCap} when a numeric cap is known. */
  head: number;
  /** {@link head} before that cap: the roof's own height there, which the stair rule judges (a low ceiling
   *  alone is the clear-height rules' to report). */
  headUnderRoof: number;
  /** The roof's greatest height anywhere it is carried (inside its wall centrelines), mm above this storey's floor, before the cap: at a head
   *  moved to any place under this roof, {@link headUnderRoof} is at most this. */
  highest: number;
  /** Best height across the head when moved without turning, with room for all flights and landings, those at its two
   *  ends ({@link StairArrival.landing}) included; `bareReach` is the same without those two. */
  reach: number;
  bareReach: number;
  /**
   * Under a roof whose wall dormers rise through this floor, the most {@link reach} (`moved`) and {@link level}
   * (`turned`) could be under one of them, were it as wide as the house: a limit, not a place found. The others leave
   * the dormers out. The same for a wing's roof that runs into it (`wing`; with both, the higher of the two limits).
   */
  dormer?: { moved: number; turned: number; under: "dormer" | "wing" | "both" };
  /** Under an {@link CarriedRoof.unlined} roof: a wing run into it is read by a lining of its own. */
  wingLined?: true;
  /** A landing at one of its ends lies farther along the slope than the stair itself, so a move there needs floor for it. */
  landsAlong: boolean;
  /** An overlapping opening extends beyond the stair and may need a separate adjustment. */
  voidExtends: boolean;
  /** A flight or landing projects past the width of the head across the slope. */
  wider: boolean;
  /** At least one end of the usable section is an inside wall face. */
  wallBound: boolean;
  /** How far the head's edge runs across the slope, mm. */
  across: number;
  /** The most {@link headUnderRoof} can be at a head whose edge runs along the slope's level lines, with all flights and
   *  landings, and the landing past its head ({@link StairArrival.landing}), under the roof, and that and the one past its
   *  foot between the walls, for each way the stair can climb on the page. Where
   *  {@link across} is 0 that is the way it is drawn. Else it is turned a quarter, and a straight run always climbs up the
   *  page or to its left; one in a `place` may be mirrored, and a block stair's flights are written, so both ways are here.
   *  `bare` is the same with neither landing asked for. */
  level: {
    climbs: "up" | "down" | "left" | "right";
    height: number;
    bare: number;
  }[];
  /** The least height over the run's footprint, mm above this storey's floor; 0 where it is past a line. */
  flight: number;
  /** The lines the run or its void goes more than 1 mm past (`runsPast`), each once. */
  past: FloorLine[];
  /** Of {@link past}, those the run's own footprint goes past, and those its void does, each with how far. */
  byStair: PastLine[];
  byVoid: PastLine[];
  /** The line test includes cells outside the flight, where other roofs have not been ruled out. */
  remoteVoid: boolean;
  /** Which of them goes past one: the run's own footprint, its void, or both. */
  pastBy?: "stair" | "void" | "both";
}

/** Why a stair under a roof is not measured. */
export type StairUnderRoofOmitted = PlainRoofOmitted;

/** What is read over a stair that arrives: under a carried roof, under one read by its faces, or why neither. */
export type StairRoofRead = StairUnderRoof | StairUnderPlainRoof | { omitted: StairUnderRoofOmitted };

/** Whether stair `v` arrives, given `below`, the first run of its id on the nearest storey below that has one. */
function arrivesOn(v: RStair, below: RVertical | undefined): RStair | undefined {
  if (below?.kind === "stair" && below.dir === "up") return below;
  return v.dir === "down" ? v : undefined;
}

/**
 * The stairs among a storey's `verticals` (in source order) that arrive, given `below`, the first run of an id
 * on the nearest storey below that has one.
 */
export function arrivalsOn(
  verticals: readonly RVertical[],
  below: (id: string) => RVertical | undefined,
): StairArrival[] {
  const out: StairArrival[] = [];
  for (const v of verticals) {
    if (v.kind !== "stair") continue;
    const run = arrivesOn(v, below(v.id));
    if (run) out.push({ v, run });
  }
  return out;
}

/**
 * The stairs that arrive on each of `storeys` (lowest first), each storey's in source order. One pass, upward,
 * over each storey's verticals once: the first run of each id is kept as the nearest storey below that has it,
 * as `src/lint/storeys.ts` builds the shaft's stops. On the lowest a stair arrives, from a storey not drawn, when no
 * storey above draws it: `dir down` on both is a climb drawn the wrong way round. Uncharged, as that table is.
 */
export const stairArrivalsByStorey = (storeys: readonly ResolvedPlan[], onlyIndex?: number): StairArrival[][] =>
  arrivalTable(storeys, onlyIndex).arriving;

/** {@link stairArrivalsByStorey}, and `planed`: whether each storey has a standing roof with planes, off the same pass. */
function arrivalTable(
  storeys: readonly ResolvedPlan[],
  onlyIndex?: number,
): { arriving: StairArrival[][]; planed: boolean[] } {
  const planed: boolean[] = [];
  const below = new Map<string, RVertical>();
  const arriving = storeys.map((ir, i) => {
    if (onlyIndex !== undefined && i > onlyIndex) return [];
    const { elements } = ir;
    planed.push(elements.some(hasPlanes));
    const own = elements.filter(isVertical);
    const arrivals = onlyIndex === undefined || i === onlyIndex ? arrivalsOn(own, (id) => below.get(id)) : [];
    const first = new Set<string>();
    for (const v of own) {
      if (first.has(v.id)) continue;
      first.add(v.id);
      below.set(v.id, v);
    }
    if (i > 0 || arrivals.length === 0) return arrivals;
    const above = new Set(storeys.slice(1).flatMap((s) => verticalsOf(s).map((v) => v.id)));
    return arrivals.filter((a) => !above.has(a.v.id));
  });
  return { arriving, planed };
}

const ringOf = ({ x, y, w, h }: BBox): Point[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

const boxOf = ({ x, y, w, h }: BBox): PlanBox => [x, y, x + w, y + h];

/** Whether `a` and `b` share some of `a`: of its length where `a` has no width or no depth, else of its area. */
function shares(a: PlanBox, b: PlanBox): boolean {
  const along = (k: 0 | 1): boolean =>
    a[k] === a[k + 2] ? b[k] <= a[k] && a[k] <= b[k + 2]! : Math.min(a[k + 2]!, b[k + 2]!) > Math.max(a[k], b[k]);
  return along(0) && along(1);
}

/** The least height of `c`'s surface over `q` (a box, or a segment of no width), mm above the floor. */
function least(c: CarriedRoof, q: PlanBox): number {
  charge(4 * (c.surfaces.length + c.strips.length));
  let m = Number.POSITIVE_INFINITY;
  const steps = dormered(c);
  for (const { ring, z } of c.surfaces) {
    const [x0, y0, x1, y1] = [ring[0]!.x, ring[0]!.y, ring[2]!.x, ring[2]!.y];
    const [a0, b0, a1, b1] = [Math.max(q[0], x0), Math.max(q[1], y0), Math.min(q[2], x1), Math.min(q[3], y1)];
    if (a0 > a1 || b0 > b1) continue;
    // Along a dormer's side two pieces touch at two heights: one the box only touches is not over it.
    if (steps && !shares(q, [x0, y0, x1, y1])) continue;
    // The corners run clockwise from the least x and y, and the height varies along one axis: it is
    // linear between them, so the least over the part is at one of its corners.
    const at = (x: number, y: number): number => {
      const s = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
      const t = y1 === y0 ? 0 : (y - y0) / (y1 - y0);
      return (z[0]! + (z[1]! - z[0]!) * s) * (1 - t) + (z[3]! + (z[2]! - z[3]!) * s) * t;
    };
    m = Math.min(m, at(a0, b0), at(a1, b0), at(a1, b1), at(a0, b1));
  }
  // Floor past a line: the surface is under it there.
  if (c.strips.some((b) => b[0] < b[2] && b[1] < b[3] && shares(q, b))) m = Math.min(m, 0);
  return Math.max(m, 0);
}

/** What of the box `q`, or of the segment it is with no width, stands over the convex `ring`: nothing where they only touch. */
function overlapOf(ring: readonly Point[], q: PlanBox): Point[] {
  const part = clipToConvex(ringOf({ x: q[0], y: q[1], w: q[2] - q[0], h: q[3] - q[1] }), ring, charge);
  if (part.length < 2) return [];
  const flat = q[0] === q[2] || q[1] === q[3];
  const spread = (k: "x" | "y"): number => maxOf(part.map((p) => p[k])) - minOf(part.map((p) => p[k]));
  return (flat ? spread("x") + spread("y") > 1e-6 : Math.abs(ringArea2(part)) / 2 > SLIVER) ? part : [];
}

/** {@link least} under a roof with its wings run in. */
function leastJoined({ faces, under }: JoinedRoof, q: PlanBox): number {
  charge(faces.length + under.length);
  let m = Number.POSITIVE_INFINITY;
  for (const { face } of faces) {
    const plane = planeOf(face)!;
    for (const p of overlapOf(face.ring, q)) m = Math.min(m, zAt(plane, p));
  }
  if (under.some((r) => overlapOf(r, q).length > 0)) m = Math.min(m, 0);
  return Math.max(m, 0);
}

/** The section of a carried roof along its slope: the height at `u` (0 past a line), its pieces and where they begin and end. */
interface Section {
  /** `[from, to, height at from, height at to]`: a gable's or a mono-pitch's, with or without a collar, so up to
   *  three, never rising again once they fall. */
  pieces: [number, number, number, number][];
  lo: number;
  hi: number;
  at(u: number): number;
}

/**
 * `c`'s section, its wall dormers left out, or `over` them and the `wings` run into it: then the highest anywhere along
 * the ridge, wherever it is.
 */
function sectionOf(c: CarriedRoof, k: 0 | 1, over = false, wings: JoinedRoof["faces"] = []): Section {
  const steps = dormered(c);
  if (steps) charge(2 * c.surfaces.length);
  const main = over || !steps ? c.surfaces : c.surfaces.filter((s) => !s.dormer);
  const every = main.map(({ ring, z }): Section["pieces"][number] => [
    ring[0]![k ? "y" : "x"],
    ring[2]![k ? "y" : "x"],
    z[0]!,
    z[2]!,
  ]);
  for (const { face } of wings) {
    charge(6 * face.ring.length);
    const plane = planeOf(face)!;
    const [xs, ys] = [face.ring.map((p) => p.x), face.ring.map((p) => p.y)];
    const [us, vs] = k ? [ys, xs] : [xs, ys];
    const [from, to] = [minOf(us), maxOf(us)];
    // A plane is highest across the slope at one side of the face, the same one all along it.
    const z = (u: number): number =>
      maxOf([minOf(vs), maxOf(vs)].map((v) => zAt(plane, k ? { x: v, y: u } : { x: u, y: v })));
    every.push([from, to, z(from), z(to)]);
  }
  // Beside each dormer stands the same section again.
  const pieces = steps ? [...new Map(every.map((p) => [p.join(), p])).values()] : every;
  const lo = minOf(pieces.map((p) => p[0]));
  const hi = maxOf(pieces.map((p) => p[1]));
  // `b - len + len` can round past `b`: that near an outer end is on it.
  const at = (v: number): number => {
    const u = v < lo && v > lo - 1e-6 ? lo : v > hi && v < hi + 1e-6 ? hi : v;
    return pieces.reduce(
      (m, [a, b, za, zb]) => (u < a || u > b ? m : Math.max(m, b === a ? za : za + ((zb - za) * (u - a)) / (b - a))),
      0,
    );
  };
  return { pieces, lo, hi, at };
}

/**
 * Best minimum height across the head. At an interior optimum an end is on a join or the
 * two ends are level. Clamp those candidates to the feasible starts to include both limits.
 */
function reachOf({ pieces, at }: Section, len: number, lo: number, hi: number): number {
  if (lo > hi) return 0;
  charge(2 * (4 * pieces.length + pieces.length * pieces.length) * pieces.length);
  const starts = pieces.flatMap(([a, b]) => [a, b, a - len, b - len]);
  for (const [a, b, za, zb] of pieces)
    for (const [e, f, ze, zf] of pieces) {
      // `u` on the first and `u + len` on the second at one height.
      const [p, q] = [(zb - za) / (b - a), (zf - ze) / (f - e)];
      if (b > a && f > e && p !== q) starts.push((ze + q * (len - e) - za + p * a) / (p - q));
    }
  return starts.reduce((m, start) => {
    const u = Math.max(lo, Math.min(start, hi));
    return Math.max(m, Math.min(at(u), at(u + len)));
  }, 0);
}

/** How far a stair reaches behind its head and past it, mm along its climb. */
interface Extent {
  back: number;
  front: number;
}

/**
 * The greatest height at a head whose edge runs along the slope's level lines, the stair climbing toward the lesser
 * coordinate (`way` -1) or the greater (1): what must stand `under` the roof where it is above the floor, and what must
 * stand `within` the inside wall faces `inside`; 0 where it fits nowhere.
 */
function levelReach(
  { pieces, lo, hi, at }: Section,
  way: -1 | 1,
  under: Extent,
  within: Extent,
  inside: readonly [number, number],
): number {
  charge((2 + 2 * pieces.length) * pieces.length);
  const least = ({ back, front }: Extent): number => (way < 0 ? front : back);
  const most = ({ back, front }: Extent): number => (way < 0 ? back : front);
  const a = Math.max(lo + least(under), inside[0] + least(within));
  const b = Math.min(hi - most(under), inside[1] - most(within));
  if (a > b) return 0;
  return [a, b, ...pieces.flatMap((p) => [p[0], p[1]])].reduce((m, u) => (u < a || u > b ? m : Math.max(m, at(u))), 0);
}

/** How far the farthest of the boxes `rs` is past `line` of `c`, along the runs {@link runsPast} finds it past; 0 for none. */
function reachPast(c: CarriedRoof, line: FloorLine, rs: readonly BBox[]): number {
  charge(rs.length);
  const k = line.axis === "y" ? 1 : 0;
  let mm = 0;
  for (const r of rs) {
    const [b, ring] = [boxOf(r), ringOf(r)];
    // The floor is read no farther than the ring's edge, as `runsPast` reads it.
    const past = line.up > 0 ? line.at - Math.max(b[k], c.box[k]) : Math.min(b[k + 2]!, c.box[k + 2]!) - line.at;
    if (past > mm && runsPast(c, line, ring)) mm = past;
  }
  return mm;
}

/** Whether `box` stands on some of the junction floor nothing is said about, less what a wing run in says of it. */
function onJunction(c: CarriedRoof, box: PlanBox): boolean {
  const joined = joinedOf(c);
  if (joined) return joined.open.some((r) => overlapOf(r, box).length > 0);
  return c.junctions.some((j) => j[0] < j[2] && j[1] < j[3] && shares(box, j));
}

/** Whether all of `box` stands under `c`'s surface or its strips: inside its ring, off its junctions, and under no other roof. */
function covered(layers: RoofLayers, c: CarriedRoof, box: PlanBox): boolean {
  charge(4 * (4 + 4) + 4 * c.junctions.length);
  const inside = clipToBox(ringOf({ x: box[0], y: box[1], w: box[2] - box[0], h: box[3] - box[1] }), ...c.box);
  const whole = (box[2] - box[0]) * (box[3] - box[1]);
  if (whole - Math.abs(ringArea2(inside)) / 2 > SLIVER) return false;
  if (onJunction(c, box)) return false;
  if (c.gaps) charge(4 * c.gaps.length);
  if (c.gaps?.some((g) => shares(box, g))) return false;
  return !roofedOver(layers, c, box);
}

/** The boxes of the run that climbs to `a`, and of the voids over it. */
function regionOf(a: StairArrival, voids: readonly RVoid[]) {
  const pieces = piecesOf(a.run);
  charge(voids.length);
  const cells = voids.reduce((n, v) => n + (v.parts?.length ?? 1), 0);
  charge(pieces.length + 3 * cells);
  charge(pieces.length * cells);
  // A redraw supplies the cells separately (voidPieces), with the same id as their opening.
  // A cut introduced by another corner must not detach the low end of that opening.
  const over = new Set<string>();
  const holes: BBox[] = [];
  const parts = voids.flatMap((v) =>
    (v.parts ?? [v]).map(({ at, size }) => {
      const box = { x: at.x, y: at.y, w: size.w, h: size.h };
      if (pieces.some((p) => shares(boxOf(p), boxOf(box)))) {
        over.add(v.id);
        holes.push(box);
      }
      return { id: v.id, box };
    }),
  );
  const lineHoles: BBox[] = [];
  for (const { id, box } of parts) if (over.has(id)) lineHoles.push(box);
  return { pieces, holes, lineHoles };
}

/** The last flight of a climb, the edge it ends on and that edge as a segment, across the flight's width. */
function headOf(run: RStair) {
  const { flight, edge } = flightEnd(run, true);
  const { at, size } = flight;
  return { flight, edge, head: boxOf(beyond({ x: at.x, y: at.y, w: size.w, h: size.h }, edge, 0, run.width)) };
}

/**
 * The clear height over arrival `a` on a storey of roof layers `layers` (`carrier`) whose `voids` are those of
 * that storey and whose headroom limit is `cap`: undefined when no carried roof stands over the run or its void,
 * nor would but for an outline over it.
 */
export function readStairUnderRoof(
  layers: RoofLayers,
  a: StairArrival,
  voids: readonly RVoid[],
  cap: number,
): StairUnderRoof | { omitted: StairUnderRoofOmitted } | undefined {
  const { pieces, holes, lineHoles } = regionOf(a, voids);
  const region = [...pieces, ...holes];
  let c: CarriedRoof | undefined;
  let outlined = false;
  for (const r of region) {
    const { over, hidden } = settledOver(layers, ringOf(r));
    outlined ||= hidden !== undefined;
    for (const o of over) {
      if (c === undefined) c = o;
      else if (o !== c) return { omitted: "overlapping-ceilings" };
    }
  }
  if (!c) return outlined ? { omitted: "roof-outline" } : undefined;
  if (!region.every((r) => covered(layers, c, boxOf(r)))) return { omitted: "partly-uncovered" };
  const joined = joinedOf(c);
  const leastOver = (q: PlanBox): number => (joined ? leastJoined(joined, q) : least(c, q));
  charge(4 * (c.surfaces.length + (joined?.faces.length ?? 0)));
  const slope = c.surfaces.some((s) => s.z[0] !== s.z[3]) ? 1 : 0;
  // With a wing run in, the main roof's line goes on to where the wing's roof stands over it. All floor with no headroom is
  // past a line of this axis, so the wing's own, which run up the slope, are never the only one gone past.
  const lines = joined ? joined.lines.filter((l) => l.axis === (slope ? "y" : "x")) : c.lines;
  const pastOf = (rs: readonly BBox[]): PastLine[] =>
    lines.map((line) => ({ line, mm: reachPast(c, line, rs) })).filter((p) => p.mm > 0);
  const [byStair, byVoid] = [pastOf(pieces), pastOf(lineHoles)];
  const past = lines.filter((l) => [...byStair, ...byVoid].some((p) => p.line === l));
  // The head edge, across the flight's width, centred as the flight is drawn.
  const { flight, edge, head } = headOf(a.run);
  const headUnderRoof = leastOver(head);
  // A wing run in may stand higher than a mono-pitch main roof does inside its wall centrelines.
  const highest = [...c.surfaces, ...(joined?.faces.map((f) => f.face) ?? [])].reduce(
    (m, s) => Math.max(m, maxOf(s.z)),
    0,
  );
  const across = head[slope + 2]! - head[slope]!;
  const section = sectionOf(c, slope);
  // Each carried section has one continuous run above the floor. For a move or a turn it
  // stops at the inside faces even where there is headroom over the wall itself.
  const lo = Math.max(section.lo, c.box[slope] + (c.halves?.[slope] ?? c.halfWall));
  const hi = Math.min(section.hi, c.box[slope + 2]! - (c.halves?.[slope + 2] ?? c.halfWall));
  const along = 1 - slope;
  const breadth =
    c.box[along + 2]! - c.box[along]! - (c.halves ? c.halves[along]! + c.halves[along + 2]! : 2 * c.halfWall);
  // The flights and landings move together. A stair can move within a larger opening,
  // so the opening counts for coverage and past lines above, but cannot rule out a move or turn.
  const span: PlanBox = [...head];
  for (const r of pieces) {
    span[0] = Math.min(span[0], r.x);
    span[1] = Math.min(span[1], r.y);
    span[2] = Math.max(span[2], r.x + r.w);
    span[3] = Math.max(span[3], r.y + r.h);
  }
  const length = (k: number) => span[k + 2]! - span[k]!;
  const before = head[slope] - span[slope];
  const after = span[slope + 2]! - head[slope + 2]!;
  const square = across > 0 ? along : slope;
  const drawn = edge === "top" || edge === "left" ? -1 : 1;
  const either = isBlockStair(a.run) || a.run._tail !== undefined;
  const ways: (-1 | 1)[] = across === 0 ? [drawn] : either ? [-1, 1] : [-1];
  const boxed = (box: PlanBox, r: BBox): PlanBox => [
    Math.min(box[0], r.x),
    Math.min(box[1], r.y),
    Math.max(box[2], r.x + r.w),
    Math.max(box[3], r.y + r.h),
  ];
  const extent = (box: PlanBox): Extent => {
    const [lesser, greater] = [head[square]! - box[square]!, box[square + 2]! - head[square + 2]!];
    return drawn < 0 ? { back: greater, front: lesser } : { back: lesser, front: greater };
  };
  // The landing at the head is under the roof; the one at the foot is a storey down, and only the walls bound it.
  // Read only for a stair that is told where to go: one low enough, and past no line, which is another warning.
  const deep = a.landing && past.length === 0 && headUnderRoof < a.landing.below ? a.landing.depth : 0;
  const foot = flightEnd(a.run, false);
  const landingAt = (f: RStair, e: typeof edge): BBox =>
    beyond({ x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h }, e, deep, a.run.width);
  const headed = deep > 0 ? boxed(span, landingAt(flight, edge)) : span;
  const landed = deep > 0 ? boxed(headed, landingAt(foot.flight, foot.edge)) : span;
  const inside = [
    c.box[slope] + (c.halves?.[slope] ?? c.halfWall),
    c.box[slope + 2]! - (c.halves?.[slope + 2] ?? c.halfWall),
  ] as const;
  const reachWith = (way: -1 | 1, under: PlanBox, within: PlanBox, of = section): number =>
    within[1 - square + 2]! - within[1 - square]! <= breadth
      ? levelReach(of, way, extent(under), extent(within), inside)
      : 0;
  const level: StairUnderRoof["level"] = ways.map((way) => {
    const bare = reachWith(way, span, span);
    return {
      climbs: slope ? (way < 0 ? "up" : "down") : way < 0 ? "left" : "right",
      height: deep > 0 ? reachWith(way, headed, landed) : bare,
      bare,
    };
  });
  /** The best height moved across the slope, what is `under` the roof and what is `within` the walls each in its own bounds. */
  const moved = (under: PlanBox, within: PlanBox, of = section): number => {
    if (within[along + 2]! - within[along]! > breadth) return 0;
    const least = Math.max(of.lo + head[slope] - under[slope], inside[0] + head[slope] - within[slope]);
    const most = Math.min(
      of.hi - (under[slope + 2]! - head[slope + 2]!),
      inside[1] - (within[slope + 2]! - head[slope + 2]!),
    );
    return reachOf(of, across, least, most - across);
  };
  const dormers = c.surfaces.some((s) => s.dormer);
  const wings = joined?.faces.filter((f) => f.of !== c.roof) ?? [];
  charge(4 * wings.length);
  // As `joinCarried` reads a wing: by its lining where that rises above this floor.
  const wingLined =
    c.unlined && wings.some((f) => f.of.surfaces!.some((s) => s.kind === "ceiling" && s.z.some((z) => z > c.drop)));
  const above = dormers || wings.length > 0 ? sectionOf(c, slope, true, wings) : undefined;
  const turned = above ? ways.reduce((m, way) => Math.max(m, reachWith(way, headed, landed, above)), 0) : 0;
  const bareReach = across === 0 ? level[0]!.bare : moved(span, span);
  const landsAlong = landed[slope] < span[slope] || landed[slope + 2]! > span[slope + 2]!;
  // A straight stair across the slope has its landings beside it: only the walls at its sides can stop those.
  const beside = landed[along + 2]! - landed[along]! <= breadth;
  // The keys cover both the head and the flight. A stair crossing onto
  // the bare roof still gives an upper bound. Keep the shared record intact.
  if (c.dormerLining) charge(4 * pieces.length + past.length);
  const finished = c.dormerLining && pieces.every((p) => underDormerLining(c, ringOf(p)));
  return {
    roof: finished ? { ...c, unlined: false } : c,
    head: Math.min(headUnderRoof, cap),
    headUnderRoof,
    highest,
    reach: across === 0 ? level[0]!.height : landsAlong ? moved(headed, landed) : beside ? bareReach : 0,
    bareReach,
    ...(above
      ? {
          dormer: {
            moved: across === 0 ? turned : moved(headed, landed, above),
            turned,
            under: wings.length === 0 ? ("dormer" as const) : dormers ? ("both" as const) : ("wing" as const),
          },
        }
      : {}),
    ...(wingLined ? { wingLined } : {}),
    landsAlong,
    voidExtends: holes.some((h) => h.x < span[0] || h.y < span[1] || h.x + h.w > span[2] || h.y + h.h > span[3]),
    wider: before > 0 || after > 0 || length(along) > breadth,
    wallBound: lo > section.lo || hi < section.hi || length(1 - square) > breadth,
    across,
    level,
    flight: Math.min(minOf(pieces.map((p) => leastOver(boxOf(p)))), cap),
    past,
    byStair,
    byVoid,
    remoteVoid: byVoid.length > 0 && lineHoles.length > holes.length,
    ...(past.length > 0
      ? {
          pastBy:
            byStair.length === 0 ? ("void" as const) : byVoid.length === 0 ? ("stair" as const) : ("both" as const),
        }
      : {}),
  };
}

/**
 * The `arrivals` of storey `ir` (its stairs that arrive, as {@link arrivalsOn} reads them) read under the roofs
 * carried onto it and its own (`layers`, from `carrier` and `withOwnRoofs`): from the stop drawn there to its reading, in source order. Charged
 * to the caller's meter, and nothing when no stair arrives. `storeys`, that one last, when one of them has a roof with
 * planes ({@link lowestPlaned}): a stair the carried roofs give nothing for is then read under those that are not carried.
 */
export function stairsUnderRoof(
  ir: ResolvedPlan,
  layers: RoofLayers | undefined,
  arrivals: readonly StairArrival[],
  limit?: HeadroomCap,
  storeys?: readonly ResolvedPlan[],
  /** The storey's voids, where they are not the ones drawn. */
  given?: readonly RVoid[],
): Map<RStair, StairRoofRead> {
  const out = new Map<RStair, StairRoofRead>();
  if (arrivals.length === 0) return out;
  charge(ir.elements.length);
  const voids = given ?? ir.elements.filter((e): e is RVoid => e.kind === "void");
  // A slab can rule out a headroom figure. Lint still needs the roof itself and its floor lines.
  const cap = typeof limit === "number" ? limit : Number.POSITIVE_INFINITY;
  let plain: ReturnType<typeof plainRoofs> | undefined;
  for (const a of arrivals) {
    let r: StairRoofRead | undefined = layers && readStairUnderRoof(layers, a, voids, cap);
    if (!r && storeys) {
      plain ??= plainRoofs(layersDown(storeys, layers), storeys);
      const { pieces, holes } = regionOf(a, voids);
      const { head } = headOf(a.run);
      r = plain(pieces.map(boxOf), holes.map(boxOf), head, cap);
    }
    if (r) out.set(a.v, r);
  }
  return out;
}

const hasPlanes = (e: ResolvedPlan["elements"][number]): boolean => standingRoof(e) && e.surfaces !== undefined;

/** The index of the lowest of `storeys` with a standing roof that declares planes; -1 for none. */
export const lowestPlaned = (storeys: readonly ResolvedPlan[]): number =>
  storeys.findIndex((ir) => ir.elements.some(hasPlanes));

/** A reading as `describe --facts stairs` prints it ({@link StairRoofReading}). */
function factOf(r: StairRoofRead, levelOf: (c: { from: number }) => number, cap: HeadroomCap): StairRoofReading {
  if ("omitted" in r)
    return r.omitted === "roof-outline" || r.omitted === "roof-not-carried"
      ? { under_roof_omitted: r.omitted }
      : { under_roof: { omitted: r.omitted } };
  if (cap === "slab-above-too-thick") return { clear_height_omitted: cap };
  // Under a roof read by its faces there is no one line to measure from.
  const past = !("past" in r)
    ? r.below
      ? { past_line: true as const }
      : {}
    : r.past.length > 0
      ? { past_line: true as const, past_mm: atMicron(maxOf([...r.byStair, ...r.byVoid].map((p) => p.mm))) }
      : {};
  const [roof_level, head, flight] = [levelOf(r.roof), atMicron(r.head), atMicron(r.flight)];
  return {
    under_roof: r.roof.unlined
      ? { roof_level, unlined: true, head_at_most_mm: head, flight_at_most_mm: flight, ...past }
      : { roof_level, head_mm: head, flight_mm: flight, ...past },
  };
}

/**
 * `describe --facts stairs`' reader ({@link import("../describe.js").FactReaders.stairs}): by storey,
 * lowest first, each stair that arrives under a carried roof or its storey's own and its fact. A storey no stair arrives on is not
 * read. The plan shares one step meter. Past it, each remaining arrival reads `budget`,
 * since whether a roof reaches it is unknown. A selected storey still needs the stops
 * and roofs below it, but no other storey's headroom measurements.
 *
 * @internal `used` starts the plan near its limit in budget tests.
 */
export function stairUnderRoofFacts(
  storeys: readonly ResolvedPlan[],
  used = 0,
  onlyIndex?: number,
): Map<RStair, StairRoofReading>[] {
  const measure = analysisMeter(used);
  const onto = carrier(storeys);
  const { arriving, planed } = arrivalTable(storeys, onlyIndex);
  const lowest = planed.indexOf(true);
  return storeys.map((ir, i) => {
    const out = new Map<RStair, StairRoofReading>();
    const arrivals = arriving[i]!;
    if (arrivals.length === 0) return out;
    const levelOf = (c: { from: number }): number => storeys[c.from]!.level ?? c.from;
    const run = measure(() => {
      const below = onto(i);
      const layers = planed[i] ? withOwnRoofs(below, ir, i) : below;
      const down = lowest >= 0 && lowest <= i ? storeys.slice(0, i + 1) : undefined;
      if (!layers && !down) return;
      const cap = headroomCap(ir, i + 1 < storeys.length);
      for (const [v, r] of stairsUnderRoof(ir, layers, arrivals, cap, down)) out.set(v, factOf(r, levelOf, cap));
    });
    if ("omitted" in run)
      for (const { v } of arrivals) if (!out.has(v)) out.set(v, { under_roof: { omitted: "budget" } });
    return out;
  });
}
