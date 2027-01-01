/**
 * Where a wing's roof meets the main roof of the same storey (card RM9.314; the design is § 5 of
 * `docs/plans/product-roadmap/design/rm9.78-combined-roofs.md`): two valley lines, each the line in which
 * two DECLARED planes have the same height. Nothing is inferred: no ridge, no pitch, no eaves.
 *
 * One reading, for every reader: the clear heights (`src/analyze/headroom.ts`), the opening heads
 * (`src/lint/rules/opening-head.ts`), the drawn ridge (`src/overlays/headroom.ts`), the storeys above (`./carried-roof.ts`,
 * through {@link wingEnds} and {@link joinCarried}) and, through
 * {@link roofValleys}, a reader outside the core. `RRoof.surfaces` stays as it was declared: the record of a roof carried
 * onto the storey above and `W_ROOF_CONFLICT` read the declared planes. A roof window finds its host
 * on those planes, then checks the exposed face after placement, including any valley, ridge or dormer side.
 *
 * Which pairs (all of it, or the pair is read as declared):
 *  - two standing `roof overhang`s with planes, whose wall rings share more than 1 mm of centreline and no area;
 *  - the wing's end over the shared wall is a gable's (its two faces, level toward the main roof) or a
 *    mono-pitch's high side, and both its corners lie in the main roof's outline;
 *  - one face of the main roof rises straight away from that end, more steeply than the wing, and both valleys
 *    lie in it, from its eaves edge to below its top edge: a wing as high as the main ridge would cross it;
 *  - no third roof of the storey stands over the part of the main roof the wing takes away, no other wing's
 *    part overlaps it. A wall dormer (`RRoof.dormers`) of the main roof may ({@link Stood}), and one of the wing where
 *    the wing's own face is above the main roof all under it; any other leaves the pair as declared, and its linings
 *    over one floor are reported ({@link Joined.unsettled}).
 *
 * What each roof keeps:
 *  - the wing's faces run on, or stop short, at their valley, and its ridge ends where the two valleys meet;
 *  - the main face loses what lies between the wing's two eaves lines, from its own eaves to the valleys. Along
 *    those lines ({@link RoofMeeting.cheeks}) the wing stands above the main roof, closing to nothing at the
 *    valley's foot;
 *  - the two linings meet in the same way at a valley of their own: in the strip the wing's wall centrelines
 *    run on in, the ceiling is the higher of the two, as far as the main lining goes on rising: to its ridge or the
 *    near edge of its collar where the sides differ, to the main face's top edge where they are alike. A mono-pitch's lining, which rises too, ends where
 *    it first runs under the main one. Where either roof has no lining, or the wing's is still the higher one where
 *    the main lining stops rising or ends (the wall of a recess or a courtyard), both linings stay as declared.
 *
 * Wall dormers (card RM9.430) are read here too: {@link joinRoofs} gives a roof that has any as they leave it, wing or
 * no wing. {@link roofValleys} does not: its surfaces are the declared planes ended at the valleys, and a reader
 * outside the core finds the dormers on `RRoof.dormers` and asks {@link dormeredSurfaces} for the planes they leave.
 * Only where a dormer of the main roof reaches under a wing's (card RM9.461) do both give that roof with all its
 * dormers in place: three planes stand over one floor there, each kept where it is the highest (`./dormer-at-wing.ts`).
 *
 * Step meter: a pair costs one box test; past it every ring pass is charged in reads
 * ({@link RING_READS_PER_STEP}) before it runs. A storey with fewer than two such roofs is charged nothing.
 * Every coordinate lies between two of the declared roofs' own.
 */

import { followsWalls, supportOf, type RoofSupport } from "../roof-support.js";
import type { Point } from "../ast.js";
import { faceOrder } from "../elements/roof-edges.js";
import { standingRoof } from "../elements/standing-roof.js";
import { dormered, wayIn } from "../elements/roof-dormer-exterior.js";
import { insideFace } from "../elements/roof-window-body.js";
import { chargeSteps, elementSite, withStepMeter } from "../expr.js";
import {
  clipHalfPlane,
  clipToConvex,
  collinearOverlapLength,
  effectiveVertices,
  pointInPolygon,
  polygonSignedArea2,
  polygonsOverlap,
} from "../geometry/polygon.js";
import { planeOf, zAt } from "../geometry/roof-plane.js";
import { atDblDig } from "../num-format.js";
import type { ResolvedElement, ResolvedPlan, RRoof, RRoofDormer, RRoofSurface, RRoofWindow, RWall } from "../ir.js";
import { charge } from "./ring-charge.js";
import { type CutEnd, dormersAtWings } from "./dormer-at-wing.js";
import { maxOf, minOf, pushAll } from "../many.js";

/** A line between a wing's surface and the main roof's, with each one's height at its two ends. */
export interface RoofSeam {
  /** On the page, the main roof is on the left of the way from the first point to the second, the wing on the right. */
  line: [Point, Point];
  /** The wing's height at each end of {@link line}, mm above the storey's finished floor. */
  wing: [number, number];
  /** The main roof's height there, its dormers' included: the wing's own on a valley, not on a cheek. */
  main: [number, number];
  /** How much each surface rises per mm moving off the line into its own side: the wing's, the main roof's. */
  rise: [number, number];
}

/** One wing's roof meeting a main roof. */
export interface RoofMeeting {
  main: RRoof;
  wing: RRoof;
  /** The wall centreline the two rings share. */
  walls: [Point, Point][];
  /**
   * The lines the outer planes meet in, one per wing face: two under a gable, one under a mono-pitch. More where a
   * wall dormer of the main roof reaches under the wing: its plane is the main roof's there.
   */
  valleys: RoofSeam[];
  /**
   * The wing's side lines from the main roof's eaves to the foot of its valley: the wing stands above the main roof
   * there. Where a wall dormer reaches under the wing, also the lines it stands above the wing along.
   */
  cheeks: RoofSeam[];
  /** The same two of the finished linings, where both roofs declare one and they meet. */
  lining?: { valleys: RoofSeam[]; cheeks: RoofSeam[] };
}

/** What {@link roofValleys} found on one storey. */
export interface RoofValleys {
  meetings: RoofMeeting[];
  /**
   * Every surface of each roof in a meeting, as the meetings leave it. A roof that is not here keeps `RRoof.surfaces`.
   * A main roof with a wall dormer that reaches under a wing's roof has all its dormers in it already.
   */
  surfaces: Map<RRoof, RRoofSurface[]>;
  /** The step budget ran out: nothing is known about this storey's valleys. */
  budget?: true;
}

/** What the core's own readers get besides. */
interface Joined extends RoofValleys {
  /** For a main roof with a dormer under a wing, whose linings meet: the lines round its dormers' linings. */
  sides: Map<RRoof, RoofSeam[]>;
  /** The valleys of such a meeting as they would be with no dormer: what decides whether the two roofs meet. */
  whole: Map<RoofMeeting, RoofSeam[]>;
  /** Where a wing's lining would be above the main one but a dormer of its own keeps the pair as declared. */
  unsettled: Point[][];
}

type Plane = NonNullable<ReturnType<typeof planeOf>>;

/** How much centreline two rings must share, and how near it must run, mm (as `./carried-roof.ts` reads it). */
const REACH = 1;
/** Float noise on a coordinate or a height, mm. */
const NOISE = 1e-6;

/**
 * Do two rings overlap by more than {@link REACH}? Two that share a line which is no short decimal, a house at an
 * angle, have its ends rounded apart: a crossing that near an end is none.
 */
const overlap = (a: readonly Point[], b: readonly Point[]): boolean => polygonsOverlap(a, b, REACH, true);

/**
 * Does `ring` stand over more than a {@link REACH} strip of the CONVEX `notch`? {@link overlap} reads crossings and
 * corners, so a ring whose corners all lie within the tolerance of the notch's edges is none to it, though it may lie
 * over the whole of it. The shared piece tells them apart: a strip w wide and l long has area w·l and an outline of
 * 2·(w + l), so its area is less than its outline is long until w passes 2 mm.
 */
function covers(notch: readonly Point[], ring: readonly Point[]): boolean {
  if (overlap(notch, ring)) return true;
  const shared = clipToConvex(ring, notch, charge);
  if (shared.length < 3) return false;
  const outline = shared.reduce((n, p, i) => {
    const q = shared[(i + 1) % shared.length]!;
    return n + Math.hypot(q.x - p.x, q.y - p.y);
  }, 0);
  return Math.abs(polygonSignedArea2(shared)) / 2 > REACH * outline;
}

