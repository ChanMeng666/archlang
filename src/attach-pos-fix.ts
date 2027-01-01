/** Only a caller offering edits needs to search the run and verify a printed position. */
import { connectorConnection, connectorFaces } from "./analyze/connectors.js";
import { DEFAULT_TOL, pointInRoomBox, pointOnRoomEdge, roomBox, type RoomBox } from "./analyze/rooms.js";
import type { OpeningAttach, Point } from "./ast.js";
import { percentOf, refusedArcs, straightTrack } from "./attach.js";
import type { FixSuggestion } from "./diagnostics.js";
import { DIAGNOSTIC_STEPS, tryChargeAdvice } from "./expr.js";
import { segmentDirAt, segmentLength, segmentPointAlong, type WallSegment } from "./geometry.js";
import { jambsFit } from "./geometry/arc.js";
import {
  alongHost,
  clearAt,
  halfOn,
  keepOuts,
  nearestClear,
  panelOf,
  type Standing,
  type Stretch,
} from "./host-spot.js";
import type { RDoor, ResolvedElement, ROpening, RRoom, RWall, RWindow } from "./ir.js";
import { pointAt } from "./algebra/coordinates.js";
import { convexMeet, rectRing } from "./geometry/polygon.js";
import { DOORWAY_LANDING_MM, openBoundaryIds, requiredOpeningNib, standingJunctionSpans } from "./opening-junctions.js";
import { wallBodies, wallBodySpans } from "./wall-bodies.js";
import { fmt3 as numStr } from "./num-format.js";
import { meetingWalls, wallPoints, type RelationCtx } from "./opening-relation.js";

/** An internal resolver service. A read-only preview has no edit clients. */
export interface PositionAdvice {
  attachPosFix?: typeof POSITION_ADVICE;
  jambs?: RelationCtx["jambs"];
  measureOpening?: typeof import("./opening-measure.js").measureOpening;
}

/** What the fix for `E_ATTACH_POS_RANGE` needs to know of the opening and its wall. */
interface OutOfRange {
  attach: OpeningAttach;
  wall: RWall;
  segs: readonly WallSegment[];
  total: number;
  /** Past the wall's end, or before its start. */
  past: boolean;
  unit: "percent" | "mm";
  door: boolean;
  parallel: boolean;
  width: number;
  rel: RelationCtx;
}

/** Walk a printed whole-wall station back onto a particular run. The
 * attachment fix and topology suggestions both verify the snapped result.
 * The unclamped offset tells a caller when rounding selected a different run. */
export function printedAttachment(
  host: WallSegment,
  before: number,
  total: number,
  text: string,
  percent: boolean,
  snap: (p: Point) => Point,
) {
  const value = Number(text);
  const offset = (percent ? percentOf(total, value) : value) - before;
  const length = segmentLength(host);
  return { offset, length, at: snap(segmentPointAlong(host, Math.min(Math.max(offset, 0), length))) };
}

/** Advice steps {@link bodiesOn} is charged for a segment: two passes to list it and up to 40 reads of a curve. */
const BODY_STEPS = 4;

/** Advice steps {@link wallIsMeant} is charged for a room's corner: first whether the point is in the room or on
 *  its edge, then, for an edit that still stands, the reads of both faces of the wall at three stations. */
const POINT_STEPS = 2;
const FACE_STEPS = 6;

const afford = (steps: number): boolean => steps <= DIAGNOSTIC_STEPS || tryChargeAdvice(steps);

/** The nib kept to each wall `keepOuts` does not read on a straight host: one standing against it on its cap, or
 *  a curve passing it part-way along (`./wall-bodies.ts`). The ends are not settled yet, so every one is asked. */
function bodiesOn(host: WallSegment, all: readonly WallSegment[], voided: ReadonlySet<string>): Stretch[] {
  const need = requiredOpeningNib(host.thickness);
  return wallBodySpans(
    host,
    wallBodies(all, voided, () => true),
    standingJunctionSpans(host, all, voided),
  ).flatMap((j) => (j.foot === undefined ? [] : [{ lo: j.lo - need, hi: j.hi + need }]));
}

/** The rooms whose bounding box comes within `reach` of `p`, each corner of theirs charged `steps`. None when they
 *  cannot be paid for. The caller has paid for the list. */
