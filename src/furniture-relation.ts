/**
 * Furniture relations (ADR 0029): the closed-form geometry behind `facing <id>`,
 * `against <room>.<edge>` and `clear front|sides <mm>`.
 *
 * Everything here is pure arithmetic on resolved rectangles and wall segments. Nothing
 * searches and nothing chooses: `facing` evaluates its four quarter-turns and refuses a miss or
 * a tie, `against <room>.<edge>` refuses every backing it cannot state exactly, and the `clear`
 * measure is a distance, never a verdict (lint judges it).
 *
 * **The front.** A symbol is drawn with its back on the TOP edge of its footprint at `rotate 0`
 * (`src/fixture-orientation.ts`), so at turn `r` the back is `top`/`right`/`bottom`/`left` for
 * `r` = 0/90/180/270 and the front is the opposite edge. The footprint is the plan `w x h` at
 * every turn. The front ray starts at the front edge's midpoint and runs along its outward
 * normal.
 */

import type { Point } from "./ast.js";
import { backEdgeOfDeg } from "./algebra/d4.js";
import { doorLeaves, segmentsOfWall, type DoorSwing, type WallSegment } from "./geometry.js";
import type { RColumn, RDoor, RFurniture, RWall } from "./ir.js";
import { solidFurniture } from "./fixtures-catalog.js";
import type { BBox } from "./geometry/rect.js";
import { polygonSignedArea2, rectRing, RING_READS_PER_STEP } from "./geometry/polygon.js";
import type { StepStop, StoreyAllowance } from "./lint/plan-steps.js";
import type { RectEdge } from "./fixture-orientation.js";
import { hasColumnBox } from "./plugin-shape.js";

/** The four quarter-turns, the only output `facing` has (D4's rotations). */
export const TURNS = [0, 90, 180, 270] as const;
export type Turn = (typeof TURNS)[number];

/** A unit axis direction. */
export interface Axis {
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
}

/** The front edge of `rect` at turn `turn`: its midpoint, its outward normal, and the
 *  coordinate of its line on the normal's axis. */
export function frontOf(rect: BBox, turn: number): { o: Point; u: Axis; edge: RectEdge } {
  const back = backEdgeOfDeg(turn);
  switch (back) {
    case "right":
      return { o: { x: rect.x, y: rect.y + rect.h / 2 }, u: { x: -1, y: 0 }, edge: "left" };
    case "bottom":
      return { o: { x: rect.x + rect.w / 2, y: rect.y }, u: { x: 0, y: -1 }, edge: "top" };
    case "left":
      return { o: { x: rect.x + rect.w, y: rect.y + rect.h / 2 }, u: { x: 1, y: 0 }, edge: "right" };
    default:
      return { o: { x: rect.x + rect.w / 2, y: rect.y + rect.h }, u: { x: 0, y: 1 }, edge: "bottom" };
  }
}

/**
 * How far the front ray of `rect` at `turn` runs before it enters `target`, or `null` when it
 * never does. The ray's line must pass through the target's OPEN interior (a ray along a side
 * does not enter it) and the target must not lie wholly behind the ray's origin; the distance
 * is then the entry parameter, `0` when the origin is already in the target's closure.
 * Exact on resolved coordinates (integers or half-integers).
 */
export function frontRayHit(rect: BBox, turn: number, target: BBox): number | null {
  const { o, u } = frontOf(rect, turn);
  const x0 = target.x;
  const x1 = target.x + target.w;
  const y0 = target.y;
  const y1 = target.y + target.h;
  if (u.x === 0) {
    if (!(x0 < o.x && o.x < x1)) return null;
    if (u.y > 0) return y1 > o.y ? Math.max(0, y0 - o.y) : null;
    return y0 < o.y ? Math.max(0, o.y - y1) : null;
  }
  if (!(y0 < o.y && o.y < y1)) return null;
  if (u.x > 0) return x1 > o.x ? Math.max(0, x0 - o.x) : null;
  return x0 < o.x ? Math.max(0, o.x - x1) : null;
}

/** What `facing` derives: one turn, or the reason there is none. */
export type FacingResult =
  | { kind: "turn"; turn: Turn; distance: number }
  | { kind: "miss" }
  | { kind: "tie"; turns: Turn[] };