const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
const rounded = (p: Point): Point => ({ x: atDblDig(p.x), y: atDblDig(p.y) });
const same = (p: Point, q: Point): boolean => Math.abs(p.x - q.x) <= NOISE && Math.abs(p.y - q.y) <= NOISE;
const grade = (pl: Plane, d: Point): number => pl.gx * d.x + pl.gy * d.y;

interface Member {
  roof: RRoof;
  wall: RoofSupport;
  /** The wall ring's corners: a point written in the middle of a straight run is none. */
  corners: Point[];
  box: [number, number, number, number];
}

/** The unit normal out of the ring on its edge `a`-`b`; `turn` is the ring's winding. */
const outward = (a: Point, b: Point, turn: number): Point => {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: (turn * (b.y - a.y)) / len || 0, y: (-turn * (b.x - a.x)) / len || 0 };
};
const turnOf = (ring: readonly Point[]): number => (polygonSignedArea2(ring) > 0 ? 1 : -1);

/** A seam on the edge `a`-`b` of a wing's piece wound clockwise on the page, so the main roof is outside it. */
function seam(a: Point, b: Point, wing: Plane, main: Plane, z?: [number, number]): RoofSeam {
  const n = outward(a, b, 1);
  const at = (pl: Plane): [number, number] => [atDblDig(zAt(pl, a)), atDblDig(zAt(pl, b))];
  return { line: [a, b], wing: z ?? at(wing), main: z ?? at(main), rise: [-grade(wing, n) || 0, grade(main, n) || 0] };
}

/** One wing end found on one main face: what {@link meetRoofs} then applies. */
export interface Found {
  meeting: RoofMeeting;
  /** Toward the main roof. */
  e: Point;
  /** The wing's faces at that end, each with its two end corners and where they go. */
  ends: { face: RRoofSurface; from: [Point, Point]; to: [Point, Point]; z: [number, number] }[];
  /** The main face, by its index among the main roof's surfaces. */
  face: number;
  /** Where the main face ends along {@link e}. */
  far: number;
  /** What the main face loses. */
  notch: Point[];
  /** The wing's wall centreline over that end, and half that wall's thickness. */
  band: [Point, Point];
  half: number;
}

/** `m`'s and `w`'s shared centreline, and the wing's ring edge over it. */
function sharedWalls(main: Member, wing: Member): { edge: [Point, Point]; run: [Point, Point] }[] {
  const [ours, theirs] = [wing.corners, main.corners];
  charge(4 * ours.length * theirs.length);
  return ours.flatMap((a, i) => {
    const b = ours[(i + 1) % ours.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len <= REACH) return [];
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    return theirs.flatMap((p, j) => {
      const q = theirs[(j + 1) % theirs.length]!;
      if (!(collinearOverlapLength(a, b, p, q, REACH) > REACH)) return [];
      const [u, v] = [p, q].map((c) => dot({ x: c.x - a.x, y: c.y - a.y }, d)) as [number, number];
      const at = (s: number): Point => rounded({ x: a.x + d.x * s, y: a.y + d.y * s });
      const run: [Point, Point] = [at(Math.max(0, Math.min(u, v))), at(Math.min(len, Math.max(u, v)))];
      return [{ edge: [a, b] as [Point, Point], run }];
    });
  });
}

/** The wing's end `a`-`b` (`e` out of it) as its faces reach it: a gable's two or a mono-pitch's high side. */
function endOf(wing: RRoof, a: Point, b: Point, e: Point): Found["ends"] | undefined {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const on = (p: Point): boolean => Math.abs(dot({ x: p.x - a.x, y: p.y - a.y }, e)) <= NOISE;
  const along = (p: Point): number => dot({ x: p.x - a.x, y: p.y - a.y }, d);
  const out: (Found["ends"][number] & { u: number; plane: Plane })[] = [];
  let reach = 0;
  for (const face of wing.surfaces!) {
    if (face.kind !== "roof") continue;
    charge(12 * face.ring.length);
    const n = face.ring.length;
    for (const [i, p] of face.ring.entries()) {
      const q = face.ring[(i + 1) % n]!;
      if (!on(p) || !on(q) || same(p, q)) continue;
      // Both sides of the face run straight back from the end, so moving its two corners only makes it longer or shorter.
      const back = [face.ring[(i + n - 1) % n]!, face.ring[(i + 2) % n]!];
      if ([p, q].some((c, k) => Math.abs(dot({ x: back[k]!.x - c.x, y: back[k]!.y - c.y }, d)) > NOISE))
        return undefined;
      const plane = planeOf(face);
      if (!plane) return undefined;
      const [u, v] = [along(p), along(q)];
      if (Math.min(u, v) < -NOISE || Math.max(u, v) > len + NOISE) return undefined;
      reach += Math.abs(v - u);
      out.push({ face, from: [p, q], to: [p, q], z: [0, 0], u: Math.min(u, v), plane });
    }
  }
  if (Math.abs(reach - len) > NOISE * (1 + out.length)) return undefined;
  out.sort((p, q) => p.u - q.u);
  const [f, g] = out;
  const level = (pl: Plane): boolean => Math.abs(grade(pl, e)) <= 1e-9;
  if (out.length === 2 && level(f!.plane) && level(g!.plane)) {
    if (!(grade(f!.plane, d) > 0 && grade(g!.plane, d) < 0)) return undefined;
  } else if (out.length !== 1 || !(grade(f!.plane, e) > 0) || Math.abs(grade(f!.plane, d)) > 1e-9) return undefined;
  return out.map(({ face, from, to, z }) => ({ face, from, to, z }));
}

/**
 * Is the whole of `notch` in `ring`? Its corners can be with a courtyard between them. `notch` is convex and wound
 * clockwise on the page: no edge of the ring may run more than {@link NOISE} inside it, which its own eaves edge,
 * worked out from the ring and rounded, can miss by.
 */
function holds(ring: readonly Point[], notch: readonly Point[]): boolean {
  charge(14 * ring.length * notch.length);
  const sides = notch.flatMap((p, k) => {
    const q = notch[(k + 1) % notch.length]!;
    return same(p, q) ? [] : [{ p, n: outward(p, q, 1) }];
  });
  return ring.every((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    let [from, to] = [0, 1];
    for (const { p, n } of sides) {
      const [da, db] = [a, b].map((c) => -dot({ x: c.x - p.x, y: c.y - p.y }, n) - NOISE) as [number, number];
      if (da <= 0 && db <= 0) return true;
      if (da < 0) from = Math.max(from, da / (da - db));
      else if (db < 0) to = Math.min(to, da / (da - db));
    }
    return from >= to;
  });
}

/** The one main face the wing's end runs into, with its valleys, or undefined when they are not all in it. */
function meet(main: Member, wing: Member, a: Point, b: Point, e: Point): Omit<Found, "band" | "half"> | undefined {
  charge(2 * main.roof.ring.length);
  if (![a, b].every((p) => pointInPolygon(p.x, p.y, main.roof.ring, NOISE))) return undefined;
  const base = endOf(wing.roof, a, b, e);
  if (!base) return undefined;
  const across = { x: -e.y, y: e.x };
  for (const [k, face] of main.roof.surfaces!.entries()) {
    if (face.kind !== "roof") continue;
    charge(24 * face.ring.length);
    const plane = planeOf(face);
    if (!plane || Math.abs(grade(plane, across)) > 1e-9 || !(grade(plane, e) > 0)) continue;
    const ends = base.map((s): Found["ends"][number] | undefined => {
      const own = planeOf(s.face)!;
      const closing = grade(plane, e) - grade(own, e);
      if (!(closing > 1e-9)) return undefined;
      const to = s.from.map((p) => {
        const t = (zAt(own, p) - zAt(plane, p)) / closing;
        return rounded({ x: p.x + t * e.x, y: p.y + t * e.y });
      }) as [Point, Point];
      return { ...s, to, z: to.map((p) => atDblDig(zAt(own, p))) as [number, number] };
    });
    if (ends.some((s) => !s)) continue;
    const found = ends as Found["ends"];
    // The ridge's end is one point of both faces, and goes to one point: worked out twice it would come out as two
    // where the slopes close slowly.
    const [f, g] = found;
    if (g) {
      const at = f!.from.findIndex((p) => g.from.some((q) => same(p, q)));
      if (at < 0) return undefined;
      const own = g.from.findIndex((q) => same(q, f!.from[at]!));
      g.to[own] = f!.to[at]!;
      g.z[own] = f!.z[at]!;
    }
    if (!found.every((s) => s.to.every((p) => pointInPolygon(p.x, p.y, face.ring, NOISE)))) continue;
    const reach = face.ring.map((p) => dot(p, e));
    const [near, far] = [minOf(reach), maxOf(reach)];
    if (!(maxOf(found.flatMap((s) => s.to.map((p) => dot(p, e)))) < far - NOISE)) return undefined;
    // The valleys as one line across the wing, foot to foot, its corners each once.
    const line: { p: Point; z: number }[] = [];
    for (const s of found)
      for (const [i, p] of s.to.entries()) if (!line.some((q) => same(q.p, p))) line.push({ p, z: s.z[i]! });
    if (line.length !== found.length + 1) return undefined;
    line.sort((p, q) => dot(p.p, across) - dot(q.p, across));
    const eaves = (p: Point): Point => {
      const t = near - dot(p, e);
      return rounded({ x: p.x + t * e.x, y: p.y + t * e.y });
    };
    const [first, last] = [line[0]!, line[line.length - 1]!];
    // Clockwise on the page: from the eaves up the one side, over the valleys and down the other, or the reverse.
    const notch = [eaves(first.p), ...line.map((l) => l.p), eaves(last.p)];
    const z = [...line.map((l) => l.z)];
    if (turnOf(notch) < 0) {
      notch.reverse();
      z.reverse();
    }
    if (!holds(face.ring, notch)) return undefined;
    const wingAt = (p: Point): Plane => planeOf(found.find((s) => s.to.some((q) => same(q, p)))!.face)!;
    const n = notch.length;
    const valleys = z.slice(1).map((zb, i) => {
      const [p, q] = [notch[i + 1]!, notch[i + 2]!];
      const own = planeOf(found.find((s) => s.to.some((c) => same(c, p)) && s.to.some((c) => same(c, q)))!.face)!;
      return seam(p, q, own, plane, [z[i]!, zb]);
    });
    const cheeks = [
      [notch[0]!, notch[1]!, notch[1]!],
      [notch[n - 2]!, notch[n - 1]!, notch[n - 2]!],
    ].flatMap(([p, q, foot]) => (same(p!, q!) ? [] : [seam(p!, q!, wingAt(foot!), plane)]));
    return {
      meeting: { main: main.roof, wing: wing.roof, walls: [], valleys, cheeks },
      e,
      ends: found,
      face: k,
      far,
      notch,
    };
  }
  return undefined;
}

