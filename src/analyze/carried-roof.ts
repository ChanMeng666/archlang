/**
 * The roof of a storey as the ceiling surface of the storeys above it (card RM9.199; the design is
 * `docs/plans/product-roadmap/design/roof-across-storeys.md`): one record per roof and storey it is
 * carried onto, read by the clear-height measurement (`src/analyze/headroom.ts`) and, through
 * {@link carriedRoofs}, by a reader outside the core; `lint()` reads it through `src/lint/roofs-above.ts`
 * for `W_ROOM_PAST_ROOF` and `W_FLOOR_UNASSIGNED`.
 *
 * Which roofs: a `roof overhang` with declared planes. It names the closed wall ring it covers
 * (`RRoof._follows`), and it is carried over exactly that ring's centreline box. A `roof polygon` names no
 * ring (it may be a canopy) and is never carried. The surface is lowered by the difference of the two
 * storeys' elevations, so every storey between the roof and the room must have a written `height`
 * (`ResolvedPlan._heightWritten`): the default would be a guess about a real floor.
 *
 * Which surface: the declared lining when some of it is above the upper floor, prolonged from the inner
 * wall faces to the centrelines; else the exterior planes, cut back to them, and the record is `unlined`:
 * nobody declared how thick the roof is, so that surface is an upper limit. A roof with neither above the
 * floor is not carried. A dormer with its own lining on a bare roof uses that lining up to the main
 * roof where the lining rises above the floor. Only the remaining exterior is an upper limit.
 *
 * Where the surface meets the floor ({@link FloorLine}) it is split: the part above is `surfaces`, the part
 * below `strips`, floor with no headroom at all. Where another roof of the same storey stands against the
 * eaves edge, the space past the line may be open into it, so that stretch is a `junction` instead, floor
 * nothing is said about. It does when it rises above the upper floor (or has no planes to tell), its outer
 * outline reaches the eaves' outer wall face within 1 mm from outside, and its wall centrelines cover more
 * than 1 mm of the edge; the stretch runs to its outer faces. Where every such roof is a mono-pitch under 1000 mm
 * there, the stretch is also `low`: floor `W_FLOOR_UNASSIGNED` asks no room for.
 *
 * A wall dormer (`src/elements/roof-dormers.ts`) that stays at or below the upper floor changes nothing here. One that
 * rises through it ({@link risesThrough}) takes its own rectangle out of the main surface, and its own surface stands
 * there instead: its line is a second {@link FloorLine}, and the floor it gives past the main roof's line is a
 * {@link DormerBay}. Where it leaves its floor with no lining (no `ceiling` on a lined roof) nothing is known of the
 * height there: a {@link CarriedRoof.gaps} box, floor nothing is said about.
 *
 * A wing's roof that runs into this one on the same storey (`./roof-valleys.ts`) is not in the record: a stretch it stands
 * against is a `junction` like any other. The readers of a height ask {@link joinedOf} for the surface with the wing run in,
 * worked out when it is asked for: the clear heights, the WoFlV areas and the stairs; `W_ROOM_PAST_ROOF` and
 * `W_FLOOR_UNASSIGNED` read its floor lines through {@link withWings}. The rest (`W_EXTERIOR_RING_OPEN`,
 * {@link carriedRoofs}) read the record.
 *
 * Which room: the search is per room, its own storey first, then down; the first storey with a roof over
 * the room settles it ({@link carriedOver}), and a storey's own roof is not carried, so the room then reads
 * as it does without this module. A `roof overhang` is over a room when its wall ring covers some of it,
 * its eaves outline never counting; a `roof polygon` when it covers all of it, by itself or together with others
 * of its storey. Neither asks how high the roof is: a room on a roof wholly below its floor stands on that roof,
 * and the roof further down is not its ceiling. When only outlines settle it
 * (roofs with no planes), {@link settledOver} also says which roof below they keep from it.
 *
 * Step meter: a storey's roofs are read under the meter of the storey that asks, one step per 64 elements
 * scanned and one per roof kept (with its ring's reads), charged before anything is built; each ring read
 * of a pair of roofs and of a room against a roof is charged as the clear-height measurement charges its
 * own (`src/analyze/charged-slabs.ts`). Every coordinate is a wall centreline's, a roof plane's or lies
 * between two of them.
 */

import { halfWidths } from "../roof-ring.js";
import { supportOf, type RoofSupport } from "../roof-support.js";
import type { Point } from "../ast.js";
import { axisRectangle, planeOf, zAt } from "../geometry/roof-plane.js";
import { offsetSupport } from "../elements/roof-body.js";
import { standingRoof } from "../elements/standing-roof.js";
import { dormerTop, exteriorPieces, wayIn } from "../elements/roof-dormer-exterior.js";
import { chargeSteps, withStepMeter } from "../expr.js";
import { clipHalfPlane, pointInPolygon, RING_READS_PER_STEP } from "../geometry/polygon.js";
import { clipToBox, ringArea2, sideCover } from "../geometry/slab-area.js";
import type { ResolvedPlan, RRoof, RRoofDormer, RRoofSurface, RWall } from "../ir.js";
import { atDblDig } from "../num-format.js";
import { area, edges } from "./charged-slabs.js";
import { charge } from "./ring-charge.js";
import { type Found, joinCarried, type RoofSeam, wingEnds, withDormers } from "./roof-valleys.js";
import { maxOf, minOf, pushAll } from "../many.js";

/** A box in plan, mm: `x0, y0, x1, y1`. */
export type PlanBox = [number, number, number, number];

/** A line where a carried surface meets the upper storey's finished floor. */
export interface FloorLine {
  /** The axis {@link at} is measured on: `y` for a line that runs along x. */
  axis: "x" | "y";
  at: number;
  /** The side with headroom: `1` toward the larger coordinate. */
  up: 1 | -1;
  /** The stretches along the line, mm, ascending; one another roof stands against, or a dormer opens, is left out. */
  runs: [number, number][];
  /** The line of a wall dormer's own surface; the main roof's is a line of its own. */
  dormer?: true;
  /** A finished patch meets the floor here, including a dormer on an otherwise bare roof. */
  lined?: true;
  /** A line of {@link withWings}: other lines end its runs, or bound the floor past it. */
  winged?: true;
  /** Where the floor past a {@link winged} line ends short of the ring's edge. */
  far?: number;
}

/**
 * The floor a wall dormer that rises through this floor gives past the main roof's line: from that line, or from where a
 * dormer with no lining ends short of it ({@link CarriedRoof.gaps}), out to the
 * dormer's own, or to the wall ring's edge where its surface is above the floor there too.
 */
export interface DormerBay {
  /** The axis the slope runs along, as {@link FloorLine.axis}, and the side the main roof is on. */
  axis: "x" | "y";
  up: 1 | -1;
  box: PlanBox;
  /** Whether the floor past its side at the lesser and at the greater coordinate has no headroom. */
  sides: [boolean, boolean];
}

/** One roof carried onto one storey above its own. */
export interface CarriedRoof {
  roof: RRoof;
  /** The index, in the storeys given, of the storey that writes the roof. */
  from: number;
  /** The index of the storey it is carried onto. */
  onto: number;
  /** How far the surface is lowered: that storey's elevation above the roof's own, mm. */
  drop: number;
  /** The main surface is the roof's outer one. A dormer patch can still be lined. */
  unlined: boolean;
  /** The centreline box of the wall ring the roof covers. */
  box: PlanBox;
  /** Inset in mm from the wall centrelines to the inside faces, for fitting flights and landings. */
  halfWall: number;
  /** Listed widths at x0, y0, x1, y1. */
  halves?: PlanBox;
  /** The surface above the upper floor: rectangles, each corner's height in mm above that floor; `dormer`: a wall dormer's. */
  surfaces: { ring: Point[]; z: number[]; dormer?: true; lined?: true }[];
  /** A dormer declares a lining on a bare main roof. It may end below this floor. */
  dormerLining?: true;
  /** The floor past a {@link lines} line, where the surface is below the floor; of no depth when the line is on the ring. */
  strips: PlanBox[];
  /** The floor past a line where another roof stands against the eaves. */
  junctions: PlanBox[];
  /**
   * The {@link junctions} under nothing but mono-pitches too low to stand under there ({@link lowOver}), and the
   * {@link bays} as low; absent for none.
   */
  low?: PlanBox[];
  lines: FloorLine[];
  /** The floor of each wall dormer past the main roof's line; absent for none. */
  bays?: DormerBay[];
  /** The floor under a wall dormer that has no lining, on a roof read by its lining; absent for none. */
  gaps?: PlanBox[];
  /** On a reading of {@link withWings}: all that is not floor with no headroom, convex rings. */
  above?: (readonly Point[])[];
}

/** Whether a wall dormer that rises through the floor stands in `c`. */
export const dormered = (c: CarriedRoof): boolean => c.gaps !== undefined || c.surfaces.some((s) => s.dormer);

/** A roof on its own storey: the ring it counts by, its outer outline and, once carried, the record. */
interface Standing {
  roof: RRoof;
  /** The `overhang` form's wall ring. */
  wall?: RoofSupport;
  ring: readonly Point[];
  box: PlanBox;
  /** Half the wall's thickness, and the ring at its outer faces (a `polygon`'s own outline, 0). */
  half: number;
  halves?: PlanBox;
  outer: readonly Point[];
  /** The highest any plane of it stands above its own storey's floor; `Infinity` with none to tell. */
  top: number;
  /** How far the storey read stands above this roof's own, mm; absent on a roof of the storey itself. */
  drop?: number;
  carried?: CarriedRoof;
  /** Rises above this floor, and the rectangular strip reader cannot say how. */
  notCarried?: true;
  /** As {@link notCarried}, whether or not the caller asked to be told: {@link aboveFloor} counts it whole, as it does hips. */
  refused?: true;
}

