/**
 * **The exterior ring closed by the roof of a storey below** (the design
 * `docs/plans/product-roadmap/design/roof-across-storeys.md`, § "The ring closed by the roof"), for
 * `W_EXTERIOR_RING_OPEN`. An attic's gables have nothing to meet at the eaves: the roof comes down to the
 * floor there and closes the storey. So the line where it does ({@link FloorLine}, the line the clear-height
 * facts report) is read as a piece of exterior wall, in three steps:
 *
 *  1. An open shell's end **reaches** a line when it lies within the line's length, widened at each end by half
 *     the thickness of the wall the roof covers, and either past the line or inside it by no more than half its
 *     own wall's thickness (what a square cap would add; an end that meets nothing is drawn without one) and
 *     {@link MEETS_ROOF_MM}.
 *  2. An end that stops inside is carried on to the line, and the line counts as wall between the outermost
 *     ends that reach it (including where their gables cross it), broken wherever open-air ground
 *     (an `outdoor` surface, a room open to the sky)
 *     comes to within {@link MEETS_ROOF_MM} of the line: a balcony cut into the roof there is closed by the walls
 *     round it or not at all. Ground set further back leaves the line whole.
 *  3. The ends count as closed only when the exterior walls with those pieces leave **no room out**, on the
 *     reading the rule already uses (`roomsOutside`, `src/analyze/open-shell.ts`). It is asked of the whole
 *     storey. If a reported hole alone keeps it open, the same check with the hole bridged can still clear
 *     the uninterrupted eaves beside it ({@link eavesBesideHoles}).
 *
 * This only ever takes warnings away. Where the walls leave no gap to pair (one straight gable standing alone, the other not
 * written: `openShells` reads walls on one straight line as no shell), there is none to take, and no warning is no
 * evidence that the storey is closed.
 *
 * **Whose line counts.** A roof closes a room only where it is that room's ceiling, so a line is read only when
 * its roof is the one `carriedOver` gives every room left outside with floor over its ring (a storey's own roof
 * over a room settles it, and the line is not read), and when no other roof stands over the floor past the line
 * or just inside it (`roofedOver`): under a dormer that floor may be open to the outside. The stretch of a line
 * beside a valley does count. The question is whether the walls written meet the declared roof; nothing is said
 * about the floor beyond it.
 *
 * Nothing here is drawn, and `describe()` still says `no-closed-exterior-ring`: its areas are the author's walls'.
 *
 * The roofs and ends are read under a step meter of the storey's own, charged before each piece of work; the
 * second reading of the walls runs under the caps of the first. Past either nothing is closed; past the plan's
 * total nothing is known, and the rule reports no gap. It says so in the coverage report.
 */

import { outdoorsOf } from "../analyze/access-graph.js";
import { isOpenAir } from "../analyze/room-kinds.js";
import { carriedOver, type CarriedRoof, type FloorLine, type PlanBox, roofedOver } from "../analyze/carried-roof.js";
import { charge } from "../analyze/ring-charge.js";
import type { GapContinuation, GapEnds, OrderedEnd } from "./gap-places.js";
import { endsOfWall, type OpenShells, type OpenShellsRefused, type ShellEnd } from "../analyze/open-shell.js";
import { roomsOutside } from "./outside-rooms.js";
import type { FaceRoom } from "../analyze/wall-faces.js";
import type { Point } from "../ast.js";
import { outdoorRing } from "../elements/outdoor.js";
import { chargeSteps } from "../expr.js";
import { roomRing } from "../geometry/room-ring.js";
import { clipToBox, edgesOf, ringArea2, sideCover } from "../geometry/slab-area.js";
import type { RRoom, RWall } from "../ir.js";
import type { LintContext, RoofsAbove } from "./context.js";
import type { StepStop } from "./plan-steps.js";
import { meterStorey } from "./storey-steps.js";