/** `ring` with its heights, less a repeated corner or a spur that runs out and straight back. */
function tidy(ring: Point[], z: number[]): { ring: Point[]; z: number[] } | undefined {
  const v = ring.map((p, i) => ({ p, z: z[i]! }));
  for (let i = 0; v.length >= 3 && i < v.length; ) {
    const [a, b, c] = [v[(i + v.length - 1) % v.length]!.p, v[i]!.p, v[(i + 1) % v.length]!.p];
    const [d, f] = [
      { x: b.x - a.x, y: b.y - a.y },
      { x: c.x - b.x, y: c.y - b.y },
    ];
    const off = Math.abs(d.x * f.y - d.y * f.x) <= NOISE * Math.max(Math.hypot(d.x, d.y), Math.hypot(f.x, f.y));
    if (same(a, b) || (off && dot(d, f) < 0)) {
      v.splice(i, 1);
      i = Math.max(0, i - 2);
    } else i++;
  }
  if (v.length < 3) return undefined;
  const pts = v.map((q) => q.p);
  const order = faceOrder(pts);
  return { ring: order.map((i) => pts[i]!), z: order.map((i) => v[i]!.z) };
}

/** `face` without `notch`, which stands on its eaves edge, `heights` high past it; undefined when no one edge holds the notch. */
function notched(
  face: RRoofSurface,
  { e, notch, heights }: { e: Point; notch: Point[]; heights: number[] },
): RRoofSurface | undefined {
  const n = face.ring.length;
  charge(8 * (n + notch.length));
  const [s0, s1] = [notch[0]!, notch[notch.length - 1]!];
  const near = dot(s0, e);
  for (const [i, a] of face.ring.entries()) {
    const b = face.ring[(i + 1) % n]!;
    if (Math.abs(dot(a, e) - near) > NOISE || Math.abs(dot(b, e) - near) > NOISE) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len <= NOISE) continue;
    const u = (p: Point): number => ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len;
    if ([s0, s1].some((p) => u(p) < -NOISE || u(p) > len + NOISE)) continue;
    const z = face.z[i]!;
    const cut = notch.map((p, k) => ({ p, z: k === 0 || k === notch.length - 1 ? z : heights[k]! }));
    if (u(s0) > u(s1)) cut.reverse();
    const ring = [...face.ring.slice(0, i + 1), ...cut.map((c) => c.p), ...face.ring.slice(i + 1)];
    const t = tidy(ring, [...face.z.slice(0, i + 1), ...cut.map((c) => c.z), ...face.z.slice(i + 1)]);
    return t && { ...face, ...t };
  }
  return undefined;
}

/**
 * Whose surface `s` is among `dormers`, or undefined: also a piece of one a wing has cut, for a cut keeps the very
 * datum of the surface it was made from.
 */
export const dormerOf = (dormers: readonly RRoofDormer[] | undefined, s: Pick<RRoofSurface, "datum">) =>
  dormers?.find((d) => d.surfaces.some((o) => o.datum === s.datum));

/** `surfaces`, a roof's own as declared or as a wing leaves them, as its wall dormers leave them. */
export function withDormers(r: RRoof, surfaces: readonly RRoofSurface[] = r.surfaces!): RRoofSurface[] {
  charge(2 * surfaces.reduce((n, s) => n + s.ring.length + 1, 0));
  // Where a dormer reaches under a wing's roof the joined surfaces have every dormer of the roof in already: no main
  // face is left under one, not even under one the wing's roof hides whole.
  const [d] = r.dormers!;
  const [p, q] = [d!.surfaces[0]!.ring[0]!, d!.surfaces[0]!.ring[2]!];
  const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  const own = d!.surfaces[0]!.datum;
  if (!surfaces.some((s) => s.kind === "roof" && s.datum !== own && pointInPolygon(mid.x, mid.y, s.ring)))
    return [...surfaces];
  return dormered(surfaces, r.dormers!, charge, (face, d) => {
    const e = wayIn(d);
    const [near, far] = [d.surfaces[0]!.ring, d.valley];
    const edge = minOf(near.map((p) => dot(p, e)));
    const eave = (p: Point): Point => (e.x === 0 ? { x: p.x, y: edge * e.y } : { x: edge * e.x, y: p.y });
    const z = d.cheeks[0].main[1];
    return notched(face, { e, notch: [eave(far[0]), ...far, eave(far[1])], heights: [0, z, z, 0] });
  });
}

/**
 * The seams of a dormer's lining where the main one beside it is no rectangle, a wing having cut it: a line for each
 * side of each patch, and the one it meets the main lining in.
 */
export function dormerSeams(r: RRoof): RoofSeam[] {
  const main = r.surfaces!.filter((s) => s.kind === "ceiling");
  return r.dormers!.flatMap((d: RRoofDormer) => {
    if (!d.lining) return [];
    const patches = d.surfaces.filter((s) => s.kind === "ceiling");
    charge(16 * (patches.length + 1) * (main.length + 1));
    const e = wayIn(d);
    const front = minOf(d.lining.ring.map((p) => dot(p, e)));
    return patches.flatMap((s) => {
      const mid = { x: (s.ring[0]!.x + s.ring[2]!.x) / 2, y: (s.ring[0]!.y + s.ring[2]!.y) / 2 };
      const beside = main.find((m) => pointInPolygon(mid.x, mid.y, m.ring));
      const [own, other] = [planeOf(s), beside && planeOf(beside)];
      if (!own || !other) return [];
      return s.ring.flatMap((p, i) => {
        const q = s.ring[(i + 1) % 4]!;
        const [u, v] = [dot(p, e), dot(q, e)];
        // Not the edge on the wall, nor the one its own two patches share.
        const meets = Math.abs(zAt(own, p) - zAt(other, p)) <= NOISE && Math.abs(zAt(own, q) - zAt(other, q)) <= NOISE;
        return Math.abs(u - v) > NOISE || (u > front + NOISE && meets) ? [seam(p, q, own, other)] : [];
      });
    });
  });
}

/** The wing's `face` run on, or cut back, to its valley. */
function prolonged(face: RRoofSurface, { from, to, z }: Found["ends"][number], apex: Point | undefined): RRoofSurface {
  const at = face.ring.map((p) => from.indexOf(p));
  const t = tidy(
    face.ring.map((p, i) => (at[i]! < 0 ? p : to[at[i]!]!)),
    face.z.map((h, i) => (at[i]! < 0 ? h : z[at[i]!]!)),
  );
  const ridge = face.ridge?.map((p) => (apex && from.some((q) => same(q, p)) ? apex : p)) as [Point, Point] | undefined;
  return { ...face, ...(t ?? {}), ...(ridge ? { ridge } : {}) };
}