/** The roofs a storey's rooms are settled by, nearest storey first: its own, then each storey's below. */
export type RoofLayers = readonly (readonly Standing[])[];

/** How near the eaves face another roof must reach, and how much of the edge it must cover, mm. */
const REACH = 1;

/** The least clear height that counts, mm: the lower of `HEADROOM_THRESHOLDS_MM` (`./headroom.ts`, which imports this module). */
const LEAST_HEIGHT = 1000;

/** A height above the floor this near 0 is on it: float noise, mm. */
const LEVEL = 1e-6;

export const boxOf = (ps: readonly Point[]): PlanBox => {
  const xs = ps.map((p) => p.x);
  const ys = ps.map((p) => p.y);
  return [minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)];
};

/** `to` with `v` after it, begun where there is none yet. */
function appended<T>(to: T[] | undefined, v: T): T[] {
  if (!to) return [v];
  to.push(v);
  return to;
}

const corners = ([x0, y0, x1, y1]: PlanBox): Point[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/** The roofs that stay, collected once for every storey above and charged to each, before that. */
function roofsOn(ir: ResolvedPlan, read: Map<ResolvedPlan, Standing[]>): Standing[] {
  chargeSteps(1 + Math.ceil(ir.elements.length / 64));
  const held = read.get(ir);
  if (held) {
    charge(held.reduce((n, s) => n + RING_READS_PER_STEP + 2 * s.ring.length, 0));
    return held;
  }
  const out: Standing[] = [];
  let walls: Map<string, RWall> | undefined;
  for (const roof of ir.elements) {
    if (!standingRoof(roof) || roof.ring.length < 3) continue;
    walls ??= new Map(ir.walls.map((w) => [w.id, w]));
    const wall = supportOf(roof, walls);
    const ring = wall ? wall.points : roof.ring;
    chargeSteps(1);
    const z = roof.surfaces?.flatMap((s) => s.z);
    charge(2 * ring.length + (z?.length ?? 0));
    const top = z ? z.reduce((m, v) => Math.max(m, v), 0) : Number.POSITIVE_INFINITY;
    const halves = wall && "segments" in wall ? halfWidths(wall) : undefined;
    // The maximum only widens the quick rejection box for a plain roof. Actual cuts use the local edge.
    const half = !wall
      ? 0
      : "thickness" in wall
        ? wall.thickness / 2
        : wall.segments.reduce((m, s) => Math.max(m, s.thickness / 2), 0);
    const outer = wall ? offsetSupport(wall) : ring;
    out.push({
      roof,
      ...(wall ? { wall } : {}),
      ...(halves ? { halves } : {}),
      ring,
      box: boxOf(ring),
      half,
      outer,
      top,
    });
  }
  read.set(ir, out);
  return out;
}

/**
 * Whether nobody can stand under mono-pitch `o` over the junction `b`: its outer plane, run on over that floor to the
 * line where the main roof meets it, stays under the least height the clear-height facts count, everywhere. Any other
 * roof is not asked. The plane is an upper limit: a lining under it is lower.
 */
function lowOver(o: Standing, b: PlanBox, drop: number): boolean {
  const { surfaces, edges: hips } = o.roof;
  // A mono-pitch has its plane, a lining and a collar at most.
  if (!o.wall || !surfaces || hips || surfaces.length > 3) return false;
  const [s, ...more] = surfaces.filter((f) => f.kind === "roof");
  if (!s || more.length > 0) return false;
  charge(4 * s.ring.length);
  const plane = planeOf(s);
  return plane !== undefined && corners(b).every((p) => zAt(plane, p) - drop < LEAST_HEIGHT - LEVEL);
}

/** The stretches of an eaves edge that other roofs of the storey stand against, ascending and apart, each with those roofs. */
function valleys(
  self: Standing,
  on: readonly Standing[],
  drop: number,
  swap: boolean,
  face: number,
  up: 1 | -1,
  lo: number,
  hi: number,
): [number, number, Standing[]][] {
  charge(on.length);
  const out: [number, number, Standing[]][] = [];
  for (const o of on) {
    if (o === self || o.top <= drop) continue;
    const e = edges(o.outer, [], swap);
    charge(2 * e.length);
    for (const [a, b] of sideCover(e, 1, face - up * REACH, -up as 1 | -1))
      if (
        Math.min(b - (o.halves?.[swap ? 2 : 3] ?? o.half), hi) -
          Math.max(a + (o.halves?.[swap ? 0 : 1] ?? o.half), lo) >
        REACH
      )
        out.push([Math.max(a, lo), Math.min(b, hi), [o]]);
  }
  out.sort((p, q) => p[0] - q[0]);
  return out.reduce<[number, number, Standing[]][]>((m, s) => {
    const last = m[m.length - 1];
    if (last && s[0] <= last[1]) {
      last[1] = Math.max(last[1], s[1]);
      pushAll(last[2], s[2]);
    } else m.push(s);
    return m;
  }, []);
}

/** A wall dormer that rises through the floor: the rectangle of the main surface it takes, and which way it runs. */
interface Opening {
  d: RRoofDormer;
  hole: PlanBox;
  /** The axis the slope runs along (0: x), and the way from the eaves to the ridge on it. */
  k: 0 | 1;
  up: 1 | -1;
  /** How far in it reaches. */
  deep: number;
  /** Its hole ends on the main surface's line: what lies beside it is left whole, so that it crosses the line there. */
  short?: true;
}

/**
 * Whether `d` changes the surface read above the floor `drop` mm up. One that takes the lining away and gives none does
 * where its roof is above that floor, as the floor under it is then open to that roof.
 */
const risesThrough = (d: RRoofDormer, kind: "roof" | "ceiling", drop: number): boolean =>
  dormerTop(d, kind) > drop + LEVEL ||
  (kind === "ceiling" &&
    d.lining !== undefined &&
    d.surfaces.every((s) => s.kind === "roof") &&
    dormerTop(d, "roof") > drop + LEVEL);

/** A cut keeps the datum of its parent even when joinCarried reads all the
 * planes as ceilings. The dormer lining starts on the inner wall face. */
const linedPatch = (s: RRoofSurface): boolean => s.source === "inner-face" || s.source === "flat";

/** Rooms and flights are measured to the finish only where it covers them.
 * A carried rectangle and each patch after a wing cut are convex. */
export function underDormerLining(c: CarriedRoof, ring: readonly Point[]): boolean {
  if (!c.dormerLining) return false;
  const joined = joinedOf(c);
  if (joined) {
    charge(joined.faces.length);
    return joined.faces.some(({ of, face }) => {
      if (of !== c.roof || !linedPatch(face)) return false;
      charge(4 * ring.length * face.ring.length);
      return ring.every(({ x, y }) => pointInPolygon(x, y, face.ring));
    });
  }
  charge(c.surfaces.length);
  return c.surfaces.some((s) => {
    if (!s.lined) return false;
    charge(2 + ring.length);
    const a = s.ring[0]!,
      b = s.ring[2]!;
    return ring.every(({ x, y }) => x >= a.x && x <= b.x && y >= a.y && y <= b.y);
  });
}

/** On a bare main roof the dormer's one lining patch ends at that roof, sooner than
 * its skin does. Extend its front to the same edge as the skin so both carry and
 * joinWings cut it back to the wall centreline. Keep the declared roof untouched. */
function atticDormers(roof: RRoof, kind: "ceiling" | "roof", drop: number): RRoofDormer[] {
  const through = (roof.dormers ?? []).filter((d) => risesThrough(d, kind, drop));
  if (kind === "ceiling" || !through.length || roof.surfaces!.some((s) => s.kind === "ceiling")) return through;
  chargeSteps(through.length);
  return through.map((d) => {
    const lining = d.surfaces[1];
    if (!lining?.z.some((z) => z > drop + LEVEL)) return d;
    charge(24);
    const plane = planeOf(lining)!;
    const b = boxOf(d.surfaces[0]!.ring);
    const { x, y } = wayIn(d);
    const far = x > 0 ? 2 : x < 0 ? 0 : y > 0 ? 3 : 1;
    b[far] = boxOf(lining.ring)[far];
    const ring = corners(b);
    const z = ring.map((p) => atDblDig(zAt(plane, p)));
    return { ...d, surfaces: [{ ...lining, kind, ring, z }] };
  });
}

function openingOf(d: RRoofDormer, kind: "roof" | "ceiling"): Opening {
  const hole = boxOf(kind === "roof" ? d.surfaces[0]!.ring : d.lining!.ring);
  const way = wayIn(d);
  const k = way.x === 0 ? 1 : 0;
  return { d, hole, k, up: way.x + way.y > 0 ? 1 : -1, deep: hole[k + 2]! - hole[k]! };
}

/**
 * `b` less what a dormer takes of it: what lies past the dormer whole, then what lies on either side of it; a
 * {@link Opening.short} one leaves its sides whole, and what lies past it as wide as itself.
 */
function boxLess(b: PlanBox, { hole, k, up, short }: Opening): PlanBox[] {
  if (!(b[0] < hole[2] && hole[0] < b[2] && b[1] < hole[3] && hole[1] < b[3])) return [b];
  const j = 1 - k;
  const far: PlanBox = [...b];
  const near: PlanBox = [...b];
  if (up > 0) {
    far[k] = hole[k + 2]!;
    near[k + 2] = Math.min(b[k + 2]!, hole[k + 2]!);
  } else {
    far[k + 2] = hole[k];
    near[k] = Math.max(b[k], hole[k]);
  }
  if (short) {
    far[j] = Math.max(b[j]!, hole[j]!);
    far[j + 2] = Math.min(b[j + 2]!, hole[j + 2]!);
  }
  const beside = short ? b : near;
  const [left, right]: [PlanBox, PlanBox] = [[...beside], [...beside]];
  left[j + 2] = hole[j]!;
  right[j] = hole[j + 2]!;
  return [far, left, right].filter((c) => c[0] < c[2] && c[1] < c[3]);
}

/** `b` as the ring has it: an edge on the surface's own outline `all` goes to the ring's centreline, any other stays inside it. */
const intoRing = (b: PlanBox, all: PlanBox, box: PlanBox): PlanBox =>
  b.map((v, i) => (v === all[i] ? box[i] : i < 2 ? Math.max(v, box[i]!) : Math.min(v, box[i]!))) as PlanBox;

/** `self` carried `drop` mm up, a refusal for nonrectangular patches above that floor,
 * or undefined when there is no surface to carry. */
function carry(
  self: Standing,
  on: readonly Standing[],
  from: number,
  onto: number,
  drop: number,
): CarriedRoof | "roof-not-carried" | undefined {
  const { roof, wall, box } = self;
  if (!wall || !roof.surfaces) return undefined;
  // Carry extends rectangular strips to the wall centreline. A hip's box would invent floor in the corners.
  if (roof.edges) charge(5 * roof.surfaces.length);
  if (roof.edges && roof.surfaces.some((s) => !axisRectangle(s.ring)))
    return self.top > drop ? "roof-not-carried" : undefined;
  const lining = roof.surfaces.filter((s) => s.kind === "ceiling");
  const unlined = !lining.some((s) => s.z.some((z) => z > drop));
  const of = unlined ? roof.surfaces.filter((s) => s.kind === "roof") : lining;
  const kind = unlined ? "roof" : "ceiling";
  // One additional read per dormer to distinguish declared linings on a bare main roof.
  if (roof.dormers) charge((unlined && !lining.length ? 17 : 16) * roof.dormers.length);
  const through = atticDormers(roof, kind, drop).map((d) => openingOf(d, kind));
  // The deepest first: what lies past it is then whole for every other one, and the pieces stay few.
  if (through.length > 1) through.sort((p, q) => q.deep - p.deep);
  const all = boxOf(of.flatMap((s) => s.ring));
  const out: CarriedRoof = {
    roof,
    from,
    onto,
    drop,
    unlined,
    ...(unlined && !lining.length && roof.dormers?.some((d) => d.surfaces.length > 1) ? { dormerLining: true } : {}),
    box,
    halfWall: self.half,
    ...(self.halves ? { halves: self.halves } : {}),
    surfaces: [],
    strips: [],
    junctions: [],
    lines: [],
  };
  /**
   * `b` inside the ring: an outer edge moves to the ring's centreline (a plane cut back, a lining prolonged); an inner one
   * stays, unless the ridge of a gable with unlike sides lies past the centreline, over the wall.
   */
  const inRing = (b: PlanBox): PlanBox => intoRing(b, all, box);
  /** The main surface's line on each side, by its {@link FloorLine.up}. */
  const mains = new Map<1 | -1, number>();
  /** One declared rectangle: its box, the axis its height varies along, that height above the floor and where it is 0. */
  const profile = (ring: readonly Point[], z: readonly number[]) => {
    const b = boxOf(ring);
    // The corners run clockwise from the least x and y (`RRoofSurface.ring`); `k`: the axis the height varies along.
    const k: 0 | 1 = z[0] === z[1] ? 1 : 0;
    const [lo, hi, zl, zh] = [b[k]!, b[k + 2]!, z[0]!, z[k ? 3 : 1]!];
    const h = (u: number): number => {
      const v = (u === lo ? zl : u === hi ? zh : zl + ((zh - zl) * (u - lo)) / (hi - lo)) - drop;
      if (Math.abs(v) < LEVEL) return 0;
      // Two pieces that meet where a dormer ends are cut from two planes: the same height there, to the last bit.
      return through.length > 0 ? Math.round(v * 1e6) / 1e6 : v;
    };
    /** Where the surface meets the floor between `p` and `q`, and the side it is above it on. */
    const crossing = (p: number, q: number): { at: number; up: 1 | -1 } | undefined => {
      const [hp, hq] = [h(p), h(q)];
      if (hp > 0 === hq > 0) return undefined;
      // On the ring's own edge the line has nothing of the ring past it: a strip, or a junction, of no depth.
      const at = hp === 0 ? p : hq === 0 ? q : lo + ((drop - zl) * (hi - lo)) / (zh - zl);
      return { at, up: zh > zl ? 1 : -1 };
    };
    return { b, k, h, crossing };
  };
  /** One declared rectangle, laid as the `pieces` it is cut into; `dormer`: it is a dormer's own. */
  const lay = (
    ring: readonly Point[],
    z: readonly number[],
    pieces: (b: PlanBox) => PlanBox[],
    dormer?: true,
    lined = false,
  ): void => {
    const { b, k, h, crossing } = profile(ring, z);
    const whole = inRing(b);
    let line: FloorLine | undefined;
    for (const piece of pieces(b)) {
      const n = inRing(piece);
      // The side past such a ridge has nothing inside the centrelines.
      if (n[0] >= n[2] || n[1] >= n[3]) continue;
      const [p, q, c0, c1] = [n[k]!, n[k + 2]!, n[1 - k]!, n[3 - k]!];
      /** The part from `s` to `t` along the height's axis, from `u` to `v` across it. */
      const part = (s: number, t: number, u = c0, v = c1): PlanBox => (k ? [u, s, v, t] : [s, u, t, v]);
      const [hp, hq] = [h(p), h(q)];
      const above = (s: number, t: number, hs: number, ht: number): void => {
        out.surfaces.push({
          ring: corners(part(s, t)),
          z: k ? [hs, hs, ht, ht] : [hs, ht, ht, hs],
          ...(dormer ? { dormer } : {}),
          ...(lined ? { lined } : {}),
        });
      };
      const meets = crossing(p, q);
      // A piece cut to begin on the line has its floor past it in the pieces beside it.
      const begins = meets && (meets.up > 0 ? meets.at === p && p !== whole[k] : meets.at === q && q !== whole[k + 2]);
      const met = begins ? undefined : meets;
      if (hp <= 0 && hq <= 0) out.strips.push(part(p, q));
      else if (!met) above(p, q, hp, hq);
      else {
        const { at, up } = met;
        const past = (u: number, v: number): PlanBox => (up > 0 ? part(p, at, u, v) : part(at, q, u, v));
        if (up > 0) above(at, q, 0, hq);
        else above(p, at, hp, 0);
        const face = (up > 0 ? p : q) - up * (self.halves?.[up > 0 ? k : k + 2] ?? self.half);
        const runs: [number, number][] = [];
        let u = c0;
        for (const [s, t, by] of valleys(self, on, drop, k === 1, face, up, c0, c1)) {
          const junction = past(s, t);
          out.junctions.push(junction);
          if (by.every((o) => lowOver(o, junction, drop))) out.low = appended(out.low, junction);
          if (s > u) runs.push([u, s]);
          u = t;
        }
        if (c1 > u) runs.push([u, c1]);
        for (const [s, t] of runs) out.strips.push(past(s, t));
        if (!line) {
          line = { axis: k ? "y" : "x", at, up, runs: [], ...(dormer ? { dormer } : {}), ...(lined ? { lined } : {}) };
          out.lines.push(line);
        }
        pushAll(line.runs, runs);
      }
    }
    if (line && line.runs.length > 1) line.runs.sort((s, t) => s[0] - t[0]);
  };
  /** The surface of a dormer that rises through the floor, or the gap it leaves, and the floor it gives past the main line. */
  const layDormer = ({ d, hole, k, up }: Opening): void => {
    const j = 1 - k;
    const n = inRing(hole);
    if (n[0] >= n[2] || n[1] >= n[3]) return;
    const [from, to] = [n[j]!, n[j + 2]!];
    const edge = up > 0 ? n[k] : n[k + 2]!;
    const main = mains.get(up);
    /** The floor between `s` and `t` along the slope, from `u` to `v` across it. */
    const part = (s: number, t: number, u: number, v: number): PlanBox => {
      const [a, c] = s < t ? [s, t] : [t, s];
      return k ? [u, a, v, c] : [a, u, c, v];
    };
    const own = d.surfaces.filter((s) => s.kind === kind);
    // Past the main roof's line another roof may stand against these eaves, as against the main ones.
    const joined =
      main === undefined
        ? []
        : valleys(self, on, drop, k === 1, edge - up * (self.halves?.[up > 0 ? k : k + 2] ?? self.half), up, from, to);
    // How far in the dormer's floor past the main line runs: to that line, or to where a gap ends short of it.
    const end = up > 0 ? n[k + 2]! : n[k];
    const reach = main === undefined ? edge : own.length === 0 && up * (main - end) > 0 ? end : main;
    // From where on the height past the main line is known: a gap says nothing of its own floor.
    const inner = own.length > 0 ? edge : reach;
    const free: [number, number][] = [];
    let u = from;
    for (const [s, t, by] of joined) {
      if (s > u) free.push([u, s]);
      u = t;
      if (inner === main) continue;
      const junction = part(inner, main!, s, t);
      out.junctions.push(junction);
      if (by.every((o) => lowOver(o, junction, drop))) out.low = appended(out.low, junction);
    }
    if (to > u) free.push([u, to]);
    const before = out.lines.length;
    if (own.length === 0) {
      out.gaps = appended(out.gaps, n);
      if (inner !== main && main !== undefined) for (const [s, t] of free) out.strips.push(part(inner, main, s, t));
    }
    for (const face of own)
      lay(
        face.ring,
        face.z,
        (b) => {
          const slice = (s: number, t: number, start?: number): PlanBox => {
            const c: PlanBox = [...b];
            // The dormer's own ends stay as declared: `inRing` moves one that is the lining's to the centreline.
            if (s !== from) c[j] = s;
            if (t !== to) c[j + 2] = t;
            if (start !== undefined) {
              if (up > 0) c[k] = Math.max(c[k], start);
              else c[k + 2] = Math.min(c[k + 2]!, start);
            }
            return c;
          };
          const cut = [...free.map(([s, t]) => slice(s, t)), ...joined.map(([s, t]) => slice(s, t, main))];
          return cut.filter((c) => c[0] < c[2] && c[1] < c[3]);
        },
        true,
        unlined && linedPatch(face),
      );
    if (main === undefined) return;
    const start = out.lines[before]?.at ?? edge;
    if (up * (main - start) <= 0) return;
    // It rises toward the main roof's line, so it is highest there, or where a gap ends short of that line. With no
    // lining its outer plane is an upper limit.
    const there: Point = k ? { x: from, y: reach } : { x: reach, y: from };
    const highest = (own.length > 0 ? own : d.surfaces.slice(0, 1)).reduce((m, s) => {
      const b = boxOf(s.ring);
      return b[k] <= reach && reach <= b[k + 2]! ? Math.max(m, zAt(planeOf(s)!, there) - drop) : m;
    }, 0);
    for (const [s, t] of free) {
      const box = part(start, reach, s, t);
      charge(out.strips.length);
      const past = (i: number, at: number): boolean =>
        own.length > 0 &&
        out.strips.some((b) => b[i] === at && Math.min(b[k + 2]!, box[k + 2]!) > Math.max(b[k], box[k]));
      const sides: [boolean, boolean] = [past(j + 2, s), past(j, t)];
      out.bays = appended(out.bays, { axis: k ? "y" : "x", up, box, sides });
      if (highest < LEAST_HEIGHT - LEVEL) out.low = appended(out.low, box);
    }
  };
  for (const { ring, z } of of) {
    const before = out.lines.length;
    let takes: readonly Opening[] = through;
    let line: ReturnType<ReturnType<typeof profile>["crossing"]>;
    const { b, k, crossing } = profile(ring, z);
    if (through.length > 0) {
      // Asked of the whole rectangle: dormers may leave nothing of the line itself.
      const n = inRing(b);
      line = crossing(n[k], n[k + 2]!);
    }
    if (line) {
      const { at, up } = line;
      mains.set(up, at);
      // One with no lining can end short of the main line, as its roof meets the main roof and not the lining. What is
      // left of the main lining between the two is under the floor and is laid with the gap ({@link layDormer}).
      takes = through.map((t) => {
        const i = up > 0 ? k + 2 : k;
        if (t.up !== up || up * (at - t.hole[i]!) <= 0) return t;
        const hole: PlanBox = [...t.hole];
        hole[i] = at;
        return { ...t, hole, short: true };
      });
    }
    lay(ring, z, (whole) =>
      takes.reduce(
        (left, t) => {
          charge(left.length);
          return left.flatMap((p) => boxLess(p, t));
        },
        [whole],
      ),
    );
    // Dormers along the whole of it: a line with no run, which {@link DormerBay}s still start from.
    if (line && out.lines.length === before) out.lines.push({ axis: k ? "y" : "x", ...line, runs: [] });
  }
  for (const t of through) layDormer(t);
  return out.surfaces.some((s) => s.z.some((v) => v > 0)) ? out : undefined;
}

/** A carried roof's surface with the wings of its storey run in: what stands over its ring, whichever roof it is of. */
export interface JoinedRoof {
  /** Where it is above the upper floor: convex, overlapping nowhere, heights above that floor, each with its roof. */
  faces: { of: RRoof; face: RRoofSurface }[];
  /** The floor it is below: no headroom at all. Convex. */
  under: Point[][];
  /** Of that floor, what lies in a junction with a roof that did not run in: nothing is said about it. */
  open: Point[][];
  /** Where the two meet, or a wing's or a dormer's side stands over the line, by axis, place and side. */
  lines: FloorLine[];
  /** Between two owners' faces, their heights above the upper floor. */
  seams: RoofSeam[];
}

/** How to work out each carried roof's {@link JoinedRoof}, kept once it is; none for a roof no other of its storey can join. */
const JOINS = new WeakMap<
  CarriedRoof,
  { join: (checkPending?: (reads: number) => void) => JoinedRoof | undefined } | { read: JoinedRoof | undefined }
>();

/**
 * `c`'s surface with the wings of its storey run in, or undefined when none does: the record itself is then the whole
 * reading. Worked out at the first call for this record and charged to that caller's meter.
 */
export function joinedOf(c: CarriedRoof): JoinedRoof | undefined {
  return readJoin(c);
}

function readJoin(c: CarriedRoof, checkPending?: (reads: number) => void): JoinedRoof | undefined {
  const held = JOINS.get(c);
  if (!held) return undefined;
  if ("read" in held) return held.read;
  const read = held.join(checkPending);
  JOINS.set(c, { read });
  return read;
}

/** `ring` cut by `box`: what is in it, and the convex pieces that are not. */
function cutByBox(ring: readonly Point[], [x0, y0, x1, y1]: PlanBox): { inside: Point[]; rest: Point[][] } {
  charge(32 * (ring.length + 4));
  const rest: Point[][] = [];
  let left: Point[] = [...ring];
  for (const past of [(p: Point) => x0 - p.x, (p: Point) => p.x - x1, (p: Point) => y0 - p.y, (p: Point) => p.y - y1]) {
    rest.push(clipHalfPlane(left, past));
    left = clipHalfPlane(left, (p) => -past(p));
  }
  return { inside: left, rest: rest.filter(isFloor) };
}
const isFloor = (ring: readonly Point[]): boolean => ring.length >= 3 && Math.abs(ringArea2(ring)) / 2 > SLIVER;

/** An edge along an axis, with the side its region is on. */
interface Side {
  axis: "x" | "y";
  at: number;
  run: [number, number];
  up: 1 | -1;
}

/** The edges of a convex `ring` that run along an axis. */
function sidesOf(ring: readonly Point[]): Side[] {
  charge(4 * ring.length);
  const turn = ringArea2(ring) > 0 ? 1 : -1;
  return ring.flatMap((p, i): Side[] => {
    const q = ring[(i + 1) % ring.length]!;
    const [dx, dy] = [q.x - p.x, q.y - p.y];
    if (Math.abs(dx) <= LEVEL === Math.abs(dy) <= LEVEL) return [];
    // Clockwise on the page (`turn` 1, y down) the region is on the right of the way.
    return Math.abs(dx) <= LEVEL
      ? [{ axis: "x", at: p.x, run: dy > 0 ? [p.y, q.y] : [q.y, p.y], up: (dy > 0 ? -turn : turn) as 1 | -1 }]
      : [{ axis: "y", at: p.y, run: dx > 0 ? [p.x, q.x] : [q.x, p.x], up: (dx > 0 ? turn : -turn) as 1 | -1 }];
  });
}

/**
 * The lines the `faces` end on where the floor past them has no headroom. `edge`: where `main` meets the floor on the
 * ring's own edge, so with no such floor inside it.
 */
function floorLines(
  faces: JoinedRoof["faces"],
  under: readonly Point[][],
  main: RRoof,
  edge: readonly Side[],
): FloorLine[] {
  const past = under.flatMap(sidesOf);
  const out: FloorLine[] = [];
  for (const [s, { of, face }] of faces.flatMap((f) => sidesOf(f.face.ring).map((side) => [side, f] as const))) {
    // Collinear stretches can belong to different finishes. Keep them separate.
    const lined = linedPatch(face) || undefined;
    charge(2 * (past.length + edge.length + out.length));
    for (const t of of === main ? [...past, ...edge] : past) {
      if (t.axis !== s.axis || t.up === s.up || Math.abs(t.at - s.at) > LEVEL) continue;
      const run: [number, number] = [Math.max(s.run[0], t.run[0]), Math.min(s.run[1], t.run[1])];
      if (run[1] - run[0] <= LEVEL) continue;
      const line = out.find(
        (l) => l.lined === lined && l.axis === s.axis && l.up === s.up && Math.abs(l.at - s.at) <= LEVEL,
      );
      if (line) line.runs.push(run);
      else out.push({ axis: s.axis, at: s.at, up: s.up, runs: [run], ...(lined ? { lined } : {}) });
    }
  }
  for (const line of out) {
    charge(2 * line.runs.length);
    line.runs = line.runs
      .sort((p, q) => p[0] - q[0])
      .reduce<[number, number][]>((m, r) => {
        const last = m[m.length - 1];
        if (last && r[0] <= last[1] + LEVEL) last[1] = Math.max(last[1], r[1]);
        else m.push(r);
        return m;
      }, []);
  }
  return out;
}

/**
 * The pairs of `sides` that face each other over some of one line: the one open to the greater coordinate, then the one
 * open to the lesser. In the order given, of the first and then of the second. Each is held only against those of its own
 * line, along it, never against every other.
 */
function facing<S extends Side>(sides: readonly S[]): [S, S][] {
  const n = sides.length;
  charge(2 * n * Math.ceil(Math.log2(n + 1)));
  const place = new Map(sides.map((s, i) => [s, i]));
  const alongs = [...sides].sort((p, q) => (p.axis === q.axis ? p.at - q.at : p.axis < q.axis ? -1 : 1));
  const windows: { a: S; downs: S[]; from: number; to: number }[] = [];
  for (let i = 0, j = 0; i < n; i = j) {
    // Lines nearer than a rounding are one here, and asked again of each pair.
    for (j = i + 1; j < n && alongs[j]!.axis === alongs[i]!.axis && alongs[j]!.at - alongs[j - 1]!.at <= LEVEL; ) j++;
    const on = alongs.slice(i, j).sort((p, q) => p.run[0] - q.run[0]);
    const downs = on.filter((s) => s.up < 0);
    let [from, to] = [0, 0];
    for (const a of on) {
      if (a.up < 0) continue;
      while (from < downs.length && downs[from]!.run[1] <= a.run[0]) from++;
      to = Math.max(from, to);
      while (to < downs.length && downs[to]!.run[0] < a.run[1]) to++;
      windows.push({ a, downs, from, to });
    }
  }
  charge(4 * windows.reduce((t, w) => t + w.to - w.from, 0));
  return windows
    .flatMap(({ a, downs, from, to }) =>
      downs
        .slice(from, to)
        .filter(
          (b) => Math.abs(a.at - b.at) <= LEVEL && Math.min(a.run[1], b.run[1]) - Math.max(a.run[0], b.run[0]) > LEVEL,
        )
        .map((b): [S, S] => [a, b]),
    )
    .sort(([a, b], [c, d]) => place.get(a)! - place.get(c)! || place.get(b)! - place.get(d)!);
}

/** A seam between two carried roofs over one floor. */
export interface SharedSeam extends RoofSeam {
  /** One side is floor with no headroom: the side the other's surface is on (`1`: the larger coordinate). */
  up?: 1 | -1;
}

/**
 * Between the carried roofs `over` one floor that stand side by side: the lines along an axis they share, with the height
 * on each side, as `RoofSeam` has it. Where neither has a wing run in, two surfaces find theirs without it, and only the
 * lines with a surface on one side and floor with no headroom on the other are given.
 */
export function seamsBetween(over: readonly CarriedRoof[]): SharedSeam[] {
  if (over.length < 2) return [];
  const joined = over.map(joinedOf);
  const sides = over.flatMap((c, i) => {
    // `planeOf` reads a ring and its heights, which is all a record's rectangle has.
    const faces = joined[i]?.faces.map((f) => f.face) ?? (c.surfaces as unknown as RRoofSurface[]);
    const under = underOf(c, joined[i]);
    charge(2 * (faces.length + under.length));
    return [
      ...faces.flatMap((face) => sidesOf(face.ring).map((side) => ({ ...side, face, of: i }))),
      ...under.flatMap((ring) => sidesOf(ring).map((side) => ({ ...side, face: undefined, of: i }))),
    ];
  });
  const out: SharedSeam[] = [];
  for (const [up, down] of facing(sides)) {
    if (up.of === down.of || (!up.face && !down.face)) continue;
    if (up.face && down.face && !joined[up.of] && !joined[down.of]) continue;
    const [from, to] = [Math.max(up.run[0], down.run[0]), Math.min(up.run[1], down.run[1])];
    // Only a side on a shared line has its heights read.
    charge(8 * ((up.face?.ring.length ?? 0) + (down.face?.ring.length ?? 0)));
    const { axis, at } = up;
    const point = (v: number): Point => (axis === "y" ? { x: v, y: at } : { x: at, y: v });
    /** The heights at the two ends and how the surface goes on 1 mm into its side; floor with no headroom is at 0 and falls. */
    const read = ({ face, ...side }: (typeof sides)[number]): { z: [number, number]; rise: number } | undefined => {
      if (!face) return { z: [0, 0], rise: -1 };
      const plane = planeOf(face);
      if (!plane) return undefined;
      const [k, j] = axis === "x" ? (["x", "y"] as const) : (["y", "x"] as const);
      const end = (v: number): number =>
        face.z[face.ring.findIndex((p) => p[j] === v && Math.abs(p[k] - side.at) <= LEVEL)]!;
      const [u, v] = side.run;
      const [zu, zv] = [end(u), end(v)];
      // As its own face has them, unrounded: a height a hair over a threshold has its line in that face already.
      const z = (w: number): number =>
        zu === zv || w === u ? zu : w === v ? zv : zu + ((zv - zu) * (w - u)) / (v - u);
      const p = point(from);
      const off = axis === "y" ? { x: p.x, y: p.y + side.up } : { x: p.x + side.up, y: p.y };
      return { z: [z(from), z(to)], rise: atDblDig(zAt(plane, off) - zAt(plane, p)) };
    };
    const [a, b] = [read(up), read(down)];
    if (!a || !b) continue;
    // On the right of the way along the line, y down: the greater y, or the lesser x.
    const [wing, main] = axis === "y" ? [a, b] : [b, a];
    out.push({
      line: [point(from), point(to)],
      wing: wing.z,
      main: main.z,
      rise: [wing.rise, main.rise],
      ...(up.face && down.face ? {} : { up: up.face ? 1 : -1 }),
    });
  }
  return out;
}

/** The floor with no headroom under `c`, `joined` being its {@link joinedOf}: of its own strips, those of any depth. */
export function underOf(c: CarriedRoof, joined: JoinedRoof | undefined): Point[][] {
  if (joined) return joined.under;
  charge(4 * c.strips.length);
  return c.strips.filter((b) => b[2] - b[0] > LEVEL && b[3] - b[1] > LEVEL).map(corners);
}

/**
 * `layers` with each roof that wings run into read as {@link joinedOf} reads it: its lines go on to where the wing stands
 * over them and the wing's own are added, each with the floor past it as {@link CarriedRoof.strips}, and only what is
 * still not known is a junction. The same `layers` where no wing runs in.
 */
export function withWings(layers: RoofLayers, checkPending?: (reads: number) => void): RoofLayers {
  // Nothing is charged where no other roof of the storey could join one.
  if (!layers.some((layer) => layer.some((s) => s.carried && JOINS.has(s.carried)))) return layers;
  let any = false;
  const out = layers.map((layer) => {
    charge(layer.length);
    return layer.map((s) => {
      const joined = s.carried && readJoin(s.carried, checkPending);
      if (!joined) return s;
      any = true;
      return { ...s, carried: wingedOf(s.carried!, joined) };
    });
  });
  return any ? out : layers;
}

function wingedOf(c: CarriedRoof, { faces, open, lines }: JoinedRoof): CarriedRoof {
  const gaps = (c.gaps ?? []).map(corners);
  // What ends the floor past a line, other than the ring: a line that faces it, or floor nothing is said about.
  const ends = [
    ...lines.flatMap(({ axis, at, up, runs }) => runs.map((run): Side => ({ axis, at, up, run }))),
    ...[...open, ...gaps].flatMap(sidesOf),
  ];
  const runs = lines.reduce((n, l) => n + l.runs.length, 0);
  charge(2 * runs * ends.length + 4 * c.lines.length * lines.length);
  const out: FloorLine[] = [];
  const strips = new Map<string, PlanBox>();
  const keep = (b: PlanBox): unknown => strips.set(b.join(), b);
  for (const { axis, at, up, runs: whole, lined } of lines) {
    const dormer = c.lines.some((l) => l.dormer && l.axis === axis && l.up === up && Math.abs(l.at - at) <= LEVEL);
    const by = new Map<number | undefined, FloorLine>();
    for (const [from, to] of whole) {
      const facing = ends.filter(
        (e) =>
          e.axis === axis &&
          e.up === -up &&
          up * (at - e.at) > LEVEL &&
          e.run[0] < to - LEVEL &&
          e.run[1] > from + LEVEL,
      );
      const cuts = [from, to, ...facing.flatMap((e) => e.run.filter((v) => v > from + LEVEL && v < to - LEVEL))].sort(
        (p, q) => p - q,
      );
      charge(2 * cuts.length * (facing.length + 1));
      for (const [i, v] of cuts.slice(1).entries()) {
        const u = cuts[i]!;
        if (v - u <= LEVEL) continue;
        const over = facing.filter((e) => e.run[0] < v - LEVEL && e.run[1] > u + LEVEL).map((e) => e.at);
        const far = over.length === 0 ? undefined : up > 0 ? maxOf(over) : minOf(over);
        let line = by.get(far);
        if (!line) {
          line = {
            axis,
            at,
            up,
            runs: [],
            winged: true,
            ...(lined ? { lined } : {}),
            ...(dormer ? { dormer } : {}),
            ...(far === undefined ? {} : { far }),
          };
          by.set(far, line);
          out.push(line);
        }
        const last = line.runs[line.runs.length - 1];
        if (last && last[1] === u) last[1] = v;
        else line.runs.push([u, v]);
      }
    }
    for (const line of by.values()) for (const run of line.runs) keep(stripUpTo(c, line, run, at));
  }
  // The record's own are still floor with no headroom; most are now part of a wider one.
  charge(4 * c.strips.length * strips.size);
  const wide = [...strips.values()];
  for (const b of c.strips)
    if (!wide.some((w) => w[0] <= b[0] && w[1] <= b[1] && b[2] <= w[2] && b[3] <= w[3])) keep(b);
  charge(faces.length + 4 * open.length);
  return {
    ...c,
    lines: out,
    strips: [...strips.values()],
    junctions: open.map(boxOf),
    above: [...faces.map((f) => f.face.ring), ...open, ...gaps],
  };
}

/** {@link JoinedRoof} of `c`, the record of `self` among the roofs `on` its storey, whose wings end in `ends`. */
function joinWings(
  c: CarriedRoof,
  self: Standing,
  on: readonly Standing[],
  ends: readonly Found[],
  checkPending?: (reads: number) => void,
): JoinedRoof | undefined {
  if (!ends.some((f) => f.meeting.main === c.roof)) return undefined;
  const { roof, drop, box } = c;
  const kind = c.unlined ? "roof" : "ceiling";
  charge(16 * (roof.dormers?.length ?? 0) + 4 * roof.surfaces!.length);
  const own = roof.surfaces!.filter((s) => s.kind === kind);
  const all = boxOf(own.flatMap((s) => s.ring));
  // As the record reads them: a dormer that stays under the floor is none.
  const dormers = atticDormers(roof, kind, drop);
  const pieces =
    dormers.length === 0
      ? own
      : kind === "roof"
        ? exteriorPieces({ ...roof, dormers })
        : withDormers({ ...roof, dormers }).filter((s) => s.kind === kind);
  charge(8 * pieces.length);
  const patches = pieces.flatMap((s) => {
    const n = intoRing(boxOf(s.ring), all, box);
    const plane = planeOf(s);
    if (!plane || n[0] >= n[2] || n[1] >= n[3]) return [];
    const ring = corners(n);
    return [{ ...s, ring, z: ring.map((p) => atDblDig(zAt(plane, p))) }];
  });
  const bare = dormers
    .filter((d) => d.lining && kind === "ceiling" && d.surfaces.every((s) => s.kind === "roof"))
    .map((d) => ({ ...d, lining: { ...d.lining!, ring: corners(intoRing(boxOf(d.lining!.ring), all, box)) } }));
  const joined = joinCarried(roof, kind, patches, bare, ends, drop, checkPending);
  if (!joined) return undefined;
  // The junctions that stay are those the roof would have without the wings that ran in.
  const rest = carry(
    self,
    on.filter((o) => !joined.wings.has(o.roof)),
    c.from,
    c.onto,
    drop,
  ) as CarriedRoof;
  const lowered = (z: number): number => {
    const h = atDblDig(z - drop);
    return Math.abs(h) < LEVEL ? 0 : h;
  };
  const out: JoinedRoof = { faces: [], under: [], open: [], lines: [], seams: [] };
  const below: Point[][] = [];
  for (const { of, face } of joined.patches) {
    charge(16 * face.ring.length);
    const s = { ...face, z: face.z.map(lowered), datum: { ...face.datum, z: lowered(face.datum.z) } };
    if (s.z.every((z) => z <= 0)) below.push(s.ring);
    else if (s.z.every((z) => z >= 0)) out.faces.push({ of, face: s });
    else {
      const plane = planeOf(s)!;
      const at = new Map(s.ring.map((p, i) => [p, s.z[i]!]));
      const height = (p: Point): number => at.get(p) ?? zAt(plane, p);
      const cut = (side: 1 | -1): Point[] => clipHalfPlane(s.ring, (p) => side * height(p));
      const settled = (p: Point): Point => (at.has(p) ? p : { x: atDblDig(p.x), y: atDblDig(p.y) });
      const up = cut(1);
      if (isFloor(up)) out.faces.push({ of, face: { ...s, ring: up.map(settled), z: up.map((p) => at.get(p) ?? 0) } });
      below.push(cut(-1).map(settled));
    }
  }
  let left = below.filter(isFloor);
  for (const j of rest.junctions) {
    if (!(j[0] < j[2] && j[1] < j[3])) continue;
    left = left.flatMap((ring) => {
      const { inside, rest: past } = cutByBox(ring, j);
      if (!isFloor(inside)) return [ring];
      out.open.push(inside);
      return past;
    });
  }
  out.under = left;
  // A line on the ring's own edge has no floor past it.
  const edge = rest.lines.flatMap(({ axis, at, up, runs }): Side[] =>
    at === (up > 0 ? box[axis === "y" ? 1 : 0] : box[axis === "y" ? 3 : 2])
      ? runs.map((run) => ({ axis, at, run, up: -up as 1 | -1 }))
      : [],
  );
  out.lines = floorLines(out.faces, out.under, roof, edge);
  charge(joined.seams.length);
  out.seams = joined.seams.map((s) => ({
    ...s,
    wing: [lowered(s.wing[0]), lowered(s.wing[1])],
    main: [lowered(s.main[0]), lowered(s.main[1])],
  }));
  return out;
}

/** The roofs `on` storey `from`, on its `walls`, each with its record on the storey `onto`, `drop` mm up. */
function carriedLayer(
  on: readonly Standing[],
  walls: readonly RWall[],
  from: number,
  onto: number,
  drop: number,
  reportOmissions = false,
): Standing[] {
  // Read when the first of these roofs is asked for its wings, for this storey alone.
  let ends: readonly Found[] | undefined;
  const wings = (): readonly Found[] => {
    ends ??= wingEnds(
      on.map((s) => s.roof),
      walls,
    ).alone;
    return ends;
  };
  return on.map((s) => {
    const carried = carry(s, on, from, onto, drop);
    if (carried === "roof-not-carried")
      return { ...s, drop, refused: true as const, ...(reportOmissions ? { notCarried: true as const } : {}) };
    if (carried && on.length > 1) JOINS.set(carried, { join: (check) => joinWings(carried, s, on, wings(), check) });
    return carried ? { ...s, drop, carried } : { ...s, drop };
  });
}

/**
 * `layers` (what {@link carrier} gives for the storey `ir`, the one at `index`) with that storey's own roofs read as the
 * ones below are, onto the floor they are written on: the same house has the same height over a stair's head whether its
 * roof is written on the storey the stair arrives on or on the one below. The same `layers` where it has none to read.
 * For the stairs alone: every other reader has a storey's own roof read elsewhere.
 */
export function withOwnRoofs(layers: RoofLayers | undefined, ir: ResolvedPlan, index: number): RoofLayers | undefined {
  const on = layers?.[0] ?? roofsOn(ir, new Map());
  if (!on.some((s) => s.wall && s.roof.surfaces)) return layers;
  const own = carriedLayer(on, ir.walls, index, index, 0);
  return own.some((s) => s.carried) ? [own, ...(layers?.slice(1) ?? [])] : layers;
}

/**
 * The reader of the roofs carried onto each of `storeys` (lowest first): given a storey's index, the
 * {@link RoofLayers} its rooms are settled by, or undefined when no roof is carried onto it. Built once per
 * storey, under the caller's step meter. Only the headroom reader asks for layers
 * with refusals alone. Other readers still see only actual carries.
 */
export function carrier(
  storeys: readonly ResolvedPlan[],
  reportOmissions = false,
): (onto: number) => RoofLayers | undefined {
  const read = new Map<ResolvedPlan, Standing[]>();
  return (onto) => {
    const layers: Standing[][] = [];
    let any = false;
    for (let j = onto - 1; j >= 0 && storeys[j]!._heightWritten; j--) {
      const on = roofsOn(storeys[j]!, read);
      const drop = storeys[onto]!.elevation - storeys[j]!.elevation;
      const layer = carriedLayer(on, storeys[j]!.walls, j, onto, drop, reportOmissions);
      any ||= layer.some((s) => s.carried !== undefined || s.notCarried);
      layers.push(layer);
    }
    return any ? [roofsOn(storeys[onto]!, read), ...layers] : undefined;
  };
}

/**
 * The roofs of a layer over a room's floor `ring`, read layer by layer; charged for the ring once, then per layer.
 * With `wholeOnly` a wall ring too must cover all of it. Where no roof is over it by itself, those that cover it
 * together are.
 */
function overOf(
  ring: readonly Point[],
  wholeOnly = false,
): <R extends Pick<Standing, "ring" | "box"> & { wall?: unknown }>(layer: readonly R[]) => R[] {
  charge(3 * ring.length);
  const b = boxOf(ring);
  const whole = Math.abs(ringArea2(ring)) / 2;
  const noise = 1e-6 * whole;
  return <R extends Pick<Standing, "ring" | "box"> & { wall?: unknown }>(layer: readonly R[]) => {
    charge(layer.length);
    const parts: R[] = [];
    const over = layer.filter((r) => {
      if (!(b[0] < r.box[2] && r.box[0] < b[2] && b[1] < r.box[3] && r.box[1] < b[3])) return false;
      // The floor the ring leaves out; under a millionth of the room's is float noise, as in the measurement.
      const left = [0];
      area(edges(ring, [[r.ring]], false), 2, b[0], b[2], [], () => 0, left);
      const settles = wholeOnly ? left[0] === 0 : r.wall ? whole - left[0]! > noise : left[0]! <= noise;
      if (!settles && whole - left[0]! > noise) parts.push(r);
      return settles;
    });
    if (over.length > 0 || parts.length < 2) return over;
    // None by itself: those that each cover some of it may cover it all together.
    const left = [0];
    const joined = edges(
      ring,
      parts.map((r) => [r.ring]),
      false,
    );
    area(joined, parts.length + 1, b[0], b[2], [], () => 0, left);
    return left[0]! <= (wholeOnly ? SLIVER : noise) ? parts : over;
  };
}

/**
 * Of storey `ir`: whether the only roofs over a room's floor `ring` are its own marked `status demolish`, each read as
 * {@link settledOver} reads one that stays (RM9.333). One that stays over any part of the floor is enough to say no.
 * An old roof may stand on old walls, which only the drawing keeps.
 * Charged as {@link carriedOver} is, and nothing on a storey with no such roof.
 */
export function onlyRemovedOver(ir: ResolvedPlan): (ring: readonly Point[]) => boolean {
  const removed = ir.elements.filter(
    (e): e is RRoof => e.kind === "roof" && (e as RRoof).status === "demolish" && (e as RRoof).ring.length >= 3,
  );
  if (removed.length === 0) return () => false;
  const drawn = ir.drawn?.walls ?? [];
  charge(ir.walls.length + drawn.length + removed.reduce((n, r) => n + 2 * r.ring.length, 0));
  const walls = new Map([...ir.walls, ...drawn].map((w) => [w.id, w]));
  const gone = removed.map((roof) => {
    const wall = supportOf(roof, walls);
    const ring = wall ? wall.points : roof.ring;
    charge(2 * ring.length);
    return { ...(wall ? { wall } : {}), ring, box: boxOf(ring) };
  });
  // `wall` makes any part of the floor count, for a roof drawn by its outline too.
  const standing = roofsOn(ir, new Map()).map(({ ring, box }) => ({ wall: true, ring, box }));
  return (ring) => overOf(ring)(standing).length === 0 && overOf(ring)(gone).length > 0;
}

/** The roofs carried over a room's floor `ring`; none when its own storey, or a nearer one, settles it. */
export function carriedOver(layers: RoofLayers, ring: readonly Point[]): CarriedRoof[] {
  const over = overOf(ring);
  for (const layer of layers) {
    const o = over(layer);
    if (o.length > 0) return o.flatMap((r) => r.carried ?? []);
  }
  return [];
}

/**
 * `layers` as {@link carrier} gives them for the last of `storeys`, or with none carried those storeys' roofs as they
 * stand, down to the lowest storey: past a storey with no written `height` a roof has no known place here, so it
 * has no `drop`. For {@link ceilingOver}, which says where such a roof is passed over.
 */
export function layersDown(storeys: readonly ResolvedPlan[], layers: RoofLayers | undefined): RoofLayers {
  const read = new Map<ResolvedPlan, Standing[]>();
  const top = storeys.length - 1;
  const out = layers ? [...layers] : [roofsOn(storeys[top]!, read)];
  let written = true;
  for (let j = top - 1; j >= 0; j--) {
    written &&= storeys[j]!._heightWritten === true;
    if (top - j < out.length) continue;
    const drop = storeys[top]!.elevation - storeys[j]!.elevation;
    out.push(roofsOn(storeys[j]!, read).map((s) => (written ? { ...s, drop } : s)));
  }
  return out;
}

/**
 * {@link carriedOver} on the layers of {@link layersDown}, for a storey with no planes of its own: `unread` where a roof
 * with planes that may stand above this floor is over `ring` and is not carried here (a `polygon`, hips, a storey with no
 * written height between), or is kept from it by an outline.
 */
export function ceilingOver(layers: RoofLayers, ring: readonly Point[]): { over: CarriedRoof[]; unread: boolean } {
  const over = overOf(ring);
  let outlined = false;
  for (const layer of layers) {
    const planed = over(layer);
    if (planed.length > 0 && !planed.some((r) => r.roof.surfaces)) outlined = true;
    if (!planed.some((r) => r.roof.surfaces)) continue;
    const carried = planed.flatMap((r) => r.carried ?? []);
    const unread = planed.some((r) => !r.carried && r.roof.surfaces && aboveFloor(r).length > 0);
    return outlined ? { over: [], unread: unread || carried.length > 0 } : { over: carried, unread };
  }
  return { over: [], unread: false };
}

/** A roof of the layers as {@link aboveFloor} has it: what of it stands above this floor, `down` storeys below it. */
export interface Rising {
  roof: RRoof;
  carried?: CarriedRoof;
  down: number;
  pieces: (readonly Point[])[];
}

/** Every roof of `layers` that stands above this floor somewhere. */
export const risingRoofs = (layers: RoofLayers): Rising[] =>
  layers.flatMap((layer, down) =>
    layer.flatMap((r): Rising[] => {
      charge(r.ring.length);
      const pieces = aboveFloor(r);
      return pieces.length > 0
        ? [{ roof: r.roof, ...(r.carried ? { carried: r.carried } : {}), down, pieces: [...pieces] }]
        : [];
    }),
  );

/** One roof's surface over a floor, mm above it: patches that overlap nowhere. */
export interface SurfaceOver {
  roof: RRoof;
  /** Read by its lining, and not by its outer planes. */
  lined: boolean;
  patches: { ring: Point[]; z: number[] }[];
}

/**
 * The heights `c` gives over the storey it is carried onto, its wings run in, each roof's own: as {@link joinedOf} or the
 * record has them, 0 for the floor they stand under, and `open`, the part of that floor another roof stands against, of
 * which nothing is known. Outer planes are read past the ring's centrelines too, as declared: a wall on the ring is
 * cut through to its outer face. A lining is known no further than the record has it.
 */
export function surfacesOver(c: CarriedRoof): { surfaces: SurfaceOver[]; open: Point[][] } {
  const joined = joinedOf(c);
  const deep = (b: PlanBox): boolean => b[2] - b[0] > LEVEL && b[3] - b[1] > LEVEL;
  charge(4 * (c.surfaces.length + c.strips.length + c.junctions.length + (joined?.faces.length ?? 0)));
  const open = joined ? joined.open : c.junctions.filter(deep).map(corners);
  const own: SurfaceOver = { roof: c.roof, lined: !c.unlined, patches: [] };
  // A single roof can supply two kinds of patch. Keep them separate for
  // openings and garage door lifts, which take the least over their own area.
  const lined: SurfaceOver = { roof: c.roof, lined: true, patches: [] };
  const by = new Map<RRoof, SurfaceOver>([[c.roof, own]]);
  if (joined)
    for (const { of, face } of joined.faces) {
      const finished = linedPatch(face);
      const to =
        of === c.roof && c.unlined && finished ? lined : (by.get(of) ?? { roof: of, lined: finished, patches: [] });
      if (of !== c.roof) by.set(of, to);
      to.patches.push({ ring: face.ring, z: face.z });
    }
  else for (const s of c.surfaces) (s.lined ? lined : own).patches.push({ ring: s.ring, z: s.z });
  for (const ring of [...underOf(c, joined), ...open]) own.patches.push({ ring, z: ring.map(() => 0) });
  if (c.unlined) {
    const { roof } = c;
    charge(16 * (roof.dormers?.length ?? 0) + 4 * roof.surfaces!.length);
    const outer = roof.dormers ? exteriorPieces(roof) : roof.surfaces!.filter((s) => s.kind === "roof");
    for (const s of outer) {
      const plane = planeOf(s);
      if (!plane) continue;
      for (const ring of cutByBox(s.ring, c.box).rest)
        own.patches.push({ ring, z: ring.map((p) => atDblDig(zAt(plane, p) - c.drop)) });
    }
  }
  const surfaces = [...by.values()];
  if (lined.patches.length) surfaces.push(lined);
  return { surfaces, open };
}

/** A roof with no planes, an outline, of the storey `down` storeys below the room's (0: its own). */
export interface Outline {
  roof: RRoof;
  down: number;
}

/**
 * {@link carriedOver}, and when only outlines settle the room (roofs with no planes, which say that the storey
 * stands up through the roof below), whether a roof would be carried over it without them: then those outlines,
 * nearest first, and that roof. Where {@link carriedOver} stops at the first layer with a roof over the room, this
 * reads on past a layer of outlines only, to the first layer with a planed roof over it or to the last, each
 * layer charged as {@link carriedOver} charges it: a room with no outline over it is charged exactly as there, and
 * one with an outline over it is charged for more layers, whether or not a roof is hidden.
 */
export function settledOver(
  layers: RoofLayers,
  ring: readonly Point[],
): { over: CarriedRoof[]; outlines?: Outline[]; hidden?: CarriedRoof[]; notCarried?: RRoof } {
  const over = overOf(ring);
  const outlines: Outline[] = [];
  for (const [down, layer] of layers.entries()) {
    const o = over(layer);
    let missing: RRoof | undefined;
    const planed = o.filter((r) => {
      if (r.notCarried) missing ??= r.roof;
      return r.roof.surfaces;
    });
    // An outline explains a lost carry only if removing it would let the roof through.
    if (missing) return { over: [], notCarried: missing };
    if (outlines.length === 0 && planed.length > 0) return { over: o.flatMap((r) => r.carried ?? []) };
    if (planed.length > 0) {
      const hidden = planed.flatMap((r) => r.carried ?? []);
      return hidden.length > 0 ? { over: [], outlines, hidden } : { over: [] };
    }
    for (const r of o) outlines.push({ roof: r.roof, down });
  }
  return { over: [] };
}

/**
 * Whether another roof than `c` stands over some of `box` (a touch is not an overlap): one of the storey `c` is
 * carried onto or of a storey between, or one of its own storey that rises above that floor. A `polygon` over
 * part of a room does not settle the room ({@link carriedOver}), but what is under it may have headroom.
 * Of a lower storey's roof only the part above that floor counts ({@link aboveFloor}).
 */
export function roofedOver(layers: RoofLayers, c: CarriedRoof, [x0, y0, x1, y1]: PlanBox): boolean {
  return otherRoofs(layers, c, [x0 + REACH, y0 + REACH, x1 - REACH, y1 - REACH]);
}

/** The part of a face `ring`, each corner at `z`, higher than `drop`. */
function higher(ring: readonly Point[], z: readonly number[], drop: number): Point[] {
  const out: Point[] = [];
  for (const [i, p] of ring.entries()) {
    const j = (i + 1) % ring.length;
    const [q, u, v] = [ring[j]!, z[i]! - drop, z[j]! - drop];
    if (u > LEVEL) out.push(p);
    if (u > LEVEL !== v > LEVEL) {
      const t = u / (u - v);
      out.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) });
    }
  }
  return out;
}