function boxesNear(rooms: readonly RRoom[], p: Point, reach: number, steps: number): Map<string, RoomBox> | undefined {
  const boxes = new Map<string, RoomBox>();
  let corners = 0;
  for (const r of rooms) {
    const { at, size } = r;
    if (p.x < at.x - reach || p.x > at.x + size.w + reach || p.y < at.y - reach || p.y > at.y + size.h + reach)
      continue;
    boxes.set(r.id, roomBox(r));
    corners += r.poly?.length ?? 4;
  }
  return afford(steps * corners) ? boxes : undefined;
}

/** What a title says when the author, not the geometry, has to say which wall was meant. */
const WHICH_WALL = ", if that is the wall you meant";

/**
 * Does the source show that an opening written at `from`, off every wall, belongs on the wall it would land on
 * at `at` (RM9.915)? The nearest wall alone shows nothing: the opening's own wall may have been moved or deleted,
 * and how far away it is cannot tell a slip of the pen from that. Two things do:
 *
 * - its `wall <ref>` matches this one wall, by id or as the only wall of its category; or
 * - it stands on the boundary of exactly two rooms, and the wall divides the same two.
 *
 * Either way every room `from` stands in or on must be one the opening joins once attached, so it never leaves
 * its room, and an opening between two rooms never becomes one to the outside. Two such rooms must be what the
 * wall's two faces show. Where a face shows no floor, or the floors of two rooms, what the opening joins is read
 * off the edges near it, which a wall across the end of a missing partition touches too. `rooms` holds those of
 * placed components. Out of steps, nothing is shown.
 */
function wallIsMeant(
  o: RDoor | RWindow | ROpening,
  at: Point,
  run: WallSegment,
  ref: string,
  walls: readonly RWall[],
  rooms: readonly RRoom[],
): boolean {
  if (!afford((ref ? walls.length : 0) + 2 * rooms.length)) return false;
  const named =
    !!ref && walls.filter((w) => w.status !== "demolish" && (w.id === ref || w.category === ref)).length === 1;
  const from = boxesNear(rooms, o.at, DEFAULT_TOL, POINT_STEPS);
  if (!from) return false;
  let edges = 0;
  const near: string[] = [];
  for (const [id, box] of from) {
    const on = pointOnRoomEdge(o.at, box, DEFAULT_TOL);
    if (on) edges++;
    if (on || pointInRoomBox(o.at, box)) near.push(id);
  }
  if (near.length > 2 || (!named && (edges !== 2 || near.length !== 2))) return false;
  // Further than the opening's own width and the wall's reach, a room's floor and edges are not read.
  const boxes = boxesNear(rooms, at, o.width + run.thickness + DEFAULT_TOL, FACE_STEPS);
  if (!boxes) return false;
  const c = { at, host: run, width: o.width };
  const faces = connectorFaces(c, boxes, undefined, DEFAULT_TOL);
  if (!faces || faces.some((f) => f.cover.length > 1)) return false;
  if (near.length === 2 && !faces.every((f) => f.cover.length === 1 && near.includes(f.cover[0]!.id))) return false;
  const { between, ambiguous } = connectorConnection(c, boxes, DEFAULT_TOL, "probe", undefined, faces);
  return !ambiguous && near.every((id) => between.includes(id));
}

/**
 * The last word on attaching an opening `o` whose point was off its wall at `at`, `half` its length either way
 * along `run` (RM9.704): `null` where a wall stands in the way, and a note for the edit's title, which a person
 * then confirms, where a column of the group stands in the doorway's approach, the steps to look ran out, or
 * nothing shows that this is the wall the author meant ({@link wallIsMeant}). Empty where none does. `ref` is the
 * wall the statement names, and `undefined` where the edit already waits for a person. A column a placed
 * component draws is not in the group, and is not seen; its `rooms` are.
 */
const stands = (
  o: RDoor | RWindow | ROpening,
  at: Point,
  half: number,
  run: WallSegment,
  all: readonly WallSegment[],
  walls: readonly RWall[],
  own: readonly ResolvedElement[],
  rooms: readonly RRoom[],
  ref?: string,
): string | null => {
  const cost = BODY_STEPS * all.length + own.length;
  if (cost > DIAGNOSTIC_STEPS && !tryChargeAdvice(cost)) return ", not checked for a wall or a column in the way";
  const c = alongHost(run, at);
  if (!run.arc && (c === undefined || !clearAt(c, half, bodiesOn(run, all, openBoundaryIds(walls))))) return null;
  const which = ref === undefined || wallIsMeant(o, at, run, ref, walls, rooms) ? "" : WHICH_WALL;
  if (o.kind === "window" || (o.kind === "door" && o.doorKind === "garage")) return which;
  const d = segmentDirAt(run, at);
  const corner = (x: number, y: number): Point => pointAt(at.x + d.x * x - d.y * y, at.y + d.y * x + d.x * y);
  const w = o.width / 2;
  // A leaf swings as far out as it is wide.
  const deep = Math.max(DOORWAY_LANDING_MM, o.width) + run.thickness / 2;
  const landing = [corner(-w, -deep), corner(w, -deep), corner(w, deep), corner(-w, deep)];
  return own.some((e) => e.kind === "column" && convexMeet(landing, rectRing({ ...e.at, ...e.size })))
    ? `, where a column stands in front of it${which}`
    : which;
};

