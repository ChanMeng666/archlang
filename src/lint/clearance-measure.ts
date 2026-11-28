/**
 * The measures behind the clearance family of plan-soundness PS2.11 (`rules/clearances.ts`):
 * a WC's two side strips, and the band a window's span makes on its host wall. Stated once here
 * so the rules and the placement check every quoted position passes (`placementClear`,
 * `fixture-paste.ts`) read the same geometry: a hint never quotes a WC into a corner or a fridge
 * in front of a window that the rule would then report.
 *
 * Shapes, never bounding boxes: a piece's footprint is a quarter-turned rectangle, so its
 * rectangle is its shape; a wall is its straight body; a window is its span on its host.
 */

import { backEdgeOfDeg } from "../algebra/d4.js";
import type { Point } from "../ast.js";
import { DOOR_HEAD } from "../datum.js";
import { canonicalFixture } from "../elements/fixtures-glyphs.js";
import { cutPlaneLayer, isTallUnit } from "../fixtures-catalog.js";
import {
  area2,
  type ClearMeasure,
  type ClearWorld,
  clearStrips,
  clipToRect,
  measureStrip,
  polygonStandoff,
  type Strip,
} from "../furniture-relation.js";
import type { WallSegment } from "../geometry.js";
import { type Arc, arcContainsRay, distPointToArc } from "../geometry/arc.js";
import type { BBox } from "../geometry/rect.js";
import { pointInRoomBox } from "../analyze.js";
import type { RFurniture, RRoom, RWindow } from "../ir.js";
import type { LintContext } from "./context.js";
import { WALL_COLLISION_SLACK_MM } from "./measure.js";
import { rectRing, VERTEX_EPS } from "../geometry/polygon.js";

/** Is this category a WC (the `wc` family: `wc`, `toilet`)? */
export const isWc = (category: string): boolean => canonicalFixture(category) === "wc";

/** A counter, worktop or bar counter: standing across a cased opening, it is a servery hatch, which
 *  `W_DOORWAY_BLOCKED` does not read as blocking the opening (PS2.11e). */
export const isServiceCounter = (category: string): boolean => {
  const family = canonicalFixture(category);
  return family === "counter" || family === "bar_counter";
};

/** Is this category a cooking surface (the `stove` family: `stove`, `hob`, `cooktop`)? */
export const isCookingSurface = (category: string): boolean => canonicalFixture(category) === "stove";

/** The room a piece stands in: its declared room, else the first room whose floor holds the
 *  footprint's centre; `null` when none does. */
export function roomOf(f: RFurniture, ctx: Pick<LintContext, "rooms" | "roomRects">): RRoom | null {
  if (f.room !== undefined) {
    const r = ctx.rooms.find((x) => x.id === f.room);
    if (r) return r;
  }
  const c = { x: f.at.x + f.size.w / 2, y: f.at.y + f.size.h / 2 };
  return (
    ctx.rooms.find((r) => {
      const box = ctx.roomRects.get(r.id);
      return box !== undefined && pointInRoomBox(c, box);
    }) ?? null
  );
}

/** What {@link wcWorld} reads off a lint context. */
export type WcWorldSource = Pick<LintContext, "wallSegs" | "doors" | "openings">;

/**
 * The straight wall bodies a WC's side can meet: every straight segment with the span of each
 * door and cased opening it hosts cut out, so a pan beside a doorway is measured to the jamb, not
 * to wall that is not there (the seam `W_FURNITURE_WALL_COLLISION` subtracts too). A window is
 * not cut: the wall stands under its sill, at the height a pan's side is. Curved segments are
 * left out (their body is not a polygon here; {@link curvedNear} says when one is near).
 */
