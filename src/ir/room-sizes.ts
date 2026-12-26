/**
 * The second line of a rectangular room's stamp (`dims auto rooms clear`).
 * The step meter pays for the storey scans, cuts, open lengths, coverage sorts
 * and stamps. wallScan and roomWallCuts meter their own searches.
 */
import type { Diagnostic } from "../diagnostics.js";
import { chargeSteps, DIAGNOSTIC_STEPS } from "../expr.js";
import { mergedLength } from "../geometry/rect.js";
import { halfOf, roomWallCuts, wallScan, type WallScan } from "../keep.js";
import { fmtHalfLattice } from "../num-format.js";
import { sortSteps } from "../room-tiling.js";
import type { ResolvedElement, RRoom, RWall } from "./types.js";

type Interval = [number, number];
type Run = Pick<WallScan["straight"][number], "vertical" | "c" | "half" | "lo0" | "hi0">;

/** The two candidate faces. A wall inside the room splits its floor. */
function betweenFaces(lo: number, hi: number, cuts: readonly Interval[]): Interval | undefined {
  let left = lo;
  let right = hi;
  for (const [a, b] of cuts) {
    if (a <= lo) left = Math.max(left, b);
    else if (b >= hi) right = Math.min(right, a);
    else return undefined;
  }
  return left > lo && right < hi && left < right ? [left, right] : undefined;
}

/** A join can carry the reach of a short lining along the entire wall. Only
 * the runs actually on the candidate face count, clipped between the other
 * two faces. The same union test detects even several adjoining openings. */
function covers(runs: Run[], vertical: boolean, edge: number, sign: number, [lo, hi]: Interval): boolean {
  chargeSteps(runs.length);
  const spans: Interval[] = [];
  for (const b of runs) {
    if (b.vertical !== vertical || b.c + sign * b.half !== edge) continue;
    const a = Math.max(lo, b.lo0);
    const z = Math.min(hi, b.hi0);
    if (a >= z) continue;
    if (a === lo && z === hi) return true;
    chargeSteps(1);
    spans.push([a, z]);
  }
  if (spans.length < 2) return false;
  chargeSteps(2 * spans.length + sortSteps(spans.length));
  return mergedLength(spans) === hi - lo;
}

function straightPair(runs: Run[], openings: Run[], vertical: boolean, [a, b]: Interval, span: Interval): boolean {
  return (
    covers(runs, vertical, a, 1, span) &&
    covers(runs, vertical, b, -1, span) &&
    !covers(openings, vertical, a, 1, span) &&
    !covers(openings, vertical, b, -1, span)
  );
}

export function isRectRoom(e: ResolvedElement): e is RRoom {
  return e.kind === "room" && !e.poly && !e.circle;
}

export function noRoomSizes(): Diagnostic {
  return {
    severity: "warning",
    code: "W_DIM_ROOM_CLEAR",
    message: "There is no rectangular room to dimension. Use `dims auto rooms` for the axis chain alone.",
  };
}

/** Read settled hosts in page axes, on the same half-lattice as the walls.
 * Only fresh resolved rooms receive a size. No component definition is changed. */
export function dimensionRooms(
  elements: readonly ResolvedElement[],
  walls: RWall[],
  diagnostics: Diagnostic[],
  single: boolean,
): void {
  // Missing walls may be the result of a refused tiling.
  chargeSteps(diagnostics.length);
  if (diagnostics.some((d) => d.severity === "error")) return;
  // Prepay both element passes and, for levels, the plan-wide rectangle check.
  chargeSteps((single ? 2 : 3) * elements.length + walls.length);
  const openings: Run[] = [];
  for (const el of elements) {
    if (el.kind !== "opening" || !el.host || el.host.arc) continue;
    const { a, b, thickness } = el.host;
    const vertical = a.x === b.x;
    if (!vertical && a.y !== b.y) continue;
    const mid = halfOf(vertical ? el.at.y : el.at.x);
    const halfWidth = halfOf(el.width) / 2;
    chargeSteps(1);
    openings.push({
      vertical,
      c: halfOf(vertical ? a.x : a.y),
      half: halfOf(thickness) / 2,
      lo0: mid - halfWidth,
      hi0: mid + halfWidth,
    });
  }

  let scan: WallScan | undefined;
  let missed = 0;
  for (const r of elements) {
    if (!isRectRoom(r)) continue;
    scan ??= wallScan({ walls: walls.filter((w) => w.status !== "demolish" && !w._derived?.open?.whole) });
    const runs: WallScan["straight"] = [];
    const s = roomWallCuts(r, scan, runs);
    chargeSteps(s.xCuts.length + s.yCuts.length);
    const x = betweenFaces(s.X0, s.X1, s.xCuts);
    const y = betweenFaces(s.Y0, s.Y1, s.yCuts);
    if (
      s.skipped ||
      !x ||
      !y ||
      !straightPair(runs, openings, true, x, y) ||
      !straightPair(runs, openings, false, y, x)
    ) {
      missed++;
      continue;
    }
    chargeSteps(8);
    r._clearSize = [fmtHalfLattice(x[1] - x[0]), fmtHalfLattice(y[1] - y[0])];
  }
  if (missed || !scan) {
    chargeSteps(DIAGNOSTIC_STEPS);
    if (missed)
      diagnostics.push({
        severity: "warning",
        code: "W_DIM_ROOM_CLEAR",
        message: `Cannot show a clear size for ${missed} rectangular room${missed === 1 ? "" : "s"}. Each needs four straight faces reaching inside its outline. Walls that only touch its edge do not count. Use \`dims auto rooms\` for the axis chain alone.`,
      });
    else if (single) diagnostics.push(noRoomSizes());
  }
}
