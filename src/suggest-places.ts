/**
 * Other places for an opening `suggest` offers, and other ways to hang its leaf (RM9.986): read only when
 * the first choice, pasted, warns about where it stands. Each stretch of wall is judged by the
 * measures `lint` reports with: the nib beside a meeting wall and the mullion beside another opening
 * (`src/host-spot.ts`), the clear floor in front of a doorway on both sides of its wall, the exit strip of a
 * door from outside, and every other door's leaf. What is found here is still pasted and linted.
 * The step meter is charged for the walls, openings, pieces and leaves each function reads, before it reads them.
 */
import { DEFAULT_RULESET } from "./lint.js";
import { leafOverApproach } from "./lint/rules/doors.js";
import { wholeColumns } from "./analyze/column-inside.js";
import { rectOf } from "./analyze/size-rect.js";
import { chargeSteps } from "./expr.js";
import { solidFurniture } from "./fixture-layers.js";
import { doorLeaves, doorSwing, segmentLength, type DoorSwing, type WallSegment } from "./geometry.js";
import { doorLandingRect } from "./geometry/door-rects.js";
import { rectsOverlap, type BBox } from "./geometry/rect.js";
import { sectorIntersectsRect } from "./geometry/swing-overlap.js";
import { swingsCollide } from "./geometry/swing-pair.js";
import { alongHost, keepOuts } from "./host-spot.js";
import { maxOf, minOf } from "./many.js";
import type { Point } from "./ast.js";
import type { RColumn, RDoor, RFurniture, ROpening, RWindow } from "./ir.js";

type Span = [number, number];
/** `h` for a run along x. */
type Axis = "h" | "v";

/** What stands on a storey that a new door has to clear. */
export interface Standing {
  pieces: BBox[];
  /** The pieces a way out goes round: a rug is walked on. */
  solid: BBox[];
  doors: RDoor[];
  leaves: DoorSwing[];
}

export function standingOf(furniture: RFurniture[], columns: RColumn[], doors: RDoor[]): Standing {
  chargeSteps(2 * furniture.length + columns.length + doors.length);
  const posts = wholeColumns(columns).map((c) => c.rect);
  return {
    pieces: [...furniture.map(rectOf), ...posts],
    solid: [...solidFurniture(furniture).map(rectOf), ...posts],
    doors,
    leaves: doors.flatMap(doorLeaves),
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

/** Stretches of the straight `run` that walls and other openings keep a jamb out of, as plan coordinates along it. */
export function wallSpans(
  run: WallSegment,
  axis: Axis,
  segs: readonly WallSegment[],
  voided: ReadonlySet<string>,
  door: boolean,
  connectors: readonly (RDoor | ROpening | RWindow)[],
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
  return keepOuts(run, others, voided, door, connectors).map(({ lo, hi }) =>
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
  const { doorwayLandingMm: landing, exitApproachMm } = DEFAULT_RULESET;
  const half = run.thickness / 2;
  const line = axis === "h" ? run.a.y : run.a.x;
  chargeSteps(2 * on.leaves.length + on.doors.length);
  const swept = [...on.leaves.map(sweptBox), ...on.doors.flatMap((d) => doorLandingRect(d, landing) ?? [])];
  const parked = on.leaves.map(parkedBox);
  /** The boxes within `near` of the wall's line on the room's side, and within `far` on the other. */
  const spans = (boxes: BBox[], near: number, far: number): Span[] => {
    chargeSteps(boxes.length);
    const [lo, hi] = into > 0 ? [line - far, line + near] : [line - near, line + far];
    return boxes.flatMap((b): Span[] => {
      const [p, q, a, z] = axis === "h" ? [b.y, b.y + b.h, b.x, b.x + b.w] : [b.x, b.x + b.w, b.y, b.y + b.h];
      return Math.min(q, hi) - Math.max(p, lo) > 0 ? [[a, z]] : [];
    });
  };
  const stand = half + landing;
  // A leaf turns about the wall's line, and a piece it only grazes is in its way.
  const leaf = Math.max(width + 1, stand);
  const side = (near: number, far: number): Span[] => [
    ...spans(on.pieces, near, far),
    ...spans(parked, stand, stand),
    ...spans(swept, near > stand ? near : 0, far > stand ? far : 0),
  ];
  if (outside) {
    const exit = spans(on.solid, half + (exitApproachMm ?? 0), 0);
    return [
      [...side(leaf, stand), ...exit],
      [...side(stand, leaf), ...exit],
    ];
  }
  return [side(leaf, leaf), side(leaf, stand), side(stand, leaf)];
}

/** The words that hang a door at `at` so its leaf clears the floor and every other leaf, the plain form first. */
export function hangingsAt(at: Point, width: number, host: WallSegment, on: Standing): string[] {
  const { doorwayLandingMm: landing, minDoorWidthMm } = DEFAULT_RULESET;
  chargeSteps(1 + 5 * on.pieces.length + 12 * on.leaves.length + 8 * on.doors.length);
  const plain = { at, width, host, hinge: "left", swing: "in" } as const;
  const floor = doorLandingRect(plain, landing);
  if (!floor || on.pieces.some((r) => rectsOverlap(floor, r))) return [];
  const covers = (s: DoorSwing, d: Pick<RDoor, "at" | "width" | "host">): boolean => {
    const hit = leafOverApproach(s, d, landing);
    return hit !== null && hit.free < Math.min(d.width, minDoorWidthMm);
  };
  if (on.leaves.some((s) => covers(s, plain))) return [];
  const words: string[] = [];
  for (const swing of ["in", "out"] as const)
    for (const hinge of ["left", "right"] as const) {
      const leaf = doorSwing({ ...plain, hinge, swing })!;
      if (on.pieces.some((r) => sectorIntersectsRect(leaf, r, DEFAULT_RULESET.swingClearanceMm))) continue;
      if (on.leaves.some((s) => swingsCollide(leaf, s, DEFAULT_RULESET.swingClearanceMm))) continue;
      if (on.doors.some((d) => covers(leaf, d))) continue;
      words.push(`${hinge === "left" ? "" : " hinge right"}${swing === "in" ? "" : " swing out"}`);
    }
  return words;
}
