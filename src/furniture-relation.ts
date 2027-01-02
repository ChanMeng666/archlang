/**
 * Furniture clear zones (ADR 0029 §4): the closed-form geometry behind `clear front|sides|left|right <mm>`.
 *
 * Everything here is pure arithmetic on resolved rectangles and wall segments. The measure is a
 * distance, never a verdict (lint judges it). The geometry of `facing <id>`, and which edge is a
 * piece's front, are in `src/furniture-facing.ts`, re-exported from here.
 */

import { footprintOutline } from "./drawn-runs.js";
import type { ClearZone, Point } from "./ast.js";
import { backEdgeOfDeg } from "./algebra/d4.js";
import { doorLeaves, segmentsOfWall, type DoorSwing, type WallSegment } from "./geometry.js";
import type { RClearAllow, RColumn, RDoor, RFurniture, RWall } from "./ir.js";
import { type ClearEntry, clearByFamily } from "./ir/side-tables.js";
import { standingArms, standingFronts } from "./elements/back-line.js";
import { FAMILY_OF } from "./elements/fixtures-glyphs.js";
import { solidFurniture } from "./fixture-layers.js";
import type { BBox } from "./geometry/rect.js";
import { polygonSignedArea2, rectRing, RING_READS_PER_STEP, VERTEX_EPS } from "./geometry/polygon.js";
import type { StepStop } from "./lint/plan-steps.js";
import type { StoreyAllowance } from "./lint/storey-allowance.js";
import type { RectEdge } from "./fixture-orientation.js";
import { setIn, worktopsOf } from "./piece-faces.js";
import { hasColumnBox } from "./plugin-shape.js";
import type { Axis } from "./furniture-facing.js";
import { maxOf, minOf } from "./many.js";
export {
  TURNS,
  type Turn,
  type Axis,
  frontOf,
  frontRayHit,
  outlineRaySteps,
  type FacingResult,
  facingTurn,
  openingBody,
} from "./furniture-facing.js";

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
export function stripOn(rect: BBox, edge: RectEdge, depth: number): Strip {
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

/** The page edge a strip runs out from. */
const edgeOf = (u: Axis): RectEdge => (u.y === 0 ? (u.x < 0 ? "left" : "right") : u.y < 0 ? "top" : "bottom");

const OPPOSITE: Readonly<Record<RectEdge, RectEdge>> = { top: "bottom", bottom: "top", left: "right", right: "left" };

/** The page edge that is a piece's own left at each back edge: its symbol's left, carried by the turn. */
const LEFT_OF_BACK: Readonly<Record<RectEdge, RectEdge>> = {
  top: "left",
  right: "top",
  bottom: "right",
  left: "bottom",
};

/** The page edge on a piece's own `side`. `mirror` swaps the two, and its back stays. */
export function ownSideEdge(f: Pick<RFurniture, "rotate" | "_mirror">, side: "left" | "right"): RectEdge {
  const left = LEFT_OF_BACK[backEdgeOfDeg(f.rotate)];
  return (side === "left") === !f._mirror ? left : OPPOSITE[left];
}

/** The strips a `clear front` (one) or `clear sides` (two: the edges beside the back) names. */
export function clearStrips(rect: BBox, turn: number | undefined, zone: "front" | "sides", depth: number): Strip[] {
  const back = backEdgeOfDeg(turn);
  if (zone === "front") return [stripOn(rect, OPPOSITE[back], depth)];
  return back === "top" || back === "bottom"
    ? [stripOn(rect, "left", depth), stripOn(rect, "right", depth)]
    : [stripOn(rect, "top", depth), stripOn(rect, "bottom", depth)];
}

/** The strips of a `clear front`: one ahead of each front, in the order of {@link frontsOfBack}, and one on a rectangle. */
export function frontStrips(f: Pick<RFurniture, "at" | "size" | "rotate" | "poly" | "_back">, depth: number): Strip[] {
  if (!f._back || !f.poly) return clearStrips({ ...f.at, ...f.size }, f.rotate, "front", depth);
  return standingFronts(f).map(({ from, to, facing: u }) => {
    const [a, b, face] = u.x !== 0 ? [from.y, to.y, from.x] : [from.x, to.x, from.y];
    return { face, u, lo: Math.min(a, b), hi: Math.max(a, b), depth };
  });
}

/** How far ahead of front `i` the nearest other segment of the same piece stands, when one is nearer than `than`. The
 *  segments beside it only touch its strip. At most `MAX_SEGMENTS` rectangles, charged by the caller. */
function ownArm(s: Strip, arms: readonly BBox[], i: number, than: number): number | undefined {
  const r = stripRect(s);
  let best = than;
  arms.forEach((arm, j) => {
    const w = Math.min(arm.x + arm.w, r.x + r.w) - Math.max(arm.x, r.x);
    const h = Math.min(arm.y + arm.h, r.y + r.h) - Math.max(arm.y, r.y);
    if (j === i || w <= VERTEX_EPS || h <= VERTEX_EPS) return;
    const near = standoff(s, { x: s.u.x > 0 ? arm.x : arm.x + arm.w, y: s.u.y > 0 ? arm.y : arm.y + arm.h });
    best = Math.min(best, Math.max(0, near));
  });
  return best < than ? best : undefined;
}

/** Slack, in mm, for a reach that is `within` its distance but for rounding. */
const WITHIN_EPS_MM = 1e-6;

export const familyOf = (word: string): string => FAMILY_OF.get(word) ?? word;

/** Extension from the back along either side of the declaring piece. */
function farEdge(s: Strip, self: RFurniture, box: BBox): number {
  const back = backEdgeOfDeg(self.rotate);
  const [from, size] = s.u.x !== 0 ? [box.y, box.h] : [box.x, box.w];
  return back === "top" || back === "left" ? from + size - s.lo : s.hi - from;
}

/** A zone's `allow` by family. `null`: `steps` ran out. */
export function allowOf(
  written: readonly RClearAllow[] | undefined,
  steps: Pick<StoreyAllowance, "take">,
): ReadonlyMap<string, ClearEntry> | undefined | null {
  const known = written && clearByFamily.get(written);
  if (!written || known) return known;
  // A copy of the IR may have lost its source information.
  return steps.take(written.length) ? new Map(written.map((a) => [familyOf(a.kind), a])) : null;
}

/** Standoff of `p` from the strip's face along its normal. */
export const standoff = (s: Strip, p: Point): number => (s.u.x !== 0 ? (p.x - s.face) * s.u.x : (p.y - s.face) * s.u.y);
/** The strip as a plan rectangle. */
export function stripRect(s: Strip): BBox {
  const a = s.face;
  const b = s.face + s.depth * (s.u.x !== 0 ? s.u.x : s.u.y);
  const n0 = Math.min(a, b);
  const n1 = Math.max(a, b);
  return s.u.x !== 0 ? { x: n0, y: s.lo, w: n1 - n0, h: s.hi - s.lo } : { x: s.lo, y: n0, w: s.hi - s.lo, h: n1 - n0 };
}

/** Clip a simple polygon to a rectangle. The closed walk can bridge disconnected parts along the clip edges. */
export function clipToRect(poly: readonly Point[], r: BBox): readonly Point[] {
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
    const next: Point[] = [];
    for (let i = 0; i < inp.length; i++) {
      const p = inp[i]!;
      const q = inp[(i + 1) % inp.length]!;
      const fp = f(p);
      const fq = f(q);
      if (fp >= 0) next.push(p);
      if (fp >= 0 !== fq >= 0) {
        const t = fp / (fp - fq);
        next.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
    }
    out = next;
  }
  return out;
}

/** Twice the signed area of a polygon: {@link polygonSignedArea2}, the one shoelace sum. */
export const area2 = polygonSignedArea2;

/** Extent of the positive-area intersection. A doubled-back clip edge can run beyond its
 *  floor, so only interior edges and rectangle corners on uncancelled edges set the extent. */
export function clippedFootprintBounds(poly: readonly Point[], r: BBox, minArea2 = VERTEX_EPS): BBox | null {
  const clipped = clipToRect(poly, r);
  if (Math.abs(area2(clipped)) <= minArea2) return null;
  const right = r.x + r.w;
  const bottom = r.y + r.h;
  const on = (a: number, b: number): boolean => Math.abs(a - b) <= VERTEX_EPS;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  const include = (x: number, y: number): void => {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  };
  // A bridge travels in both directions. Its contributions to the interval
  // immediately beside each corner cancel even when it was split into several edges.
  const corners = [0, 0, 0, 0];
  for (let i = 0; i < clipped.length; i++) {
    const a = clipped[i]!;
    const b = clipped[(i + 1) % clipped.length]!;
    const side = on(a.y, r.y) && on(b.y, r.y) ? 0 : on(a.y, bottom) && on(b.y, bottom) ? 2 : -1;
    if (side >= 0) {
      const dir = Math.sign(b.x - a.x);
      if (on(Math.min(a.x, b.x), r.x)) corners[side] = corners[side]! + dir;
      if (on(Math.max(a.x, b.x), right)) corners[side + 1] = corners[side + 1]! + dir;
    } else if (!(on(a.x, r.x) && on(b.x, r.x)) && !(on(a.x, right) && on(b.x, right))) {
      include(a.x, a.y);
      include(b.x, b.y);
    }
  }
  if (corners[0]) include(r.x, r.y);
  if (corners[1]) include(right, r.y);
  if (corners[2]) include(r.x, bottom);
  if (corners[3]) include(right, bottom);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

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
  | { kind: "furniture"; piece: RFurniture; reach?: number }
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
  /** The worktops drawn from their back line, where the storey has one: a front measured here may be of a piece set into
   *  one ({@link setIn}). */
  tops?: readonly RFurniture[];
  /** Full clips and swing tests, independently of the allowance for reading obstacles. */
  tally?: { steps: number };
}

/** What a DECLARED zone or a WC's sides are measured against: a {@link ClearWorld} and the storey's
 *  columns. A rule that measures with `measureStrip` (a hob's landing) reads no column. */
export interface DeclaredWorld extends ClearWorld {
  columns: readonly RColumn[];
}

/** A thing that can stand in a declared zone. */
export type DeclaredObstacle = Obstacle | { kind: "column"; column: RColumn };
/** Another segment of the same piece, drawn from its back line. */
export interface OwnArm {
  kind: "own";
  piece: RFurniture;
}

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
  const tops = worktopsOf(furniture);
  return {
    ...(tops.length > 0 ? { tops } : {}),
    furniture: solidFurniture(furniture),
    segments: walls.flatMap((w) => segmentsOfWall(w)),
    swings,
    columns: columns.filter(hasColumnBox),
  };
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
export function wallBoxes(segments: readonly WallSegment[]): WallBox[] {
  let boxes = WALL_BOXES.get(segments);
  if (boxes === undefined) {
    boxes = [];
    for (const seg of segments) {
      const body = wallBody(seg);
      if (body === null) continue;
      const xs = body.map((p) => p.x);
      const ys = body.map((p) => p.y);
      const square = seg.a.x === seg.b.x || seg.a.y === seg.b.y;
      const [x0, y0, x1, y1] = [minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)];
      boxes.push({ seg, body, x0, y0, x1, y1, square });
    }
    WALL_BOXES.set(segments, boxes);
  }
  return boxes;
}