/**
 * The part of roof `r` above the floor of the storey read: its whole ring, or, for a lower storey's roof some of
 * which is below that floor, the pieces that are not. A carried roof is split as its record splits it, a junction
 * counting as above (nothing is said about it), and a roof on a ring that is not carried is above the floor nowhere
 * inside the wall centrelines, though its overhang may be. A `roof polygon` is split by its outer planes, the upper limit, so
 * a piece left out has no headroom for certain. A roof of the storey itself, one with no planes, and one whose
 * pieces are not known (hips on a ring, planes that do not fill the outline) counts whole.
 */
function aboveFloor(r: Standing): (readonly Point[])[] {
  const { roof, ring, drop, carried } = r;
  if (drop === undefined || !roof.surfaces) return [ring];
  if (r.top <= drop) return [];
  if (carried) {
    charge(4 * carried.strips.length);
    if (carried.above) return carried.above;
    if (!carried.strips.some((b) => b[0] < b[2] && b[1] < b[3])) return [ring];
    return [...carried.surfaces.map((s) => s.ring), ...[...carried.junctions, ...(carried.gaps ?? [])].map(corners)];
  }
  if (r.wall) {
    // Only hips are left out of the carry with something of them above it.
    if (r.refused) return [ring];
    if (!roof.edges) return [];
    charge(5 * roof.surfaces.length);
    return roof.surfaces.some((s) => !axisRectangle(s.ring)) ? [ring] : [];
  }
  const outer = roof.surfaces.filter((s) => s.kind === "roof");
  charge(3 * outer.reduce((n, s) => n + s.ring.length, ring.length));
  if (outer.every((s) => s.z.every((z) => z >= drop))) return [ring];
  const whole = Math.abs(ringArea2(ring));
  const filled = outer.reduce((t, s) => t + Math.abs(ringArea2(s.ring)), 0);
  if (Math.abs(whole - filled) > 1e-6 * whole) return [ring];
  return outer.map((s) => higher(s.ring, s.z, drop)).filter((p) => p.length > 2);
}

