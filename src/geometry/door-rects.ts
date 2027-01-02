/**
 * The floor a door or doorway needs, for `lint()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { Point } from "../ast.js";
import { opensInMiddle } from "../analyze/door-pair-spans.js";
import { clipToRect } from "../furniture-relation.js";
import { distPointToRect, WALL_COLLISION_SLACK_MM } from "../lint/measure.js";
import { type Arc, arcTangentAt } from "./arc.js";
import { maxOf, minOf } from "../many.js";
import { isBypass } from "../opening-junctions.js";
import { segmentDirAt } from "../geometry.js";
import { VERTEX_EPS } from "./polygon.js";
import { DOORWAY_WIDTH_MM, rectsOverlap } from "./rect.js";
import type { BBox, OpeningBlock } from "./rect.js";

export { DOORWAY_WIDTH_MM };

interface Passage {
  at: Point;
  width: number;
  host?: { a: Point; b: Point; thickness?: number; arc?: Arc } | null;
  doorKind?: string;
  slide?: string;
}

/**
 * The part of a doorway a person walks through (RM9.1103): of a `sliding` or `glazed_sliding` door the half that
 * opens, since its fixed glass stays shut; any other doorway whole. With `slide both` it is the middle half. Else the
 * panel parks over the fixed one on the side it slides to, so the other half opens. A nominal half, as the
 * door's clear width is read. What stands before the rest is before a wall of glass.
 * Take it once from the door as resolved: taken of its own answer it halves again.
 */
export function openSpan(d: Passage): { at: Point; width: number } {
  const { at, host, width } = d;
  if (!host || !isBypass(d.doorKind)) return { at, width };
  if (opensInMiddle(d)) return { at, width: width / 2 };
  const u = segmentDirAt(host, at);
  const by = ((d.slide === "right" ? -1 : 1) * width) / 4;
  return { at: { x: at.x + u.x * by, y: at.y + u.y * by }, width: width / 2 };
}

/** Use the tangent at the opening. On an arc, snapping it to an axis may displace
 *  neither a jamb nor the end of the normal by more than the wall allowance. */
export function spanAxis({ host, at, width }: Passage, depth: number): "x" | "y" | null {
  if (!host) return null;
  const t = host.arc && arcTangentAt(host.arc, at);
  const reach = Math.max(width / 2, depth + (host.thickness ?? 0) / 2);
  const horiz = t ? Math.abs(t.y) * reach <= WALL_COLLISION_SLACK_MM : host.a.y === host.b.y;
  const vert = t ? Math.abs(t.x) * reach <= WALL_COLLISION_SLACK_MM : host.a.x === host.b.x;
  return horiz === vert ? null : horiz ? "x" : "y";
}

/**
 * A landing follows the local axis chosen by {@link spanAxis}, from the face at the middle of the
 * opening. On a tight curve the face at the jambs stands nearer the floor on the centre's side:
 * {@link pastBow} is the floor the landing leaves out there.
 * The straight walk-through approach extends `depth` mm on each side, measured from the
 * wall's FACE on that side (plan-soundness PS2.54): jamb to jamb along the wall, and across it
 * from `depth` past one face to `depth` past the other, the wall's own body between. Of a door whose
 * panels do not all move it is the part that opens ({@link openSpan}). A person
 * standing in a doorway stands past the face, so the face is the datum, as it is for
 * `W_LEAF_ACROSS_DOORWAY`'s approach; a host with no `thickness` reads as a line. Null when the
 * opening has no host or the host is angled. Shared by the `W_DOORWAY_BLOCKED` lint rule, the
 * placement check behind every quoted position, `finish`'s furnish stage and the repair
 * corrector, so what repair clears and furnish keeps clear is exactly what lint flags.
 */
export function doorLandingRect(d: Passage, depth: number): BBox | null {
  return landingOver(d, openSpan(d), depth);
}

/** {@link doorLandingRect} from jamb to jamb, also where a part of the door stays shut. It is what a suggested place
 *  keeps clear ({@link approachAt}) and an open leaf of another door is kept off. The walk reads it too, as either
 *  half of a one-panel door can start one. */
export const wholeLandingRect = (d: Passage, depth: number): BBox | null => landingOver(d, d, depth);

function landingOver(d: Passage, { at, width }: { at: Point; width: number }, depth: number): BBox | null {
  const axis = spanAxis(d, depth);
  if (!axis) return null;
  const reach = depth + (d.host!.thickness ?? 0) / 2;
  return axis === "x"
    ? { x: at.x - width / 2, y: d.at.y - reach, w: width, h: reach * 2 }
    : { x: d.at.x - reach, y: at.y - width / 2, w: reach * 2, h: width };
}

/** How much nearer the inner face of a curved wall comes at the jambs than at the middle of the opening, or 0
 *  within the allowance of {@link spanAxis}. */
