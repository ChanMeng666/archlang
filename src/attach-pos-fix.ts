/** Only a caller offering edits needs to search the run and verify a printed position. */
import type { OpeningAttach, Point } from "./ast.js";
import { percentOf } from "./attach.js";
import { refusedArcs, straightTrack } from "./wall-clauses.js";
import type { FixSuggestion } from "./diagnostics.js";
import { tryChargeAdvice } from "./expr.js";
import { segmentLength, segmentPointAlong, type WallSegment } from "./geometry.js";
import { continuousHost } from "./fix-producers.js";
import { jambsFit } from "./geometry/arc.js";
import {
  alongHost,
  clearAt,
  halfOn,
  keepOuts,
  nearestClear,
  type Panel,
  panelOf,
  type Standing,
  type Stretch,
} from "./host-spot.js";
import type { RColumn, RDoor, ResolvedElement, ROpening, RRoom, RWall, RWindow } from "./ir.js";
import { fmt3 as numStr } from "./num-format.js";
import type { JunctionSpan } from "./opening-junctions.js";
import { meetingWalls, wallPoints, type RelationCtx } from "./opening-run.js";

/** An internal resolver service. A read-only preview has no edit clients. None of it is declared on `ResolveCtx`,
 *  so a plugin's own context lacks it: the search past a wall's end comes to its caller as {@link Move} instead. The
 *  positions a refused relational opening is offered there are checked as the embed's are: against the walls that
 *  refuse one, and not against `obstacles`. Their edits always wait for a person. */
export interface PositionAdvice {
  attachPosFix?: PositionFix;
  jambs?: RelationCtx["jambs"];
  /** The statements of the group being resolved, and what each has come to. */
  entries?: Entries;
  /** The columns the group sees, its own and its placed components', once all have resolved (`columnsSeen`,
   *  `./ir/groups.ts`), or undefined when `pay` refuses the read. */
  columns?: ColumnsSeen;
  /** Does the storey write a column at all? Without one nothing waits for them, and nothing is charged. */
  hasColumns?(): boolean;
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

/** What the resolver hands the answer to `ResolveCtx.diagWithOpenings`, after the two arguments that type declares
 *  (card RM9.822): the search for the fix, `false` where the statement draws several elements, and the columns the
 *  opening's group sees ({@link PositionAdvice.columns}). */
export type Move = [search: PositionFix | false | undefined, columns: ColumnsSeen | undefined];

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

/** What a checked search adds (`./wall-advice.ts`). */
export interface WallChecks {
  /** The stretches of `host` taken by walls {@link keepOuts} does not read, and by a vertex a pocket door's `panel`
   *  may not pass, or null past the allowance. */
  bodies(host: WallSegment, all: readonly WallSegment[], walls: readonly RWall[], panel: Panel): Stretch[] | null;
  /** What to add to an edit's title for a column in front of a door or doorway standing at `at`. */
  front(o: Doorway, at: Point, run: WallSegment, columns: ColumnsSeen | undefined): string;
  /** What to add to it where another wall meets `wall` between its ends: the position then chooses the rooms. */
  choice(wall: RWall, segs: readonly WallSegment[], all: readonly WallSegment[]): string;
}

/** {@link PositionAdvice.columns}. */
export type ColumnsSeen = (pay: (steps: number) => boolean) => readonly RColumn[] | undefined;

/** A group's statements, as far as they are resolved. */
type Entries = readonly { resolved?: ResolvedElement; frame?: object }[];

/** What shows which wall the author of an off-wall opening meant (`./wall-advice.ts`). */
export interface Meant {
  /** The wall the statement names, or empty. */
  ref: string;
  /** Every room its group sees, those of placed components included. */
  rooms: readonly RRoom[];
  /** It is written in a placed component, which does not see the rooms around it. */
  placed: boolean;
}

/** What {@link WallChecks.front} needs to know of an opening. */
export type Doorway = Pick<RDoor | RWindow | ROpening, "kind" | "width"> & Pick<Standing, "doorKind">;

/** Ends the title of an edit nothing has checked so, which a person then confirms. */
export const UNCHECKED = ", not checked for a wall or a column in the way";

/** Does `p` stand between the ends of this straight segment? */
function on(s: WallSegment, p: Point): boolean {
  const along = alongHost(s, p);
  return along !== undefined && along >= 0 && along <= segmentLength(s);
}

/** How many grid steps further in a position is tried, when the one found reads back off by a snap. */
const SPOT_TRIES = 3;

/**
 * The fix for `E_ATTACH_POS_RANGE`: the position nearest the end the author ran past at which the
 * opening fits (RM9.564), written over the clause's own span. It keeps the nib to every wall that
 * meets the run, a door's nib to a corner, a mullion to the `others` that stand on it, and a pocket
 * door's run, on the straight run at the wall's end: turning the corner would put the opening on another side. None when
 * nothing there fits, and none on a wall that hosts nothing (coming down, or voided by an `open
 * between`). Where a leaf swings is not judged. Machine-applicable: the printed text is read back and
 * checked where it lands. With `checks`, no wall of theirs is in the way, and where a column of the opening's group
 * is, or another wall meets this one between its ends, the title says so and a person confirms it.
 */
export function attachPosFix(
  f: OutOfRange,
  others: readonly Standing[],
  columns: ColumnsSeen | undefined,
  checks?: WallChecks,
): { code: "E_ATTACH_POS_RANGE"; fixes: FixSuggestion[]; stands: Standing } | undefined {
  const { attach, wall, segs, total, past, rel } = f;
  // A wall that comes down or is not built hosts nothing, and what stands on a placed component's
  // wall is not all known here.
  if (!attach.span || !(f.width > 0) || wall.status === "demolish" || wall._instance !== undefined) return undefined;
  if (wall._derived?.open) return undefined;
  const end = segs.at(past ? -1 : 0);
  // A vertex on a straight run ends nothing: a wall that meets the run past it is as near.
  const host = end && continuousHost(end, segs, false);
  const half = host && halfOn(host, f.width, f.parallel);
  if (!host || half === undefined) return undefined;
  const refused = refusedArcs.get(wall.points);
  if ((host.arc || refused) && straightTrack(rel.leaf?.doorKind)) return undefined;
  if (refused && f.parallel && !jambsFit(refused, f.width, wall.thickness, "parallel")) return undefined;
  const points = 1 + wallPoints(rel.walls);
  if (!tryChargeAdvice(rel.walls.length + 7 * points + others.length)) return undefined;
  const { segs: all, voided } = meetingWalls(rel);
  const panel = panelOf({ ...rel.leaf, width: f.width });
  const bodies = checks ? checks.bodies(host, all, rel.walls, panel) : [];
  if (!bodies) return undefined;
  const outs = [...keepOuts(host, all, voided, f.door, others, panel, f.parallel), ...bodies];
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
      const kind = f.door ? "door" : f.parallel ? "opening" : "window";
      const note = checks
        ? checks.front({ ...rel.leaf, kind, width: f.width }, p, host, columns) + checks.choice(wall, segs, all)
        : UNCHECKED;
      const fix: FixSuggestion = {
        title: `move it to ${at}, the nearest position where it fits${note}`,
        applicability: note ? "maybe-incorrect" : "machine-applicable",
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
          host: host.arc ? end : (segs.find((s) => !s.arc && on(s, p)) ?? end),
        },
      };
    }
    c = nearestClear(c + dir * step, half, outs, dir, step, -before);
  }
  return undefined;
}

