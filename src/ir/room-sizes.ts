/**
 * The second line of a rectangular room's stamp (`dims auto rooms clear`).
 * The resolver prepays the element and wall scans, each stamp and both lists of
 * cuts before reading them. wallScan and roomWallCuts meter their own searches.
 */
import type { Diagnostic } from "../diagnostics.js";
import { chargeSteps, DIAGNOSTIC_STEPS } from "../expr.js";
import { roomWallCuts, wallScan, type WallScan } from "../keep.js";
import { fmtHalfLattice } from "../num-format.js";
import type { ResolvedElement, RRoom, RWall } from "./types.js";

/** One clear interval between opposing faces. A wall inside the room splits the
 * floor, so no single dimension describes it. Never substitute a bare edge. */
function betweenFaces(lo: number, hi: number, cuts: readonly [number, number][]): number | undefined {
  let left = lo;
  let right = hi;
  for (const [a, b] of cuts) {
    if (a <= lo) left = Math.max(left, b);
    else if (b >= hi) right = Math.min(right, a);
    else return undefined;
  }
  return left > lo && right < hi && left < right ? right - left : undefined;
}

/** After placement and wall derivation, before sheet fit. Only fresh resolved rooms
 * receive a size, in page axes. No shared syntax or component definition is changed. */
export function dimensionRooms(elements: readonly ResolvedElement[], walls: RWall[], diagnostics: Diagnostic[]): void {
  chargeSteps(elements.length + walls.length);
  let scan: WallScan | undefined;
  let missed = 0;
  let measured = 0;
  for (const el of elements) {
    if (el.kind !== "room") continue;
    const r = el as RRoom;
    if (r.poly || r.circle) continue;
    scan ??= wallScan({ walls: walls.filter((w) => w.status !== "demolish" && !w._derived?.open?.whole) });
    const s = roomWallCuts(r, scan);
    chargeSteps(s.xCuts.length + s.yCuts.length);
    const x = betweenFaces(s.X0, s.X1, s.xCuts);
    const y = betweenFaces(s.Y0, s.Y1, s.yCuts);
    if (s.skipped || x === undefined || y === undefined) {
      missed++;
      continue;
    }
    chargeSteps(8);
    r._clearSize = [fmtHalfLattice(x), fmtHalfLattice(y)];
    measured++;
  }
  if (missed || !measured) {
    chargeSteps(DIAGNOSTIC_STEPS);
    diagnostics.push({
      severity: "warning",
      code: "W_DIM_ROOM_CLEAR",
      message: missed
        ? `Cannot show a clear size for ${missed} rectangular room${missed === 1 ? "" : "s"}. Each needs four spanning wall faces and one undivided rectangle. Use \`dims auto rooms\` for the axis chain alone.`
        : "There is no rectangular room to dimension. Use `dims auto rooms` for the axis chain alone.",
    });
  }
}