/** The wing's `face` as {@link prolonged} leaves it, ended in the line `to` of any number of corners, from the lesser `u`. */
function endedIn(
  face: RRoofSurface,
  { from }: Found["ends"][number],
  to: readonly Point[],
  apex: Point | undefined,
): RRoofSurface {
  const plane = planeOf(face)!;
  const n = face.ring.length;
  const i = face.ring.findIndex((p, k) => from.includes(p) && from.includes(face.ring[(k + 1) % n]!));
  const [p, q] = [face.ring[i]!, face.ring[(i + 1) % n]!];
  const [a, b] = [to[0]!, to[to.length - 1]!];
  // The way the face's own edge runs.
  const line = dot({ x: q.x - p.x, y: q.y - p.y }, { x: b.x - a.x, y: b.y - a.y }) > 0 ? to : [...to].reverse();
  const rest = Array.from({ length: n - 2 }, (_, k) => (i + 2 + k) % n);
  const t = tidy(
    [...line, ...rest.map((k) => face.ring[k]!)],
    [...line.map((c) => atDblDig(zAt(plane, c))), ...rest.map((k) => face.z[k]!)],
  );
  const ridge = face.ridge?.map((c) => (apex && from.some((f) => same(f, c)) ? apex : c)) as [Point, Point] | undefined;
  return { ...face, ...(t ?? {}), ...(ridge ? { ridge } : {}) };
}

/** A main roof with a wall dormer in the part a wing takes away: its surfaces with every dormer in, and each wing's end. */
interface Stood {
  surfaces: RRoofSurface[];
  ends: Map<Found, CutEnd>;
}

/**
 * Does a dormer of the wing keep the two roofs from meeting? One that ends short of the main roof's eaves does not, nor
 * one whose wing face is above the main roof all under it, for the dormer is higher still. `under`: a dormer of the main
 * roof reaches in there too, and four planes over one floor are not worked out.
 */
function ownInTheWay({ meeting: { main, wing }, e, face, notch }: Found, under: boolean): boolean {
  if (!wing.dormers) return false;
  charge(24 * wing.dormers.length + notch.length);
  const eaves = minOf(notch.map((p) => dot(p, e)));
  const plane = planeOf(main.surfaces![face]!)!;
  return wing.dormers.some((d) => {
    const part = clipHalfPlane(d.surfaces[0]!.ring, (p) => dot(p, e) - eaves);
    if (part.length < 3 || Math.abs(polygonSignedArea2(part)) <= REACH) return false;
    const mid = { x: (part[0]!.x + part[2]!.x) / 2, y: (part[0]!.y + part[2]!.y) / 2 };
    const on = wing.surfaces!.find((s) => s.kind === "roof" && pointInPolygon(mid.x, mid.y, s.ring));
    const own = on && planeOf(on);
    return under || !own || part.some((p) => zAt(own, p) - zAt(plane, p) < -NOISE);
  });
}

/** Does a dormer of the main roof reach into what it loses to the wing? Both stand on its eaves, so along those alone. */
function reachesUnder({ meeting, e, notch }: Found): boolean {
  // A main roof with no dormer is charged nothing for them.
  const dormers = meeting.main.dormers;
  if (!dormers) return false;
  const across = { x: -e.y, y: e.x };
  charge(4 * dormers.length + 2 * notch.length);
  const span = (ps: readonly Point[]): [number, number] => {
    const us = ps.map((p) => dot(p, across));
    return [minOf(us), maxOf(us)];
  };
  const [lo, hi] = span(notch);
  return dormers.some((d) => {
    const [a, b] = span(d.valley);
    return same(wayIn(d), e) && Math.min(b, hi) - Math.max(a, lo) > NOISE;
  });
}

/** `main`, whose surfaces so far are `surfaces`, with all its dormers and the wings `found` running into it. */
function stand(main: RRoof, surfaces: readonly RRoofSurface[], found: readonly Found[]): Stood {
  const dormers = main.dormers!;
  const ends = new Map<Found, CutEnd>();
  const pieces = new Map<RRoofDormer, RRoofSurface[]>();
  const out = [...surfaces];
  for (const [k, face] of main.surfaces!.entries()) {
    if (face.kind !== "roof") continue;
    const wings = found.filter((f) => f.face === k);
    charge(8 * (found.length + dormers.length + face.ring.length));
    const plane = planeOf(face)!;
    const own = dormers.filter((d) => grade(plane, wayIn(d)) > 0);
    if (own.length + wings.length === 0) continue;
    const e = own.length > 0 ? wayIn(own[0]!) : wings[0]!.e;
    const near = minOf(face.ring.map((p) => dot(p, e)));
    const cut = dormersAtWings(
      plane,
      e,
      near,
      own,
      wings.map((f) => ({ faces: f.ends.map((x) => ({ plane: planeOf(x.face)!, to: x.to })) })),
    );
    for (const notch of cut.notches) {
      out[k] = notched(out[k]!, { e, notch, heights: notch.map((p) => atDblDig(zAt(plane, p))) }) ?? out[k]!;
    }
    for (const [d, s] of cut.dormers) pieces.set(d, s);
    for (const [i, f] of wings.entries()) ends.set(f, cut.wings[i]!);
  }
  // The faces have their notches: what is left is the lining under each dormer, and the dormers themselves.
  const roofs = new Map(dormers.map((d) => [d.surfaces[0]!, pieces.get(d) ?? [d.surfaces[0]!]]));
  return { surfaces: dormered(out, dormers, charge, () => undefined).flatMap((s) => roofs.get(s) ?? [s]), ends };
}

/** The seams of a wing's end beside a dormer, as {@link RoofMeeting} holds them. */
function seamsOf(lines: CutEnd["lines"]): Pick<RoofMeeting, "valleys" | "cheeks"> {
  const out: Pick<RoofMeeting, "valleys" | "cheeks"> = { valleys: [], cheeks: [] };
  for (const { line, to, wing, other, level } of lines) {
    const [p, q] = dot(outward(line[0], line[1], 1), to) > 0 ? line : ([line[1], line[0]] as const);
    if (level) {
      const z = [p, q].map((c) => atDblDig(zAt(wing, c))) as [number, number];
      out.valleys.push(seam(p, q, wing, other, z));
    } else out.cheeks.push(seam(p, q, wing, other));
  }
  return out;
}

/**
 * The seams round the linings of a main roof that has a dormer under a wing's, among the patches as they were left: a
 * line wherever two of different owners (the main roof, one dormer, one wing) lie side by side. `own` are the main
 * roof's patches and its dormers'; each wing's seams go to its meeting, the rest are the dormers' sides.
 */
function liningSeams(
  main: RRoof,
  own: readonly RRoofSurface[],
  wings: readonly { meeting: RoofMeeting; patches: readonly RRoofSurface[] }[],
): RoofSeam[] {
  const patches = [
    ...own.map((s) => ({ s, of: dormerOf(main.dormers, s) as unknown, meeting: undefined as RoofMeeting | undefined })),
    ...wings.flatMap(({ meeting, patches: ps }) => ps.map((s) => ({ s, of: meeting as unknown, meeting }))),
  ];
  charge(own.length * (main.dormers ?? []).reduce((n, d) => n + d.surfaces.length, 0));
  charge(8 * patches.reduce((n, { s }) => n + s.ring.length, 0) + 4 * patches.length * patches.length);
  const cells = patches.flatMap((x) => {
    const plane = planeOf(x.s);
    if (!plane) return [];
    const turn = turnOf(x.s.ring);
    const edges = x.s.ring.map((p, i) => ({ p, q: x.s.ring[(i + 1) % x.s.ring.length]! }));
    const [xs, ys] = [x.s.ring.map((p) => p.x), x.s.ring.map((p) => p.y)];
    return [{ ...x, plane, turn, edges, lo: [minOf(xs), minOf(ys)], hi: [maxOf(xs), maxOf(ys)] }];
  });
  const sides: RoofSeam[] = [];
  for (const m of wings) m.meeting.lining = { valleys: [], cheeks: [] };
  for (const f of cells) {
    // Each pair once: the wing first, else the dormer.
    if (!f.meeting && !f.of) continue;
    for (const g of cells) {
      if (g.of === f.of || g.meeting || (!f.meeting && g.of)) continue;
      if ([0, 1].some((k) => f.lo[k]! > g.hi[k]! + REACH || g.lo[k]! > f.hi[k]! + REACH)) continue;
      charge(16 * f.edges.length * g.edges.length);
      for (const { p, q } of f.edges)
        for (const line of shares({ p, q, turn: f.turn }, g)) {
          const level = line.every((c) => Math.abs(zAt(f.plane, c) - zAt(g.plane, c)) <= NOISE);
          const z = (c: Point): number => {
            const h = atDblDig(zAt(f.plane, c));
            return [...f.s.z, ...g.s.z].find((k) => Math.abs(k - h) <= NOISE) ?? h;
          };
          const one = seam(line[0], line[1], f.plane, g.plane, level ? [z(line[0]), z(line[1])] : undefined);
          if (f.meeting) f.meeting.lining![level ? "valleys" : "cheeks"].push(one);
          else sides.push(one);
        }
    }
  }
  return sides;
}

