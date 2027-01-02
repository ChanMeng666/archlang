/**
 * Shared clearance measures for WC side strips, window spans and doorway approaches.
 * The clearance rules and placementClear use the same WC and window geometry to check a proposed
 * fixture position. blockedApproach measures a doorway's clear landing depth for W_DOORWAY_BLOCKED
 * and `describe --facts clearances`.
 *
 * Metered callers pay the step meter for a wall cut on a cache miss and for the strips
 * they actually measure against the resulting pieces.
 *
 * A piece's footprint is its rectangle or its own outline. A window is its span on its host.
 */

import type { ColumnPart } from "../analyze/column-parts.js";
import { backEdgeOfDeg } from "../algebra/d4.js";
import type { Point } from "../ast.js";
import { atMicron, DOOR_HEAD } from "../datum.js";
import { canonicalFixture } from "../elements/fixture-families.js";
import { hasColumnBox } from "../plugin-shape.js";
import { drawnHobPlate } from "../elements/furniture-frame.js";
import { cutPlaneLayer, frontClearanceMm, isTallUnit } from "../fixtures-catalog-facts.js";
import {
  area2,
  type ClearWorld,
  clearStrips,
  stripOn,
  stripRect,
  type DeclaredWorld,
  clipToRect,
  type Obstacle,
  type Strip,
} from "../furniture-relation.js";
import { measureStrip, measureStripToColumns } from "../furniture-strips.js";
import type { WallSegment } from "../geometry.js";
import { type Arc, arcContainsRay, distPointToArc } from "../geometry/arc.js";
import { costedOverlapIndex } from "../geometry/grid-index.js";
import { type BBox, rectsOverlap } from "../geometry/rect.js";
import { doorLandingRect, pastBow, spanAxis } from "../geometry/door-rects.js";
import { pointInRoomBox } from "../analyze.js";
import { rectOf } from "../analyze/size-rect.js";
import { outlineSpans, pieceMid } from "../outline-reads.js";
import { drawnRuns } from "../drawn-runs.js";
import { outlinesUnread, partsWithin, takeOutline } from "./outline-steps.js";
import type { RColumn, RDoor, RFurniture, ROpening, RRoom, RStair, RWindow } from "../ir.js";
import { type RVertical, verticalRect } from "../vertical.js";
import type { LintContext } from "./context.js";
import type { LintRuleset } from "./ruleset.js";
import { floorOffsetOf } from "../floor-offset.js";
import { sillAboveStorey } from "../opening-floor.js";
import { approachGapMm, distPointToRect, shortfall, WALL_COLLISION_SLACK_MM } from "./measure.js";
import { pairReads } from "./pair-steps.js";
import { behindCloset, storedBehind } from "./reach-in-closet.js";
import { approachColumns } from "./standing-columns.js";
import { RING_READS_PER_STEP, rectRing, VERTEX_EPS } from "../geometry/polygon.js";
import { maxOf, minOf } from "../many.js";
import { pieceName } from "../element-name.js";

/** What {@link blockedApproach} finds. */
export interface ApproachBlock {
  /** The piece in the approach, or the column that leaves the least of it. */
  blocker: RFurniture | RColumn;
  depth: number;
  /** The clear depth the blocker leaves, from the wall's face on its side, and what that is short of `depth`. */
  gap: number;
  short: number;
}

/** The clear depth a footprint leaves in the approach of `d`, whose landing is `depth` deep. */
function gapInto(d: RDoor | ROpening, depth: number): (r: BBox) => number {
  // Measure across the same landing, from the face on the blocker's side.
  const horiz = spanAxis(d, depth) === "x";
  const half = d.host!.thickness / 2;
  return (r) =>
    horiz ? approachGapMm(d.at.y, half, r.y, r.y + r.h, depth) : approachGapMm(d.at.x, half, r.x, r.x + r.w, depth);
}

/** Every piece in the approach {@link blockedApproach} finds a piece in, in source order, with what each is short of
 *  the depth by (RM9.594): the piece it names is the first. */
export function piecesInApproach(
  d: RDoor | ROpening,
  ctx: LintContext,
  counts: (f: RFurniture) => boolean = () => true,
): Array<{ piece: RFurniture; short: number }> {
  const depth = ctx.rules.doorwayLandingMm;
  const landing = d.kind === "door" && d.on !== undefined ? null : doorLandingRect(d, depth);
  if (!landing) return [];
  const gapOf = gapInto(d, depth);
  return ctx.furniture.flatMap((piece) => {
    const gap = counts(piece) ? approachHit(ctx, d, piece, landing, gapOf) : null;
    return gap !== null ? [{ piece, short: shortfall(depth, gap) }] : [];
  });
}

/**
 * What `piece` leaves of the approach of `d`, or `null` when none of it stands there or it is not read. The box of
 * an outline's part runs from one arm to the other over the clear floor between them, so an outline on both sides
 * of the wall's line is read on each side by itself, and the nearer part counts.
 */