function cutSegments(src: WcWorldSource): WallSegment[] {
  // Keyed on all three arrays, so a context copied with other doors or openings never reads
  // another's cut (a copy that shares the three arrays, as `pasteSet`'s do, shares the cut).
  let byDoors = CUT.get(src.wallSegs);
  if (!byDoors) {
    byDoors = new WeakMap();
    CUT.set(src.wallSegs, byDoors);
  }
  let byOpenings = byDoors.get(src.doors);
  if (!byOpenings) {
    byOpenings = new WeakMap();
    byDoors.set(src.doors, byOpenings);
  }
  const cached = byOpenings.get(src.openings);
  if (cached) return cached;
  const out: WallSegment[] = [];
  for (const s of src.wallSegs) {
    if (s.arc) continue;
    const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    if (len === 0) continue;
    const d = { x: (s.b.x - s.a.x) / len, y: (s.b.y - s.a.y) / len };
    const n = { x: -d.y, y: d.x };
    const voids: Array<[number, number]> = [];
    for (const o of [...src.doors, ...src.openings]) {
      const across = (o.at.x - s.a.x) * n.x + (o.at.y - s.a.y) * n.y;
      if (Math.abs(across) > s.thickness / 2 + 1) continue;
      const along = (o.at.x - s.a.x) * d.x + (o.at.y - s.a.y) * d.y;
      if (along + o.width / 2 <= 0 || along - o.width / 2 >= len) continue;
      voids.push([along - o.width / 2, along + o.width / 2]);
    }
    if (voids.length === 0) {
      out.push(s);
      continue;
    }
    voids.sort((p, q) => p[0] - q[0]);
    let at = 0;
    const piece = (lo: number, hi: number): void => {
      if (hi - lo <= 0) return;
      out.push({
        ...s,
        a: { x: s.a.x + d.x * lo, y: s.a.y + d.y * lo },
        b: { x: s.a.x + d.x * hi, y: s.a.y + d.y * hi },
      });
    };
    for (const [lo, hi] of voids) {
      piece(at, Math.min(lo, len));
      at = Math.max(at, hi);
    }
    piece(at, len);
  }
  byOpenings.set(src.openings, out);
  return out;
}
const CUT = new WeakMap<
  readonly WallSegment[],
  WeakMap<readonly object[], WeakMap<readonly object[], WallSegment[]>>
>();

/** The obstacles a WC's sides are measured against: the pieces at the cut plane (a mirror or a
 *  wall cabinet above, a rug below, are not beside the pan), every straight wall body with its
 *  doorways cut out ({@link cutSegments}), and no door swing (a door clears by closing;
 *  `W_SWING_OBSTRUCTED` judges the leaf). */
export function wcWorld(furniture: readonly RFurniture[], src: WcWorldSource): ClearWorld {
  return {
    furniture: furniture.filter((f) => cutPlaneLayer(f.category) === "body"),
    segments: cutSegments(src),
    swings: [],
  };
}

/**
 * Does a curved wall's body reach into either side strip of a pan? The exact distance from the
 * strip's rectangle to each arc's centreline ({@link rectToArc}), against half the wall's
 * thickness: the shape, never its bounding box. The WC rule then declines the pan with a
 * `curved-wc-wall` coverage skip rather than measure one side and not the other.
 */
export function curvedNear(wallSegs: readonly WallSegment[], strips: readonly Strip[]): boolean {
  const arcs = wallSegs.filter((s) => s.arc);
  if (arcs.length === 0) return false;
  const boxes = strips.map(stripBox);
  return arcs.some((s) => boxes.some((b) => rectToArc(b, s.arc!) < s.thickness / 2));
}

/**
 * The least distance from an axis-aligned rectangle (closed) to an arc, `0` when they meet. The
 * nearest pair lies at an arc endpoint, a rectangle corner (its distance to the arc), a crossing of
 * the circle with a rectangle edge inside the sweep, or the circle's nearest approach to an edge
 * (the edge outside the circle, along the radial through the edge's point nearest the centre,
 * when that radial is inside the sweep). Closed form, no tessellation.
 */
