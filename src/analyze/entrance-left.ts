/**
 * How wide a door from outside is left by what stands just inside it (RM9.777): furniture, columns, flights
 * and lifts. Read by the walk (`./nav-grid.ts`) for entrances alone.
 *
 * The width is read between the two jambs, the wall's own face beside them and the shapes. A piece of furniture is
 * its `polygon` outline, or else the rectangle its size covers, as for the whole walk: a round table counts to the
 * corners of that rectangle.
 * They are joined by their shortest distance. Somebody walking in has to cross every row of shapes that runs from
 * one jamb to the other, and crosses a row at its widest joint; the row whose widest joint is least is what holds
 * the door. So one piece leaves the distance from its edge to the far jamb, a piece across the whole door the
 * distance it stands off, and of several gaps side by side the widest counts. A door nothing stands at keeps
 * the distance between its jambs.
 *
 * Of several gaps, the widest can lead into a dead end. So each is measured ({@link gapsOf}): a walk starts at the
 * width of the gap it is behind, and pays for every gap it goes through after that (`./nav-grid.ts`).
 *
 * The work is bounded: one count, held by a {@link DoorwayWork}, stands for at most {@link MAX_DOORWAY_READS} shapes
 * read for the walks and {@link MAX_HINT_READS} for the hints. They are counted before they are read and charged to
 * the step meter. All storeys of one `describe()` or `lint()` share a count; `repair`, `furnish` and the overlay
 * keep one of their own for each model they measure. Within a count an entrance is measured once for all the grids
 * over the same furniture.
 *
 * The whole doorway counts, also where one panel of a `slide` door is fixed: which half stays shut is not read.
 * Of a `glazed_sliding` door with `slide both` the middle half counts, since its outer two panels are fixed.
 *
 * An open leaf is no shape here: its loss is in the door's own clear width
 * (`AccessEdge.estimatedClearWidth`), and the smaller of the two holds.
 */
import { footprintOutline } from "../drawn-runs.js";
import type { Point } from "../ast.js";
import { distPointToSegment, type WallSegment } from "../geometry.js";
import {
  pointInPolygon,
  polygonsOverlap,
  RING_READS_PER_STEP,
  segmentsProperlyCross,
  VERTEX_EPS,
} from "../geometry/polygon.js";
import { type BBox, rectsOverlap } from "../geometry/rect.js";
import type { RDoor, RFurniture, ROpening } from "../ir.js";
import type { RectEdge } from "../fixture-orientation.js";
import { chargeSteps } from "../expr.js";
import { maxOf, minOf } from "../many.js";
import { type VerticalObstacle, verticalObstacles } from "../vertical-links.js";
import { solidFurniture } from "../fixture-layers.js";
import { STOREY_HEIGHT } from "../datum.js";
import { drawnRisers } from "../stair-rise.js";
import { lowByRisers, STAIR_HEADROOM_MM } from "../stair-low.js";
import type { RVertical } from "../vertical.js";
import { FLUSH_MM, WALK_COLUMN } from "./door-column-width.js";
import { openPart } from "./door-pair-spans.js";
import { doorwaySides } from "./outward-probe.js";
import { pointInRoomBox, type RoomBox } from "./rooms.js";
import { rectOf } from "./size-rect.js";

/** A shape that may stand in the way, and the sides of it a person steps onto it from (a flight's foot). */
export interface StandsAt extends Partial<Pick<VerticalObstacle, "open" | "run">> {
  rect: BBox;
  /** The outline of a piece drawn with `polygon`. */
  poly?: readonly Point[];
  /** Its index in the walk's furniture; absent on a flight or a lift. */
  piece?: number;
  /** A column: on its own it is the column check's (`doorColumnWidths`). */
  column?: boolean;
}

/** A doorway in its wall: `u` runs along the wall from the doorway's middle, `v` into the room from the wall's
 *  centreline. */
interface Doorway {
  at: Point;
  u: Point;
  v: Point;
  /** Half the doorway's width, and half the wall's thickness. */
  w: number;
  h: number;
  /** The wall's two ends, as far along it as its faces run. */
  ends: readonly [number, number];
}