/** What the edge `p`-`q` of one ring shares with the edges of another that lies on its other side, clockwise round the first. */
function shares(
  { p, q, turn }: { p: Point; q: Point; turn: number },
  g: { edges: readonly { p: Point; q: Point }[]; turn: number },
): [Point, Point][] {
  const len = Math.hypot(q.x - p.x, q.y - p.y);
  if (len <= NOISE) return [];
  const d = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
  const on = (c: Point): number => dot({ x: c.x - p.x, y: c.y - p.y }, d);
  // Two patches cut along one slanted line have its ends rounded apart.
  const off = (c: Point): boolean => Math.abs(dot({ x: c.x - p.x, y: c.y - p.y }, { x: -d.y, y: d.x })) > 1e-3;
  const at = (v: number): Point =>
    v === 0 ? p : v === len ? q : { x: atDblDig(p.x + d.x * v), y: atDblDig(p.y + d.y * v) };
  return g.edges.flatMap(({ p: a, q: b }): [Point, Point][] => {
    if (off(a) || off(b) || same(a, b)) return [];
    if (dot(outward(p, q, turn), outward(a, b, g.turn)) > 0) return [];
    const [lo, hi] = [on(a), on(b)].sort((u, v) => u - v) as [number, number];
    const [from, to] = [Math.max(0, lo), Math.min(len, hi)];
    if (to - from <= NOISE) return [];
    return [turn > 0 ? [at(from), at(to)] : [at(to), at(from)]];
  });
}

/** A ceiling patch cut to `points`, at `plane`'s heights, or undefined when nothing of it is left. */
function patch(of: RRoofSurface, plane: Plane, points: readonly Point[]): RRoofSurface | undefined {
  const v = effectiveVertices(points.map(rounded));
  if (v.length < 3 || Math.abs(polygonSignedArea2(v)) <= REACH) return undefined;
  const ring = faceOrder(v).map((i) => v[i]!);
  const { ridge: _, ...rest } = of;
  // A corner at a height the patch declares has it exactly: a threshold at the collar is read on equality.
  const height = (p: Point): number => {
    const z = atDblDig(zAt(plane, p));
    return of.z.find((h) => Math.abs(h - z) <= NOISE) ?? z;
  };
  return { ...rest, ring, z: ring.map(height) };
}

/** The strip of floor one patch of a wing's lining runs on over, in the main roof's frame. */
interface Strip {
  of: RRoofSurface;
  plane: Plane;
  lo: number;
  hi: number;
}

/**
 * Is a wing's lining still the higher one at a place where the main lining ends on the way `e`? Such an end is an
 * edge of a patch of `linings` that faces `e`, but for the parts another patch goes on from: the far wall's face, and
 * on a main house that is no rectangle the wall of every recess and courtyard too. Past `top` the main lining falls
 * again and nothing is asked. `linings` are the declared ones, so no other wing's part reads as an end.
 */
function endsUnder(linings: readonly RRoofSurface[], strips: readonly Strip[], e: Point, top: number): boolean {
  const corners = linings.reduce((n, s) => n + s.ring.length, 0);
  charge(corners * (4 + 2 * corners + 8 * strips.length));
  const across = { x: -e.y, y: e.x };
  const edges = linings.flatMap((s) => {
    const turn = turnOf(s.ring);
    return s.ring.map((p, i) => {
      const q = s.ring[(i + 1) % s.ring.length]!;
      return { s, p, q, ahead: dot(outward(p, q, turn), e) };
    });
  });
  return edges.some(({ s, p, q, ahead }) => {
    if (!(ahead > 1e-9)) return false;
    const plane = planeOf(s);
    if (!plane) return true;
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    const d = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
    const on = (c: Point): number => dot({ x: c.x - p.x, y: c.y - p.y }, d);
    const off = (c: Point): number => Math.abs(dot({ x: c.x - p.x, y: c.y - p.y }, { x: -d.y, y: d.x }));
    // The stretches no other patch goes on from.
    let open: [number, number][] = [[0, len]];
    for (const o of edges) {
      if (o.s === s || !(o.ahead < 0) || off(o.p) > NOISE || off(o.q) > NOISE) continue;
      const [lo, hi] = [on(o.p), on(o.q)].sort((a, b) => a - b) as [number, number];
      open = open.flatMap(([a, b]): [number, number][] => [
        [a, Math.min(b, lo)],
        [Math.max(a, hi), b],
      ]);
      open = open.filter(([a, b]) => b - a > NOISE);
    }
    const at = (v: number): Point => ({ x: p.x + d.x * v, y: p.y + d.y * v });
    // The part of a stretch over one strip and before the top edge: every bound is linear along the edge.
    return open.some(([a, b]) =>
      strips.some((w) => {
        let [from, to] = [a, b];
        for (const f of [
          (c: Point) => dot(c, across) - w.lo,
          (c: Point) => w.hi - dot(c, across),
          (c: Point) => top - dot(c, e) + NOISE,
        ]) {
          const [fa, fb] = [f(at(a)), f(at(b))];
          if (fa < 0 && fb < 0) return false;
          if (fa < 0) from = Math.max(from, a + ((b - a) * fa) / (fa - fb));
          else if (fb < 0) to = Math.min(to, a + ((b - a) * fa) / (fa - fb));
        }
        return to - from > NOISE && [from, to].some((v) => zAt(w.plane, at(v)) - zAt(plane, at(v)) > NOISE);
      }),
    );
  });
}

/**
 * Where the main lining `mc` stops rising along `e`: under the main face's top edge `far`, but on a gable whose sides
 * differ, at the lining's own ridge, or the edge of its collar nearest `far`. Sides alike keep `far` to the last bit.
 */
function liningTop(declared: readonly RRoofSurface[], mc: readonly RRoofSurface[], { e, far, meeting }: Found): number {
  if (meeting.main.edges || declared.length - mc.length !== 2) return far;
  const top = maxOf(mc.flatMap((s) => s.z));
  const at = mc.flatMap((s) => s.ring.filter((_, i) => top - s.z[i]! <= NOISE).map((p) => dot(p, e)));
  const own = Math.max(minOf(at), Math.min(far, maxOf(at)));
  return Math.abs(own - far) <= NOISE ? far : own;
}

/**
 * Where a wing's lining that rises along `e` first runs under the main one, if it comes out above it again before
 * `far`: it ends there, for a mono-pitch steeper than a collar would else come through that collar inside the house.
 * `Infinity` when it does not, and for a level strip (a gable's lining, an end collar).
 */
function firstUnder(main: readonly RRoofSurface[], strips: readonly Strip[], { e }: Found, far: number): number {
  const rising = strips.filter((s) => grade(s.plane, e) > 1e-9);
  if (rising.length === 0) return Infinity;
  const t = (p: Point): number => dot(p, e);
  const across = { x: -e.y, y: e.x };
  let [first, last] = [Infinity, -Infinity];
  for (const m of main) {
    const plane = m.kind === "ceiling" ? planeOf(m) : undefined;
    if (!plane) continue;
    charge(rising.length * 8 * (m.ring.length + 4));
    for (const s of rising) {
      const part = [
        (p: Point) => far - t(p),
        (p: Point) => dot(p, across) - s.lo,
        (p: Point) => s.hi - dot(p, across),
      ].reduce((r, side) => clipHalfPlane(r, side), m.ring as Point[]);
      if (part.length < 3 || Math.abs(polygonSignedArea2(part)) <= REACH) continue;
      const above = part.map((p) => zAt(s.plane, p) - zAt(plane, p));
      for (const [i, p] of part.entries()) if (above[i]! > NOISE) last = Math.max(last, t(p));
      // Only a face that rises the same way as the wing is crossed in one line across.
      const slip = { x: plane.gx - s.plane.gx, y: plane.gy - s.plane.gy };
      if (Math.abs(dot(slip, across)) > 1e-9 || !(dot(slip, e) > 1e-9)) continue;
      const [hi, lo] = [maxOf(above), minOf(above)];
      if (hi > NOISE && lo < -NOISE) first = Math.min(first, t(part[above.indexOf(hi)]!) + hi / dot(slip, e));
    }
  }
  return last > first + NOISE ? first : Infinity;
}

/**
 * The floor under the main roof's dormers of no lining where the wing's roof is the highest of the three: the ceiling
 * there is the wing's, and no other patch is left over it.
 */
