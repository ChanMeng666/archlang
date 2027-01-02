/**
 * Other places for an opening `suggest` offers, and other ways to hang its leaf (RM9.986): read only when
 * the first choice, pasted, warns about where it stands. Each stretch of wall is judged by the
 * measures `lint` reports with: the nib beside a meeting wall and the mullion beside another opening
 * (`src/host-spot.ts`), the clear floor in front of a doorway on both sides of its wall, the exit strip of a
 * door from outside, and every other door's leaf. What is found here is still pasted and linted.
 * The step meter is charged for the walls, openings, pieces and leaves each function reads, before it reads them.
 */
import type { LintRuleset } from "./lint/ruleset.js";
import { leafOverApproach } from "./lint/rules/doors.js";
import { wholeColumns } from "./analyze/column-inside.js";
import { rectOf } from "./analyze/size-rect.js";
import { chargeSteps } from "./expr.js";
import { solidFurniture } from "./fixture-layers.js";
import { doorLeaves, doorSwing, segmentLength, type DoorSwing, type WallSegment } from "./geometry.js";
import { doorLandingRect, wholeLandingRect } from "./geometry/door-rects.js";
import { rectsOverlap, type BBox } from "./geometry/rect.js";
import { sectorIntersectsRect, swingMeetsPolygon } from "./geometry/swing-overlap.js";
import { swingsCollide } from "./geometry/swing-pair.js";
import { alongHost, keepOuts } from "./host-spot.js";
import { maxOf, minOf } from "./many.js";
import { outlineSpans } from "./outline-reads.js";
import type { Point } from "./ast.js";
import type { RColumn, RDoor, RFurniture, ROpening, RWindow } from "./ir.js";

type Span = [number, number];
/** `h` for a run along x. */
type Axis = "h" | "v";

/** A piece as it stands: its box, and its own outline where it is no rectangle. */
interface Piece {
  box: BBox;
  poly?: readonly Point[];
}

/** What stands on a storey that a new door has to clear. */
export interface Standing {
  pieces: Piece[];
  /** The pieces a way out goes round: a rug is walked on. */
  solid: Piece[];
  doors: RDoor[];
  leaves: DoorSwing[];
  /** The rules the reader lints with. */
  rules: LintRuleset;
}

export function standingOf(furniture: RFurniture[], columns: RColumn[], doors: RDoor[], rules: LintRuleset): Standing {
  chargeSteps(2 * furniture.length + columns.length + doors.length);
  const posts = wholeColumns(columns).map((c): Piece => ({ box: c.rect }));
  const piece = (f: RFurniture): Piece => ({ box: rectOf(f), poly: f.poly });
  return {
    pieces: [...furniture.map(piece), ...posts],
    solid: [...solidFurniture(furniture).map(piece), ...posts],
    doors,
    leaves: doors.flatMap(doorLeaves),
    rules,
  };
}

/** The box round some points. */
function boxOf(...points: Point[]): BBox {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x, y] = [minOf(xs), minOf(ys)];
  return { x, y, w: maxOf(xs) - x, h: maxOf(ys) - y };
}

/** The quarter disc's box: a leaf opens from its wall, so its two radii span it. */
const sweptBox = (s: DoorSwing): BBox => boxOf(s.hinge, s.farJamb, s.leafEnd);
const parkedBox = (s: DoorSwing): BBox => boxOf(s.hinge, s.leafEnd);

const pay = (steps: number): boolean => {
  chargeSteps(steps);
  return true;
};

/** What of a piece stands in `r`, as `lint` reads it: a rectangle whole, an outline by its stretches along `axis`. */
function partsIn({ box, poly }: Piece, r: BBox, axis: Axis): BBox[] {
  if (!rectsOverlap(r, box)) return [];
  const parts = poly ? (outlineSpans(poly, r, axis === "h" ? "x" : "y", pay) ?? []) : [box];
  return parts.filter((p) => rectsOverlap(r, p));
}