function approachHit(
  ctx: LintContext,
  d: RDoor | ROpening,
  piece: RFurniture,
  landing: BBox,
  gapOf: (r: BBox) => number,
): number | null {
  const box = rectOf(piece);
  if (!rectsOverlap(landing, box) || storedBehind(ctx, d, box)) return null;
  const runs = drawnRuns(piece);
  if (runs) {
    // Each run of a drawn L as a rectangle of its own: the nearer of those in the approach.
    const inside = runs.filter((run) => rectsOverlap(landing, run));
    return takeOutline(ctx)(runs.length) && inside.length > 0 ? minOf(inside.map(gapOf)) : null;
  }
  if (!piece.poly) return gapOf(box);
  const part = partsWithin(ctx, piece.poly, landing);
  const hit = part(landing);
  if (!hit) return null;
  const [across, size] =
    spanAxis(d, ctx.rules.doorwayLandingMm) === "x" ? (["y", "h"] as const) : (["x", "w"] as const);
  const line = d.at[across];
  if (hit[across] >= line || hit[across] + hit[size] <= line) return gapOf(hit);
  const reach = landing[size] / 2;
  const sides = [landing[across], line].map((from): BBox => ({ ...landing, [across]: from, [size]: reach }));
  let found = sides.flatMap((side) => part(side) ?? []);
  // Two arms that each reach in by a touch are in the approach together: each is read as slight as it is.
  if (found.length === 0) found = sides.flatMap((side) => part(side, true) ?? []);
  // Refused any of these, the outline is not read, as where the whole approach is refused.
  if (outlinesUnread(ctx)) return null;
  return minOf((found.length > 0 ? found : [hit]).map(gapOf));
}

/**
 * Is the approach of `d`, which {@link blockedApproach} finds nothing in, left unmeasured? On a tight curve the face
 * at the jambs is nearer than at the middle, where the landing is taken from: what stands just past the landing
 * there is not known to be clear of it ({@link pastBow}).
 */
export function approachUnsure(
  d: RDoor | ROpening,
  ctx: LintContext,
  counts: (f: RFurniture) => boolean = () => true,
): boolean {
  const depth = ctx.rules.doorwayLandingMm;
  const past = pastBow(d, depth);
  if (!past) return false;
  if ((columnsInApproach(ctx, d, past) ?? []).length > 0) return true;
  if (d.kind === "door" && d.on !== undefined) return false;
  const gapOf = gapInto(d, depth);
  return ctx.furniture.some((f) => counts(f) && approachHit(ctx, d, f, past, gapOf) !== null);
}

/** The parts of columns in `landing`, the approach of `d`, but for one in the room behind a reach-in closet
 *  ({@link behindCloset}); `null` when they are not read. */
export const columnsInApproach = (ctx: LintContext, d: RDoor | ROpening, landing: BBox): ColumnPart[] | null =>
  approachColumns(ctx)
    .inside(landing)
    ?.filter((p) => !behindCloset(ctx, d, p.rect)) ?? null;

/** What stands in a doorway's approach, or `null` when it is clear or not measured (the skip is filed then;
 *  {@link approachColumns}' own is the caller's to file). A column is named before a piece: it stays where
 *  the plan puts it, so moving the piece would leave the doorway blocked. Else the first piece whose
 *  footprint overlaps the landing, but for the contents of a reach-in closet ({@link storedBehind}). */
export function blockedApproach(
  d: RDoor | ROpening,
  ctx: LintContext,
  counts: (f: RFurniture) => boolean = () => true,
): ApproachBlock | null {
  const { furniture, rules, skip } = ctx;
  // A door on a stair landing is approached over the landing: what stands on the floor is below it. A
  // column goes on up past it.
  const raised = d.kind === "door" && d.on !== undefined;
  if (raised && ctx.columns.length === 0) return null;
  const depth = rules.doorwayLandingMm;
  const landing = doorLandingRect(d, depth);
  if (!landing) {
    // No host, or the wall at this opening runs too far off either axis.
    if (d.host && !raised) skip("unsupported-host-geometry", undefined, undefined, d.host);
    return null;
  }
  const gapOf = gapInto(d, depth);
  let column: { blocker: RColumn; gap: number } | undefined;
  for (const part of columnsInApproach(ctx, d, landing) ?? []) {
    const gap = gapOf(part.rect);
    if (!column || gap < column.gap) column = { blocker: part.column, gap };
  }
  if (column) return { ...column, depth, short: shortfall(depth, column.gap) };
  if (raised) return null;
  for (const piece of furniture) {
    const gap = counts(piece) ? approachHit(ctx, d, piece, landing, gapOf) : null;
    if (gap === null) continue;
    return { blocker: piece, depth, gap, short: shortfall(depth, gap) };
  }
  return null;
}

/**
 * Does `d` stand on a stair landing over the side of its wall that `r` is on (RM9.491)? Then it is above what
 * stands there on the floor. The room beyond the wall is still entered at floor level, so on that side, and for
 * a rectangle that reaches both, the door counts as any other does.
 */
export function aboveAt(d: RDoor | ROpening, r: BBox, verticals: readonly RVertical[]): boolean {
  if (d.kind !== "door" || !d.on || !d.host) return false;
  const { stair, landing } = d.on;
  const v = verticals.find((x): x is RStair => x.kind === "stair" && x.id === stair);
  const piece = v?.landings?.[landing - 1];
  if (!piece) return false;
  const l = verticalRect(piece);
  const horiz = d.host.a.y === d.host.b.y;
  const span = (b: BBox): [number, number] =>
    horiz ? [b.y - d.at.y, b.y + b.h - d.at.y] : [b.x - d.at.x, b.x + b.w - d.at.x];
  const [[l0, l1], [r0, r1]] = [span(l), span(r)];
  // The landing meets the wall's face, or runs a little into the wall: the side it reaches farther on is its own.
  return l1 > -l0 ? r0 >= -VERTEX_EPS : r1 <= VERTEX_EPS;
}