export function rectToArc(r: BBox, arc: Arc): number {
  const inRect = (p: Point): boolean => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  if (inRect(arc.a) || inRect(arc.b)) return 0;
  const corners: Point[] = rectRing(r);
  let best = Math.min(...corners.map((p) => distPointToArc(p, arc)), distToRect(arc.a, r), distToRect(arc.b, r));
  const { center: c, r: R } = arc;
  for (let i = 0; i < 4; i++) {
    const p = corners[i]!;
    const q = corners[(i + 1) % 4]!;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len2 = dx * dx + dy * dy;
    // The foot of the perpendicular from the centre on the edge's line, and the edge's point
    // nearest the centre (the foot clamped to the edge).
    const t0 = ((c.x - p.x) * dx + (c.y - p.y) * dy) / len2;
    const t = Math.max(0, Math.min(1, t0));
    const m = { x: p.x + dx * t, y: p.y + dy * t };
    const dm = Math.hypot(m.x - c.x, m.y - c.y);
    if (dm >= R && arcContainsRay(arc, m)) best = Math.min(best, dm - R);
    // The circle's crossings with the edge's line, kept when on the edge and inside the sweep.
    const dLine = Math.hypot(p.x + dx * t0 - c.x, p.y + dy * t0 - c.y);
    if (dLine <= R) {
      const along = Math.sqrt(Math.max(0, R * R - dLine * dLine) / len2);
      for (const s of [t0 - along, t0 + along]) {
        if (s < 0 || s > 1) continue;
        const x = { x: p.x + dx * s, y: p.y + dy * s };
        if (arcContainsRay(arc, x)) return 0;
      }
    }
  }
  return best;
}

/** Distance from a point to a closed axis-aligned rectangle (0 inside). */
function distToRect(p: Point, r: BBox): number {
  const nx = Math.min(Math.max(p.x, r.x), r.x + r.w);
  const ny = Math.min(Math.max(p.y, r.y), r.y + r.h);
  return Math.hypot(p.x - nx, p.y - ny);
}

/** A strip as a plan rectangle. */
function stripBox(s: Strip): BBox {
  const a = s.face;
  const b = s.face + s.depth * (s.u.x !== 0 ? s.u.x : s.u.y);
  const n0 = Math.min(a, b);
  const n1 = Math.max(a, b);
  return s.u.x !== 0 ? { x: n0, y: s.lo, w: n1 - n0, h: s.hi - s.lo } : { x: s.lo, y: n0, w: s.hi - s.lo, h: n1 - n0 };
}

/** One side of a WC as measured: its strip and what stands in it (`by: null`: nothing within). */
export interface WcSide {
  strip: Strip;
  m: ClearMeasure;
}

/** A WC's two sides, measured `need − half` deep, or `null` when the pan is at least twice the
 *  figure wide (it clears the figure by itself). */
export interface WcSides {
  /** Half the pan's width: its centreline to either side face. */
  half: number;
  /** How deep each strip is measured: the figure less {@link half}. */
  depth: number;
  sides: [WcSide, WcSide];
}

/**
 * The two side strips of a pan `rect` at quarter-turn `turn`, `depth` deep, each pulled in from
 * the pan's BACK end by {@link WALL_COLLISION_SLACK_MM}: a pan drawn a few millimetres into the
 * wall it backs onto is flush by `W_FURNITURE_WALL_COLLISION`'s own tolerance, and that wall's
 * body must not then read as standing beside it.
 */
export function wcStrips(rect: BBox, turn: number | undefined, depth: number): [Strip, Strip] {
  const back = backEdgeOfDeg(turn);
  const inset = Math.min(WALL_COLLISION_SLACK_MM, (back === "top" || back === "bottom" ? rect.h : rect.w) / 2);
  const [a, b] = clearStrips(rect, turn, "sides", depth).map((s) =>
    back === "top" || back === "left" ? { ...s, lo: s.lo + inset } : { ...s, hi: s.hi - inset },
  );
  return [a!, b!];
}