export function bowOf({ host, width }: Passage): number {
  if (!host?.arc) return 0;
  const r = Math.max(0, host.arc.r - (host.thickness ?? 0) / 2);
  const bow = r - Math.sqrt(Math.max(0, r * r - (width * width) / 4));
  return bow > WALL_COLLISION_SLACK_MM ? bow : 0;
}

/** Does `p` stand on the side of the landing of `d` the wall curves round? */
export function onCentreSide({ host, at }: Passage, axis: "x" | "y", p: Point): boolean {
  if (!host?.arc) return false;
  const c = host.arc.center;
  return axis === "x" ? c.y > at.y === p.y > at.y : c.x > at.x === p.x > at.x;
}

/** The floor just past a landing that reaches `depth` from the face on the centre's side of a tight curve: within
 *  `depth` of the face at a jamb, though not of the face at the middle. What stands there is neither in the way nor
 *  clear of it. `null` where the curve is slight ({@link bowOf}), or the landing itself is not measured. */
export function pastBow(d: Passage, depth: number, over = doorLandingRect): BBox | null {
  const bow = bowOf(d);
  const landing = bow > 0 ? over(d, depth) : null;
  if (!landing) return null;
  const { center } = d.host!.arc!;
  return spanAxis(d, depth) === "x"
    ? { ...landing, y: center.y > d.at.y ? landing.y + landing.h : landing.y - bow, h: bow }
    : { ...landing, x: center.x > d.at.x ? landing.x + landing.w : landing.x - bow, w: bow };
}

/** `r` and the floor of {@link pastBow} together: both are as wide as the opening and stand in line. */
export function withBow(r: BBox, past: BBox): BBox {
  const x = Math.min(r.x, past.x);
  const y = Math.min(r.y, past.y);
  return { x, y, w: Math.max(r.x + r.w, past.x + past.w) - x, h: Math.max(r.y + r.h, past.y + past.h) - y };
}

/** The corners of the landing of an opening in a straight wall at a slant, or `null` in any other. */
function slantedLanding({ host, at, width }: Passage, depth: number): Point[] | null {
  if (!host || host.arc) return null;
  const len = Math.hypot(host.b.x - host.a.x, host.b.y - host.a.y);
  if (len === 0) return null;
  const u = { x: (host.b.x - host.a.x) / len, y: (host.b.y - host.a.y) / len };
  const reach = depth + (host.thickness ?? 0) / 2;
  const corner = (s: number, t: number): Point => ({
    x: at.x + (s * u.x * width) / 2 - t * u.y * reach,
    y: at.y + (s * u.y * width) / 2 + t * u.x * reach,
  });
  return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
}

/** Does the slanted landing `ring` overlap `fr` by more than 1 mm, the allowance of {@link rectsOverlap}? Read across
 *  the sides of both, so that no shorter move would part them. */
function ringOverlaps(ring: readonly Point[], fr: BBox): boolean {
  const box = [
    { x: fr.x, y: fr.y },
    { x: fr.x + fr.w, y: fr.y },
    { x: fr.x + fr.w, y: fr.y + fr.h },
    { x: fr.x, y: fr.y + fr.h },
  ];
  const [o, along, , across] = ring as [Point, Point, Point, Point];
  const sides = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: along.x - o.x, y: along.y - o.y },
    { x: across.x - o.x, y: across.y - o.y },
  ];
  return sides.every((v) => {
    const len = Math.hypot(v.x, v.y);
    // Taken from a corner of the landing, so that a plan far from the origin reads the same.
    const on = (ps: readonly Point[]) => ps.map((p) => ((p.x - o.x) * v.x + (p.y - o.y) * v.y) / len);
    const [a, b] = [on(ring), on(box)];
    return Math.min(maxOf(a), maxOf(b)) - Math.max(minOf(a), minOf(b)) > 1 + VERTEX_EPS;
  });
}

/** The circle that holds the landing of an opening in a curved wall whichever way it lies. */
const arcReach = (d: Passage, depth: number): number =>
  Math.hypot(d.width / 2, depth + (d.host!.thickness ?? 0) / 2 + bowOf(d));

/** How a piece at `fr` stands to the approach of `d`. In a straight wall at a slant the approach is read as it lies.
 *  `"unmeasured"`: near an opening in a curved wall, where it can be told neither clear nor in the way.
 *  This is asked of a place to put a piece, so a sliding door is read jamb to jamb: nothing is offered a place before
 *  its fixed glass, though a piece that stands there is not in the way ({@link doorLandingRect}). */
export function approachAt(d: Passage, fr: BBox, depth: number): "clear" | "blocked" | "unmeasured" {
  const landing = wholeLandingRect(d, depth);
  if (landing) {
    if (rectsOverlap(landing, fr)) return "blocked";
    const past = pastBow(d, depth, wholeLandingRect);
    return past && rectsOverlap(past, fr) ? "unmeasured" : "clear";
  }
  if (d.host?.arc) return distPointToRect(d.at, fr) < arcReach(d, depth) ? "unmeasured" : "clear";
  const ring = slantedLanding(d, depth);
  return ring && ringOverlaps(ring, fr) ? "blocked" : "clear";
}