/** Stop at the first overlap, or collect what stands above the floor clipped to the exact strip for the face measurement. */
function otherRoofs(layers: RoofLayers, c: CarriedRoof, b: PlanBox, cuts?: Point[][]): boolean {
  if (!(b[0] < b[2] && b[1] < b[3])) return false;
  const own = c.onto - c.from;
  return layers.some((layer, k) => {
    charge(layer.length);
    return (
      k <= own &&
      layer.some((r) => {
        if (r.carried === c || (r.drop !== undefined && r.top <= r.drop)) return false;
        charge(4 * (r.ring.length + 4));
        const meets = (part: readonly Point[]): boolean => {
          // The whole ring is paid for above; a piece of a roof split at the floor is not.
          if (part !== r.ring) charge(4 * (part.length + 4));
          const ring = clipToBox(part, ...b);
          if (Math.abs(ringArea2(ring)) <= 1) return false;
          if (!cuts) return true;
          charge(1 + ring.length);
          cuts.push(ring);
          return false;
        };
        // A box first: most roofs of a storey are nowhere near the strip.
        if (!(b[0] < r.box[2] && r.box[0] < b[2] && b[1] < r.box[3] && r.box[1] < b[3])) return false;
        return aboveFloor(r).some(meets);
      })
    );
  });
}

