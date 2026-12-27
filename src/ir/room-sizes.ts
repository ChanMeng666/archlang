/**
 * The second line of a rectangular room's stamp (`dims auto rooms clear`).
 * The step meter pays for the storey scans, cuts, open lengths, coverage sorts
 * and stamps. wallBodies and roomWallCuts meter their own searches.
 */
import type { Diagnostic } from "../diagnostics.js";
import { chargeSteps, DIAGNOSTIC_STEPS } from "../expr.js";
import { type FaceRun, halfOf, roomWallCuts, runAxis, wallBodies, type WallScan } from "../keep.js";
import { fmtHalfLattice } from "../num-format.js";
import { sortSteps } from "../room-tiling.js";
import type { ResolvedElement, RRoom, RWall } from "./types.js";

type Interval = [number, number];
type Pair = { edges: Interval; size: number };

/** Keep the existing half-lattice dimension for the label, but retain the
 * actual coordinates of the opposing faces for the coverage test. */
function betweenFaces(lo: number, hi: number, runs: FaceRun[], vertical: boolean): Pair | undefined {
  let left = lo;
  let right = hi;
  let start = -Infinity;
  let end = Infinity;
  for (const b of runs) {
    if (b.vertical !== vertical) continue;
    const c = halfOf(b.c);
    const half = halfOf(2 * b.half) / 2;
    if (c - half <= lo) {
      left = Math.max(left, c + half);
      start = Math.max(start, b.c + b.half);
    } else if (c + half >= hi) {
      right = Math.min(right, c - half);
      end = Math.min(end, b.c - b.half);
    } else return undefined;
  }
  return left > lo && right < hi && left < right && start < end
    ? { edges: [start, end], size: right - left }
    : undefined;
}

/** Compare faces, jambs and gaps as residuals (R6, PS4.3b). Subtract
 * unrounded endpoints first, then read that difference once on the lattice.
 * Check each gap separately: adding gaps could turn two zeros into a pier. */
function covers(runs: FaceRun[], vertical: boolean, edge: number, sign: number, [lo, hi]: Interval): boolean {
  chargeSteps(runs.length);
  const spans: Interval[] = [];
  for (const b of runs) {
    if (b.vertical !== vertical || halfOf(b.c + sign * b.half - edge) !== 0) continue;
    const a = Math.max(lo, b.start);
    const z = Math.min(hi, b.end);
    if (a >= z) continue;
    if (halfOf(a - lo) === 0 && halfOf(hi - z) === 0) return true;
    chargeSteps(1);
    spans.push([a, z]);
  }
  if (spans.length < 2) return false;
  chargeSteps(spans.length + sortSteps(spans.length));
  spans.sort((p, q) => p[0] - q[0]);
  let reach = lo;
  for (const [a, z] of spans) {
    if (halfOf(a - reach) > 0) return false;
    reach = Math.max(reach, z);
  }
  return halfOf(hi - reach) === 0;
}

function straightPair(
  runs: FaceRun[],
  openings: FaceRun[],
  vertical: boolean,
  [a, b]: Interval,
  span: Interval,
): boolean {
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

/** Read the unrounded ends of settled openings in page axes.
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
  const openings: FaceRun[] = [];
  for (const el of elements) {
    if (el.kind !== "opening" || !el.host || el.host.arc) continue;
    const { vertical, horizontal } = runAxis(el.host);
    if (!vertical && !horizontal) continue;
    const mid = vertical ? el.at.y : el.at.x;
    const halfWidth = el.width / 2;
    chargeSteps(1);
    openings.push({
      vertical,
      c: vertical ? el.host.a.x : el.host.a.y,
      half: el.host.thickness / 2,
      start: mid - halfWidth,
      end: mid + halfWidth,
    });
  }

  let scan: WallScan | undefined;
  let missed = 0;
  for (const r of elements) {
    if (!isRectRoom(r)) continue;
    scan ??= wallBodies({ walls: walls.filter((w) => w.status !== "demolish" && !w._derived?.open?.whole) }, "faces");
    const runs: FaceRun[] = [];
    const s = roomWallCuts(r, scan, runs);
    chargeSteps(2 * runs.length);
    const x = betweenFaces(s.X0, s.X1, runs, true);
    const y = betweenFaces(s.Y0, s.Y1, runs, false);
    if (
      s.skipped ||
      !x ||
      !y ||
      !straightPair(runs, openings, true, x.edges, y.edges) ||
      !straightPair(runs, openings, false, y.edges, x.edges)
    ) {
      missed++;
      continue;
    }
    chargeSteps(8);
    r._clearSize = [fmtHalfLattice(x.size), fmtHalfLattice(y.size)];
  }
  if (missed || !scan) {
    chargeSteps(DIAGNOSTIC_STEPS);
    if (missed)
      diagnostics.push({
        severity: "warning",
        code: "W_DIM_ROOM_CLEAR",
        message: `Cannot show a clear size for ${missed} rectangular room${missed === 1 ? "" : "s"}. Each needs four straight faces reaching inside its outline. Walls that only touch its edge do not count. Openings spanning a whole side remove its face. Use \`dims auto rooms\` for the axis chain alone.`,
      });
    else if (single) diagnostics.push(noRoomSizes());
  }
}
