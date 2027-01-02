/**
 * The `doors`, `windows` and `openings` lists of a `describe()` summary: {@link doorSummaries},
 * {@link windowSummaries}, {@link openingSummaries}. Moved out of `summarize`; each keeps element order.
 *
 * Pure; charges nothing to the step meter.
 */

import type { StepStop } from "../lint/plan-steps.js";
import type { Point } from "../ast.js";
import type { RDoor, ROpening, RWindow } from "../ir.js";
import { headAboveStorey, sillAboveStorey } from "../opening-floor.js";
import { relationText } from "../opening-run.js";
import { connectorConnection, type RoomBox } from "../analyze.js";
import { reportedSpaces } from "../analyze/access-graph.js";
import { roomsOfWindow } from "../analyze/connector-facts.js";
import { mainRoom } from "../analyze/frontage.js";
import type { WallSegment } from "../geometry.js";
import { openingFacing, toCompass } from "../site.js";
import { atMicron } from "../datum.js";
import { fmt3 } from "../num-format.js";
import type { ClearDepthRun } from "./lift-depth.js";
import type { LiftHeadroom } from "./lift-headroom.js";
import type { DoorSummary, OpeningSummary, WindowSummary } from "./types.js";

/** Spreadable {@link DoorSummary.centreline_at}: the resolved point of an opening placed `between`. */
function centrelineAt(o: RDoor | ROpening): { centreline_at?: Point } {
  return o._relation?.between ? { centreline_at: { x: Number(fmt3(o.at.x)), y: Number(fmt3(o.at.y)) } } : {};
}

/** One summary per door. `heights` is the plan's vertical-datum gate (`ir._heightsAuthored`), `floor` the
 *  storey's level, as the `stairs` fact measures it, `clear` and `headroom` the depths and the heights
 *  measured for the doors that write `lift`. */
export function doorSummaries(
  doorEls: readonly RDoor[],
  roomRects: Map<string, RoomBox>,
  tol: number,
  heights: boolean | undefined,
  floor: number,
  clear: ClearDepthRun["done"],
  headroom: ReadonlyMap<RDoor, LiftHeadroom>,
): DoorSummary[] {
  return doorEls.map((d) => {
    const { between, straddles } = connectorConnection(d, roomRects, tol);
    return {
      id: d.id,
      ...(d._instance !== undefined ? { instance: d._instance } : {}),
      between: reportedSpaces(between),
      ...(straddles ? { straddles } : {}),
      width: d.width,
      ...(d.leaf !== undefined ? { leaf: d.leaf } : {}),
      ...(d.clearOpening !== undefined ? { clear_opening: d.clearOpening } : {}),
      ...(d._relation ? { relation: relationText(d._relation) } : {}),
      ...(d.doorKind !== undefined ? { kind: d.doorKind } : {}),
      ...(d.slide === "both" ? { slide: "both" as const } : {}),
      ...(d.lift
        ? {
            lift: {
              kind: d.lift.kind,
              ...(d.lift.rises !== undefined ? { rises_mm: atMicron(d.lift.rises) } : {}),
              overhead_depth_mm: atMicron(d.lift.depth),
              ...clear.get(d),
              ...headroom.get(d),
            },
          }
        : {}),
      ...(d._reveal?.off !== undefined ? { reveal: revealFacts(d) } : {}),
      ...(d.on ? { on: { ...d.on } } : {}),
      ...(heights && d.sill !== undefined
        ? { sill: atMicron(d.sill), head: atMicron(d.head), level: atMicron(floor + d.sill) }
        : heights
          ? { head: headAboveStorey(d) }
          : {}),
      ...centrelineAt(d),
    };
  });
}

/** The depths of a settled frame, for `describe()`: from the named face, the frame, and what is left behind it. */
function revealFacts(o: RWindow | RDoor): WindowSummary["reveal"] {
  const r = o._reveal;
  if (!o.host || r?.off === undefined) return undefined;
  const round = (v: number): number => Math.max(0, atMicron(v));
  const mm = r.mm ?? (o.host.thickness - r.frame) / 2;
  return {
    ...(r.from !== undefined ? { from: r.from } : {}),
    mm: round(mm),
    frame_mm: round(r.frame),
    far_mm: round(o.host.thickness - mm - r.frame),
    ...(r.drawn ? {} : { frame_default: true as const }),
  };
}

/**
 * One summary per window. `segs` is the storey's lazily-built wall segments (read only for a window
 * on an arc edge); `outdoors` says which rooms are open to the sky; `planCenter` and `northTurns` are
 * the facing inputs `summarize` computes once. With `omitted`, the count that stopped this very reading,
 * no window is given a room and the facing is its wall's alone, which takes no metered step.
 */
export function windowSummaries(
  windowEls: readonly RWindow[],
  roomRects: Map<string, RoomBox>,
  tol: number,
  heights: boolean | undefined,
  planCenter: Point,
  northTurns: 0 | 1 | 2 | 3,
  segs: () => WallSegment[],
  outdoors?: (id: string) => boolean,
  omitted?: StepStop,
): WindowSummary[] {
  return windowEls.map((w) => {
    const { ids, edge } = omitted ? { ids: [], edge: false } : roomsOfWindow(w, roomRects, tol, segs);
    const room = mainRoom(w, ids, roomRects, tol, outdoors) ?? null;
    // The facing is asked of a room whose edge the window is on, never of one only the shape of an
    // arc gives it (PS0.12).
    const box = edge && room !== null ? roomRects.get(room)! : null;
    const facingPage = openingFacing(w, box, planCenter, roomRects, tol);
    return {
      id: w.id,
      ...(w._instance !== undefined ? { instance: w._instance } : {}),
      room,
      ...(omitted ? { room_omitted: omitted } : {}),
      width: w.width,
      ...(w._relation ? { relation: relationText(w._relation) } : {}),
      ...(w.windowKind !== undefined ? { kind: w.windowKind } : {}),
      ...(w._corner?.with !== undefined ? { corner_with: w._corner.with } : {}),
      facing: toCompass(facingPage, northTurns),
      ...(northTurns !== 0 ? { facingPage } : {}),
      ...(heights
        ? {
            sill: sillAboveStorey(w),
            ...(w._sillAuthored ? {} : { sill_default: true as const }),
            head: headAboveStorey(w),
          }
        : {}),
      ...(w._reveal?.off !== undefined ? { reveal: revealFacts(w) } : {}),
    };
  });
}

/** One summary per `opening`. */
export function openingSummaries(
  openingEls: readonly ROpening[],
  roomRects: Map<string, RoomBox>,
  tol: number,
  heights: boolean | undefined,
): OpeningSummary[] {
  return openingEls.map((o) => {
    const { between, straddles } = connectorConnection(o, roomRects, tol);
    return {
      id: o.id,
      ...(o._instance !== undefined ? { instance: o._instance } : {}),
      between: reportedSpaces(between),
      ...(straddles ? { straddles } : {}),
      width: o.width,
      ...(o._relation ? { relation: relationText(o._relation) } : {}),
      ...(heights ? { head: headAboveStorey(o) } : {}),
      ...centrelineAt(o),
    };
  });
}