/** One way through a doorway, between two of its shapes or a shape and a jamb. */
export interface Gap {
  width: number;
  /** Where it is narrowest: the nearest points of the two. */
  from: Point;
  to: Point;
  /** The shapes on its two sides, by index. */
  by: number[];
}

/** What is left of one entrance. */
export interface EntranceLeft {
  /** The width left (mm): 0 where the pieces meet the jambs and each other. */
  left: number;
  /** The shapes of the row that holds it, by index. */
  by: number[];
  doorway: Doorway;
  /** The widest joint of that row, and its name there. */
  gap: Gap;
  at: number;
  /** The shapes near the doorway, by index. */
  near: number[];
  shapes: readonly StandsAt[];
}

/** The doorway of `c` in the straight wall `host`, into the room on `floor`; `null` for a curved wall, or where
 *  the floor is on both faces or neither. */
function doorwayOf(c: RDoor | ROpening, host: WallSegment, floor: (p: Point) => boolean): Doorway | null {
  const len = Math.hypot(host.b.x - host.a.x, host.b.y - host.a.y);
  if (host.arc || !(len > 0)) return null;
  const { n, onPlus, onMinus } = doorwaySides({ at: c.at, host }, floor);
  if (onPlus === onMinus) return null;
  const u = { x: (host.b.x - host.a.x) / len, y: (host.b.y - host.a.y) / len };
  // The door locates the jambs along the wall. Only the host locates its faces.
  const along = (c.at.x - host.a.x) * u.x + (c.at.y - host.a.y) * u.y;
  return {
    at: { x: host.a.x + u.x * along, y: host.a.y + u.y * along },
    u,
    v: onPlus ? n : { x: -n.x, y: -n.y },
    w: openPart(c).width / 2,
    h: host.thickness / 2,
    ends: [-along, len - along],
  };
}

/** Radius (mm) of the walking body obstacles are inflated by (clearance erosion). */
export const DEFAULT_BODY_RADIUS_MM = 300;

/** How far from the doorway a shape may stand and still count: a body's width. Past it a person is on the room's
 *  floor, which the walk's grid reads. */
const REACH_MM = 2 * DEFAULT_BODY_RADIUS_MM;

const place = ({ at, u, v }: Doorway, a: number, b: number): Point => ({
  x: at.x + u.x * a + v.x * b,
  y: at.y + u.y * a + v.y * b,
});

const corners = (r: BBox): Point[] => [
  { x: r.x, y: r.y },
  { x: r.x + r.w, y: r.y },
  { x: r.x + r.w, y: r.y + r.h },
  { x: r.x, y: r.y + r.h },
];

const ringOf = (s: StandsAt): readonly Point[] => s.poly ?? corners(s.rect);

/** A shape's corners as (`u`, `v`) of the doorway, in ring order. */
const ringIn = ({ at, u, v }: Doorway, s: StandsAt): Point[] =>
  ringOf(s).map((p) => ({
    x: (p.x - at.x) * u.x + (p.y - at.y) * u.y,
    y: (p.x - at.x) * v.x + (p.y - at.y) * v.y,
  }));

/** The nearest points of two intervals; the middle of what they share. */
const nearer = (a: number, a1: number, b: number, b1: number): [number, number] => {
  if (a > b1) return [a, b1];
  if (b > a1) return [a1, b];
  const m = (Math.max(a, b) + Math.min(a1, b1)) / 2;
  return [m, m];
};

/** Two points and how far apart they are. */
interface Joint {
  g: number;
  from: Point;
  to: Point;
}

const joint = (from: Point, to: Point): Joint => ({ g: Math.hypot(from.x - to.x, from.y - to.y), from, to });

const rectGap = (a: BBox, b: BBox): Joint => {
  const [x, x1] = nearer(a.x, a.x + a.w, b.x, b.x + b.w);
  const [y, y1] = nearer(a.y, a.y + a.h, b.y, b.y + b.h);
  return joint({ x, y }, { x: x1, y: y1 });
};