/** The quarter-turn whose front ray enters `target` nearest; a miss or a tie is refused. */
export function facingTurn(rect: BBox, target: BBox): FacingResult {
  let best: number | null = null;
  let at: Turn[] = [];
  for (const t of TURNS) {
    const d = frontRayHit(rect, t, target);
    if (d === null) continue;
    if (best === null || d < best) {
      best = d;
      at = [t];
    } else if (d === best) at.push(t);
  }
  if (best === null) return { kind: "miss" };
  if (at.length > 1) return { kind: "tie", turns: at };
  return { kind: "turn", turn: at[0]!, distance: best };
}

/** The body of an opening on its host (width along the host, host thickness across it), or
 *  `null` when the host is missing, curved or not axis-aligned. */
export function openingBody(o: { at: Point; width: number; host: WallSegment | null }): BBox | null {
  const s = o.host;
  if (!s || s.arc) return null;
  const t = s.thickness;
  if (s.a.y === s.b.y) return { x: o.at.x - o.width / 2, y: o.at.y - t / 2, w: o.width, h: t };
  if (s.a.x === s.b.x) return { x: o.at.x - t / 2, y: o.at.y - o.width / 2, w: t, h: o.width };
  return null;
}

// ---- clear zones (ADR 0029 §4) ----------------------------------------------------------

/** One clear strip: the region `face … face + depth` along `u`, laterally `lo … hi`. */
export interface Strip {
  /** Coordinate of the piece's face on `u`'s axis. */
  face: number;
  u: Axis;
  lo: number;
  hi: number;
  depth: number;
}

/** The strip in front of a piece's face `edge`. */
function stripOn(rect: BBox, edge: RectEdge, depth: number): Strip {
  switch (edge) {
    case "top":
      return { face: rect.y, u: { x: 0, y: -1 }, lo: rect.x, hi: rect.x + rect.w, depth };
    case "bottom":
      return { face: rect.y + rect.h, u: { x: 0, y: 1 }, lo: rect.x, hi: rect.x + rect.w, depth };
    case "left":
      return { face: rect.x, u: { x: -1, y: 0 }, lo: rect.y, hi: rect.y + rect.h, depth };
    case "right":
      return { face: rect.x + rect.w, u: { x: 1, y: 0 }, lo: rect.y, hi: rect.y + rect.h, depth };
  }
}

const OPPOSITE: Readonly<Record<RectEdge, RectEdge>> = { top: "bottom", bottom: "top", left: "right", right: "left" };

/** The strips a `clear front` (one) or `clear sides` (two: the edges beside the back) names. */
export function clearStrips(rect: BBox, turn: number | undefined, zone: "front" | "sides", depth: number): Strip[] {
  const back = backEdgeOfDeg(turn);
  if (zone === "front") return [stripOn(rect, OPPOSITE[back], depth)];
  return back === "top" || back === "bottom"
    ? [stripOn(rect, "left", depth), stripOn(rect, "right", depth)]
    : [stripOn(rect, "top", depth), stripOn(rect, "bottom", depth)];
}

/** Standoff of `p` from the strip's face along its normal. */
const standoff = (s: Strip, p: Point): number => (s.u.x !== 0 ? (p.x - s.face) * s.u.x : (p.y - s.face) * s.u.y);
/** The strip as a plan rectangle. */
function stripRect(s: Strip): BBox {
  const a = s.face;
  const b = s.face + s.depth * (s.u.x !== 0 ? s.u.x : s.u.y);
  const n0 = Math.min(a, b);
  const n1 = Math.max(a, b);
  return s.u.x !== 0 ? { x: n0, y: s.lo, w: n1 - n0, h: s.hi - s.lo } : { x: s.lo, y: n0, w: s.hi - s.lo, h: n1 - n0 };
}