/** Half a pan's width at quarter-turn `turn`: its centreline to either side face. */
export function wcHalf(rect: BBox, turn: number | undefined): number {
  const back = backEdgeOfDeg(turn);
  return (back === "top" || back === "bottom" ? rect.w : rect.h) / 2;
}

/** Measure a WC's sides against `world` (the pan itself, `self`, left out). */
export function measureWcSides(
  rect: BBox,
  turn: number | undefined,
  need: number,
  world: ClearWorld,
  self: RFurniture,
): WcSides | null {
  const half = wcHalf(rect, turn);
  const depth = need - half;
  if (depth <= 0) return null;
  const [a, b] = wcStrips(rect, turn, depth);
  return {
    half,
    depth,
    sides: [
      { strip: a, m: measureStrip(a, world, self) },
      { strip: b, m: measureStrip(b, world, self) },
    ],
  };
}

/** A side that is short: something stands in it nearer than the figure. */
export const isShort = (s: WcSide, depth: number): boolean => s.m.by !== null && s.m.measured < depth;

/**
 * The pieces a WC's access zone leaves in it: a basin (Approved Document M Vol 1 M4(2) Diagram 2.5
 * places one beside or opposite the pan and lets it encroach on the zone, its keys b to f; a bare
 * `sink` serves as one) and a shower (a level-access shower is floor that is stood on, and the
 * diagram's turning circle "may overlap with shower"). By family, aliases included.
 */
const WC_ZONE_ALLOWED: ReadonlySet<string> = new Set(["basin", "shower"]);
export const allowedInWcZone = (category: string): boolean =>
  category === "sink" || WC_ZONE_ALLOWED.has(canonicalFixture(category) ?? category);

/**
 * The WC access zone of Approved Document M Vol 1 (2015) M4(2) Diagram 2.5, key "a. WC access
 * zone" [V]: 1100 mm deep in front of the pan, and the 350 mm to the wall side of its centreline,
 * read to both sides (a plan does not say which side is open). `finish` keeps its pieces out of it
 * and a quoted fixture hint does too (`clearancesClear`), so neither writes a set a front-zone
 * check would report (card CV-F1, ahead of that rule, product roadmap RM9.6 coverage class CV10).
 */
export const WC_FRONT_ZONE_MM: Readonly<{ depth: number; half: number }> = Object.freeze({ depth: 1100, half: 350 });

/**
 * The access zone in front of a pan `rect` at quarter-turn `turn`: `depth` deep from the front of
 * its footprint (the edge opposite its back), `half` to each side of its centreline.
 */
export function wcFrontZone(rect: BBox, turn: number | undefined, depth: number, half: number): Strip {
  const front = clearStrips(rect, turn, "front", depth)[0]!;
  const mid = (front.lo + front.hi) / 2;
  return { ...front, lo: mid - half, hi: mid + half };
}

/**
 * The nearest piece of `pieces` standing in a WC's front `zone`: at the cut plane, not one
 * {@link allowedInWcZone} leaves there, its footprint sharing positive area with the zone, and
 * nearer the pan than the nearest straight wall body in the zone (`walls`, {@link wcWorld}'s
 * segments). `null` when none does.
 */
export function wcFrontIntruder(
  zone: Strip,
  pieces: readonly RFurniture[],
  walls: ClearWorld,
  self: RFurniture,
): { at: number; piece: RFurniture } | null {
  const wall = measureStrip(zone, { ...walls, furniture: [], swings: [] }, self);
  let near: { at: number; piece: RFurniture } | null = null;
  for (const p of pieces) {
    if (p === self || cutPlaneLayer(p.category) !== "body" || allowedInWcZone(p.category)) continue;
    const at = polygonStandoff(zone, rectRing({ x: p.at.x, y: p.at.y, w: p.size.w, h: p.size.h }));
    if (at === null || at >= wall.measured) continue;
    if (near === null || at < near.at) near = { at, piece: p };
  }
  return near;
}