/** The two searches a resolution is handed: the fix for a position past the wall's end, and the last word on
 *  attaching an opening that was off its wall, by the title it adds to the edit: `null` refuses the place. `meant`
 *  is absent where the edit already waits for a person. */
export type PositionFix = ((
  f: OutOfRange,
  others: readonly Standing[],
  columns?: ColumnsSeen,
) => ReturnType<typeof attachPosFix>) & {
  stands(
    o: RDoor | RWindow | ROpening,
    at: Point,
    half: number,
    run: WallSegment,
    all: readonly WallSegment[],
    walls: readonly RWall[],
    columns: ColumnsSeen | undefined,
    meant?: Meant,
  ): string | null;
  /** What stands in the run of a straight `host`, or before it, that the refusal of a relational opening does
   *  not read (RM9.951). In the host's own coordinates, or null past the allowance. Absent: nothing is looked for. */
  obstacles?: {
    /** The walls `lint` reports there. */
    walls(host: WallSegment, all: readonly WallSegment[], walls: readonly RWall[]): JunctionSpan[] | null;
    /** The columns in the way of `o`. */
    columns(o: Doorway, host: WallSegment, seen: ColumnsSeen): JunctionSpan[] | null;
  };
  /** The same for a plan that was not read whole: a statement or an import was refused. It may have held the wall an
   *  opening was written for, so the walls that were read show nothing and a person confirms (RM9.992). */
  unread?: PositionFix;
  /** What tells its results apart in a memo key: one that looks for nothing in the way has other edits. */
  key: string;
};

/** Both as the playground's page has them before its editor loads: every edit waits for review. */
export const POSITION_ADVICE: PositionFix = Object.assign(
  (...[f, others]: Parameters<PositionFix>) => attachPosFix(f, others, undefined),
  {
    stands: () => UNCHECKED,
    key: "|unchecked",
  },
);