function overBare({ e, ends }: Found, strips: readonly Strip[], dormers: readonly RRoofDormer[]): RRoofSurface[] {
  const across = { x: -e.y, y: e.x };
  const faces = ends.map((x) => planeOf(x.face)!);
  charge(4 * dormers.length);
  return dormers.flatMap((d) => {
    if (!d.lining || !same(wayIn(d), e) || d.surfaces.some((s) => s.kind === "ceiling")) return [];
    const roof = planeOf(d.surfaces[0]!)!;
    charge(24 * strips.length * (faces.length + 2));
    return strips.flatMap((s) => {
      const sides = [(p: Point) => dot(p, across) - s.lo, (p: Point) => s.hi - dot(p, across)];
      const higher = faces.map((f) => (p: Point) => zAt(f, p) - zAt(roof, p));
      const ring = [...sides, ...higher].reduce((r, side) => clipHalfPlane(r, side), d.lining!.ring as Point[]);
      return (ring.length >= 3 && patch(s.of, s.plane, ring)) || [];
    });
  });
}

/**
 * The two linings where the wing runs into the main roof: in the strip of the wing's wall centrelines, up to
 * the main lining's top edge ({@link liningTop}) or the line a rising one ends in ({@link firstUnder}), the higher of the two; none where the main lining ends below the
 * wing's ({@link endsUnder}). The wing's lining runs on from its end over that strip; `declared` and `wing` are the
 * two roofs as declared, for another end of the same wing, or another wing, says nothing about this one.
 *
 * `under`: a dormer of the main roof reaches in, and `main` has its lining; these are the roof's dormers. The wing's still ends where it would with no
 * dormer there: the dormer covers part of the strip, and the line it is lower along says nothing about the rest.
 */
function linings(
  main: readonly RRoofSurface[],
  declared: readonly RRoofSurface[],
  wing: readonly RRoofSurface[],
  found: Found,
  under?: readonly RRoofDormer[],
): { main: RRoofSurface[]; wing: RRoofSurface[]; lining: NonNullable<RoofMeeting["lining"]> } | undefined {
  const { e, band } = found;
  const [mc, wc] = [declared, wing].map((s) => s.filter((p) => p.kind === "ceiling")) as [
    RRoofSurface[],
    RRoofSurface[],
  ];
  if (!mc.length || !wc.length) return undefined;
  charge([...mc, ...wc].reduce((n, s) => n + 8 * s.ring.length, 0));
  // At most three patches, their corners in the charge above.
  let far = liningTop(declared, mc, found);
  const across = { x: -e.y, y: e.x };
  const u = (p: Point): number => dot(p, across);
  const t = (p: Point): number => dot(p, e);
  const [b0, b1] = band.map(u).sort((p, q) => p - q) as [number, number];
  // The wing's lining at its end: the patches with an edge on the end's inner wall face, side by side.
  const end = maxOf(wc.flatMap((s) => s.ring.map(t)));
  const all = wc.flatMap((s) => s.ring.map(u));
  const [w0, w1] = [minOf(all), maxOf(all)];
  const strips: Strip[] = [];
  let reach = 0;
  for (const of of wc)
    for (const [i, p] of of.ring.entries()) {
      const q = of.ring[(i + 1) % of.ring.length]!;
      const [lo, hi] = [Math.min(u(p), u(q)), Math.max(u(p), u(q))];
      if (Math.abs(t(p) - end) > NOISE || Math.abs(t(q) - end) > NOISE || hi - lo <= NOISE) continue;
      const plane = planeOf(of);
      if (!plane) return undefined;
      reach += hi - lo;
      strips.push({
        of,
        plane,
        lo: lo - w0 <= NOISE ? b0 : Math.max(b0, lo),
        hi: w1 - hi <= NOISE ? b1 : Math.min(b1, hi),
      });
    }
  if (Math.abs(reach - (w1 - w0)) > NOISE * (1 + strips.length)) return undefined;
  far = Math.min(far, firstUnder(under ? mc : main, strips, found, far));
  if (endsUnder(mc, strips, e, far)) return undefined;
  const cut: RRoofSurface[] = [];
  const more: RRoofSurface[] = [];
  const lining: NonNullable<RoofMeeting["lining"]> = { valleys: [], cheeks: [] };
  for (const m of main) {
    const plane = m.kind === "ceiling" ? planeOf(m) : undefined;
    if (!plane) {
      cut.push(m);
      continue;
    }
    charge((1 + strips.length) * 12 * (m.ring.length + 6));
    const inStrip = clipHalfPlane(m.ring, (p) => far - t(p));
    const kept: Point[][] = [];
    let taken = false;
    for (const s of strips) {
      const part = clipHalfPlane(
        clipHalfPlane(inStrip, (p) => u(p) - s.lo),
        (p) => s.hi - u(p),
      );
      if (part.length < 3 || Math.abs(polygonSignedArea2(part)) <= REACH) continue;
      const above = (p: Point): number => zAt(s.plane, p) - zAt(plane, p);
      const d = part.map(above);
      if (maxOf(d) <= NOISE) {
        kept.push(part);
        continue;
      }
      // Still higher at the main lining's top edge: the two linings do not meet.
      if (part.some((p, i) => t(p) >= far - NOISE && d[i]! > NOISE)) return undefined;
      const all = minOf(d) >= -NOISE;
      const over = patch(s.of, s.plane, all ? part : clipHalfPlane(part, above));
      if (!all) kept.push(clipHalfPlane(part, (p) => -above(p)));
      if (!over) continue;
      taken = true;
      more.push(over);
      charge(8 * over.ring.length);
      for (const [i, p] of over.ring.entries()) {
        const q = over.ring[(i + 1) % over.ring.length]!;
        const on = (c: number): boolean => Math.abs(u(p) - c) <= NOISE && Math.abs(u(q) - c) <= NOISE;
        const [dp, dq] = [above(p), above(q)];
        if (Math.abs(dp) <= NOISE && Math.abs(dq) <= NOISE)
          lining.valleys.push(seam(p, q, s.plane, plane, [over.z[i]!, over.z[(i + 1) % over.z.length]!]));
        else if (on(b0) || on(b1)) lining.cheeks.push(seam(p, q, s.plane, plane));
      }
    }
    if (!taken) {
      cut.push(m);
      continue;
    }
    // What the strip leaves alone: either side of it, and past the main lining's top edge.
    const past = clipHalfPlane(
      clipHalfPlane(m.ring, (p) => t(p) - far),
      (p) => u(p) - b0,
    );
    kept.push(
      clipHalfPlane(m.ring, (p) => b0 - u(p)),
      clipHalfPlane(m.ring, (p) => u(p) - b1),
      clipHalfPlane(past, (p) => b1 - u(p)),
    );
    for (const ring of kept) {
      const p = ring.length >= 3 ? patch(m, plane, ring) : undefined;
      if (p) cut.push(p);
    }
  }
  if (under) pushAll(more, overBare(found, strips, under));
  return more.length > 0 ? { main: cut, wing: more, lining } : undefined;
}

/** The storey's roofs that can meet, each with the ring it follows. */
function membersOf(roofs: readonly RRoof[], walls: readonly RWall[]): Member[] {
  const able = roofs.filter((r) => followsWalls(r) && r.ring.length >= 3 && r.surfaces?.length);
  if (able.length < 2) return [];
  charge(walls.length + able.reduce((n, r) => n + 2 * r.ring.length, 0));
  const byId = new Map(walls.map((w) => [w.id, w]));
  return able.flatMap((roof) => {
    const wall = supportOf(roof, byId);
    if (!wall) return [];
    charge(4 * wall.points.length);
    const xs = roof.ring.map((p) => p.x);
    const ys = roof.ring.map((p) => p.y);
    return [
      {
        roof,
        wall,
        corners: effectiveVertices(wall.points),
        box: [minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)],
      },
    ];
  });
}

/**
 * The wings' ends that run into a main roof of the storey, each pair settled by its outer planes, and where a dormer of a
 * wing keeps a pair as declared ({@link Joined.unsettled}). `roofs` are the storey's standing roofs, in source order.
 */