/** A window's band in its own frame: the centre of its span, the host's unit direction `d`
 *  and its normal `n`. */
export interface WindowBand {
  w: RWindow;
  c: Point;
  d: Point;
  n: Point;
}

/**
 * The windows a tall unit is judged against, as bands. A window with no host is
 * `W_WINDOW_OFF_WALL`'s; one whose sill is at or above a door head (2100 mm, `DOOR_HEAD`) is a
 * high window over full-height storage; one on a curved wall is not measured and `onCurved` is
 * told (the rule files the coverage skip).
 */
export function windowBands(windows: readonly RWindow[], onCurved: () => void = () => {}): WindowBand[] {
  const out: WindowBand[] = [];
  for (const w of windows) {
    const s = w.host;
    if (s === null || w.sill >= DOOR_HEAD) continue;
    if (s.arc) {
      onCurved();
      continue;
    }
    const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    if (len === 0) continue;
    const d = { x: (s.b.x - s.a.x) / len, y: (s.b.y - s.a.y) / len };
    out.push({ w, c: w.at, d, n: { x: -d.y, y: d.x } });
  }
  return out;
}

/** How a footprint covers a window: the length of the span it stands in front of, and the
 *  footprint's own extent along the host, both measured from the window's centre; and how deep
 *  across the host the covered part reaches into the band (`describe --facts clearances`). */
export interface WindowCover {
  covered: number;
  lo: number;
  hi: number;
  across: number;
}

/**
 * Does footprint `r` stand in front of the window: overlap, with positive area, the window's span
 * along its host within `tol` of the host's centreline on either side? Exact on an axis-aligned
 * host (a unit direction of 0 or ±1).
 */
export function windowCover(band: WindowBand, r: BBox, tol: number): WindowCover | null {
  const { w, c, d, n } = band;
  const local = rectRing(r).map((p) => ({
    x: (p.x - c.x) * d.x + (p.y - c.y) * d.y,
    y: (p.x - c.x) * n.x + (p.y - c.y) * n.y,
  }));
  const clipped = clipToRect(local, { x: -w.width / 2, y: -tol, w: w.width, h: 2 * tol });
  if (clipped.length < 3 || Math.abs(area2(clipped)) <= 1e-9) return null;
  const xs = clipped.map((p) => p.x);
  const ys = clipped.map((p) => p.y);
  const ls = local.map((p) => p.x);
  return {
    covered: Math.max(...xs) - Math.min(...xs),
    lo: Math.min(...ls),
    hi: Math.max(...ls),
    across: Math.max(...ys) - Math.min(...ys),
  };
}

/**
 * Does a cooking surface at footprint `r` stand under the window (plan-soundness PS2.64)? It stands
 * in front of it ({@link windowCover}) AND against its host: the footprint's side nearest the host
 * lies on the wall, no farther off its face than {@link WALL_COLLISION_SLACK_MM} (a piece drawn a
 * few millimetres short of the wall it stands against is flush, as `W_FURNITURE_WALL_COLLISION`
 * reads it). A hob backing onto a return wall, standing clear of the window wall with only a
 * corner in its band, is beside that window, not under it. The side is the footprint's, not the
 * `rotate` back edge: an unturned stove on a side wall, or a corner stove whose side stands
 * against the window wall, is as near the curtain as one backing onto it.
 */
export function hobWindowCover(band: WindowBand, r: BBox, tol: number): WindowCover | null {
  const cover = windowCover(band, r, tol);
  if (cover === null) return null;
  return hobNearHost(band, r) <= band.w.host!.thickness / 2 + WALL_COLLISION_SLACK_MM ? cover : null;
}

/** Does this window reach the floor? `sill 0` can only be authored: the default is 900 mm. */
export const isFloorLength = (w: RWindow): boolean => w.sill === 0;

