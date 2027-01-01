/** Only a caller offering edits needs to search the run and verify a printed position. */
import type { OpeningAttach, Point } from "./ast.js";
import { percentOf, refusedArcs, straightTrack } from "./attach.js";
import type { FixSuggestion } from "./diagnostics.js";
import { tryChargeAdvice } from "./expr.js";
import { segmentLength, segmentPointAlong, type WallSegment } from "./geometry.js";
import { jambsFit } from "./geometry/arc.js";
import { alongHost, clearAt, halfOn, keepOuts, nearestClear, panelOf, type Standing } from "./host-spot.js";
import type { RWall } from "./ir.js";
import { fmt3 as numStr } from "./num-format.js";
import { meetingWalls, wallPoints, type RelationCtx } from "./opening-relation.js";

/** An internal resolver service. A read-only preview has no edit clients. */
export interface PositionAdvice {
  attachPosFix?: typeof attachPosFix;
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
  const outs = keepOuts(host, all, voided, f.door, others, panelOf({ ...rel.leaf, width: f.width }), f.parallel);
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