export function wingEnds(
  roofs: readonly RRoof[],
  walls: readonly RWall[],
): { alone: readonly Found[]; unsettled: Point[][] } {
  const unsettled: Point[][] = [];
  const members = membersOf(roofs, walls);
  const found: Found[] = [];
  for (const wing of members) {
    charge(4 * members.length);
    for (const main of members) {
      const [a, b] = [main.box, wing.box];
      if (main === wing || main.wall === wing.wall) continue;
      if (!(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3])) continue;
      const shared = sharedWalls(main, wing);
      if (shared.length === 0) continue;
      charge(2 * (main.wall.points.length + wing.wall.points.length));
      if (overlap(main.wall.points, wing.wall.points)) continue;
      const outline = effectiveVertices(wing.roof.ring);
      const [turn, wallTurn] = [turnOf(outline), turnOf(wing.wall.points)];
      charge(4 * outline.length * shared.length);
      const seen = new Set<number>();
      for (const { edge } of shared) {
        const e = outward(edge[0], edge[1], wallTurn);
        // The outline's edge past that wall: the nearest one that faces the same way, over its middle. A recess in the
        // wing's other end has one too.
        const mid = { x: (edge[0].x + edge[1].x) / 2, y: (edge[0].y + edge[1].y) / 2 };
        const across = { x: -e.y, y: e.x };
        let [i, past] = [-1, Infinity];
        for (const [k, p] of outline.entries()) {
          const q = outline[(k + 1) % outline.length]!;
          const n = outward(p, q, turn);
          const by = dot({ x: p.x - mid.x, y: p.y - mid.y }, e);
          if (
            Math.abs(n.x - e.x) <= 1e-9 &&
            Math.abs(n.y - e.y) <= 1e-9 &&
            by >= -NOISE &&
            by < past &&
            dot({ x: mid.x - p.x, y: mid.y - p.y }, across) * dot({ x: mid.x - q.x, y: mid.y - q.y }, across) < 0
          )
            [i, past] = [k, by];
        }
        if (i < 0 || seen.has(i)) continue;
        seen.add(i);
        const f = meet(main, wing, outline[i]!, outline[(i + 1) % outline.length]!, e);
        if (!f) continue;
        f.meeting.walls = shared.filter((s) => s.edge[0] === edge[0]).map((s) => s.run);
        // effectiveVertices keeps the original corner objects. Its outgoing segment
        // has the width of the entire straight run, even across several listed walls.
        if ("segments" in wing.wall) charge(wing.wall.points.length);
        const width =
          "thickness" in wing.wall
            ? wing.wall.thickness
            : wing.wall.segments[wing.wall.points.indexOf(edge[0])]!.thickness;
        found.push({ ...f, band: edge, half: width / 2 });
      }
    }
  }
  if (found.length === 0) return { alone: found, unsettled };
  // A third roof over what the main roof loses, another wing's part of it, or a second main roof over the same end.
  // Each pair's box test reads both rings whole, before the overlap test charges for itself.
  const reads = [...roofs.map((r) => r.ring), ...found.map((f) => f.notch)].reduce((n, r) => n + 2 * r.length, 0);
  charge(found.reduce((n, f) => n + reads + 2 * (roofs.length + found.length) * f.notch.length, 0));
  const clear = found.filter(
    (f) =>
      !roofs.some(
        (r) => r !== f.meeting.main && r !== f.meeting.wing && r.ring.length >= 3 && covers(f.notch, r.ring),
      ) && !found.some((g) => g !== f && covers(f.notch, g.notch)),
  );
  const alone: Found[] = [];
  for (const f of clear) {
    if (!ownInTheWay(f, f.meeting.wing.dormers !== undefined && reachesUnder(f))) alone.push(f);
    else {
      const l = linings(f.meeting.main.surfaces!, f.meeting.main.surfaces!, f.meeting.wing.surfaces!, f);
      if (l)
        pushAll(
          unsettled,
          l.wing.map((s) => s.ring),
        );
    }
  }
  return { alone, unsettled };
}

/** {@link roofValleys} under the caller's step meter. The roofs stand together in source order,
 * before the work for a removed window and after it for other windows. */
function meetRoofs(roofs: readonly RRoof[], walls: readonly RWall[]): Joined {
  const { alone, unsettled } = wingEnds(roofs, walls);
  const out: Joined = { meetings: [], surfaces: new Map(), sides: new Map(), whole: new Map(), unsettled };
  if (alone.length === 0) return out;
  const of = (r: RRoof): RRoofSurface[] => out.surfaces.get(r) ?? r.surfaces!;
  const stood = new Map<RRoof, Stood & { wings: { meeting: RoofMeeting; patches: RRoofSurface[] }[] }>();
  const under = new Set(alone.filter(reachesUnder).map((f) => f.meeting.main));
  for (const f of alone) {
    const { main, wing } = f.meeting;
    if (under.has(main)) {
      if (!stood.has(main)) {
        charge(alone.length);
        const all = stand(
          main,
          of(main),
          alone.filter((g) => g.meeting.main === main),
        );
        stood.set(main, { ...all, wings: [] });
        out.surfaces.set(main, all.surfaces);
      }
      const { ends, wings } = stood.get(main)!;
      const patches = joinStood(out, f, ends.get(f)!, of);
      if (patches) wings.push({ meeting: f.meeting, patches });
      continue;
    }
    // The declared faces keep their places in a joined list, so an index still finds one.
    const { valleys } = f.meeting;
    const heights = [0, ...valleys.map((v) => v.wing[0]), valleys[valleys.length - 1]!.wing[1], 0];
    const face = notched(of(main)[f.face]!, { ...f, heights });
    if (!face) continue;
    let mains = of(main).map((s, i) => (i === f.face ? face : s));
    const apex = valleys.length === 2 ? valleys[0]!.line[1] : undefined;
    let wings = of(wing).map((s, i) => {
      const end = f.ends.find((x) => x.face === wing.surfaces![i]);
      return end ? prolonged(s, end, apex) : s;
    });
    const l = linings(mains, main.surfaces!, wing.surfaces!, f);
    if (l) {
      mains = l.main;
      wings = [...wings, ...l.wing];
      f.meeting.lining = l.lining;
    }
    out.surfaces.set(main, mains).set(wing, wings);
    out.meetings.push(f.meeting);
  }
  for (const [main, { wings }] of stood)
    if (wings.length > 0)
      out.sides.set(
        main,
        liningSeams(
          main,
          of(main).filter((s) => s.kind === "ceiling"),
          wings,
        ),
      );
  return out;
}

/** Joins the wing of `f` to its main roof, which has its dormers in: the patches its lining runs on in, where it does. */
function joinStood(out: Joined, f: Found, cut: CutEnd, of: (r: RRoof) => RRoofSurface[]): RRoofSurface[] | undefined {
  const { main, wing, valleys } = f.meeting;
  charge(8 * cut.lines.length + 4 * cut.ends.reduce((n, l) => n + l.length, 0));
  const [left, right] = cut.ends;
  // The ridge runs to the higher of its two faces' ends: one point, but where a dormer's side stands on it.
  const apex = right && [left![left!.length - 1]!, right[0]!].reduce((p, q) => (dot(q, f.e) > dot(p, f.e) ? q : p));
  const beyond: RRoofSurface[] = cut.beyond.map(({ face, ring }) => {
    const { ridge: _, ...own } = f.ends[face]!.face;
    const plane = planeOf(own)!;
    return { ...own, ring, z: ring.map((p) => atDblDig(zAt(plane, p))) };
  });
  const wings = of(wing).map((s, i) => {
    const k = f.ends.findIndex((x) => x.face === wing.surfaces![i]);
    return k < 0 ? s : endedIn(s, f.ends[k]!, cut.ends[k]!, apex);
  });
  const l = linings(of(main), main.surfaces!, wing.surfaces!, f, main.dormers!);
  out.surfaces.set(wing, [...wings, ...beyond, ...(l?.wing ?? [])]);
  if (l) out.surfaces.set(main, l.main);
  Object.assign(f.meeting, seamsOf(cut.lines));
  out.whole.set(f.meeting, valleys);
  out.meetings.push(f.meeting);
  return l?.wing;
}

/** A main roof's surface with its wings run in, as {@link joinCarried} gives it. */
export interface CarriedJoin {
  /** Convex patches that overlap nowhere, each with the roof whose plane it is; heights in the roof's own storey. */
  patches: { of: RRoof; face: RRoofSurface }[];
  /** The lines between patches of different owners: the main roof, a dormer of it, a wing. */
  seams: RoofSeam[];
  /** The wings that ran in. */
  wings: Set<RRoof>;
}

/**
 * The surface of `kind` a storey above reads under `main`, with the wings of `ends` run in: the higher of the two, as
 * {@link linings} joins two linings, and where the outer planes are read (`roof`) those joined by the same reading.
 * `patches` are the main surface's rectangles as the storey above has them, dormers in place, and `bare` the
 * dormers that leave a hole among them. A wing is read by its lining where that rises above `drop`, whichever the main
 * roof is read by: beside its outer planes the ceiling is then the wing's lining on to where it meets them. A wing's
 * lining runs on between its wall centrelines, its outer plane between the wall's outer faces: an overhang is outside the
 * house. A wing that is nowhere higher than `drop`, or whose surface
 * does not meet the main one, is left out; undefined when all are.
 */