/** More than any plan covers, for a strip with no end. */
export const EVERYWHERE: BBox = { x: -1e10, y: -1e10, w: 2e10, h: 2e10 };

/** The stretch along `axis` that a piece in `strip`, which runs that way without end, keeps out of to stand clear of
 *  the approach of `d` ({@link approachAt}), or `null` when the strip misses it. */
export function approachStretch(d: Passage, strip: BBox, axis: "x" | "y", depth: number): [number, number] | null {
  const landing = wholeLandingRect(d, depth);
  if (landing) {
    const both = [landing, pastBow(d, depth, wholeLandingRect)].filter(
      (r): r is BBox => r !== null && rectsOverlap(r, strip),
    );
    if (both.length === 0) return null;
    const [lo, size] = axis === "x" ? (["x", "w"] as const) : (["y", "h"] as const);
    return [minOf(both.map((r) => r[lo])), maxOf(both.map((r) => r[lo] + r[size]))];
  }
  if (d.host?.arc) {
    const off = distPointToRect(d.at, { ...strip, ...(axis === "x" ? { x: d.at.x, w: 0 } : { y: d.at.y, h: 0 }) });
    const r = arcReach(d, depth);
    if (off >= r) return null;
    const half = Math.sqrt(r * r - off * off);
    return [d.at[axis] - half, d.at[axis] + half];
  }
  const ring = slantedLanding(d, depth);
  if (!ring) return null;
  const on = ring.map((p) => p[axis]);
  const [lo, hi] = [minOf(on), maxOf(on)];
  const part = clipToRect(ring, { ...strip, ...(axis === "x" ? { x: lo, w: hi - lo } : { y: lo, h: hi - lo }) });
  const over = part.map((p) => p[axis === "x" ? "y" : "x"]);
  if (part.length === 0 || maxOf(over) - minOf(over) <= 1 + VERTEX_EPS) return null;
  const at = part.map((p) => p[axis]);
  return [minOf(at), maxOf(at)];
}

/**
 * Is a cased opening blocked by the footprints `rects` (plan-soundness PS2.11e)? An opening up to
 * a doorway's width ({@link DOORWAY_WIDTH_MM}) is judged as a door is: any piece in its landing
 * blocks it. A wider one, an open-plan join or the full shared edge `open between` derives, is
 * blocked only when the pieces in its landing leave no doorway's width of it clear: the longest
 * stretch of its span (along the wall, jamb to jamb) that none of them covers, each read where it
 * stands across the span. `null` when the opening has no landing (no host, or an angled one).
 * Shared by `W_DOORWAY_BLOCKED`, the placement check and the repair corrector, so what each clears
 * is what the rule reads.
 */
export function openingBlock(o: Passage, depth: number, rects: readonly BBox[]): OpeningBlock | null {
  const landing = doorLandingRect(o, depth);
  if (!landing) return null;
  return blockIn(o, spanAxis(o, depth)!, landing, rects);
}

/** Do the pieces in `landing` leave less of an exit's width clear than a way out needs? An empty one never does,
 *  though the width worked out from its ends can come out a rounding short of `o.width`. */
export function narrowsExit(o: Passage, axis: "x" | "y", landing: BBox, rects: readonly BBox[]): boolean {
  const { inside, stretch } = blockIn(o, axis, landing, rects);
  return inside.length > 0 && stretch < wayOutWidth(o) - VERTEX_EPS;
}

/** The clear floor an exit wants along its wall: as wide as the part that opens, up to a doorway's width. */
export const wayOutWidth = (d: Passage): number => Math.min(openSpan(d).width, DOORWAY_WIDTH_MM);

/** {@link openingBlock}'s reading of the pieces that stand in `landing`. */
export function blockIn(o: Passage, axis: "x" | "y", landing: BBox, rects: readonly BBox[]): OpeningBlock {
  const inside: number[] = [];
  rects.forEach((r, i) => {
    if (rectsOverlap(landing, r)) inside.push(i);
  });
  const horiz = axis === "x";
  const { at: mid, width } = openSpan(o);
  const lo = (horiz ? mid.x : mid.y) - width / 2;
  const hi = lo + width;
  const covers = inside
    .map((i) => {
      const r = rects[i]!;
      const a = horiz ? r.x : r.y;
      const b = a + (horiz ? r.w : r.h);
      return [Math.max(lo, a), Math.min(hi, b)] as [number, number];
    })
    .filter(([a, b]) => b > a)
    .sort((p, q) => p[0] - q[0]);
  let stretch = 0;
  let at = lo;
  for (const [a, b] of covers) {
    stretch = Math.max(stretch, a - at);
    at = Math.max(at, b);
  }
  stretch = Math.max(stretch, hi - at);
  const blocked = inside.length > 0 && (width <= DOORWAY_WIDTH_MM || stretch < DOORWAY_WIDTH_MM);
  return { landing, inside, stretch, blocked };
}