/** Clip a convex polygon to an axis-aligned rectangle (Sutherland–Hodgman). */
export function clipToRect(poly: Point[], r: BBox): Point[] {
  const edges: Array<[(p: Point) => number, number]> = [
    [(p) => p.x - r.x, 0],
    [(p) => r.x + r.w - p.x, 0],
    [(p) => p.y - r.y, 0],
    [(p) => r.y + r.h - p.y, 0],
  ];
  let out = poly;
  for (const [f] of edges) {
    if (out.length === 0) break;
    const inp = out;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const p = inp[i]!;
      const q = inp[(i + 1) % inp.length]!;
      const fp = f(p);
      const fq = f(q);
      if (fp >= 0) out.push(p);
      if (fp >= 0 !== fq >= 0) {
        const t = fp / (fp - fq);
        out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
    }
  }
  return out;
}

/** Twice the signed area of a polygon: {@link polygonSignedArea2}, the one shoelace sum. */
export const area2 = polygonSignedArea2;

/** The nearest standoff of a convex polygon inside the strip, or `null` when it does not
 *  overlap the strip with positive area. */
export function polygonStandoff(s: Strip, poly: Point[]): number | null {
  const clipped = clipToRect(poly, stripRect(s));
  if (clipped.length < 3 || Math.abs(area2(clipped)) <= 1e-9) return null;
  let m = Infinity;
  for (const p of clipped) m = Math.min(m, standoff(s, p));
  return Math.max(0, m);
}

/** @deprecated The same ring as `rectRing` (`src/geometry/polygon.ts`). */
export const rectPoly: (r: BBox) => Point[] = rectRing;

/** A straight wall segment's body (centreline +/- half thickness), or `null` for an arc. */
export function wallBody(seg: WallSegment): Point[] | null {
  if (seg.arc) return null;
  const dx = seg.b.x - seg.a.x;
  const dy = seg.b.y - seg.a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  const nx = (-dy / len) * (seg.thickness / 2);
  const ny = (dx / len) * (seg.thickness / 2);
  return [
    { x: seg.a.x + nx, y: seg.a.y + ny },
    { x: seg.b.x + nx, y: seg.b.y + ny },
    { x: seg.b.x - nx, y: seg.b.y - ny },
    { x: seg.a.x - nx, y: seg.a.y - ny },
  ];
}

/**
 * The nearest standoff of a hinged door's swept quarter-disc inside the strip, in closed form,
 * or `null` when the two do not meet. The intersection is convex, so the minimum of the
 * standoff (a linear function) lies on one of: the disc's three vertices, the strip's corners,
 * the strip edges' crossings with the disc's two radii and its arc, and the arc's extreme point
 * toward the face.
 */
export function swingStandoff(s: Strip, sw: DoorSwing): number | null {
  const r = stripRect(s);
  const R = sw.radius;
  const h = sw.hinge;
  const a = { x: sw.leafEnd.x - h.x, y: sw.leafEnd.y - h.y };
  const b = { x: sw.farJamb.x - h.x, y: sw.farJamb.y - h.y };
  const cross = (p: Point, q: Point): number => p.x * q.y - p.y * q.x;
  const ab = cross(a, b);
  // Inside the (at most 90 degree) wedge between the two radii, on the hinge's side.
  const inWedge = (v: Point): boolean =>
    ab >= 0 ? cross(a, v) >= -1e-9 && cross(v, b) >= -1e-9 : cross(a, v) <= 1e-9 && cross(v, b) <= 1e-9;
  const inDisc = (p: Point): boolean => {
    const v = { x: p.x - h.x, y: p.y - h.y };
    return v.x * v.x + v.y * v.y <= R * R * (1 + 1e-12) + 1e-9 && inWedge(v);
  };
  const inRect = (p: Point): boolean =>
    p.x >= r.x - 1e-9 && p.x <= r.x + r.w + 1e-9 && p.y >= r.y - 1e-9 && p.y <= r.y + r.h + 1e-9;
  const cands: Point[] = [h, sw.leafEnd, sw.farJamb, ...rectPoly(r)];
  // The arc's extreme points along both axes: the one toward the face (−u) is where the
  // standoff can be least, and the others are where an arc bulging through a strip edge has the
  // third vertex the area test below needs.
  cands.push({ x: h.x + R, y: h.y }, { x: h.x - R, y: h.y }, { x: h.x, y: h.y + R }, { x: h.x, y: h.y - R });
  // Crossings of the strip's four edge lines with the radii and the circle.
  const lines: Array<{ vertical: boolean; c: number }> = [
    { vertical: true, c: r.x },
    { vertical: true, c: r.x + r.w },
    { vertical: false, c: r.y },
    { vertical: false, c: r.y + r.h },
  ];
  for (const L of lines) {
    for (const end of [sw.leafEnd, sw.farJamb]) {
      const p0 = L.vertical ? h.x : h.y;
      const p1 = L.vertical ? end.x : end.y;
      if (p0 === p1) continue;
      const t = (L.c - p0) / (p1 - p0);
      if (t < 0 || t > 1) continue;
      cands.push({ x: h.x + (end.x - h.x) * t, y: h.y + (end.y - h.y) * t });
    }
    const off = L.c - (L.vertical ? h.x : h.y);
    const disc = R * R - off * off;
    if (disc < 0) continue;
    const k = Math.sqrt(disc);
    for (const sgn of [-1, 1]) {
      cands.push(L.vertical ? { x: L.c, y: h.y + sgn * k } : { x: h.x + sgn * k, y: L.c });
    }
  }
  const inside = cands.filter((p) => inRect(p) && inDisc(p));
  // The disc and the strip must overlap with positive AREA: a contact at a point or along a
  // line (a leaf end on the strip's edge, a vertex on the face, a radius lying along a side)
  // leaves the strip usable. The intersection is convex and every vertex of it is a candidate,
  // so it has area exactly when three of the candidates found are not collinear.
  if (!spansArea(inside)) return null;
  let m = Infinity;
  for (const p of inside) m = Math.min(m, standoff(s, p));
  return Math.max(0, m);
}