/** What measuring one shape in full costs, in steps: a polygon clipped to the strip, a door's swing. */
export const POLYGON_STEPS = 4;
export const SWING_STEPS = 16;

/** Slack, in mm, for a shape whose nearest point is not a corner of its box (an oblique wall, a door's swing):
 *  more than the tolerances and the rounding of {@link polygonStandoff} and {@link swingStandoff}. */
export const BOX_SLACK_MM = 1e-3;

/** Only describe needs the nearest standoff of each piece let in. */
interface LetIn {
  allow: ReadonlyMap<string, RClearAllow>;
  passed?: Map<number, number>;
}

/** A stopped strip has no depth. In particular its partial minimum is not a safe clearance. */
export function readStrip(
  s: Strip,
  world: ClearWorld,
  self: RFurniture,
  pairs?: StoreyAllowance,
  letIn?: LetIn,
  host?: RFurniture,
): (ClearMeasure & { next: number }) | null {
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
  for (let index = 0; index < world.furniture.length; index++) {
    const f = world.furniture[index]!;
    if (f === self || f === host || f._seat?.of === self) continue;
    // Reject only disjoint rectangles before allocating and clipping four points. Leave
    // contact, tiny overlaps and the area tolerance to the same clip as every other polygon.
    const { x, y } = f.at;
    const x1 = x + f.size.w;
    const y1 = y + f.size.h;
    if (x > rx1 || y > ry1 || x1 < r.x || y1 < r.y || least(x, y, x1, y1) >= next) continue;
    if (touches(x, y, x1, y1)) continue;
    const poly = footprintOutline(f);
    const steps = poly ? 8 * poly.length : POLYGON_STEPS;
    if (pairs && !pairs.take(steps)) return null;
    if (world.tally) world.tally.steps += steps;
    const hit = poly ? clippedFootprintBounds(poly, r, 1e-9) : null;
    const at = poly
      ? hit && least(hit.x, hit.y, hit.x + hit.w, hit.y + hit.h)
      : polygonStandoff(s, rectPoly({ x, y, w: f.size.w, h: f.size.h }));
    if (at === null) continue;
    const entry = letIn?.allow.get(familyOf(f.category));
    if (!entry) {
      take(at, { kind: "furniture", piece: f });
      continue;
    }
    if (entry.within !== undefined) {
      // Only the part inside this strip counts. Keep its reach for the suggested edit too.
      const reach = Math.min(farEdge(s, self, hit ?? { x, y, w: f.size.w, h: f.size.h }), s.hi - s.lo);
      if (reach > entry.within + WITHIN_EPS_MM) {
        take(at, { kind: "furniture", piece: f, reach });
        continue;
      }
    }
    const passed = letIn?.passed;
    if (passed) passed.set(index, Math.min(at, passed.get(index) ?? at));
  }
  for (const { seg, body, x0, y0, x1, y1, square } of wallBoxes(world.segments)) {
    if (x0 > rx1 || y0 > ry1 || x1 < r.x || y1 < r.y) continue;
    if (least(x0, y0, x1, y1) >= (square ? next : next + BOX_SLACK_MM)) continue;
    if (square && touches(x0, y0, x1, y1)) continue;
    if (pairs && !pairs.take(POLYGON_STEPS)) return null;
    if (world.tally) world.tally.steps += POLYGON_STEPS;
    take(polygonStandoff(s, body), { kind: "wall", seg });
  }
  for (const { door, swing } of world.swings) {
    const { x, y } = swing.hinge;
    const reach = swing.radius + BOX_SLACK_MM;
    if (x - reach > rx1 || y - reach > ry1 || x + reach < r.x || y + reach < r.y) continue;
    if (least(x - reach, y - reach, x + reach, y + reach) >= next) continue;
    if (pairs && !pairs.take(SWING_STEPS)) return null;
    if (world.tally) world.tally.steps += SWING_STEPS;
    take(swingStandoff(s, swing), { kind: "swing", door });
  }
  return { measured: best, by, next };
}