/**
 * How far inside the line a wall's end may stop, past half its own thickness, and still meet the roof (mm). The line is worked out from
 * an eaves height and a pitch, and is only as good as they are: 5 cm and 1° move it by 66 and 65 mm at 37°,
 * 93 mm together as independent errors. It is this rule's own figure and no ruleset number: `wallGapMm` has the
 * same default and the opposite job, as it reports every slit between two walls up to that width.
 */
export const MEETS_ROOF_MM = 100;

/** An end that stops inside a line by no more than this is said to stop short of it, in the message (mm). */
const NEAR_ROOF_MM = 1000;

/** The line as a wall: thin, so that it covers no floor a room should not have past it (mm). */
const LINE_MM = 2;

/** Float noise on a coordinate, mm. */
const NOISE = 1e-6;

/**
 * What closes the storey along `line` between `u` and `v`: the line, and round the floor of each of the roof's dormers
 * there, whose sides and front stand past it. Not the outer edge of one with open-air ground over some of it (`open`).
 */
function* closing(
  { bays = [] }: CarriedRoof,
  { axis, at, up }: FloorLine,
  [u, v]: readonly [number, number],
  open: readonly (readonly [number, number])[],
): Generator<[Point, Point]> {
  const [k, j] = axis === "y" ? [1, 0] : [0, 1];
  const point = (along: number, w: number): Point => (axis === "y" ? { x: along, y: w } : { x: w, y: along });
  chargeSteps(bays.length * (1 + open.length));
  let from = u;
  const here = bays
    .filter((b) => b.axis === axis && b.up === up && b.box[j]! < v && u < b.box[j + 2]!)
    .sort((a, b) => a.box[j]! - b.box[j]!);
  for (const { box } of here) {
    const out = up > 0 ? box[k]! : box[k + 2]!;
    const [lo, hi] = [box[j]!, box[j + 2]!];
    const aired = open.some(([s, t]) => s < hi && lo < t);
    // A wall that ends within the dormer's sides opens onto all of its floor: that is gone round whole, and the line
    // joins the wall's end to the side. Beside open-air ground only the stretch asked for is drawn.
    const [a, b] = aired ? [Math.max(lo, u), Math.min(hi, v)] : [lo, hi];
    if (Math.abs(a - from) > LINE_MM) yield [point(from, at), point(a, at)];
    if (a === lo) yield [point(a, at), point(a, out)];
    if (b === hi) yield [point(b, at), point(b, out)];
    if (!open.some(([s, t]) => s < b && a < t)) yield [point(a, out), point(b, out)];
    if (b - v > LINE_MM) yield [point(v, at), point(b, at)];
    from = b;
  }
  if (v - from > LINE_MM) yield [point(from, at), point(v, at)];
}

/** An end of an open shell against the line of a roof carried onto the storey. */
export interface EndAtRoof {
  /** The nearest line, and its roof. */
  roof: CarriedRoof;
  line: FloorLine;
  /** How far inside that line the end stops; 0 or less past it, mm. */
  inside: number;
  /** Whether it stops short of that line (step 1). */
  short: boolean;
  /** Whether it counts as meeting a roof on some line. */
  reaches: boolean;
}

/** What the roofs of the storeys below close of a storey's open shells. */
export interface RingByRoof {
  /** The walls supplied by the roof, including the breaks for open air. */
  pieces: readonly RWall[];
  /** The ends that reach a line or stop short of one, by {@link endKey}. */
  ends: ReadonlyMap<string, EndAtRoof>;
  /** Ends strictly inside the shared edge of two indoor rooms, no open-air ground on the wall's line, or
   *  none on the gap itself where the two rooms cover it whole. Only relevant once both are enclosed. */
  interior: ReadonlySet<string>;
  /** The walls and the lines between them leave no room out. */
  closed: boolean;
  /** The rooms they do leave out, in source order. */
  left: readonly RRoom[];
  /** The outlines of the storey's open-air ground. */
  air: readonly Point[][];
}