/**
 * The entry of {@link LintRuleset.frontClearanceByCategoryMm} a piece of `category` is held to: the one
 * under its own name, else the deepest of its family's (`toilet` under `wc`; on a tie the first by name,
 * so the caller's order decides nothing). `undefined` when there is none: the catalogue's figure holds.
 * A category the catalogue lists no clearance for has none to replace, so it never takes its family's.
 */
export function frontEntry({ frontClearanceByCategoryMm: given }: LintRuleset, category: string): string | undefined {
  if (frontClearanceMm(category) <= 0) return undefined;
  if (Object.hasOwn(given, category) && given[category] !== undefined) return category;
  const family = canonicalFixture(category);
  let best: string | undefined;
  for (const [name, mm] of Object.entries(given)) {
    if (mm === undefined || canonicalFixture(name) !== family) continue;
    const than = best === undefined ? 0 : given[best]!;
    if (mm > than || (mm === than && name < best!)) best = name;
  }
  return best;
}

/** The clear depth (mm) `rules` ask in front of a piece of `category`: their own figure
 *  ({@link frontEntry}), else the catalogue's; 0 for none. */
export function frontNeedMm(rules: LintRuleset, category: string): number {
  const entry = frontEntry(rules, category);
  return entry === undefined ? frontClearanceMm(category) : rules.frontClearanceByCategoryMm[entry]!;
}

/** Is this category a seated WC (the `wc` family: `wc`, `toilet`)? Not a `squat_wc`: the figures the WC
 *  rules hold a pan to were read for a seated one. */
export const isWc = (category: string): boolean => canonicalFixture(category) === "wc";

/** Is this category a squat WC (the `squat_wc` family)? */
export const isSquatWc = (category: string): boolean => canonicalFixture(category) === "squat_wc";

/** A counter, worktop, bar counter or reception desk: standing across a cased opening, it is a servery hatch, which
 *  `W_DOORWAY_BLOCKED` does not read as blocking the opening (PS2.11e). */
export const isServiceCounter = (category: string): boolean => {
  const family = canonicalFixture(category);
  return family === "counter" || family === "bar_counter" || family === "reception_desk";
};

/** Is this category a cooking surface (the `stove` family: `stove`, `hob`, `cooktop`)? */
export const isCookingSurface = (category: string): boolean => canonicalFixture(category) === "stove";

/** What {@link hobRect} reads off a piece: its word, footprint, turn and reflection, and a seated island's clause. */
export type HobSource = Pick<RFurniture, "category" | "at" | "size" | "rotate" | "_mirror" | "poly" | "_seating">;

/**
 * The rectangle piece `f` cooks on, which the kitchen rules measure (`W_HOB_UNDER_WINDOW`,
 * `W_HOB_FRIDGE_GAP`, the hob facts, {@link clearancesClear}): a cooking surface's whole footprint
 * ({@link isCookingSurface}); the hob plate a long `island` draws into itself, where it draws it
 * (`drawnHobPlate`: the one rectangle the drawing and the lint share, carried by the piece's turn
 * and mirror); `null` for any other piece. The shape, never a bounding box: every one is a
 * quarter-turned rectangle.
 */
export function hobRect(f: HobSource): BBox | null {
  return isCookingSurface(f.category) ? rectOf(f) : drawnHobPlate(f);
}

/** Does piece `f` cook ({@link hobRect})? */
export const cooksOn = (f: HobSource): boolean => hobRect(f) !== null;

/** A cooking surface's name in a message: its label or word, or "<island>'s hob" for a drawn plate. */
export const hobName = (f: Pick<RFurniture, "category" | "label">): string =>
  isCookingSurface(f.category) ? pieceName(f) : `${pieceName(f)}'s hob`;

/** The room a piece stands in: its declared room, else the first room whose floor holds the
 *  footprint's centre; `null` when none does. */
export function roomOf(f: RFurniture, ctx: Pick<LintContext, "rooms" | "roomRects">): RRoom | null {
  if (f.room !== undefined) {
    const r = ctx.rooms.find((x) => x.id === f.room);
    if (r) return r;
  }
  const c = pieceMid(f);
  return (
    ctx.rooms.find((r) => {
      const box = ctx.roomRects.get(r.id);
      return box !== undefined && pointInRoomBox(c, box);
    }) ?? null
  );
}

/** The reads that find a piece's room among these, 0 where every room stands on the storey floor. */
const OFF_FLOOR_READS = new WeakMap<readonly RRoom[], number>();

/**
 * The floor piece `f` stands on, in mm from the storey's: its room's `floor_offset`, 0 in no room. Two rooms with a
 * window between them can stand on two floors, and its sill is as high as it is from the floor the piece is on.
 * Reads the rooms, and has them paid for, only where one is off the storey floor.
 */
export function floorUnder(f: RFurniture, ctx: Pick<LintContext, "rooms" | "roomRects">, pay?: Pay): number {
  let reads = OFF_FLOOR_READS.get(ctx.rooms);
  if (reads === undefined) {
    reads = ctx.rooms.some((r) => floorOffsetOf(r) !== 0) ? pairReads(roomReads(ctx.rooms)) : 0;
    OFF_FLOOR_READS.set(ctx.rooms, reads);
  }
  if (reads === 0) return 0;
  pay?.(reads);
  const room = roomOf(f, ctx);
  return room ? floorOffsetOf(room) : 0;
}

