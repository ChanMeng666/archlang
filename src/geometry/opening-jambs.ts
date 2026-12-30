/**
 * Measure to the nearer jamb along one resolved horizontal or vertical run.
 * Stations are x or y in the run's frame, even when a wall was drawn backwards.
 *
 * The caller pays the step meter for building the segments and junction intervals.
 * @budget Two body scans, one standing-segment scan, one junction scan and one step per contributing ID.
 */
import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { distPointToSegment, distPointToWallSegment, type WallSegment } from "../geometry.js";
import { MODEL_RANGE_MM } from "../num-format.js";
import { JUNCTION_EPS, type JunctionSpan, sameSeg } from "../opening-junctions.js";
import type { RunLine } from "../room-tiling.js";
import { arcContainsRay } from "./arc.js";

export interface JambInput {
  run: RunLine;
  /** Standing candidates for support and landing, including competing bodies on the run. */
  bodies: readonly WallSegment[];
  /** All visible segments in this frame, excluding demolition and wholly open boundaries. */
  standing: readonly WallSegment[];
  /** For the unique support, call standingJunctionSpans(support, allSegments, openBoundaryIds(walls)).
   * Include wholly open boundaries in allSegments. Passing only standing loses free-end flags. */
  meetings: (support: WallSegment) => readonly JunctionSpan[];
  mark: number;
  from: "mark" | "face";
  direction: 1 | -1;
  gap: number;
  width: number;
}

type Face = { at: number; wall: WallSegment };

type Refusal =
  | {
      ok: false;
      reason:
        | "invalid-gap"
        | "invalid-width"
        | "mark-outside-run"
        | "missing-support"
        | "ambiguous-support"
        | "missing-face"
        | "unsupported-meeting";
    }
  | { ok: false; reason: "ambiguous-face"; min: Face; max: Face }
  | { ok: false; reason: "span-outside-run" | "missing-body" | "multiple-bodies"; hook: number };

export type JambResult =
  | Refusal
  | {
      ok: true;
      hook: number;
      near: number;
      far: number;
      centre: number;
      host: WallSegment;
      /** Only for a face reading supported by a different segment from the landing. */
      supportWallId?: string;
      faceWallIds: ReadonlySet<string>;
    };

function onLine(s: WallSegment, run: RunLine): boolean {
  const cross = run.vertical ? "x" : "y";
  return !s.arc && Math.abs(s.a[cross] - run.c) <= JUNCTION_EPS && Math.abs(s.b[cross] - run.c) <= JUNCTION_EPS;
}

function constantAlong(s: WallSegment, axis: "x" | "y"): boolean {
  return !s.arc && Math.abs(s.a[axis] - s.b[axis]) <= JUNCTION_EPS;
}

/** Does the finite wall come within half its thickness of the whole section [lo, hi]?
 * A closest pair either includes an endpoint, crosses, or shares a common normal. */
function touchesSection(s: WallSegment, axis: "x" | "y", lo: Point, hi: Point): boolean {
  const reach = s.thickness / 2 + JUNCTION_EPS;
  if (
    distPointToSegment(s.a, lo, hi) <= reach ||
    distPointToSegment(s.b, lo, hi) <= reach ||
    distPointToWallSegment(lo, s) <= reach ||
    distPointToWallSegment(hi, s) <= reach
  )
    return true;

  const mark = lo[axis];
  const cross = axis === "x" ? "y" : "x";
  const inside = (c: number) => lo[cross] <= c && c <= hi[cross];
  const arc = s.arc;
  if (!arc) {
    // The caller already excluded straight walls parallel to the section.
    const t = (mark - s.a[axis]) / (s.b[axis] - s.a[axis]);
    return t >= 0 && t <= 1 && inside(s.a[cross] + t * (s.b[cross] - s.a[cross]));
  }

  // A common normal passes through the circle centre. Only its projection onto
  // the finite section can give a nonzero minimum away from all four ends.
  const c = arc.center[cross];
  if (inside(c) && distPointToWallSegment({ ...lo, [cross]: c }, s) <= reach) return true;

  // Intersections with the supporting circle count only on the authored sweep.
  const d = Math.abs(mark - arc.center[axis]);
  if (d > arc.r) return false;
  const offset = Math.sqrt((arc.r - d) * (arc.r + d));
  const hits = (v: number) => inside(v) && arcContainsRay(arc, { ...lo, [cross]: v });
  return hits(c - offset) || hits(c + offset);
}