/** What stands over a strip past a line: `"covered"` where a nearer storey's roofs cover all of it, else the pieces that cover some. */
export type StripCover = "covered" | Point[][];

/**
 * Floor with no headroom for certain, every strip of any depth with what other roofs cover of it. A strip the
 * roofs of a nearer storey cover in full, one or several together, is `"covered"`, written down: that storey settles
 * it as it settles a room ({@link carriedOver}), also where its roof is below this floor. A reader that finds no
 * entry has found no proof of a cover.
 * A partial footprint (even a wall ring, which would settle a room) only cuts out its own part.
 * The face measurement takes the union of those cuts. A junction is never a strip.
 */
export const floorPastRoofs = (layers: RoofLayers): Map<PlanBox, StripCover> => coverOf(layers, (c) => c.strips);

/**
 * The junctions too low to stand in ({@link CarriedRoof.low}), read as {@link floorPastRoofs} reads the strips. They
 * have some headroom, so only `W_FLOOR_UNASSIGNED` takes them as no floor to give a room; every other reader has them
 * as junctions.
 */
export const lowJunctions = (layers: RoofLayers): Map<PlanBox, StripCover> => coverOf(layers, (c) => c.low ?? []);

function coverOf(layers: RoofLayers, boxes: (c: CarriedRoof) => readonly PlanBox[]): Map<PlanBox, StripCover> {
  const past = new Map<PlanBox, StripCover>();
  for (const layer of layers)
    for (const { carried } of layer) {
      if (!carried) continue;
      for (const b of boxes(carried)) {
        if (!(b[0] < b[2] && b[1] < b[3])) continue;
        const over = overOf(corners(b), true);
        const first = layers.find((l) => over(l).length > 0);
        if (first && first !== layer) {
          past.set(b, "covered");
          continue;
        }
        const cuts: Point[][] = [];
        otherRoofs(layers, carried, b, cuts);
        past.set(b, cuts);
      }
    }
  return past;
}