/** Do three of `pts` span a triangle of positive area? (Duplicates are harmless.) */
function spansArea(pts: readonly Point[]): boolean {
  const n = pts.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++) {
        const a = pts[i]!;
        const b = pts[j]!;
        const c = pts[k]!;
        if (Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) > 1e-6) return true;
      }
  return false;
}

/** A thing that can stand in a clear zone. */
export type Obstacle =
  | { kind: "furniture"; piece: RFurniture }
  | { kind: "wall"; seg: WallSegment }
  | { kind: "swing"; door: RDoor };

/** The measured clear depth of one zone and what set it (`null`: nothing inside it). */
export interface ClearMeasure {
  measured: number;
  by: Obstacle | null;
}

/** The obstacles a `clear` zone is measured against: the solid pieces (`solidFurniture()`,
 *  ADR 0017 decision 3), every straight wall segment, every hinged door's swing. */
export interface ClearWorld {
  furniture: readonly RFurniture[];
  segments: readonly WallSegment[];
  swings: readonly { door: RDoor; swing: DoorSwing }[];
  /** Adds up the steps of the shapes measured in full ({@link POLYGON_STEPS}, {@link SWING_STEPS}), past the
   *  comparisons that pass over the rest. */
  tally?: { steps: number };
}

/** What a DECLARED zone or a WC's sides are measured against: a {@link ClearWorld} and the storey's
 *  columns. A rule that measures with {@link measureStrip} (a hob's landing) reads no column. */
export interface DeclaredWorld extends ClearWorld {
  columns: readonly RColumn[];
}

/** A thing that can stand in a declared zone. */
export type DeclaredObstacle = Obstacle | { kind: "column"; column: RColumn };

/** The obstacle world of one storey's IR. A column a plugin draws with no `size` is left out: there
 *  is no rectangle to measure, and lint files `unsized-column`. */
export function clearWorldOf(
  furniture: readonly RFurniture[],
  walls: readonly RWall[],
  doors: readonly RDoor[],
  columns: readonly RColumn[],
): DeclaredWorld {
  const swings: { door: RDoor; swing: DoorSwing }[] = [];
  // A door on a stair landing swings above what stands on the floor.
  for (const d of doors) if (!d.on) for (const s of doorLeaves(d)) swings.push({ door: d, swing: s });
  return {
    furniture: solidFurniture(furniture),
    segments: walls.flatMap((w) => segmentsOfWall(w)),
    swings,
    columns: columns.filter(hasColumnBox),
  };
}