/**
 * A piece the floor-length arm of `W_FURNITURE_OVER_WINDOW` reads. The catalogue holds no heights
 * and this needs none: nothing stands lower than a sill at the floor, so every piece at the cut
 * plane counts whatever its height. Not a rug or an overhead piece ({@link cutPlaneLayer}), neither
 * of which stands in front of the glass; not a tall unit, read against every window; not a cooking
 * surface, which `W_HOB_UNDER_WINDOW` reports under the same window.
 */
export const isLowUnit = (category: string): boolean =>
  cutPlaneLayer(category) === "body" && !isTallUnit(category) && !isCookingSurface(category);

/**
 * Does low unit `r` stand against a floor-length window? As for a cooking surface
 * ({@link hobWindowCover}): in front of the span and on the host's face. A piece that only reaches
 * into the band stands near the glass, not against it: a chair at a café table, a bed on a return
 * wall.
 */
export const lowUnitCover = hobWindowCover;

/** How far footprint `r`'s side nearest the window's host stands from the host's centreline
 *  (0 when the footprint straddles it): the distance {@link hobWindowCover} judges. */
export function hobNearHost(band: WindowBand, r: BBox): number {
  const { c, n } = band;
  const ys = rectRing(r).map((p) => (p.x - c.x) * n.x + (p.y - c.y) * n.y);
  return ys.every((y) => y >= 0) || ys.every((y) => y <= 0) ? Math.min(...ys.map(Math.abs)) : 0;
}

/**
 * Does a piece of `category` at footprint `fr` and turn `rotate` keep every WC's access zone
 * ({@link WC_FRONT_ZONE_MM}) clear, both ways (card CV-F1)? A WC whose zone holds a piece of its
 * room that {@link wcFrontIntruder} reads, and a piece at the cut plane, not one the zone admits
 * ({@link allowedInWcZone}), standing in the zone of a WC of its room, are refused. The room is the
 * one {@link roomOf} reads (a quoted piece is declared in the room it is quoted for, and its
 * footprint is on that room's floor), and the walls are {@link wcWorld}'s.
 */
function wcZoneClearOf(
  ctx: LintContext,
  fr: BBox,
  category: string,
  rotate: number,
  others: readonly RFurniture[],
): boolean {
  const wc = isWc(category);
  if (!wc && (cutPlaneLayer(category) !== "body" || allowedInWcZone(category))) return true;
  const probe = {
    at: { x: fr.x, y: fr.y },
    size: { w: fr.w, h: fr.h },
    rotate,
    category,
  } as RFurniture;
  const room = roomOf(probe, ctx);
  if (room === null) return true;
  const mine = others.filter((f) => roomOf(f, ctx) === room);
  const walls = wcWorld([], ctx);
  const { depth, half } = WC_FRONT_ZONE_MM;
  if (wc) return wcFrontIntruder(wcFrontZone(fr, rotate, depth, half), mine, walls, probe) === null;
  return mine.every(
    (f) =>
      !isWc(f.category) ||
      wcFrontIntruder(wcFrontZone(rectOfPiece(f), f.rotate, depth, half), [probe], walls, f) === null,
  );
}

const rectOfPiece = (f: RFurniture): BBox => ({
  x: f.at.x,
  y: f.at.y,
  w: f.size.w,
  h: f.size.h,
});

/**
 * Would a piece of `category` at footprint `fr` and turn `rotate` raise or change a clearance
 * finding? A WC whose own side is short; a piece standing nearer a WC's centreline than the
 * figure and no farther than what already stands on that side (`<=`, deliberately: at an equal
 * distance the new piece can become the obstacle the warning names, which changes the warning's
 * words, so the conservative test refuses the tie too); a tall unit in front of a window. `self`
 * is the piece being moved, left out of every measure. The placement check behind quoted
 * positions.
 */