/** Stretches along a wall on `line` that the boxes or pieces cover within `near` of it on the room's side, and
 *  within `far` on the other. `into` is the direction from the wall into the room. */
function spansIn(list: readonly Piece[], axis: Axis, line: number, into: 1 | -1, near: number, far: number): Span[] {
  chargeSteps(list.length);
  const [lo, hi] = into > 0 ? [line - far, line + near] : [line - near, line + far];
  return list.flatMap((piece) => {
    const { x, y, w, h } = piece.box;
    const band = axis === "h" ? { x, y: lo, w, h: hi - lo } : { x: lo, y, w: hi - lo, h };
    return partsIn(piece, band, axis).map((b): Span => (axis === "h" ? [b.x, b.x + b.w] : [b.y, b.y + b.h]));
  });
}

/** How deep the floor inside a way out is kept clear: the pull side's where the leaf opens over it. 0 asks for none. */
function exitDepth({ exitApproachMm: push, exitApproachPullMm: pull }: LintRuleset, pulled: boolean): number {
  return push === null ? 0 : pulled ? (pull ?? push) : push;
}

/** Stretches of a run where furniture stands in the floor a way out needs, from the wall's inside face. `pulled`
 *  is a leaf that opens over that floor. */
export function exitSpans(run: WallSegment, axis: Axis, into: 1 | -1, on: Standing, pulled: boolean): Span[] {
  const depth = exitDepth(on.rules, pulled);
  if (depth === 0) return [];
  return spansIn(on.solid, axis, axis === "h" ? run.a.y : run.a.x, into, run.thickness / 2 + depth, 0);
}

/** Stretches of the straight `run` that walls and other openings keep a jamb out of, as plan coordinates along it. */
export function wallSpans(
  run: WallSegment,
  axis: Axis,
  segs: readonly WallSegment[],
  voided: ReadonlySet<string>,
  door: boolean,
  connectors: readonly (RDoor | ROpening | RWindow)[],
  rules: LintRuleset,
): Span[] {
  chargeSteps(8 * segs.length + 2 * connectors.length);
  const len = segmentLength(run);
  // A run can stand for several segments of its wall end to end. None of them meets it.
  const others = segs.filter((s) => {
    if (s.wallId !== run.wallId || s.arc) return true;
    const [a, b] = [alongHost(run, s.a), alongHost(run, s.b)];
    return a === undefined || b === undefined || Math.min(a, b) < 0 || Math.max(a, b) > len;
  });
  const c = axis === "h" ? "x" : "y";
  const from = run.a[c];
  const way = Math.sign(run.b[c] - from);
  return keepOuts(run, others, voided, door, connectors, undefined, undefined, undefined, rules).map(({ lo, hi }) =>
    way > 0 ? [from + lo, from + hi] : [from - hi, from - lo],
  );
}

/**
 * Stretches of a run where a door has no clear floor in front of it, one list for each way of sharing the
 * floor: room for the leaf on both sides of the wall, then on the room's side alone, then on the far side
 * alone. A door from outside keeps the exit strip on the room's side, and its leaf opens in or out.
 * `into` is the direction from the wall into the room.
 */