/** How many grid steps further in a position is tried, when the one found reads back off by a snap. */
const SPOT_TRIES = 3;

/**
 * The fix for `E_ATTACH_POS_RANGE`: the position nearest the end the author ran past at which the
 * opening fits (RM9.564), written over the clause's own span. It keeps the nib to every wall that
 * meets the run, a door's nib to a corner, a mullion to the `others` that stand on it, and a pocket
 * door's run, on the wall's end segment alone: turning the corner would put the opening on another side. None when
 * nothing there fits, and none on a wall that hosts nothing (coming down, or voided by an `open
 * between`). Where a leaf swings is not judged. Machine-applicable: the printed text is read back and
 * checked where it lands.
 */
export function attachPosFix(
  f: OutOfRange,
  others: readonly Standing[],
): { code: "E_ATTACH_POS_RANGE"; fixes: FixSuggestion[]; stands: Standing } | undefined {
  const { attach, wall, segs, total, past, rel } = f;
  // A wall that comes down or is not built hosts nothing, and what stands on a placed component's
  // wall is not all known here.
  if (!attach.span || !(f.width > 0) || wall.status === "demolish" || wall._instance !== undefined) return undefined;
  if (wall._derived?.open) return undefined;
  const host = segs.at(past ? -1 : 0);
  const half = host && halfOn(host, f.width, f.parallel);
  if (!host || half === undefined) return undefined;
  const refused = refusedArcs.get(wall.points);
  if ((host.arc || refused) && straightTrack(rel.leaf?.doorKind)) return undefined;
  if (refused && f.parallel && !jambsFit(refused, f.width, wall.thickness, "parallel")) return undefined;
  const points = 1 + wallPoints(rel.walls);
  if (!tryChargeAdvice(rel.walls.length + 7 * points + others.length)) return undefined;
  const { segs: all, voided } = meetingWalls(rel);
  if (!tryChargeAdvice(BODY_STEPS * all.length)) return undefined;
  const outs = [
    ...keepOuts(host, all, voided, f.door, others, panelOf({ ...rel.leaf, width: f.width }), f.parallel),
    ...bodiesOn(host, all, voided),
  ];
  const len = segmentLength(host);
  const before = past ? total - len : 0;
  const step = rel.grid > 0 ? rel.grid : 1;
  const dir = past ? -1 : 1;
  let c = nearestClear(past ? len : 0, half, outs, dir, step, -before);
  for (let i = 0; i < SPOT_TRIES && c !== undefined; i++) {
    // A percentage prints to three decimals: rounded away from the end, so it never lands nearer it.
    const pct = ((before + c) / total) * 100;
    const text =
      f.unit === "mm"
        ? numStr(before + c)
        : numStr((past ? Math.floor(pct * 1000 + 1e-6) : Math.ceil(pct * 1000 - 1e-6)) / 1000);
    const { at: p } = printedAttachment(host, before, total, text, f.unit === "percent", rel.snapPt);
    const lands = alongHost(host, p);
    if (lands !== undefined && clearAt(lands, half, outs)) {
      const at = f.unit === "mm" ? text : `${text}%`;
      const fix: FixSuggestion = {
        title: `move it to ${at}, the nearest position where it fits`,
        applicability: "machine-applicable",
        fixId: "attach-pos-range",
        edits: [{ span: attach.span, newText: `on ${attach.wall} at ${at}` }],
      };
      return {
        code: "E_ATTACH_POS_RANGE",
        fixes: [fix],
        stands: {
          ...rel.leaf,
          ...(host.arc && f.parallel ? { jambs: "parallel" as const } : {}),
          at: p,
          width: f.width,
          host,
        },
      };
    }
    c = nearestClear(c + dir * step, half, outs, dir, step, -before);
  }
  return undefined;
}

/** Both searches as the one service a resolution is handed: the fix for a position past the wall's end, and the
 *  last word on the edit for an opening off its wall. */
export const POSITION_ADVICE = Object.assign(attachPosFix, { stands });