/** The nearest column inside the strip and nearer than `than`, with how far it stands from the strip's
 *  face: what {@link polygonStandoff} gives for its rectangle, by plain comparisons and no polygon. */
export function nearestColumn(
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

/** The measured clear depth of a declared zone of `f`: the smallest of its strips (both
 *  sides for `sides`, one for the others), and what set it. A piece the zone's `allow` lets in is no obstacle.
 *  When requested, `passed` records candidates for describe to compare with the final depth.
 *  The columns are read only when `allowance` has the steps for
 *  them; when it is short `columnsOmitted` says which count was, and the depth is the one to everything else.
 *  `edge` is the page edge the depth was measured from. A piece drawn from its back line is measured ahead of each of
 *  its fronts: `fronts` has the depth of each, and `front` is the one the depth is of. The front of a sink or a hob set
 *  into such a worktop is measured from the worktop's, which is then no obstacle. */
export function measureClear(
  f: RFurniture,
  zone: ClearZone,
  depth: number,
  world: DeclaredWorld,
  allowance: Pick<StoreyAllowance, "take" | "stop">,
  pairs?: StoreyAllowance,
  passed?: Map<number, number>,
): {
  measured: number;
  by: DeclaredObstacle | OwnArm | null;
  edge: RectEdge;
  pastWithin?: ClearEntry & { within: number; reach: number; move: (charge: (steps: number) => void) => number };
  columnsOmitted?: StepStop;
  fronts?: number[];
  front?: number;
} | null {
  const rect = { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h };
  let out: { measured: number; by: DeclaredObstacle | OwnArm | null } | undefined;
  let from: Strip | undefined;
  const tops = zone === "front" && world.tops?.length ? world.tops : undefined;
  if (tops && pairs && (pairs.stop || !pairs.take(Math.ceil(tops.length / RING_READS_PER_STEP)))) return null;
  const set = setIn(f, tops);
  const strips =
    zone === "left" || zone === "right"
      ? [stripOn(rect, ownSideEdge(f, zone), depth)]
      : zone === "front"
        ? frontStrips(set?.face ?? f, depth)
        : clearStrips(rect, f.rotate, zone, depth);
  const arms = zone === "front" && f._back && f.poly ? standingArms(f) : [];
  const fronts: number[] = [];
  // Buy both sides together. Each full clip or swing test is paid separately, before it runs.
  const obstacles = world.furniture.length + world.segments.length + world.swings.length + arms.length;
  if (pairs && (pairs.stop || !pairs.take(Math.ceil((strips.length * obstacles) / RING_READS_PER_STEP)))) return null;
  const reads = strips.length * world.columns.length;
  const readable = reads === 0 || allowance.take(Math.ceil(reads / RING_READS_PER_STEP));
  const allow = allowOf(world.furniture.length > 0 ? f._clear?.[`${zone}Allow`] : undefined, pairs ?? allowance);
  if (allow === null) return null;
  for (const s of strips) {
    const letIn = allow && { allow, passed };
    const strip = readStrip(s, world, f, pairs, letIn, set?.top);
    if (!strip) return null;
    let m: { measured: number; by: DeclaredObstacle | OwnArm | null } = { measured: strip.measured, by: strip.by };
    const nearer = readable ? nearestColumn(s, world.columns, m.measured) : null;
    if (nearer) m = { measured: nearer.measured, by: { kind: "column", column: nearer.column } };
    if (arms.length) {
      const own = ownArm(s, arms, fronts.length, m.measured);
      if (own !== undefined) m = { measured: own, by: { kind: "own", piece: f } };
    }
    fronts.push(m.measured);
    // Both sides can catch the same outline. One edit has to admit both arms.
    if (
      m.by?.kind === "furniture" &&
      m.by.reach !== undefined &&
      out?.by?.kind === "furniture" &&
      out.by.reach !== undefined &&
      m.by.piece === out.by.piece
    ) {
      const reach = Math.max(m.by.reach, out.by.reach);
      m.by.reach = reach;
      out.by.reach = reach;
    }
    // A column is named only when it stands nearer than everything else, on this side and the other.
    const tie = m.measured === out?.measured && out.by?.kind === "column" && m.by !== null && m.by.kind !== "column";
    if (out === undefined || m.measured < out.measured || tie) [out, from] = [m, s];
  }
  const result = {
    ...out!,
    edge: edgeOf(from!.u),
    ...(!readable ? { columnsOmitted: allowance.stop! } : {}),
    ...(f._back && zone === "front" ? { fronts, front: strips.indexOf(from!) } : {}),
  };
  const { by } = result;
  if (by?.kind === "furniture" && by.reach !== undefined) {
    const { piece, reach } = by;
    const entry = allow?.get(familyOf(piece.category));
    if (entry?.within === undefined) return result;
    const { within } = entry;
    // Only lint asks for a move. Material past the foot can enter the strip as the piece
    // moves back, but only if it lies across the width of that strip.
    const move = (charge: (steps: number) => void): number => {
      const side = strips[0]!;
      const whole = farEdge(side, f, { ...piece.at, ...piece.size });
      if (whole <= side.hi - side.lo) return reach - within;
      const outline = footprintOutline(piece);
      if (!outline) return whole - within;
      let far = reach;
      for (const s of strips) {
        charge(8 * outline.length);
        const band = stripRect(s);
        if (s.u.x !== 0) {
          band.y = piece.at.y;
          band.h = piece.size.h;
        } else {
          band.x = piece.at.x;
          band.w = piece.size.w;
        }
        const part = clippedFootprintBounds(outline, band, 1e-9);
        if (part) far = Math.max(far, farEdge(s, f, part));
      }
      return far - within;
    };
    return { ...result, pastWithin: { ...entry, within, reach, move } };
  }
  return result;
}