/** How far past a line floor may run unreported, mm. */
const PAST_REACH = 1;
/** Float noise on a coordinate, mm. */
const NOISE = 1e-6;
/** Float noise on an area, mm²: a real strip is at least a thousandth of a millimetre by a metre. */
export const SLIVER = 0.5;

/** The floor of `line`'s roof from the ring's edge, or its {@link FloorLine.far}, up to `to`, along one of its runs. */
export function stripUpTo(
  { box }: CarriedRoof,
  { axis, up, far }: FloorLine,
  [u, v]: readonly [number, number],
  to: number,
): PlanBox {
  const k = axis === "y" ? 1 : 0;
  const [lo, hi] = up > 0 ? [far ?? box[k], to] : [to, far ?? box[k + 2]!];
  return k ? [u, lo, v, hi] : [lo, u, hi, v];
}

/** `ring` inside `box`. Charged before it is cut. */
export function ringWithin(ring: readonly Point[], box: PlanBox): Point[] {
  if (!(box[0] < box[2] && box[1] < box[3])) return [];
  charge(4 * (ring.length + 4));
  return clipToBox(ring, ...box);
}

/**
 * Whether the floor `ring` runs more than {@link PAST_REACH} mm past `line` of `c`, along one of its runs (a
 * stretch another roof stands against is no run). Rooms pass the floor rule's strips so only floor
 * outside the union of other roofs counts. Stairs and their voids read the crossing alone. The run of a
 * {@link FloorLine.winged} line is let go by as much at its ends and at its {@link FloorLine.far} side, where another
 * line stands.
 */