/** How far apart two boxes stand: {@link rectGap}'s distance alone. */
const boxesApart = (a: BBox, b: BBox): number => {
  const x = Math.max(a.x - b.x - b.w, b.x - a.x - a.w, 0);
  const y = Math.max(a.y - b.y - b.h, b.y - a.y - a.h, 0);
  return x === 0 ? y : y === 0 ? x : Math.hypot(x, y);
};

/** Does the segment `a`–`b` meet the closed rectangle? */
function meets(a: Point, b: Point, r: BBox): boolean {
  let [t0, t1] = [0, 1];
  for (const [from, d, lo, hi] of [
    [a.x, b.x - a.x, r.x, r.x + r.w],
    [a.y, b.y - a.y, r.y, r.y + r.h],
  ] as const) {
    if (d === 0) {
      if (from < lo || from > hi) return false;
      continue;
    }
    const [s, t] = [(lo - from) / d, (hi - from) / d];
    t0 = Math.max(t0, Math.min(s, t));
    t1 = Math.min(t1, Math.max(s, t));
  }
  return t0 <= t1;
}

/** The point of the segment `a`–`b` nearest to `p`. */
const onLine = (p: Point, a: Point, b: Point): Point => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return { x: a.x + dx * t, y: a.y + dy * t };
};

const nearest = (js: readonly Joint[]): Joint => js.reduce((a, b) => (b.g < a.g ? b : a));

/** How far apart two rings stand, and where; two points are a segment. Without a crossing one end of the shortest
 *  line between them is a corner. */
const ringGap = (p: readonly Point[], q: readonly Point[]): Joint => {
  let best = joint(p[0]!, q[0]!);
  const inside = (a: readonly Point[], b: readonly Point[]): boolean =>
    b.length > 2 && pointInPolygon(a[0]!.x, a[0]!.y, b);
  if (inside(p, q) || inside(q, p)) return { ...best, g: 0, to: best.from };
  const near = (corner: Point, a: Point, b: Point, flip: boolean): void => {
    const on = onLine(corner, a, b);
    const g = Math.hypot(corner.x - on.x, corner.y - on.y);
    if (g < best.g) best = flip ? { g, from: on, to: corner } : { g, from: corner, to: on };
  };
  for (const [i, a] of p.entries()) {
    const a1 = p[(i + 1) % p.length]!;
    for (const [j, b] of q.entries()) {
      const b1 = q[(j + 1) % q.length]!;
      if (segmentsProperlyCross(a, a1, b, b1)) return { g: 0, from: a, to: a };
      near(a, b, b1, false);
      near(b, a, a1, true);
    }
  }
  return best;
};

/** How far apart two shapes stand, and where. */
const shapeGap = (a: StandsAt, b: StandsAt): Joint =>
  a.poly || b.poly ? ringGap(ringOf(a), ringOf(b)) : rectGap(a.rect, b.rect);

/** What a distance to or from a shape reads: one for a rectangle, each corner of an outline against four. */
const readsOf = (s: StandsAt): number => (s.poly ? 4 * s.poly.length : 1);

/** How far a shape stands from the segment `a`–`b`, and where. */
const lineGap = (a: Point, b: Point, { rect: r, poly }: StandsAt): Joint => {
  if (poly) return ringGap([a, b], poly);
  const js = [
    rectGap({ ...a, w: 0, h: 0 }, r),
    rectGap({ ...b, w: 0, h: 0 }, r),
    ...corners(r).map((p) => joint(onLine(p, a, b), p)),
  ];
  const j = nearest(js);
  return j.g > 0 && meets(a, b, r) ? { ...j, g: 0 } : j;
};