function faceAt(
  { bodies, standing, meetings, mark, direction, run }: JambInput,
  axis: "x" | "y",
  faceWallIds: Set<string>,
): { hook: number; support: WallSegment } | Refusal {
  // Half-open in the direction of travel. Treat endpoints within float dust as the mark itself.
  let support: WallSegment | undefined;
  chargeSteps(bodies.length);
  for (const s of bodies) {
    if (!onLine(s, run)) continue;
    const a = direction * (s.a[axis] - mark);
    const b = direction * (s.b[axis] - mark);
    if (Math.min(a, b) > JUNCTION_EPS || Math.max(a, b) <= JUNCTION_EPS) continue;
    if (support) return { ok: false, reason: "ambiguous-support" };
    support = s;
  }
  if (!support) return { ok: false, reason: "missing-support" };

  // A diagonal can miss the mark on both faces. A tangent may have no span at all.
  // Check the full thickness here, including contacts between the axis and a face.
  const cross = run.vertical ? "x" : "y";
  const at = (c: number) => (run.vertical ? { x: c, y: mark } : { x: mark, y: c });
  const sectionLo = at(run.c - support.thickness / 2);
  const sectionHi = at(run.c + support.thickness / 2);
  chargeSteps(standing.length);
  for (const s of standing) {
    if (constantAlong(s, cross) || constantAlong(s, axis)) continue;
    if (touchesSection(s, axis, sectionLo, sectionHi)) {
      return { ok: false, reason: "unsupported-meeting" };
    }
  }

  const start = support.a[axis];
  const forward = start < support.b[axis];
  let min: Face | undefined;
  let max: Face | undefined;
  const spans = meetings(support);
  chargeSteps(spans.length);
  for (const j of spans) {
    // A wholly open boundary can still be retained for the free-end nib check.
    if (j.boundary || constantAlong(j.wall, cross)) continue;
    const lo = forward ? start + j.lo : start - j.hi;
    const hi = forward ? start + j.hi : start - j.lo;
    if (lo > mark + JUNCTION_EPS || hi < mark - JUNCTION_EPS) continue;
    if (!constantAlong(j.wall, axis)) return { ok: false, reason: "unsupported-meeting" };
    const at = direction === 1 ? hi : lo;
    chargeSteps(1);
    if (!min || at < min.at) min = { at, wall: j.wall };
    if (!max || at > max.at) max = { at, wall: j.wall };
    faceWallIds.add(j.wall.wallId);
  }
  if (!min || !max) return { ok: false, reason: "missing-face" };
  if (max.at - min.at > JUNCTION_EPS) return { ok: false, reason: "ambiguous-face", min, max };
  return { hook: direction === 1 ? max.at : min.at, support };
}

/** The origin and the landing may be on different bodies. Host policy, grid and nib checks
 * belong to placement. This measures the full cut without snapping or sliding it. */
export function measureJambs(input: JambInput): JambResult {
  const { run, bodies, from, mark, direction, gap, width } = input;
  if (!(gap >= 0 && gap <= MODEL_RANGE_MM)) return { ok: false, reason: "invalid-gap" };
  if (!(width > 0 && width <= MODEL_RANGE_MM)) return { ok: false, reason: "invalid-width" };
  if (!(mark >= run.r0 - JUNCTION_EPS && mark <= run.r1 + JUNCTION_EPS))
    return { ok: false, reason: "mark-outside-run" };

  const axis = run.vertical ? "y" : "x";
  const faceWallIds = new Set<string>();
  const origin = from === "face" ? faceAt(input, axis, faceWallIds) : { hook: mark, support: undefined };
  if ("reason" in origin) return origin;
  const { hook, support } = origin;
  const near = hook + direction * gap;
  const far = hook + direction * (gap + width);
  const lo = Math.min(near, far);
  const hi = Math.max(near, far);
  if (lo < run.r0 - JUNCTION_EPS || hi > run.r1 + JUNCTION_EPS) return { ok: false, reason: "span-outside-run", hook };

  let host: WallSegment | undefined;
  chargeSteps(bodies.length);
  for (const s of bodies) {
    if (!onLine(s, run)) continue;
    const left = Math.min(s.a[axis], s.b[axis]);
    const right = Math.max(s.a[axis], s.b[axis]);
    if (left >= hi - JUNCTION_EPS || right <= lo + JUNCTION_EPS) continue;
    if (host) return { ok: false, reason: "multiple-bodies", hook };
    host = s;
  }
  if (
    !host ||
    Math.min(host.a[axis], host.b[axis]) > lo + JUNCTION_EPS ||
    Math.max(host.a[axis], host.b[axis]) < hi - JUNCTION_EPS
  ) {
    return { ok: false, reason: "missing-body", hook };
  }
  return {
    ok: true,
    hook,
    near,
    far,
    centre: hook + direction * (gap + width / 2),
    host,
    ...(support && !sameSeg(support, host) ? { supportWallId: support.wallId } : {}),
    faceWallIds,
  };
}