export function runsPast(
  c: CarriedRoof,
  line: FloorLine,
  ring: readonly Point[],
  past?: ReadonlyMap<PlanBox, StripCover>,
): boolean {
  const slack = line.winged ? PAST_REACH + NOISE : 0;
  const near = line.far === undefined ? line : { ...line, far: line.far + line.up * slack };
  return line.runs.some((r) => {
    const box = stripUpTo(c, near, [r[0] + slack, r[1] - slack], line.at - line.up * (PAST_REACH + NOISE));
    const floor = ringWithin(ring, box);
    const size = Math.abs(ringArea2(floor)) / 2;
    if (size <= SLIVER) return false;
    if (!past) return true;

    // Match the unrounded strip, before the 1 mm allowance.
    charge(4 * c.strips.length);
    const full = stripUpTo(c, line, r, line.at);
    const strip = c.strips.find((b) => b.every((v, i) => v === full[i]));
    if (!strip) return true;
    const cuts = past.get(strip);
    if (cuts === "covered") return false;
    // No entry is no proof that anything covers it.
    if (!cuts?.length) return true;

    // A single smaller footprint proves a crossing even if the meter cannot afford the slab sweep.
    if (cuts.length === 1) {
      charge(cuts[0]!.length);
      if (size - Math.abs(ringArea2(cuts[0]!)) / 2 > SLIVER) return true;
    }
    charge(cuts.length);
    const left = [0];
    const e = edges(
      floor,
      cuts.map((cut) => [cut]),
      false,
    );
    area(e, cuts.length + 1, box[0], box[2], [], () => 0, left);
    return left[0]! > SLIVER;
  });
}

/**
 * Every roof carried onto a storey above its own, by the storey it is carried onto, then the nearest
 * roof's storey first: what a reader outside the core (the 3D preview) places an attic under without
 * working out a plane of its own. `storeys` are a plan's resolved storeys, lowest first. Each storey is
 * read under its own step meter. A storey that exhausts its budget contributes no records.
 * `onBudget` receives its zero-based index in `storeys` once, in storey order, after the meter
 * is restored. If the callback throws, the error propagates and the walk stops.
 */
export function carriedRoofs(storeys: readonly ResolvedPlan[], onBudget?: (index: number) => void): CarriedRoof[] {
  const onto = carrier(storeys);
  return storeys.flatMap((_, i) => {
    const r = withStepMeter(0, () => onto(i));
    if ("signal" in r) {
      onBudget?.(i);
      return [];
    }
    return (r.value ?? []).flatMap((l) => l.flatMap((s) => s.carried ?? []));
  });
}