/** The `u` extent of a ring's part with `v` from `lo` to `hi`, a hollow in it counted; `null` where it has none. */
function extentIn(ring: readonly Point[], lo: number, hi: number): [number, number] | null {
  const us: number[] = [];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    if (p.y >= lo && p.y <= hi) us.push(p.x);
    for (const at of [lo, hi])
      if (p.y < at !== q.y < at && p.y !== q.y) us.push(p.x + ((q.x - p.x) * (at - p.y)) / (q.y - p.y));
  });
  return us.length > 0 ? [minOf(us), maxOf(us)] : null;
}

const EDGE_OUT: Readonly<Record<RectEdge, Point>> = {
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const jambsOf = (d: Doorway): Array<[Point, Point]> => [-d.w, d.w].map((u) => [place(d, u, -d.h), place(d, u, d.h)]);

/** Shapes this near meet. */
const TOUCH_MM = FLUSH_MM + VERTEX_EPS;

/** The shapes that stand in the doorway or within reach of it on the floor of the room `rb`, by index; `null`
 *  when `pay` refuses the work. */
function standNear(
  d: Doorway,
  shapes: readonly StandsAt[],
  rb: RoomBox,
  pay: (steps: number) => boolean,
): number[] | null {
  if (!pay(shapes.length)) return null;
  const reach = REACH_MM;
  const ends = jambsOf(d).flat();
  const x = minOf(ends.map((p) => p.x)) - reach;
  const y = minOf(ends.map((p) => p.y)) - reach;
  const x1 = maxOf(ends.map((p) => p.x)) + reach;
  const y1 = maxOf(ends.map((p) => p.y)) + reach;
  const near: number[] = [];
  for (const [i, s] of shapes.entries()) {
    const { rect: r, open } = s;
    if (r.x > x1 || r.y > y1 || r.x + r.w < x || r.y + r.h < y) continue;
    if (s.poly && !pay(s.poly.length)) return null;
    const vs = ringIn(d, s).map((p) => p.y);
    // Only what stands in the doorway or inside it: a pot beside the step outside is not read.
    const off = minOf(vs) - d.h;
    if (maxOf(vs) <= -d.h + TOUCH_MM || off > reach) continue;
    // A flight's foot, or a lift's door, that faces the doorway is stepped onto unless it stands against it.
    if (off > TOUCH_MM && open?.some((e) => EDGE_OUT[e].x * d.v.x + EDGE_OUT[e].y * d.v.y < -0.5)) continue;
    // A piece behind a wall beside the door stands in another room
    // (a polygon's overlap charges its own reads).
    if (rb.poly || s.poly ? polygonsOverlap(ringOf(s), rb.poly ?? corners(rb)) : rectsOverlap(r, rb)) near.push(i);
  }
  return near;
}

/** Two sides of the doorway: a joint is between two of its parts, -1 and -2 its sides and others the places in `near`. */
const [SIDE_A, SIDE_B] = [-1, -2];

/** The row among the shapes `near` that holds the doorway; `null` when `pay` refuses the work. The joints in `shut`
 *  are taken as closed. */
function rowAt(
  d: Doorway,
  shapes: readonly StandsAt[],
  near: number[],
  pay: (steps: number) => boolean,
  shut?: ReadonlySet<number>,
): EntranceLeft | null {
  const pairOf = (i: number, j: number): number => (Math.min(i, j) + 2) * (near.length + 2) + Math.max(i, j) + 2;
  // Each side: the jamb, then the wall's own face beside it, which somebody going round a piece walks along.
  const [a, b] = jambsOf(d).map((jamb, side) => {
    const run = side === 0 ? Math.max(d.ends[0], -d.w - REACH_MM) : Math.min(d.ends[1], d.w + REACH_MM);
    return [jamb, [jamb[1], place(d, run, d.h)]];
  }) as [Array<[Point, Point]>, Array<[Point, Point]>];
  const shape = (k: number): StandsAt => shapes[near[k]!]!;
  const sideOf = (side: number, k: number): Joint =>
    nearest((side === SIDE_A ? a : b).map(([p, q]) => lineGap(p, q, shape(k))));
  const gap = (i: number, j: number, g: number): number => (g <= TOUCH_MM || shut?.has(pairOf(i, j)) ? 0 : g);
  const all = near.reduce((n, _, k) => n + readsOf(shape(k)), 0);
  if (!pay(all)) return null;
  // The row from jamb to jamb whose widest joint is least: a bottleneck search over the shapes near the door.
  const key = near.map((_, k) => gap(SIDE_A, k, sideOf(SIDE_A, k).g));
  const from = near.map(() => SIDE_A);
  const open = near.map((_, k) => k);
  let left = shut?.has(pairOf(SIDE_A, SIDE_B)) ? 0 : 2 * d.w;
  let last = SIDE_A;
  while (open.length > 0) {
    if (!pay(open.length)) return null;
    let at = 0;
    for (let i = 1; i < open.length; i++) if (key[open[i]!]! < key[open[at]!]!) at = i;
    const [k] = open.splice(at, 1) as [number];
    if (key[k]! >= left) break;
    const end = Math.max(key[k]!, gap(SIDE_B, k, sideOf(SIDE_B, k).g));
    if (end < left) {
      left = end;
      last = k;
    }
    const mine = shape(k);
    for (const j of open) {
      const other = shape(j);
      let g = shut?.has(pairOf(k, j)) ? 0 : boxesApart(mine.rect, other.rect);
      if (g >= key[j]!) continue;
      if ((mine.poly || other.poly) && !shut?.has(pairOf(k, j))) {
        if (!pay(readsOf(mine) * readsOf(other))) return null;
        g = shapeGap(mine, other).g;
      }
      g = Math.max(key[k]!, g <= TOUCH_MM ? 0 : g);
      if (g >= key[j]!) continue;
      key[j] = g;
      from[j] = k;
    }
  }
  const by: number[] = [];
  let widest: Gap = { width: left, from: place(d, -d.w, d.h), to: place(d, d.w, d.h), by: [] };
  let at = pairOf(SIDE_A, SIDE_B);
  let most = -1;
  for (let [k, next] = [last, SIDE_B]; last >= 0; ) {
    const j = next === SIDE_B ? sideOf(SIDE_B, k) : k < 0 ? sideOf(SIDE_A, next) : shapeGap(shape(k), shape(next));
    const g = gap(k, next, j.g);
    if (g > most) {
      most = g;
      at = pairOf(k, next);
      widest = { width: left, from: j.from, to: j.to, by: [k, next].flatMap((i) => (i >= 0 ? [near[i]!] : [])) };
    }
    if (k < 0) break;
    by.push(near[k]!);
    [k, next] = [from[k]!, k];
  }
  return { left, by: by.sort((p, q) => p - q), gap: widest, doorway: d, near, shapes, at };
}

/** The most gaps one doorway is measured in. */
const MAX_GAPS = 8;

/**
 * The gaps of a doorway, the widest first: each is the way in that is left with the
 * wider ones shut. The first is always given. Past {@link MAX_GAPS} the rest are left out. `null` when `pay`
 * refuses the work: a gap not measured is not one that is not there.
 */
export function gapsOf(held: EntranceLeft, pay: (steps: number) => boolean): Gap[] | null {
  const out = [held.gap];
  const shut = new Set<number>();
  let row = held;
  while (out.length < MAX_GAPS && row.by.length > 0) {
    shut.add(row.at);
    const next = rowAt(held.doorway, held.shapes, held.near, pay, shut);
    if (!next) return null;
    row = next;
    if (row.left <= TOUCH_MM) break;
    out.push(row.gap);
  }
  return out;
}

/** The side of the gap `x` that is away from the doorway, as a direction. */
export function outOf({ doorway: d }: EntranceLeft, x: Gap): Point {
  const face = place(d, 0, -d.h);
  const n = { x: x.to.y - x.from.y, y: x.from.x - x.to.x };
  const side = n.x * ((x.from.x + x.to.x) / 2 - face.x) + n.y * ((x.from.y + x.to.y) / 2 - face.y);
  return (side || n.x * d.v.x + n.y * d.v.y) < 0 ? { x: -n.x, y: -n.y } : n;
}

/** Is `p` in the thickness of the wall, between the jambs? */
export const betweenJambs = ({ doorway: d }: EntranceLeft, p: Point): boolean => {
  const [x, y] = [p.x - d.at.x, p.y - d.at.y];
  return Math.abs(x * d.u.x + y * d.u.y) <= d.w && Math.abs(x * d.v.x + y * d.v.y) <= d.h;
};

/** Does the segment `a`–`b` meet a shape near the doorway? */
export const behindShape = ({ near, shapes }: EntranceLeft, a: Point, b: Point): boolean =>
  near.some((i) => meets(a, b, shapes[i]!.rect) && lineGap(a, b, shapes[i]!).g === 0);

/** What one {@link DoorwayWork} may read, in shapes, of the doorways the plan is entered by, to measure the walks.
 *  A count, never a time. */
export const MAX_DOORWAY_READS = 1_000_000;

/** And for the hints, apart: those of one storey take nothing from the walks of the next. */
export const MAX_HINT_READS = 500_000;

/** The counts of them. */
export interface DoorwayWork {
  doorwayReads?: number;
  doorwayHintReads?: number;
}

/** What is left of an entrance, and its gaps. */
export interface DoorwayRead {
  held?: EntranceLeft;
  gaps: Gap[];
}

const READ = new WeakMap<DoorwayWork, WeakMap<readonly RFurniture[], Map<string, DoorwayRead>>>();

/** What the run `work` has found of its entrances over the furniture `solids`, by entrance: one list for all the
 *  grids over it. Without `solids`, a list for one grid. */
export function doorwaysOver(work: DoorwayWork, solids?: readonly RFurniture[]): Map<string, DoorwayRead> {
  if (!solids) return new Map();
  const run = READ.get(work) ?? new WeakMap();
  READ.set(work, run);
  const found = run.get(solids) ?? new Map();
  run.set(solids, found);
  return found;
}

/** Pays for shape reads out of the walks' count or the hints', and as steps. Once it refuses, it refuses for good. */
export const doorwayPay =
  (work: DoorwayWork, count: keyof DoorwayWork = "doorwayReads"): ((n: number) => boolean) =>
  (n) => {
    const most = count === "doorwayReads" ? MAX_DOORWAY_READS : MAX_HINT_READS;
    const before = work[count] ?? 0;
    if (before + n > most) {
      work[count] = most;
      return false;
    }
    work[count] = before + n;
    chargeSteps(Math.floor((before + n) / RING_READS_PER_STEP) - Math.floor(before / RING_READS_PER_STEP));
    return true;
  };

/** The gap a point is behind: the nearest. */
export const gapAt = (gaps: readonly Gap[], p: Point): Gap =>
  gaps.reduce((a, b) => (distPointToSegment(p, b.from, b.to) < distPointToSegment(p, a.from, a.to) ? b : a));

/**
 * Where a walk starts past the pieces when the grid starts none beside them, though a body `body` wide fits: the
 * first floor straight in through the widest gap. From the wall's face inward in steps of `step`, `stand` gives the
 * start at a point, or whether it is at least open floor.
 */
export function laneIn<T>(
  { doorway: d, near, shapes }: EntranceLeft,
  body: number,
  step: number,
  stand: (p: Point) => T | boolean,
  pay: (steps: number) => boolean,
): T | null {
  const rings = near.map((i) => ringIn(d, shapes[i]!));
  for (let depth = d.h; ; depth += step) {
    if (!pay(1 + rings.length)) return null;
    const covers = rings.flatMap((ring) => {
      const e = extentIn(ring, -d.h, depth + FLUSH_MM);
      return e ? [e] : [];
    });
    covers.sort((p, q) => p[0] - q[0]);
    let [end, lo, width] = [-d.w, 0, 0];
    for (const [s, t] of [...covers, [d.w, d.w] as const]) {
      if (Math.min(s, d.w) - end > width) [lo, width] = [end, Math.min(s, d.w) - end];
      end = Math.max(end, t);
    }
    if (width < body - TOUCH_MM) return null;
    const at = stand(place(d, lo + width / 2, depth));
    if (typeof at !== "boolean") return at;
    // Past the wall's own cells the way must stay on the room's floor.
    if (!at && depth > d.h + step * 2) return null;
  }
}

/** Is a point on the floor round the doorway and the shapes near it, as far as a shape may stand from the door? */
export function roundDoorway({ doorway: d, near, shapes }: EntranceLeft): (p: Point) => boolean {
  const ps = near.flatMap((i) => ringIn(d, shapes[i]!));
  const reach = REACH_MM;
  const wide = maxOf([d.w, ...ps.map((p) => Math.abs(p.x))]) + reach;
  const deep = maxOf([d.h, ...ps.map((p) => p.y)]) + reach;
  return (p) => {
    const u = (p.x - d.at.x) * d.u.x + (p.y - d.at.y) * d.u.y;
    const v = (p.x - d.at.x) * d.v.x + (p.y - d.at.y) * d.v.y;
    return v >= d.h && v <= deep && Math.abs(u) <= wide;
  };
}

/** What a doorway is left once the shapes `gone` are out of it. */
export const leftWithout = (
  { doorway, shapes, near }: EntranceLeft,
  gone: ReadonlySet<number>,
  pay: (steps: number) => boolean,
): EntranceLeft | null =>
  rowAt(
    doorway,
    shapes,
    near.filter((i) => !gone.has(i)),
    pay,
  );

/** What stands on a storey's floor, for {@link leftAt}: its furniture less what is walked on, and the
 *  pieces of its flights and lifts. A floor void is `W_DOOR_ONTO_VOID`'s. */
export function whatStands(
  furniture: RFurniture[],
  verticals: readonly RVertical[],
  lifts?: ReadonlyMap<string, RectEdge[]>,
): readonly StandsAt[] {
  const solid = new Set(solidFurniture(furniture));
  return [
    ...furniture.flatMap((f, piece) => {
      if (!solid.has(f)) return [];
      const poly = footprintOutline(f);
      return [
        {
          rect: rectOf(f),
          piece,
          ...(poly ? { poly } : {}),
          ...(WALK_COLUMN in f ? { column: true } : {}),
        },
      ];
    }),
    // Who climbs a flight meets its low end; the rest of it, and a landing past that height, is passed under.
    ...verticals.flatMap((v) => {
      const pieces = verticalObstacles([v], lifts);
      if (v.kind !== "stair" || v.dir !== "up") return pieces;
      // The risers of the climb that stay under a person's headroom.
      const low = (STAIR_HEADROOM_MM * drawnRisers(v)) / (v._rise ?? STOREY_HEIGHT);
      return lowByRisers(v, low).flatMap((rect, i) => (rect ? [{ ...pieces[i]!, rect }] : []));
    }),
  ];
}

/**
 * What is left of the entrance `c` into the room `rb`, `plan` the same connector before the walk moved
 * it to its own frame: the wall is known in the plan's. `undefined` also for a garage's vehicle door, where the
 * car stands, and on a curved wall.
 */
export function leftAt(
  c: RDoor | ROpening,
  plan: RDoor | ROpening,
  rb: RoomBox,
  shapes: readonly StandsAt[],
  pay: (steps: number) => boolean,
): EntranceLeft | undefined | null {
  if (shapes.length === 0 || !c.host || (c.kind === "door" && c.doorKind === "garage")) return undefined;
  const moved = (p: Point): Point => ({ x: p.x + c.at.x - plan.at.x, y: p.y + c.at.y - plan.at.y });
  const host = { ...c.host, a: moved(c.host.a), b: moved(c.host.b) };
  const d = doorwayOf(c, host, (p) => pointInRoomBox(p, rb));
  if (!d) return undefined;
  const near = standNear(d, shapes, rb, pay);
  if (near?.every((i) => shapes[i]!.column)) return undefined;
  return near && rowAt(d, shapes, near, pay);
}