export function joinCarried(
  main: RRoof,
  kind: RRoofSurface["kind"],
  patches: readonly RRoofSurface[],
  bare: readonly RRoofDormer[],
  ends: readonly Found[],
  drop: number,
  checkPending?: (reads: number) => void,
): CarriedJoin | undefined {
  charge(ends.length);
  // The linings' own reading, whichever surface is read: what it joins is of kind `ceiling`.
  const read = (s: RRoofSurface): RRoofSurface => (s.kind === "ceiling" ? s : { ...s, kind: "ceiling" });
  const declared = [
    ...main.surfaces!.filter((s) => s.kind === "roof"),
    ...main.surfaces!.filter((s) => s.kind === kind).map(read),
  ];
  let mains = patches.map(read);
  let fixed = 0;
  const wings: { meeting: RoofMeeting; patches: RRoofSurface[] }[] = [];
  for (const f of ends) {
    const { wing } = f.meeting;
    if (f.meeting.main !== main) continue;
    charge(wing.surfaces!.reduce((n, s) => n + s.ring.length, 0));
    const lined = wing.surfaces!.some((s) => s.kind === "ceiling" && s.z.some((z) => z > drop + NOISE));
    const by = lined ? "ceiling" : kind;
    const own = wing.surfaces!.filter((s) => s.kind === by).map(read);
    if (!own.some((s) => s.z.some((z) => z > drop + NOISE))) continue;
    const [a, b] = f.band;
    const wider = by === "roof" ? f.half / Math.hypot(b.x - a.x, b.y - a.y) : 0;
    const out = { x: (b.x - a.x) * wider, y: (b.y - a.y) * wider };
    const band: Found["band"] = [
      { x: a.x - out.x, y: a.y - out.y },
      { x: b.x + out.x, y: b.y + out.y },
    ];
    const l = linings(mains, declared, own, { ...f, band }, reachesUnder(f) ? bare : undefined);
    if (!l) continue;
    mains = l.main;
    wings.push({ meeting: { ...f.meeting }, patches: l.wing });
    // Later cuts may shrink mains, but never remove an accepted wing's
    // patches. Even with no main left, liningSeams must compare this many.
    fixed += l.wing.length;
    checkPending?.(4 * fixed * fixed);
  }
  if (wings.length === 0) return undefined;
  const sides = liningSeams(main, mains, wings);
  return {
    patches: [
      ...mains.map((face) => ({ of: main, face })),
      ...wings.flatMap((w) => w.patches.map((face) => ({ of: w.meeting.wing, face }))),
    ],
    seams: [...sides, ...wings.flatMap(({ meeting: { lining } }) => [...lining!.valleys, ...lining!.cheeks])],
    wings: new Set(wings.map((w) => w.meeting.wing)),
  };
}

/**
 * {@link meetRoofs}, then each roof with wall dormers as they leave it: what a reader of heights in the core reads.
 * A roof with a dormer is in `surfaces` though no wing meets it.
 */
export function joinRoofs(roofs: readonly RRoof[], walls: readonly RWall[]): Joined {
  const out = meetRoofs(roofs, walls);
  for (const r of roofs) if (r.dormers) out.surfaces.set(r, withDormers(r, out.surfaces.get(r)));
  return out;
}

/** Check the finished storey once, on the resolver's meter. The public roofValleys
 * starts a fresh meter and can return an empty result on exhaustion. Neither is right here. */
export function checkRoofWindows(
  elements: readonly ResolvedElement[],
  walls: readonly RWall[],
  refuse: (w: RRoofWindow, why: string) => void,
): void {
  // A removed window belongs to the old roof layout. Select the roofs before
  // cutting the faces: ignoring a new wing's seam would leave its notch behind.
  // Resolve each layout only on its first window. wingEnds charges each row of pairs.
  let old: Joined | undefined, standing: Joined | undefined;
  const joins = (removed: boolean) => {
    const cached = removed ? old : standing;
    if (cached) return cached;
    const exclude = removed ? "new" : "demolish";
    chargeSteps(elements.length + walls.length);
    let changed = false;
    const roofs = elements.filter((e): e is RRoof => {
      if (e.kind !== "roof") return false;
      if (e.status === "new" || e.status === "demolish") changed = true;
      return e.status !== exclude;
    });
    const joined = meetRoofs(roofs, walls);
    // Replacing just a window does not require a second pass over the roof pairs.
    if (removed || !changed) old = joined;
    if (!removed || !changed) standing = joined;
    return joined;
  };
  chargeSteps(elements.length);
  for (const w of elements) {
    if (w.kind !== "roof_window" || !w.roof || w.footprint.length !== 4) continue;
    elementSite(w);
    const { meetings, surfaces } = joins(w.status === "demolish");
    if (!meetings.length) continue;
    chargeSteps(1 + meetings.length);
    const pair = meetings.find(({ main, wing }) => w.roof === main.id || w.roof === wing.id);
    if (!pair) continue;
    const host = pair.main.id === w.roof ? pair.main : pair.wing;
    // The declared face already fits. After a join its remaining part can have
    // a notch or disappear under a wing, even with no seam inside the window.
    const [a, b, c] = w.footprint;
    const dx = b!.x - a!.x,
      dy = b!.y - a!.y;
    const width = Math.hypot(dx, dy);
    const depth = Math.hypot(c!.x - b!.x, c!.y - b!.y);
    if (!width || !depth) continue;
    const u = { x: dx / width, y: dy / width };
    const v = { x: -u.y, y: u.x };
    const meets = (r: RRoof, mode: "fits" | "overlaps") => {
      const faces = surfaces.get(r)!;
      chargeSteps(faces.length);
      return faces.some(({ kind, ring }) => {
        if (kind !== "roof") return false;
        // Point on an edge, ray crossings and the open footprint each
        // read both ends of every edge at most once.
        charge(6 * ring.length);
        const centre = pointInPolygon(w.at.x, w.at.y, ring);
        if (mode === "fits" && !centre) return false;
        const clear = insideFace(ring, w.at, u, v, width / 2, depth / 2);
        return mode === "fits" ? clear : centre || !clear;
      });
    };
    if (meets(host, "fits")) continue;
    // Several wings can cut the same face. Name the one over the opening.
    let other = pair;
    if (meetings.length > 1) {
      chargeSteps(meetings.length);
      other =
        meetings.find((m) =>
          m.main === host ? meets(m.wing, "overlaps") : m.wing === host && meets(m.main, "overlaps"),
        ) ?? pair;
    }
    const { main, wing } = other;
    refuse(
      w,
      `Roof window "${w.id}" does not fit in one exposed face where roofs "${main.id}" and "${wing.id}" meet. Move it clear of the valley, ridge or dormer side.`,
    );
    // Preserve the authored dimensions for diagnostics, as resolveRoofWindow does.
    w.roof = "";
    w.footprint = [];
    w.sill = w.head = 0;
  }
}

/** The roofs that stay, in source order. */
const standingRoofs = (ir: ResolvedPlan): RRoof[] => ir.elements.filter(standingRoof);

/**
 * The valleys between a wing's roof and the main roof on one storey of `resolvePlan()`, and the surfaces as the
 * meetings leave them: what a reader outside the core (the 3D preview, the roof plan) draws without working out an
 * intersection of its own. It never throws. It runs under a step meter of its own; a storey that exhausts it
 * reads `budget: true`, with no meeting.
 */
export function roofValleys(ir: ResolvedPlan): RoofValleys {
  const r = withStepMeter(0, () => {
    charge(ir.elements.length);
    const { meetings, surfaces } = meetRoofs(standingRoofs(ir), ir.walls);
    return { meetings, surfaces };
  });
  return "signal" in r ? { meetings: [], surfaces: new Map(), budget: true } : r.value;
}

/**
 * `surfaces`, a roof's own as declared or as {@link roofValleys} leaves them, as its wall dormers leave them: the main
 * plane under each dormer notched, the main lining cut, then every dormer's own surfaces in written order. For a reader
 * outside the core, which works out no notch of its own. The planes keep their places in the list, so an index into
 * `surfaces`' exterior planes still finds one. Surfaces that have the dormers already, as {@link roofValleys} gives
 * a roof with one under a wing, come back as they are. It never throws: a roof without dormers gives `surfaces` back, one that
 * exhausts a step meter of its own `undefined`.
 */
export function dormeredSurfaces(
  r: RRoof,
  surfaces: readonly RRoofSurface[] = r.surfaces ?? [],
): RRoofSurface[] | undefined {
  if (!r.dormers || !r.surfaces) return [...surfaces];
  const out = withStepMeter(0, () => withDormers(r, surfaces));
  return "signal" in out ? undefined : out.value;
}