export function clearancesClear(
  ctx: LintContext,
  fr: BBox,
  category: string,
  rotate: number,
  self?: RFurniture,
): boolean {
  const need = ctx.rules.wcSideClearanceMm;
  const others = ctx.furniture.filter((f) => f !== self);
  if (need !== null) {
    const probe = { at: { x: fr.x, y: fr.y }, size: { w: fr.w, h: fr.h }, rotate, category } as RFurniture;
    if (isWc(category)) {
      const m = measureWcSides(fr, rotate, need, wcWorld(others, ctx), probe);
      if (m?.sides.some((s) => isShort(s, m.depth))) return false;
    }
    if (cutPlaneLayer(category) === "body") {
      const alone: ClearWorld = { furniture: [probe], segments: [], swings: [] };
      for (const wc of others) {
        if (!isWc(wc.category)) continue;
        const r = { x: wc.at.x, y: wc.at.y, w: wc.size.w, h: wc.size.h };
        const now = measureWcSides(r, wc.rotate, need, wcWorld(others, ctx), wc);
        if (now === null) continue;
        for (const s of now.sides) {
          const by = measureStrip(s.strip, alone, wc);
          if (by.by !== null && by.measured < now.depth && by.measured <= s.m.measured) return false;
        }
      }
    }
  }
  if (!wcZoneClearOf(ctx, fr, category, rotate, others)) return false;
  const tol = ctx.rules.fixtureWallTolMm;
  if (isTallUnit(category)) {
    if (windowBands(ctx.windows).some((b) => windowCover(b, fr, tol) !== null)) return false;
  }
  if (isCookingSurface(category)) {
    if (windowBands(ctx.windows).some((b) => hobWindowCover(b, fr, tol) !== null)) return false;
  }
  if (isLowUnit(category)) {
    if (windowBands(ctx.windows.filter(isFloorLength)).some((b) => lowUnitCover(b, fr, tol) !== null)) return false;
  }
  // The hob-to-fridge gap (PS2.11e), both ways: a hob with a tall unit inside its landing, and a
  // tall unit standing inside a hob's.
  const landing = ctx.rules.hobLandingMm;
  if (landing !== null) {
    const probe = { at: { x: fr.x, y: fr.y }, size: { w: fr.w, h: fr.h }, rotate, category } as RFurniture;
    if (isCookingSurface(category)) {
      const tall = others.filter((f) => isTallUnit(f.category));
      if (tall.length > 0 && hobSideGap(ctx, probe, tall, landing) !== null) return false;
    }
    if (isTallUnit(category)) {
      for (const hob of others)
        if (isCookingSurface(hob.category) && hobSideGap(ctx, hob, [probe], landing) !== null) return false;
    }
  }
  return true;
}

/** What {@link hobSideGap} reads off a lint context: the walls, with their doorways cut out. */
export type HobWorldSource = WcWorldSource;

/**
 * The nearest tall unit standing inside either side strip of cooking surface `f`, `need` deep,
 * and its gap from the hob's side face, or `null` when neither side has one (`W_HOB_FRIDGE_GAP`
 * and the placement check above read this one measure). Each strip runs along the hob's wall line
 * over the hob's depth, so only a unit beside it on its run is read, and is measured against the
 * straight wall bodies as well ({@link cutSegments}, doorways and openings cut out), so a fridge
 * behind a partition is not beside the hob: the wall is the nearer obstacle and is not this
 * measure's. Rooms do not enter it: across an `open between` join there is no wall, and a dining
 * room's fridge 100 mm from the kitchen's hob is as close as one in the kitchen. Equal gaps on the
 * two sides keep the unit first in source order (`tall`'s order), so the reading does not depend
 * on which side a turn of the frame lists first.
 */