/** The clear depth of one strip, capped at its declared depth and floored at 0. */
export function measureStrip(s: Strip, world: ClearWorld, self: RFurniture): ClearMeasure {
  const { measured, by } = measureStripWithNext(s, world, self);
  return { measured, by };
}

/** A straight wall's body, its bounding box, and whether the two are the same shape. */
interface WallBox {
  seg: WallSegment;
  body: Point[];
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  square: boolean;
}

/** The wall bodies of a list of segments, worked out once: every zone is measured against them all. */
const WALL_BOXES = new WeakMap<readonly WallSegment[], WallBox[]>();
function wallBoxes(segments: readonly WallSegment[]): WallBox[] {
  let boxes = WALL_BOXES.get(segments);
  if (boxes === undefined) {
    boxes = [];
    for (const seg of segments) {
      const body = wallBody(seg);
      if (body === null) continue;
      const xs = body.map((p) => p.x);
      const ys = body.map((p) => p.y);
      const square = seg.a.x === seg.b.x || seg.a.y === seg.b.y;
      const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      boxes.push({ seg, body, x0, y0, x1, y1, square });
    }
    WALL_BOXES.set(segments, boxes);
  }
  return boxes;
}

/** What measuring one shape in full costs, in steps: a polygon clipped to the strip, a door's swing. */
const POLYGON_STEPS = 4;
const SWING_STEPS = 16;

/** Slack, in mm, for a shape whose nearest point is not a corner of its box (an oblique wall, a door's swing):
 *  more than the tolerances and the rounding of {@link polygonStandoff} and {@link swingStandoff}. */
const BOX_SLACK_MM = 1e-3;

/** Keep the next depth too. If the nearest piece moves away, this is the remaining clearance.
 * A tie counts twice, and an empty strip has its full depth. */
export function measureStripWithNext(s: Strip, world: ClearWorld, self: RFurniture): ClearMeasure & { next: number } {
  let best = s.depth;
  let next = s.depth;
  let by: Obstacle | null = null;
  const take = (v: number | null, o: Obstacle): void => {
    if (v === null) return;
    const c = Math.min(v, s.depth);
    if (c < best) {
      next = best;
      best = c;
      by = o;
    } else if (c < next) next = c;
  };
  const r = stripRect(s);
  const rx1 = r.x + r.w;
  const ry1 = r.y + r.h;
  // The least standoff a box can have. One that is no nearer than `next` changes nothing, so it is
  // passed over unmeasured. For a box square to the page the standoff is this number exactly, or 0.
  const { face, u } = s;
  const least = (x0: number, y0: number, x1: number, y1: number): number =>
    Math.max(0, u.x !== 0 ? (u.x > 0 ? x0 - face : face - x1) : u.y > 0 ? y0 - face : face - y1);
  // A box square to the page that only touches the strip shares no area with it. In whole millimetres the
  // clip below finds none either, so it is not asked: whatever a crossing rounds to along an edge, the
  // coordinate across it is the same whole number at both ends. In fractions the clip decides.
  const whole = [r.x, r.y, rx1, ry1].every(Number.isInteger);
  const touches = (x0: number, y0: number, x1: number, y1: number): boolean =>
    whole &&
    (x0 === rx1 || y0 === ry1 || x1 === r.x || y1 === r.y) &&
    Number.isInteger(x0) &&
    Number.isInteger(y0) &&
    Number.isInteger(x1) &&
    Number.isInteger(y1);
  let steps = 0;
  for (const f of world.furniture) {
    if (f === self) continue;
    // Reject only disjoint rectangles before allocating and clipping four points. Leave
    // contact, tiny overlaps and the area tolerance to the same clip as every other polygon.
    const { x, y } = f.at;
    const x1 = x + f.size.w;
    const y1 = y + f.size.h;
    if (x > rx1 || y > ry1 || x1 < r.x || y1 < r.y || least(x, y, x1, y1) >= next) continue;
    if (touches(x, y, x1, y1)) continue;
    steps += POLYGON_STEPS;
    take(polygonStandoff(s, rectPoly({ x, y, w: f.size.w, h: f.size.h })), { kind: "furniture", piece: f });
  }
  for (const { seg, body, x0, y0, x1, y1, square } of wallBoxes(world.segments)) {
    if (x0 > rx1 || y0 > ry1 || x1 < r.x || y1 < r.y) continue;
    if (least(x0, y0, x1, y1) >= (square ? next : next + BOX_SLACK_MM)) continue;
    if (square && touches(x0, y0, x1, y1)) continue;
    steps += POLYGON_STEPS;
    take(polygonStandoff(s, body), { kind: "wall", seg });
  }
  for (const { door, swing } of world.swings) {
    const { x, y } = swing.hinge;
    const reach = swing.radius + BOX_SLACK_MM;
    if (x - reach > rx1 || y - reach > ry1 || x + reach < r.x || y + reach < r.y) continue;
    if (least(x - reach, y - reach, x + reach, y + reach) >= next) continue;
    steps += SWING_STEPS;
    take(swingStandoff(s, swing), { kind: "swing", door });
  }
  if (world.tally) world.tally.steps += steps;
  return { measured: best, by, next };
}