export function floorSpans(
  run: WallSegment,
  axis: Axis,
  into: 1 | -1,
  width: number,
  outside: boolean,
  on: Standing,
): Span[][] {
  const { doorwayLandingMm: landing, swingClearanceMm: clearance } = on.rules;
  const line = axis === "h" ? run.a.y : run.a.x;
  chargeSteps(2 * on.leaves.length + on.doors.length + on.pieces.length);
  const boxes = (list: BBox[]) => list.map((box): Piece => ({ box }));
  const sweeps = boxes(on.leaves.map(sweptBox));
  const swept = [...sweeps, ...boxes(on.doors.flatMap((d) => wholeLandingRect(d, landing) ?? []))];
  const parked = boxes(on.leaves.map(parkedBox));
  const stand = run.thickness / 2 + landing;
  // A leaf turns about the wall's line, and a piece it only grazes is in its way. Less than 1 mm is no overlap here.
  const leaf = Math.max(width + clearance + 2, stand);
  const grown = ([a, b]: Span): Span => [a - clearance, b + clearance];
  /** The spans for a leaf that opens into the room, to the far side, or either. */
  const side = (near: boolean, far: boolean): Span[] => {
    // A shut leaf stands on the wall's line, so the side it does not open to keeps the clearance off it too.
    const [n, f] = [near ? leaf : clearance, far ? leaf : clearance];
    return [
      ...spansIn(on.pieces, axis, line, into, near ? leaf : stand, far ? leaf : stand),
      ...(clearance > 0 ? spansIn([...on.pieces, ...sweeps], axis, line, into, n, f).map(grown) : []),
      ...spansIn(parked, axis, line, into, stand, stand),
      ...spansIn(swept, axis, line, into, near ? leaf : 0, far ? leaf : 0).map(grown),
    ];
  };
  const [inward, outward] = [side(true, false), side(false, true)];
  if (!outside) return [side(true, true), inward, outward];
  return [
    [...inward, ...exitSpans(run, axis, into, on, true)],
    [...outward, ...exitSpans(run, axis, into, on, false)],
  ];
}

/** The leaf of a door written without `hinge` or `swing`, where no `set` rule says otherwise. */
export const PLAIN_LEAF = " hinge left swing in";

/** The words that hang a door at `at` so its leaf clears the floor and every other leaf, {@link PLAIN_LEAF} first.
 *  `exit` is the direction into the room from a door to the outside: a leaf that opens over floor the way out
 *  needs comes last. */
export function hangingsAt(at: Point, width: number, host: WallSegment, on: Standing, exit?: 1 | -1): string[] {
  const { doorwayLandingMm: landing, minDoorWidthMm, swingClearanceMm: clearance } = on.rules;
  const corners = on.pieces.reduce((n, p) => n + (p.poly?.length ?? 0), 0);
  chargeSteps(1 + 48 * corners + 5 * on.pieces.length + 12 * on.leaves.length + 8 * on.doors.length);
  const plain = { at, width, host, hinge: "left", swing: "in" } as const;
  const floor = doorLandingRect(plain, landing);
  const axis = host.a.y === host.b.y ? "h" : "v";
  if (!floor || on.pieces.some((p) => partsIn(p, floor, axis).length > 0)) return [];
  const covers = (s: DoorSwing, d: Pick<RDoor, "at" | "width" | "host">): boolean => {
    const hit = leafOverApproach(s, d, landing);
    return hit !== null && hit.free < Math.min(d.width, minDoorWidthMm);
  };
  if (on.leaves.some((s) => covers(s, plain))) return [];
  const words: string[] = [];
  const last: string[] = [];
  const [line, half] = [axis === "h" ? at.y : at.x, width / 2];
  const along = axis === "h" ? at.x : at.y;
  const over = (leaf: DoorSwing): boolean => {
    if (exit === undefined) return false;
    const pulled = ((axis === "h" ? leaf.leafEnd.y : leaf.leafEnd.x) - line) * exit > 0;
    const depth = exitDepth(on.rules, pulled);
    if (depth === 0) return false;
    const spans = spansIn(on.solid, axis, line, exit, host.thickness / 2 + depth, 0);
    return spans.some(([a, b]) => Math.min(b, along + half) - Math.max(a, along - half) > 1);
  };
  for (const swing of ["in", "out"] as const)
    for (const hinge of ["left", "right"] as const) {
      const leaf = doorSwing({ ...plain, hinge, swing })!;
      const meets = ({ box, poly }: Piece) =>
        poly ? swingMeetsPolygon(leaf, poly, clearance) : sectorIntersectsRect(leaf, box, clearance);
      if (on.pieces.some(meets)) continue;
      if (on.leaves.some((s) => swingsCollide(leaf, s, clearance))) continue;
      if (on.doors.some((d) => covers(leaf, d))) continue;
      (over(leaf) ? last : words).push(` hinge ${hinge} swing ${swing}`);
    }
  return [...words, ...last];
}