/**
 * Is there open-air ground on the way from a wall's end to `to`, on its own line: within the wall's body and
 * {@link MEETS_ROOF_MM} of it? A line on neither axis is not read, and says yes. Charged to the caller's meter.
 */
export function groundOnWay(air: readonly Point[][], { at, wall }: ShellEnd, to: Point): boolean {
  const axis = Math.abs(at.x - to.x) <= NOISE ? "x" : Math.abs(at.y - to.y) <= NOISE ? "y" : undefined;
  if (!axis) return true;
  const w = wall.thickness / 2 + MEETS_ROOF_MM;
  const box: PlanBox =
    axis === "x"
      ? [at.x - w, Math.min(at.y, to.y), at.x + w, Math.max(at.y, to.y)]
      : [Math.min(at.x, to.x), at.y - w, Math.max(at.x, to.x), at.y + w];
  return air.some((ring) => {
    charge(4 * (ring.length + 4));
    return Math.abs(ringArea2(clipToBox(ring, ...box))) > 1;
  });
}

/** The outlines of a storey's open-air ground: its `outdoor` surfaces and its rooms open to the sky. */
export function airRings(ctx: Pick<LintContext, "ir" | "rooms">): Point[][] {
  return [...outdoorsOf(ctx.ir).map(outdoorRing), ...ctx.rooms.filter(isOpenAir).map((r) => roomRing(r))];
}

/** Does `p` stand on the roof line an end meets, within `off` of it, and no further than that past where the line ends? */
export function onEaves({ line: { axis, at }, roof: { box } }: EndAtRoof, p: Point, off: number): boolean {
  const [u, lo, hi] = axis === "y" ? [p.x, box[0], box[2]] : [p.y, box[1], box[3]];
  return Math.abs(p[axis] - at) <= off && u >= lo - off && u <= hi + off;
}

/** One end of one wall. */
export const endKey = (e: Pick<ShellEnd, "wall" | "which">): string => `${e.wall.id}|${e.which}`;

/** Does the wall run inward, away from the line, as it comes to this end? A hole's edge does. */
function runsInward({ wall, which, at }: ShellEnd, { axis, up }: FloorLine): boolean {
  const from = which === 0 ? wall.points[1]! : wall.points[wall.points.length - 2]!;
  return up * (at[axis] - from[axis]) > NOISE;
}

/** The floor past `line` up to the ring's edge, and {@link MEETS_ROOF_MM} inside it. */
function edgeFloor({ box: [x0, y0, x1, y1] }: CarriedRoof, { axis, at, up }: FloorLine): PlanBox {
  const inside = at + up * MEETS_ROOF_MM;
  if (axis === "y") return up > 0 ? [x0, y0, x1, inside] : [x0, inside, x1, y1];
  return up > 0 ? [x0, y0, inside, y1] : [inside, y0, x1, y1];
}

/** The stretches of `line`, along it, that open-air ground is written over, at the floor {@link edgeFloor} reads.
 *  Each piece of ground that has one goes onto `cutting`. */