/** The nearest column inside the strip and nearer than `than`, with how far it stands from the strip's
 *  face: what {@link polygonStandoff} gives for its rectangle, by plain comparisons and no polygon. */
function nearestColumn(
  s: Strip,
  columns: readonly RColumn[],
  than: number,
): { measured: number; column: RColumn } | null {
  const { face, lo, hi, depth, u } = s;
  const x = u.x !== 0;
  const sign = x ? u.x : u.y;
  let measured = than;
  let found: RColumn | null = null;
  for (const column of columns) {
    const { at, size } = column;
    const from = x ? at.x : at.y;
    const to = from + (x ? size.w : size.h);
    const near = Math.max(0, sign > 0 ? from - face : face - to);
    if (near >= measured) continue;
    const across = x ? at.y : at.x;
    const w = Math.min(across + (x ? size.h : size.w), hi) - Math.max(across, lo);
    const d = Math.min(sign > 0 ? to - face : face - from, depth) - near;
    if (w <= 0 || d <= 0 || 2 * w * d <= 1e-9) continue;
    measured = near;
    found = column;
  }
  return found && { measured, column: found };
}

/** {@link measureStripWithNext} with the columns read too, for a WC's sides. A piece or a wall is named
 *  before a column that stands no nearer. */
export function measureStripToColumns(
  s: Strip,
  world: DeclaredWorld,
  self: RFurniture,
): { measured: number; by: DeclaredObstacle | null; next: number } {
  const m = measureStripWithNext(s, world, self);
  const near = nearestColumn(s, world.columns, m.next);
  if (near === null) return m;
  return near.measured < m.measured
    ? { measured: near.measured, by: { kind: "column", column: near.column }, next: m.measured }
    : { ...m, next: near.measured };
}

/** The measured clear depth of a declared zone of `f`: the smallest of its strips (both
 *  sides for `sides`), and what set it. The columns are read only when `allowance` has the steps for
 *  them; when it is short `columnsOmitted` says which count was, and the depth is the one to everything else. */
export function measureClear(
  f: RFurniture,
  zone: "front" | "sides",
  depth: number,
  world: DeclaredWorld,
  allowance: Pick<StoreyAllowance, "take" | "stop">,
): { measured: number; by: DeclaredObstacle | null; columnsOmitted?: StepStop } {
  const rect = { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h };
  let out: { measured: number; by: DeclaredObstacle | null } | undefined;
  const strips = clearStrips(rect, f.rotate, zone, depth);
  const reads = strips.length * world.columns.length;
  const readable = reads === 0 || allowance.take(Math.ceil(reads / RING_READS_PER_STEP));
  for (const s of strips) {
    let m: { measured: number; by: DeclaredObstacle | null } = measureStrip(s, world, f);
    const nearer = readable ? nearestColumn(s, world.columns, m.measured) : null;
    if (nearer) m = { measured: nearer.measured, by: { kind: "column", column: nearer.column } };
    // A column is named only when it stands nearer than everything else, on this side and the other.
    const tie = m.measured === out?.measured && out.by?.kind === "column" && m.by !== null && m.by.kind !== "column";
    if (out === undefined || m.measured < out.measured || tie) out = m;
  }
  return readable ? out! : { ...out!, columnsOmitted: allowance.stop! };
}