export function hobSideGap(
  src: HobWorldSource,
  f: RFurniture,
  tall: readonly RFurniture[],
  need: number,
): { piece: RFurniture; gap: number } | null {
  const mine = tall.filter((t) => t !== f);
  if (mine.length === 0) return null;
  const world: ClearWorld = { furniture: mine, segments: cutSegments(src), swings: [] };
  const rect = { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h };
  let best: { piece: RFurniture; gap: number } | null = null;
  for (const s of clearStrips(rect, f.rotate, "sides", need)) {
    const m = measureStrip(s, world, f);
    if (m.by?.kind !== "furniture" || m.measured >= need) continue;
    const piece = m.by.piece;
    if (
      best === null ||
      m.measured < best.gap ||
      (m.measured === best.gap && mine.indexOf(piece) < mine.indexOf(best.piece))
    )
      best = { piece, gap: m.measured };
  }
  return best;
}

/** Is this category a landing worktop beside a hob (the `counter` family: `counter`, `worktop`)? A
 *  sink, a fridge, a bar counter or an island is not one (`W_HOB_NO_LANDING`). */
export const isLandingCounter = (category: string): boolean => canonicalFixture(category) === "counter";

/** One side of a cooking surface as {@link hobLandings} measured it. */
export interface HobLandingSide {
  /** The worktop that side lands on: the run of counters abutting the hob's side face with no
   *  gap, each abutting the one before, measured from the face along the side's normal (0 when
   *  no counter abuts it). */
  landing: number;
  /** The nearest straight wall body inside the side's strip (doorways and openings cut out),
   *  measured from the hob's side face, or `null` when none stands within the strip's depth. */
  wall: number | null;
}

/** How far apart two faces may be and still abut (mm): the vertex tolerance, so float noise in a
 *  resolved position never opens a gap, and a real gap of any drawn size does. */
const ABUT_EPS_MM = VERTEX_EPS;

/**
 * The two side landings of cooking surface `f` (`W_HOB_NO_LANDING`, product roadmap RM9.6, coverage
 * class CV11). A side is the strip beside one of the two edges next to the hob's back (its
 * `rotate`, as {@link hobSideGap} reads it), over the hob's depth. A counter lands that side when
 * its footprint overlaps the strip's lateral span with positive length and its near face is at
 * the landing reached so far (the hob's face, first) or nearer: the run is the union of such
 * footprints from the face outward, and the first gap ends it. A footprint is a quarter-turned
 * rectangle, so its rectangle is its shape. The wall is read `depth` deep (the longer landing
 * figure), against the straight wall bodies with their doorways and openings cut out
 * ({@link cutSegments}). Sorting the spans is the only work beyond one pass over `counters` per
 * side; no other piece is read.
 */
export function hobLandings(
  src: HobWorldSource,
  f: RFurniture,
  counters: readonly RFurniture[],
  depth: number,
): [HobLandingSide, HobLandingSide] {
  const rect = { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h };
  const walls: ClearWorld = { furniture: [], segments: cutSegments(src), swings: [] };
  const one = (s: Strip): HobLandingSide => {
    const alongX = s.u.x !== 0;
    const sign = alongX ? s.u.x : s.u.y;
    const spans: Array<[number, number]> = [];
    for (const c of counters) {
      if (c === f) continue;
      const l0 = alongX ? c.at.y : c.at.x;
      const l1 = l0 + (alongX ? c.size.h : c.size.w);
      if (Math.min(l1, s.hi) - Math.max(l0, s.lo) <= 0) continue;
      const n0 = alongX ? c.at.x : c.at.y;
      const n1 = n0 + (alongX ? c.size.w : c.size.h);
      const s0 = (n0 - s.face) * sign;
      const s1 = (n1 - s.face) * sign;
      spans.push(s0 <= s1 ? [s0, s1] : [s1, s0]);
    }
    spans.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    let landing = 0;
    for (const [s0, s1] of spans) {
      if (s0 > landing + ABUT_EPS_MM) break;
      if (s1 > landing) landing = s1;
    }
    const m = measureStrip(s, walls, f);
    return { landing, wall: m.by === null ? null : m.measured };
  };
  const [a, b] = clearStrips(rect, f.rotate, "sides", depth);
  return [one(a!), one(b!)];
}