function openAirOver(
  air: readonly Point[][],
  roof: CarriedRoof,
  line: FloorLine,
  cutting: Set<readonly Point[]>,
): [number, number][] {
  const box = edgeFloor(roof, line);
  const [lo, hi] = line.axis === "y" ? [box[1], box[3]] : [box[0], box[2]];
  const cuts: [number, number][] = [];
  for (const ring of air) {
    charge(4 * (ring.length + 4));
    const over = clipToBox(ring, ...box);
    if (Math.abs(ringArea2(over)) <= 1) continue;
    cutting.add(ring);
    // Look across the strip from its lower coordinate. Every covered column either
    // starts on that face or crosses a real edge in the strip. Clipping can join
    // disconnected wings with a zero-width bridge on either face: sideCover cancels
    // its two passes, and neither face contributes an interior edge.
    charge(over.length * (4 + Math.ceil(Math.log2(over.length))));
    const edges = edgesOf(over, [], line.axis === "y");
    for (const interval of sideCover(edges, 1, lo, 1)) cuts.push(interval);
    for (const { ax, ay, bx, by } of edges) {
      if (ay === by || (ax === bx && (ax === lo || ax === hi))) continue;
      cuts.push([Math.min(ay, by), Math.max(ay, by)]);
    }
  }
  if (cuts.length) charge(cuts.length * (2 + Math.ceil(Math.log2(cuts.length))));
  return cuts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** The carried roofs that are the ceiling of every room left outside over their ring, each with half the
 *  thickness of the wall it covers. */
function ceilings({ layers }: RoofsAbove, rooms: readonly RRoom[]) {
  const read = rooms.map((r) => {
    charge(3 * (r.poly?.length ?? 4));
    const ring = roomRing(r);
    return { ring, over: carriedOver(layers, ring) };
  });
  return layers.flatMap((layer) => {
    charge(layer.length * (1 + read.length));
    // Two roofs on one ring can disagree without overlapping at the steeper
    // roof's floor line. Mark the first candidate during the charged visit to
    // the second. No extra scan of ordinary wings on separate rings.
    const first = new Map<RWall | string, { shared: boolean }>();
    return layer.flatMap(({ carried: roof, half, wall }) => {
      // Even a shallow plane wholly below this floor still claims its ring.
      const candidate = { shared: false };
      if (wall) {
        // Each selection owns its geometry. Identify the same set even for a
        // different start or winding. Only the lookup key ignores order.
        let key: RWall | string;
        if ("thickness" in wall) key = wall;
        else {
          chargeSteps(wall.ids.length);
          const chars = wall.ids.reduce((n, id) => n + id.length + 1, 0);
          chargeSteps(chars * (2 + Math.ceil(Math.log2(wall.ids.length))));
          key = [...wall.ids].sort().join("\0");
        }
        const prior = first.get(key);
        if (prior) {
          prior.shared = true;
          return [];
        }
        first.set(key, candidate);
      }
      if (!roof || !read.some((r) => r.over.includes(roof))) return [];
      const other = read.some(({ ring, over }) => {
        if (over.includes(roof)) return false;
        charge(4 * (ring.length + 4));
        return Math.abs(ringArea2(clipToBox(ring, ...roof.box))) > 1;
      });
      return other ? [] : [{ roof, half, candidate }];
    });
  });
}

/** From an end past the eaves, walk back to the first crossing. A return can put
 *  the end well away from where the gable crosses the line. Never extrapolate. */
function crossing({ wall, at: end, which }: ShellEnd, { axis, at, up }: FloorLine): number | undefined {
  const o = axis === "y" ? "x" : "y";
  const step = which === 0 ? 1 : -1;
  let a = end;
  for (let i = which === 0 ? 1 : wall.points.length - 2; i >= 0 && i < wall.points.length; i += step) {
    chargeSteps(1);
    if (wall.arcs?.[Math.min(i, i - step)]) return;
    const b = wall.points[i]!;
    if (up * (b[axis] - at) >= 0) return a[o] + ((b[o] - a[o]) * (at - a[axis])) / (b[axis] - a[axis]);
    a = b;
  }
}

/** The free end that `e`'s wall, run on along its own line, comes to first: the far side of `e`'s gap. */
function facingEnd(e: ShellEnd, axis: "x" | "y", ends: readonly ShellEnd[]): ShellEnd | undefined {
  const o = axis === "x" ? "y" : "x";
  const out = Math.sign(e.at[o] - e.wall.points[e.which === 0 ? 1 : 0]![o]);
  let near: ShellEnd | undefined;
  charge(ends.length);
  for (const f of ends) {
    const off = out * (f.at[o] - e.at[o]);
    if (f.at[axis] === e.at[axis] && off > 0 && (!near || off < out * (near.at[o] - e.at[o]))) near = f;
  }
  return near;
}

/** A free end on a straight cross wall can face another such end inside the house.
 *  Require indoor floor on both sides of its entire cap, on the actual common edge
 *  of two rectangles, with no open-air ground on the wall's line or within {@link MEETS_ROOF_MM}
 *  of its faces: the gap could lead onto it. Ground on that line past the gap is no way out of it where one
 *  room on each side covers the whole gap, from the end to the one it faces, and both walls' caps, and where every
 *  piece of that ground breaks a roof line (`cutting`): `"past-ground"`, that ground onto `beside`. It is taken only
 *  for a whole line ({@link insideEnds}), and only where the ring leaves the ground outside ({@link ringByRoof}). A gap with no end to face runs on to the eaves: `false`.
 *  This supplies no wall and closes no room. */
function betweenRooms(
  e: ShellEnd,
  { ends, rooms }: Pick<OpenShells, "ends" | "rooms">,
  air: readonly Point[][],
  cutting: ReadonlySet<readonly Point[]>,
  beside: Set<readonly Point[]>,
): boolean | "past-ground" {
  const { at, wall } = e;
  if (wall.points.length !== 2 || wall.arcs?.[0]) return false;
  const [a, b] = wall.points;
  const axis = a!.x === b!.x ? "x" : a!.y === b!.y ? "y" : undefined;
  if (!axis) return false;
  const o = axis === "x" ? "y" : "x";
  const h = wall.thickness / 2;
  /** Does one room on each side, on the walls' line, cover `from..to` along it, and reach past a face `cap` off it? */
  const covered = (from: number, to: number, cap: number): boolean => {
    let before = false;
    let after = false;
    charge(4 * rooms.length);
    for (const r of rooms) {
      if (r.poly || r.circle || r.edges) continue;
      const ring = roomRing(r);
      const lo = ring[0]!;
      const hi = ring[2]!;
      if (lo[o] >= from || hi[o] <= to) continue;
      if (lo[axis] === at[axis] && hi[axis] > at[axis] + cap) after = true;
      if (hi[axis] === at[axis] && lo[axis] < at[axis] - cap) before = true;
    }
    return before && after;
  };
  /** The open-air ground over the walls' line between `from` and `to`, `cap` and the rule's 100 mm to each side. */
  const over = (rings: readonly Point[][], from: number, to: number, cap: number): Point[][] => {
    const [u, v] = [at[axis] - cap - MEETS_ROOF_MM, at[axis] + cap + MEETS_ROOF_MM];
    const box: PlanBox = axis === "x" ? [u, from, v, to] : [from, u, to, v];
    return rings.filter((ring) => {
      charge(4 * (ring.length + 4));
      return Math.abs(ringArea2(clipToBox(ring, ...box))) > 1;
    });
  };
  if (!covered(at[o] - h, at[o] + h, h)) return false;
  // The gap runs on from this end along the wall's line, past the rooms read here.
  const onLine = over(air, -Infinity, Infinity, h);
  if (onLine.length === 0) return true;
  if (onLine.some((ring) => !cutting.has(ring))) return false;
  const facing = facingEnd(e, axis, ends);
  if (!facing) return false;
  const cap = Math.max(h, facing.wall.thickness / 2);
  const [from, to] = [Math.min(at[o], facing.at[o]) - cap, Math.max(at[o], facing.at[o]) + cap];
  // All the ground again: beside a thicker wall the strip is wider than this end's own.
  if (!covered(from, to, cap) || over(air, from, to, cap).length > 0) return false;
  for (const ring of onLine) beside.add(ring);
  return "past-ground";
}

/** The ends that face another inside the house ({@link betweenRooms}), onto `interior`. With ground on the wall's
 *  line they are returned instead, that ground with them, and only where each other free end on it meets a roof or is inside too: a gap further along may lead onto
 *  that ground, or run out to the eaves. */
function insideEnds(
  open: OpenShells,
  air: readonly Point[][],
  cutting: ReadonlySet<readonly Point[]>,
  ends: ReadonlyMap<string, EndAtRoof>,
  interior: Set<string>,
): { past: string[]; beside: ReadonlySet<readonly Point[]> } {
  charge(open.ends.length);
  const beside = new Set<readonly Point[]>();
  const past: ShellEnd[] = [];
  const out: ShellEnd[] = [];
  for (const e of open.ends) {
    if (ends.get(endKey(e))?.reaches) continue;
    const inside = betweenRooms(e, open, air, cutting, beside);
    if (inside === true) interior.add(endKey(e));
    else (inside ? past : out).push(e);
  }
  charge(2 * past.length + 2 * out.length);
  const [xs, ys] = [new Set(out.map((e) => e.at.x)), new Set(out.map((e) => e.at.y))];
  const whole = past.filter(({ wall: { points }, at }) =>
    points[0]!.x === points[1]!.x ? !xs.has(at.x) : !ys.has(at.y),
  );
  return { past: whole.map(endKey), beside };
}

/** A ring of ground as {@link roomsOutside} takes a room. */
function groundRoom(ring: readonly Point[]): FaceRoom {
  charge(2 * ring.length);
  const lo = ring.reduce((m, p) => ({ x: Math.min(m.x, p.x), y: Math.min(m.y, p.y) }));
  const hi = ring.reduce((m, p) => ({ x: Math.max(m.x, p.x), y: Math.max(m.y, p.y) }));
  return { id: "ground", at: lo, size: { w: hi.x - lo.x, h: hi.y - lo.y }, poly: [...ring] };
}

/** Steps 1 and 2: the ends against the lines, onto `ends`; the pieces of wall the roofs stand for; the open-air
 *  ground that breaks a line, onto `cutting`. */
function piecesOfRoof(
  open: OpenShells,
  roofs: RoofsAbove,
  air: readonly Point[][],
  ends: Map<string, EndAtRoof>,
  cutting: Set<readonly Point[]>,
): RWall[] {
  const out: RWall[] = [];
  const piece = (of: RWall, thickness: number, a: Point, b: Point): void => {
    const { arcs: _arcs, _derived: _from, ...wall } = of;
    out.push({ ...wall, id: `roof|${out.length}`, thickness, points: [a, b], closed: false, openings: [] });
  };
  for (const { roof, half, candidate } of ceilings(roofs, open.rooms)) {
    if (candidate.shared) continue;
    for (const line of roof.lines) {
      // A dormer's own line bounds its bay, which the main roof's line goes round ({@link closing}).
      if (line.dormer) continue;
      if (roofedOver(roofs.layers, roof, edgeFloor(roof, line))) continue;
      const { axis, at, up } = line;
      const o = axis === "y" ? "x" : "y";
      const k = axis === "y" ? 0 : 1;
      const lo = roof.box[k] - (roof.halves?.[k] ?? half);
      const hi = roof.box[k + 2]! + (roof.halves?.[k + 2] ?? half);
      const onLine = (u: number): Point => (axis === "y" ? { x: u, y: at } : { x: at, y: u });
      chargeSteps(1 + 3 * open.ends.length);
      const met: ShellEnd[] = [];
      for (const e of open.ends) {
        if (e.at[o] < lo - NOISE || e.at[o] > hi + NOISE) continue;
        const inside = up * (e.at[axis] - at);
        const reaches = inside <= e.wall.thickness / 2 + MEETS_ROOF_MM + NOISE;
        if (reaches) met.push(e);
        else if (inside > NEAR_ROOF_MM + e.wall.thickness / 2 || runsInward(e, line)) continue;
        const known = ends.get(endKey(e));
        const nearer = !known || Math.abs(inside) < Math.abs(known.inside);
        const nearest = nearer ? { roof, line, inside, short: !reaches } : known;
        ends.set(endKey(e), { ...nearest, reaches: reaches || known?.reaches === true });
      }
      if (met.length === 0) continue;
      const along: number[] = [];
      for (const e of met) {
        along.push(e.at[o]);
        const inside = up * (e.at[axis] - at);
        if (inside > LINE_MM / 2) piece(e.wall, e.wall.thickness, e.at, onLine(e.at[o]));
        if (inside >= 0) continue;
        const u = crossing(e, line);
        if (u !== undefined && u >= lo && u <= hi) along.push(u);
      }
      let from = along.reduce((m, u) => Math.min(m, u));
      const to = along.reduce((m, u) => Math.max(m, u));
      const ground = openAirOver(air, roof, line, cutting);
      for (const [a, b] of [...ground, [to, to] as const]) {
        if (Math.min(a, to) - from > LINE_MM)
          for (const [p, q] of closing(roof, line, [from, Math.min(a, to)], ground)) piece(met[0]!.wall, LINE_MM, p, q);
        from = Math.max(from, b);
      }
    }
  }
  return out;
}

/** Does this straight wall end point exactly at the other along one axis? A curved end has no straight continuation. */
function faces({ wall, which, at }: ShellEnd, to: Point): boolean {
  const { from, seg } = endsOfWall(wall)[which]!;
  if (wall.arcs?.[seg]) return false;
  return (
    (from.x === at.x && at.x === to.x && (at.y - from.y) * (to.y - at.y) > 0) ||
    (from.y === at.y && at.y === to.y && (at.x - from.x) * (to.x - at.x) > 0)
  );
}

/** A single uninterrupted piece of the roof line spans these ends, even if a gable runs past the line. */
function spans(roof: RingByRoof, gap: GapEnds): boolean {
  const [a, b] = gap;
  const met = roof.ends.get(endKey(a));
  if (!met?.reaches || met.short) return false;
  const { axis, at } = met.line;
  const o = axis === "x" ? "y" : "x";
  const lo = Math.min(a.at[o], b.at[o]);
  const hi = Math.max(a.at[o], b.at[o]);
  if (lo === hi) return false;
  charge(gap.length + roof.pieces.length);
  return (
    gap.every((e) => {
      const other = roof.ends.get(endKey(e));
      return other?.reaches && !other.short && other.line === met.line;
    }) && roof.pieces.some(({ points: [p, q] }) => p![axis] === at && q![axis] === at && p![o] <= lo && q![o] >= hi)
  );
}

/** All straight stretches on a gable at the eaves must join after bridging the named holes.
 * A second break may never have reached the pairing, e.g. one beyond an inset room, or
 * between overlapping caps. In that case leave the warnings as they stood. */
function joinedGables(
  ctx: LintContext,
  lines: Map<number, [number, number][]>,
  axis: FloorLine["axis"],
  holes: readonly RWall[],
): boolean {
  const o = axis === "x" ? "y" : "x";
  const take = (a: Point, b: Point) => {
    if (a[o] === b[o]) lines.get(a[o])?.push([Math.min(a[axis], b[axis]), Math.max(a[axis], b[axis])]);
  };
  charge(2 * (ctx.wallSegs.length + holes.length) + lines.size);
  for (const s of ctx.wallSegs) {
    if (s.category === "exterior" && !s.arc && s.thickness > 0) take(s.a, s.b);
  }
  for (const h of holes) take(h.points[0]!, h.points[1]!);
  for (const intervals of lines.values()) {
    if (intervals.length < 2) continue;
    charge(intervals.length * (1 + Math.ceil(Math.log2(intervals.length + 1))));
    intervals.sort(([a], [b]) => a - b);
    let end = intervals[0]![1];
    for (const [lo, hi] of intervals) {
      if (lo > end) return false;
      end = Math.max(end, hi);
    }
  }
  return true;
}

/**
 * A hole in a gable keeps the storey open. Ask the same whole-storey question once more with only
 * the reported, straight, facing holes bridged by thin lines. Keep those warnings. Only a gap spanned
 * by an actual roof piece may go, and only if the trial leaves no room outside (RM9.624). In particular
 * a missing gable, an open annex or a room past the line cannot be excused by two ends reaching it.
 */
export function eavesBesideHoles(
  ctx: LintContext,
  roof: RingByRoof,
  gaps: readonly GapEnds[],
  continuations: ReadonlyMap<OrderedEnd, GapContinuation>,
): Set<ShellEnd> | OpenShellsRefused | undefined {
  if (!roof.pieces.length) return;
  chargeSteps(3 * gaps.length);
  const gables = { x: new Map<number, [number, number][]>(), y: new Map<number, [number, number][]>() };
  const facing: RWall[] = [];
  const eaves = new Set<ShellEnd>();
  for (const gap of gaps) {
    const [a, b] = gap;
    // Naming another end along a straight side does not take that side off the eaves.
    if (continuations.get(a)?.bends) continue;
    if (spans(roof, gap)) {
      eaves.add(a);
      const { axis } = roof.ends.get(endKey(a))!.line;
      const o = axis === "x" ? "y" : "x";
      charge(gap.length);
      for (const e of gap) gables[axis].set(e.at[o], []);
    } else if (gap.length === 2 && faces(a, b.at) && faces(b, a.at)) {
      facing.push({ ...roof.pieces[0]!, id: `hole|${facing.length}`, thickness: LINE_MM, points: [a.at, b.at] });
    }
  }
  if (!facing.length || !eaves.size) return;
  // A gable runs across the eaves. Two returns facing along an open high side are not a gable.
  const holes = facing.filter(({ points: [a, b] }) => (a!.x === b!.x ? gables.y.size : gables.x.size));
  if (!holes.length) return;
  for (const axis of ["x", "y"] as const)
    if (gables[axis].size && !joinedGables(ctx, gables[axis], axis, holes)) return;
  chargeSteps(ctx.ir.walls.length + roof.pieces.length + holes.length + ctx.rooms.length);
  const trial = roomsOutside([...ctx.ir.walls, ...roof.pieces, ...holes], ctx.rooms);
  if ("refused" in trial) return trial;
  return trial.rooms.length === 0 ? eaves : undefined;
}

/**
 * The storey's open shells against the roofs carried onto it; `undefined` with none carried. `"budget"`: the
 * step meter ran out (`"plan-budget"`: the whole plan's total did); `refused`: the second reading of
 * the walls did. The meter starts at `used`.
 */
export function ringByRoof(
  ctx: LintContext,
  open: OpenShells,
  used = 0,
): RingByRoof | OpenShellsRefused | StepStop | undefined {
  const roofs = ctx.building.roofs?.();
  if (!roofs || typeof roofs === "string") return roofs;
  const ends = new Map<string, EndAtRoof>();
  const interior = new Set<string>();
  const run = meterStorey(ctx.building.planSteps, used, () => {
    charge(ctx.ir.elements.length + ctx.rooms.length);
    const air = airRings(ctx);
    const cutting = new Set<readonly Point[]>();
    const pieces = piecesOfRoof(open, roofs, air, ends, cutting);
    const inside = pieces.length && open.rooms.length > 1 ? insideEnds(open, air, cutting, ends, interior) : undefined;
    const past = inside?.past ?? [];
    return { pieces, past, air, ground: past.length > 0 ? [...inside!.beside].map(groundRoom) : [] };
  });
  if (run.stop) return run.stop;
  const { pieces, past, air, ground } = run.value;
  if (pieces.length === 0) return { pieces, ends, interior, closed: false, left: open.rooms, air };
  const left = roomsOutside([...ctx.ir.walls, ...pieces], ctx.rooms, ground);
  if ("refused" in left) return left;
  // Ground the ring closes round, as behind a wall written along the eaves, has no wall asked for between it and
  // the rooms: a room may stand open to it.
  if (!left.groundInside) for (const key of past) interior.add(key);
  return { pieces, ends, interior, closed: left.rooms.length === 0, left: left.rooms, air };
}