/** A look at each room and at each corner of its outline. */
const roomReads = (rooms: readonly RRoom[]): number => rooms.reduce((n, r) => n + 2 + (r.poly?.length ?? 4), 0);

/** The sill of `w` above a floor that stands `floor` mm from the storey's. Below 0 where that floor is the higher. */
export const sillOver = (w: RWindow, floor: number): number =>
  floor === 0 ? sillAboveStorey(w) : atMicron(sillAboveStorey(w) - floor);

/** What {@link wcWorld} reads off a lint context. */
export type WcWorldSource = Pick<LintContext, "wallSegs" | "doors" | "openings" | "columns">;
type Pay = (steps: number) => void;

/**
 * The straight wall bodies a WC's side can meet: every straight segment with the span of each
 * door and cased opening it hosts cut out, so a pan beside a doorway is measured to the jamb, not
 * to wall that is not there (the seam `W_FURNITURE_WALL_COLLISION` subtracts too). A window is
 * not cut: the wall stands under its sill, at the height a pan's side is. Curved segments are
 * left out (their body is not a polygon here; {@link curvedNear} says when one is near).
 */
function cutSegments(src: WcWorldSource, pay?: Pay): WallSegment[] {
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
  pay?.(src.wallSegs.length + src.doors.length + src.openings.length);
  const openings = [...src.doors, ...src.openings];
  // The opening can reach half its width along any segment. The segment can reach
  // half its thickness plus the line tolerance across it. These boxes only prune
  // candidates. Keep the projections below, in source order, even on a sloping wall.
  pay?.(openings.length);
  const nearby =
    pay && openings.length > 0
      ? costedOverlapIndex(
          openings.map(({ at, width }) => {
            const r = Math.abs(width) / 2;
            return { minX: at.x - r, minY: at.y - r, maxX: at.x + r, maxY: at.y + r };
          }),
          (reads) => pay(Math.ceil(reads / RING_READS_PER_STEP)),
        )
      : undefined;
  const out: WallSegment[] = [];
  for (const s of src.wallSegs) {
    if (s.arc) continue;
    const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    if (len === 0) continue;
    const d = { x: (s.b.x - s.a.x) / len, y: (s.b.y - s.a.y) / len };
    const n = { x: -d.y, y: d.x };
    const voids: Array<[number, number]> = [];
    const pad = s.thickness / 2 + 1 + VERTEX_EPS;
    const ids = nearby?.({
      minX: Math.min(s.a.x, s.b.x) - pad,
      minY: Math.min(s.a.y, s.b.y) - pad,
      maxX: Math.max(s.a.x, s.b.x) + pad,
      maxY: Math.max(s.a.y, s.b.y) + pad,
    });
    pay?.(ids?.length ?? openings.length);
    const candidates = ids ? ids.map((i) => openings[i]!) : openings;
    for (const o of candidates) {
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
    pay?.(voids.length * (1 + Math.ceil(Math.log2(voids.length))));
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
 *  doorways cut out ({@link cutSegments}), every column with a size, and no door swing (a door clears
 *  by closing; `W_SWING_OBSTRUCTED` judges the leaf). */
export function wcWorld(furniture: readonly RFurniture[], src: WcWorldSource, pay?: Pay): DeclaredWorld {
  pay?.(furniture.length + pairReads(src.columns.length));
  return {
    furniture: furniture.filter((f) => cutPlaneLayer(f.category) === "body"),
    segments: cutSegments(src, pay),
    swings: [],
    columns: src.columns.filter(hasColumnBox),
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
  const boxes = strips.map(stripRect);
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
  let best = Math.min(
    minOf(corners.map((p) => distPointToArc(p, arc))),
    distPointToRect(arc.a, r),
    distPointToRect(arc.b, r),
  );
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

/** One side of a WC as measured: its strip and what stands in it (`by: null`: nothing within). */
export interface WcSide {
  strip: Strip;
  m: ReturnType<typeof measureStripToColumns>;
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
  world: DeclaredWorld,
  self: RFurniture,
  pay?: Pay,
): WcSides | null {
  const half = wcHalf(rect, turn);
  const depth = need - half;
  if (depth <= 0) return null;
  // A column is read by plain comparisons, so many of them cost a step together.
  pay?.(2 * (world.furniture.length + world.segments.length + pairReads(world.columns.length)));
  const [a, b] = wcStrips(rect, turn, depth);
  return {
    half,
    depth,
    sides: [
      { strip: a, m: measureStripToColumns(a, world, self) },
      { strip: b, m: measureStripToColumns(b, world, self) },
    ],
  };
}

/** A word that says a room is accessible: "Accessible WC", "Wheelchair WC", "Disabled toilet", 「无障碍卫生间」. */
const ACCESSIBLE = String.raw`(?:\b(?:accessible|wheelchair|disabled)\b|[无無]障[碍礙])`;
const ACCESSIBLE_RE = new RegExp(ACCESSIBLE, "i");

/** What may stand between two words of a negated run. */
const GAP = String.raw`[\s\-\u2010\u2011]`;

/**
 * The negations read before an accessible word, in the languages whose labels write one of {@link ACCESSIBLE}'s words
 * ("accessible" is French too): English `no`, `not`, `non`, `never`, `without`, `cannot`, `…n't`, `unsuitable` and
 * `inaccessible`; French `non`, `pas`, `sans`; German `kein` and its endings, `nicht`, `ohne`; Spanish `no`, `sin`;
 * Portuguese `não`, `sem`; Italian `non`, `senza`. Up to six of the small words after it may stand between: "not
 * suitable for wheelchair users", "no longer accessible", "does not have wheelchair access", "no access for wheelchair users".
 */
const NEGATION = String.raw`\b(?:non|not|no|never|without|cannot|[a-z]{2,6}n['’]t|unsuitable|inaccessible|pas|sans|kein(?:e[nmrs]?)?|nicht|ohne|sin|sem|n[aã]o|senza)\b(?:${GAP}+(?:an?|the|any|be|is|yet|currently|longer|fully|suitable|suited|adapted|designed|equipped|intended|meant|have|has|provide|provided|offer|include|used?|access|entry|entrance|for|to|by|with|as|of)\b){0,6}`;

/**
 * The Chinese ones, simplified or traditional: 非, 不, 不是, 无, 没, 没有, 未 or 缺, alone or with a verb of providing or
 * suiting between it and the word: 未设, 未设置, 不设, 没有配备, 未建, 未达, 不提供, 不具备, 不适合, 不符合, 不可作为, 无法作为. Any other word between
 * ends the negation, which is then of that word: 「无性别无障碍卫生间」 and 「不锈钢无障碍扶手」 are accessible.
 */
const NEGATION_ZH = String.raw`(?:非|不是?|[无無]|[没沒]有?|未|缺[少乏]?)(?:能[够夠]?|可以?|[法宜曾另单單][独獨]?)?(?:[设設][置有立计計]?|[建改][设設造成有]?[为為成]?|配[备備置有建]?|提供|具[备備有]|[适適][合用宜]|符合|[满滿]足|[达達][到成]?|[进進]行|[实實]施|[经經][过過]?|通[过過]|[考][虑慮]|包?含|支[持援]|[按依]|安[装裝]|[预預]留|[带帶]有?|[属屬]|用作|[作做用供][为為]?)?[于於]?(?:任何)?`;

/**
 * A negation and every accessible word that follows it with nothing between but a space, a hyphen or an "or":
 * "Non-accessible", "not wheelchair accessible", "No disabled or wheelchair access", 「非无障碍」, 「未设无障碍」.
 */
const NEGATED_RE = new RegExp(
  String.raw`(?:${NEGATION}|${NEGATION_ZH})(?:${GAP}*(?:\bn?or\b\s*)?${ACCESSIBLE})+`,
  "gi",
);

/**
 * Does a room's label say it is accessible? One of {@link ACCESSIBLE}'s words, as a whole word (so
 * "Inaccessible" is not one) and outside every negated run ({@link NEGATED_RE}): "Non-accessible store /
 * Wheelchair WC" is one. A negation written after the word (「无障碍：无」) is not read. The language has no `uses` word for it, so the label is what says it.
 */
export function labelSaysAccessible(label: string | undefined): boolean {
  return label !== undefined && ACCESSIBLE_RE.test(label.replace(NEGATED_RE, " "));
}

/** How far each side is looked along for a wall: past the figure, so the message can say how
 *  far the nearer wall is. */
export const SIDE_WALL_REACH_MM = 10_000;

/**
 * How far past its side the nearer side wall of pan `f` stands (`W_ACCESSIBLE_WC_SIDE_WALL`; `far` is null with
 * none in reach), against a `world` of walls only, or why it is not measured: the pan is more than twice the
 * figure `max` wide, or a wall beside it is curved.
 */
export function nearerSideWall(
  ctx: Pick<LintContext, "wallSegs">,
  world: DeclaredWorld,
  f: RFurniture,
  max: number,
): "wide-wc-pan" | "curved-wc-wall" | { half: number; far: { measured: number; by: Obstacle } | null } {
  const half = wcHalf(rectOf(f), f.rotate);
  // A pan more than twice the figure wide: no side wall can stand within the figure.
  if (half > max + VERTEX_EPS) return "wide-wc-pan";
  // A pan of exactly twice the figure is judged: a wall flush with its side is at the figure.
  const strips = wcStrips(rectOf(f), f.rotate, Math.max(0, max - half));
  if (curvedNear(ctx.wallSegs, strips)) return "curved-wc-wall";
  // Each side is looked along out to SIDE_WALL_REACH_MM, so a wall exactly at the figure is
  // found (a strip capped at the figure records nothing at its own depth) and the hint can
  // say how far the nearer wall is.
  let far: { measured: number; by: Obstacle } | null = null;
  for (const strip of strips) {
    const r = measureStrip({ ...strip, depth: SIDE_WALL_REACH_MM }, world, f);
    if (r.by !== null && (far === null || r.measured < far.measured)) far = { measured: r.measured, by: r.by };
  }
  return { half, far };
}

/** A side that is short: something stands in it nearer than the figure. */
export const isShort = (s: WcSide, depth: number): boolean => s.m.by !== null && s.m.measured < depth;

/** A window's band in its own frame: the centre of its span, the host's unit direction `d`
 *  and its normal `n`. */
export interface WindowBand {
  w: RWindow;
  c: Point;
  d: Point;
  n: Point;
  /** Its sill above the floor of the piece it is read for ({@link sillOver}). */
  sill: number;
}

/**
 * The windows a tall unit is judged against, as bands. A window with no host is
 * `W_WINDOW_OFF_WALL`'s; one whose sill is at or above a door head (2100 mm, `DOOR_HEAD`) is a
 * high window over full-height storage; one on a curved wall is not measured and `onCurved` is
 * told (the rule files the coverage skip). `floor` is the one the unit stands on ({@link floorUnder}).
 */
export function windowBands(windows: readonly RWindow[], floor: number, onCurved: () => void = () => {}): WindowBand[] {
  const out: WindowBand[] = [];
  for (const w of windows) {
    const s = w.host;
    const sill = sillOver(w, floor);
    if (s === null || sill >= DOOR_HEAD) continue;
    if (s.arc) {
      onCurved();
      continue;
    }
    const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    if (len === 0) continue;
    const d = { x: (s.b.x - s.a.x) / len, y: (s.b.y - s.a.y) / len };
    out.push({ w, c: w.at, d, n: { x: -d.y, y: d.x }, sill });
  }
  return out;
}

/** {@link windowBands} for one piece after another, worked out again only where the next stands on another floor. */
export function bandsByFloor(
  ctx: Pick<LintContext, "rooms" | "roomRects" | "windows">,
  pay?: Pay,
  onCurved?: () => void,
): (f: RFurniture) => readonly WindowBand[] {
  let last: { floor: number; bands: WindowBand[] } | undefined;
  return (f) => {
    const floor = floorUnder(f, ctx, pay);
    if (last?.floor !== floor) {
      if (last) pay?.(ctx.windows.length);
      last = { floor, bands: windowBands(ctx.windows, floor, onCurved) };
    }
    return last.bands;
  };
}

/** How a footprint covers a window: the length of the span it stands in front of, and the
 *  footprint's own extent along the host, both measured from the window's centre; and how deep
 *  across the host the covered part reaches into the band (`describe --facts clearances`). */
export interface WindowCover {
  covered: number;
  lo: number;
  hi: number;
  across: number;
  /** For an outline, distance to the host centreline within the window span. */
  nearest?: number;
}

/** A footprint as the window checks read it: a rectangle, or an outline's own ring. */
type Footprint = BBox | readonly Point[];
const ringOf = (f: Footprint): readonly Point[] => ("w" in f ? rectRing(f) : f);
/** The footprint `f` stands on. */
export const footprintOf = (f: HobSource): Footprint => f.poly ?? rectOf(f);

/**
 * Does footprint `r` stand in front of the window: overlap, with positive area, the window's span
 * along its host within `tol` of the host's centreline on either side? Exact on an axis-aligned
 * host (a unit direction of 0 or ±1). For an outlined unit, "against" counts only the
 * stretches within the wall allowance. A hob fact also needs the distance when it stands clear.
 */
export function windowCover(
  band: WindowBand,
  r: Footprint,
  tol: number,
  take: (steps: number) => boolean = () => true,
  measure: "front" | "against" | "hob" = "front",
): WindowCover | null {
  const { w, c, d, n } = band;
  if (!("w" in r) && !take(2 * r.length)) return null;
  const local = ringOf(r).map((p) => ({
    x: (p.x - c.x) * d.x + (p.y - c.y) * d.y,
    y: (p.x - c.x) * n.x + (p.y - c.y) * n.y,
  }));
  const front = { x: -w.width / 2, y: -tol, w: w.width, h: 2 * tol };
  const ls = local.map((p) => p.x);
  const extent = { lo: minOf(ls), hi: maxOf(ls) };
  const contact =
    measure === "front"
      ? undefined
      : {
          reach: measure === "against" ? w.host!.thickness / 2 + WALL_COLLISION_SLACK_MM : Infinity,
          nearest: Infinity,
        };
  const spans = "w" in r ? [] : outlineSpans(local, front, "x", take, contact ?? "full");
  if (spans === null) return null;
  if (contact && !("w" in r)) {
    if (spans.length === 0) return null;
    let covered = 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of spans) {
      covered += s.w;
      lo = Math.min(lo, s.y);
      hi = Math.max(hi, s.y + s.h);
    }
    return { ...extent, covered, across: hi - lo, nearest: contact.nearest };
  }
  const clipped = clipToRect(local, front);
  if (clipped.length < 3 || Math.abs(area2(clipped)) <= 1e-9) return null;
  const xs = clipped.map((p) => p.x);
  const ys = clipped.map((p) => p.y);
  const covered = spans.reduce((sum, s) => sum + s.w, 0) || maxOf(xs) - minOf(xs);
  return { ...extent, covered, across: maxOf(ys) - minOf(ys) };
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
 *
 * `body` is the unit the hob is set in, the one that stands against the wall: the footprint itself
 * for a cooking surface; for a hob drawn into a piece ({@link pieceHobCover}) the piece's footprint,
 * while the cover is the plate's.
 */
export function hobWindowCover(
  band: WindowBand,
  r: Footprint,
  tol: number,
  take?: (steps: number) => boolean,
  body: Footprint = r,
): WindowCover | null {
  // An outlined cooking surface or low unit is its own body. A rectangular
  // island's inset plate still uses the island itself for wall contact.
  if ("w" in body && hobNearHost(band, body) > band.w.host!.thickness / 2 + WALL_COLLISION_SLACK_MM) return null;
  const cover = "w" in body ? windowCover(band, r, tol, take) : windowCover(band, body, tol, take, "against");
  // A point-like contact must not produce a warning for zero whole millimetres.
  return cover && cover.covered >= 0.5 ? cover : null;
}

/**
 * Does the hob piece `f` cooks on ({@link hobRect}) stand under the window ({@link hobWindowCover})?
 * The span covered is the hob's (a stove's footprint, an island's drawn plate); the side against the
 * host is the piece's footprint, the unit standing at the wall, as a hob let into a worktop sits a
 * margin in from the wall the worktop stands against. `null` when `f` does not cook. For a stove the
 * two rectangles are one, so this is {@link hobWindowCover} of its footprint.
 */
export function pieceHobCover(
  band: WindowBand,
  f: HobSource,
  tol: number,
  take?: (steps: number) => boolean,
): WindowCover | null {
  const body = footprintOf(f);
  const hob = f.poly && isCookingSurface(f.category) ? body : hobRect(f);
  return hob === null ? null : hobWindowCover(band, hob, tol, take, body);
}

/**
 * This advice covers the two domestic beds drawn by drawBedFrame. Other symbols
 * such as bunk beds also draw a headboard but are outside its scope. The head is
 * the back of the symbol (glyphs-bedroom.ts). A glyph mirror leaves it in place
 * and the resolved turn includes any component reflection.
 */
export function bedHead(category: string, rect: BBox, rotate: number | undefined): Strip | null {
  return category === "bed" || category === "double_bed" ? stripOn(rect, backEdgeOfDeg(rotate), 0) : null;
}

/** ArchLang's own allowance along the wall for a jamb just inside the corner of the bed. */
const BED_HEAD_JAMB_ALLOWANCE_MM = 100;

/** Millimetres of the head against the opening, or zero within the allowance.
 *  Only straight hosts parallel to the head are measured. The bed stands on `floor` ({@link floorUnder}). */
export function windowBehindHead(head: Strip, w: RWindow, high: number, floor: number): number {
  const s = w.host;
  if (!s || s.category !== "exterior" || s.arc || sillOver(w, floor) >= high) return 0;
  const along = head.u.x === 0 ? "x" : "y";
  const across = head.u.x === 0 ? "y" : "x";
  if (s.a[across] !== s.b[across]) return 0;
  // Measure towards the head, to the near face of the host, allowing the same
  // drawing slack as a low unit against the glass, on either side of flush.
  const distance = (s.a[across] - head.face) * head.u[across];
  if (distance < 0 || Math.abs(distance - s.thickness / 2) > WALL_COLLISION_SLACK_MM) return 0;
  // Clip the jambs to the host segment. A window past a free end has no cut beyond it.
  const a = s.a[along];
  const b = s.b[along];
  const lo = Math.max(head.lo, Math.min(a, b), w.at[along] - w.width / 2);
  const hi = Math.min(head.hi, Math.max(a, b), w.at[along] + w.width / 2);
  const overlap = hi - lo;
  // Subtracting two fractional plan coordinates can leave roundoff at exactly 100 mm.
  const roundoff = 4 * Number.EPSILON * Math.max(Math.abs(lo), Math.abs(hi));
  return overlap > BED_HEAD_JAMB_ALLOWANCE_MM + roundoff ? overlap : 0;
}

/** Does this window reach the floor the piece stands on, or go below it? On a storey whose rooms all stand on its
 *  floor that is `sill 0`, which can only be authored: the default is 900 mm. */
export const isFloorLength = (b: Pick<WindowBand, "sill">): boolean => b.sill <= 0;

/** Does some window of the storey, on a curved wall or not, reach the floor a piece stands on ({@link isFloorLength})? */
export function floorLengthFor(
  ctx: Pick<LintContext, "rooms" | "roomRects" | "windows">,
  pay?: Pay,
): (f: RFurniture) => boolean {
  const lowest = minOf(ctx.windows.map(sillAboveStorey));
  return (f) => lowest <= floorUnder(f, ctx, pay);
}

/**
 * A piece the floor-length arm of `W_FURNITURE_OVER_WINDOW` reads. The catalogue holds no heights
 * and this needs none: nothing stands lower than a sill at the floor, so every piece at the cut
 * plane counts whatever its height. Not a rug or an overhead piece ({@link cutPlaneLayer}), neither
 * of which stands in front of the glass; not a tall unit, read against every window; not a cooking
 * surface, whose hob is its whole footprint, so every window it stands against is one its hob stands
 * under, which `W_HOB_UNDER_WINDOW` reports. A long `island`, which draws a hob plate into itself,
 * is one: its outline against the glass is read here, whether or not its plate is under that window
 * too (the hob rule then reports the plate as well; the two cover different spans).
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
  const ys = ringOf(r).map((p) => (p.x - c.x) * n.x + (p.y - c.y) * n.y);
  return ys.every((y) => y >= 0) || ys.every((y) => y <= 0) ? minOf(ys.map(Math.abs)) : 0;
}

// Like standingBefore for fronts, keep the two closest obstacles on each side of a standing
// pan. The context fixes the furniture list, cut walls and rules. A paste with another piece
// or another ruleset has its own context. Moving self then costs no scan of the other pieces.
const STANDING_WCS = new WeakMap<LintContext, { world: DeclaredWorld; sides: Map<RFurniture, WcSides | null> }>();

function standingWc(ctx: LintContext, wc: RFurniture, need: number, pay?: Pay): WcSides | null {
  let standing = STANDING_WCS.get(ctx);
  if (!standing) {
    standing = { world: wcWorld(ctx.furniture, ctx, pay), sides: new Map() };
    STANDING_WCS.set(ctx, standing);
  }
  const known = standing.sides.get(wc);
  if (known !== undefined) return known;
  const sides = measureWcSides(rectOf(wc), wc.rotate, need, standing.world, wc, pay);
  standing.sides.set(wc, sides);
  return sides;
}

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
  pay?: Pay,
): boolean {
  const need = ctx.rules.wcSideClearanceMm;
  pay?.(ctx.furniture.length);
  const others = ctx.furniture.filter((f) => f !== self);
  // The piece as it would stand: a moved piece keeps its reflection and its seats, which place an island's plate.
  const probe = {
    at: { x: fr.x, y: fr.y },
    size: { w: fr.w, h: fr.h },
    rotate,
    category,
    ...(self?._mirror ? { _mirror: true as const } : {}),
    ...(self?._seating ? { _seating: self._seating } : {}),
  } as RFurniture;
  const hob = hobRect(probe);
  if (need !== null) {
    if (isWc(category)) {
      const m = measureWcSides(fr, rotate, need, wcWorld(others, ctx, pay), probe, pay);
      if (m?.sides.some((s) => isShort(s, m.depth))) return false;
    }
    if (cutPlaneLayer(category) === "body") {
      const alone: ClearWorld = { furniture: [probe], segments: [], swings: [] };
      for (const wc of others) {
        if (!isWc(wc.category) || wc.poly) continue;
        const now = standingWc(ctx, wc, need, pay);
        if (now === null) continue;
        for (const s of now.sides) {
          const by = measureStrip(s.strip, alone, wc);
          const { measured, by: nearest, next } = s.m;
          const remaining = nearest?.kind === "furniture" && nearest.piece === self ? next : measured;
          if (by.by !== null && by.measured < now.depth && by.measured <= remaining) return false;
        }
      }
    }
  }
  const tol = ctx.rules.fixtureWallTolMm;
  const [tall, low] = [isTallUnit(category), isLowUnit(category)];
  const floor = ctx.windows.length > 0 && (tall || low || hob !== null) ? floorUnder(probe, ctx, pay) : 0;
  if (tall) {
    pay?.(ctx.windows.length);
    if (windowBands(ctx.windows, floor).some((b) => windowCover(b, fr, tol) !== null)) return false;
  }
  if (hob !== null) {
    pay?.(ctx.windows.length);
    if (windowBands(ctx.windows, floor).some((b) => pieceHobCover(b, probe, tol) !== null)) return false;
  }
  if (low) {
    pay?.(ctx.windows.length);
    if (windowBands(ctx.windows, floor).some((b) => isFloorLength(b) && lowUnitCover(b, fr, tol) !== null))
      return false;
  }
  // The hob-to-fridge gap (PS2.11e), both ways: a hob with a tall unit inside its landing, and a
  // tall unit standing inside a hob's.
  const landing = ctx.rules.hobLandingMm;
  if (landing !== null) {
    if (hob !== null) {
      const tall = others.filter((f) => isTallUnit(f.category));
      if (tall.length > 0 && hobSideGap(ctx, probe, tall, landing, pay) !== null) return false;
    }
    if (isTallUnit(category)) {
      for (const other of others) {
        if (cooksOn(other) && hobSideGap(ctx, other, [probe], landing, pay) !== null) return false;
      }
    }
  }
  return true;
}

/** What {@link hobSideGap} reads off a lint context: the walls, with their doorways cut out. */
export type HobWorldSource = WcWorldSource;

/**
 * The nearest tall unit standing inside either side strip of the hob piece `f` cooks on
 * ({@link hobRect}: a cooking surface's footprint, an island's drawn plate), `need` deep, and its
 * gap from the hob's side face, or `null` when neither side has one or `f` does not cook
 * (`W_HOB_FRIDGE_GAP` and the placement check above read this one measure). The sides are the two
 * edges beside the piece's back (its `rotate`; an island's plate keeps the island's back). Each
 * strip runs along the hob's wall line over the hob's depth, so only a unit beside it on its run is read, and is measured against the
 * straight wall bodies as well ({@link cutSegments}, doorways and openings cut out), so a fridge
 * behind a partition is not beside the hob: the wall is the nearer obstacle and is not this
 * measure's. Rooms do not enter it: across an `open between` join there is no wall, and a dining
 * room's fridge 100 mm from the kitchen's hob is as close as one in the kitchen. Equal gaps on the
 * two sides keep the unit first in source order (`tall`'s order), so the reading does not depend
 * on which side a turn of the frame lists first. A cooking surface drawn by its outline has no back, so no sides.
 */
export function hobSideGap(
  src: HobWorldSource,
  f: RFurniture,
  tall: readonly RFurniture[],
  need: number,
  pay?: Pay,
): { piece: RFurniture; gap: number } | null {
  const mine = tall.filter((t) => t !== f);
  const rect = hobRect(f);
  if (mine.length === 0 || rect === null || f.poly) return null;
  const world: ClearWorld = { furniture: mine, segments: cutSegments(src, pay), swings: [] };
  pay?.(2 * (mine.length + world.segments.length));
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
