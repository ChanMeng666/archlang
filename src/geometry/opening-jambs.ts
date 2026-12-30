/**
 * Measure to the nearer jamb along one resolved horizontal or vertical run.
 * Stations are x or y in the run's frame, even when a wall was drawn backwards.
 *
 * The caller pays the step meter for building the segments and junction intervals.
 * @budget Two body scans, one standing-segment scan, one junction scan and one step per contributing ID.
 */
import { chargeSteps } from "../expr.js";
import { distPointToWallSegment, type WallSegment } from "../geometry.js";
import { MODEL_RANGE_MM } from "../num-format.js";
import { JUNCTION_EPS, type JunctionSpan } from "../opening-junctions.js";
import type { RunLine } from "../room-tiling.js";

export interface JambInput {
  run: RunLine;
  /** Standing candidates for support and landing, including competing bodies on the run. */
  bodies: readonly WallSegment[];
  /** All visible segments in this frame, excluding demolition and wholly open boundaries. */
  standing: readonly WallSegment[];
  /** standingJunctionSpans in the support's own coordinates. Read only for a unique support. */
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
        | "unsupported-meeting"
        | "missing-body"
        | "multiple-bodies";
    }
  | { ok: false; reason: "ambiguous-face"; min: Face; max: Face }
  | { ok: false; reason: "span-outside-run"; hook: number };

export type JambResult =
  | Refusal
  | {
      ok: true;
      hook: number;
      near: number;
      far: number;
      centre: number;
      host: WallSegment;
      faceWallIds: ReadonlySet<string>;
    };

function onLine(s: WallSegment, run: RunLine): boolean {
  const cross = run.vertical ? "x" : "y";
  return !s.arc && Math.abs(s.a[cross] - run.c) <= JUNCTION_EPS && Math.abs(s.b[cross] - run.c) <= JUNCTION_EPS;
}

function perpendicular(s: WallSegment, axis: "x" | "y"): boolean {
  return !s.arc && Math.abs(s.a[axis] - s.b[axis]) <= JUNCTION_EPS;
}

function faceAt(
  { bodies, standing, meetings, mark, direction, run }: JambInput,
  axis: "x" | "y",
  faceWallIds: Set<string>,
): number | Refusal {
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

  // A diagonal can miss the mark on both host faces. A tangent may have no span at all.
  // Check the original point on the actual segment or arc, including non-host walls.
  const point = run.vertical ? { x: run.c, y: mark } : { x: mark, y: run.c };
  chargeSteps(standing.length);
  for (const s of standing) {
    if (onLine(s, run) || perpendicular(s, axis)) continue;
    if (distPointToWallSegment(point, s) <= s.thickness / 2 + JUNCTION_EPS) {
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
    if (j.boundary) continue;
    const lo = forward ? start + j.lo : start - j.hi;
    const hi = forward ? start + j.hi : start - j.lo;
    if (lo > mark + JUNCTION_EPS || hi < mark - JUNCTION_EPS) continue;
    if (!perpendicular(j.wall, axis)) return { ok: false, reason: "unsupported-meeting" };
    const at = direction === 1 ? hi : lo;
    chargeSteps(1);
    if (!min || at < min.at) min = { at, wall: j.wall };
    if (!max || at > max.at) max = { at, wall: j.wall };
    faceWallIds.add(j.wall.wallId);
  }
  if (!min || !max) return { ok: false, reason: "missing-face" };
  if (max.at - min.at > JUNCTION_EPS) return { ok: false, reason: "ambiguous-face", min, max };
  return direction === 1 ? max.at : min.at;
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
  const hook = from === "face" ? faceAt(input, axis, faceWallIds) : mark;
  if (typeof hook !== "number") return hook;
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
    if (host) return { ok: false, reason: "multiple-bodies" };
    host = s;
  }
  if (
    !host ||
    Math.min(host.a[axis], host.b[axis]) > lo + JUNCTION_EPS ||
    Math.max(host.a[axis], host.b[axis]) < hi - JUNCTION_EPS
  ) {
    return { ok: false, reason: "missing-body" };
  }
  return { ok: true, hook, near, far, centre: hook + direction * (gap + width / 2), host, faceWallIds };
}
