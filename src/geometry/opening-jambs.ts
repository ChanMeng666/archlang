/**
 * Measure to the nearer jamb along one resolved horizontal or vertical run.
 * Stations are x or y in the run's frame, even when a wall was drawn backwards.
 *
 * @budget Two passes over the eligible bodies, one over the selected segment's meetings.
 * The caller supplies already paid-for intervals. No list of candidates is built here.
 */
import type { WallSegment } from "../geometry.js";
import { MODEL_RANGE_MM } from "../num-format.js";
import { JUNCTION_EPS, type JunctionSpan } from "../opening-junctions.js";
import type { RunLine } from "../room-tiling.js";

interface Measurement {
  run: RunLine;
  /** Standing segments eligible to carry this cut, before checking their location. */
  bodies: readonly WallSegment[];
  /** standingJunctionSpans in the support's own coordinates. Read only for a unique support. */
  meetings: (support: WallSegment) => readonly JunctionSpan[];
  mark: number;
  from: "mark" | "face";
  direction: 1 | -1;
  gap: number;
  width: number;
}

type Refusal = {
  ok: false;
  reason:
    | "invalid-gap"
    | "invalid-width"
    | "outside-run"
    | "missing-support"
    | "ambiguous-support"
    | "missing-face"
    | "ambiguous-face"
    | "unsupported-meeting"
    | "missing-body"
    | "multiple-bodies";
};

function onLine(s: WallSegment, run: RunLine): boolean {
  const cross = run.vertical ? "x" : "y";
  return !s.arc && s.a[cross] === run.c && s.b[cross] === run.c;
}

function faceAt({ bodies, meetings, mark, direction, run }: Measurement, axis: "x" | "y"): number | Refusal {
  // Half-open in the direction of travel. Do not sample a distance past a short segment.
  let support: WallSegment | undefined;
  for (const s of bodies) {
    if (!onLine(s, run)) continue;
    const lo = Math.min(s.a[axis], s.b[axis]);
    const hi = Math.max(s.a[axis], s.b[axis]);
    if (direction === 1 ? lo > mark || hi <= mark : lo >= mark || hi < mark) continue;
    if (support) return { ok: false, reason: "ambiguous-support" };
    support = s;
  }
  if (!support) return { ok: false, reason: "missing-support" };

  const start = support.a[axis];
  const forward = start < support.b[axis];
  let min = Infinity;
  let max = -Infinity;
  for (const j of meetings(support)) {
    // A wholly open boundary can still be retained for the free-end nib check.
    if (j.boundary) continue;
    const lo = forward ? start + j.lo : start - j.hi;
    const hi = forward ? start + j.hi : start - j.lo;
    if (lo > mark + JUNCTION_EPS || hi < mark - JUNCTION_EPS) continue;
    if (j.wall.arc || j.wall.a[axis] !== j.wall.b[axis]) return { ok: false, reason: "unsupported-meeting" };
    const face = direction === 1 ? hi : lo;
    min = Math.min(min, face);
    max = Math.max(max, face);
  }
  if (min === Infinity) return { ok: false, reason: "missing-face" };
  if (max - min > JUNCTION_EPS) return { ok: false, reason: "ambiguous-face" };
  return direction === 1 ? max : min;
}

/** The origin and the landing may be on different bodies. Host policy, grid and nib checks
 * belong to placement. This measures the full cut without snapping or sliding it. */
export function measureJambs(
  input: Measurement,
): Refusal | { ok: true; hook: number; near: number; far: number; centre: number } {
  const { run, bodies, from, mark, direction, gap, width } = input;
  if (!(gap >= 0 && gap <= MODEL_RANGE_MM)) return { ok: false, reason: "invalid-gap" };
  if (!(width > 0 && width <= MODEL_RANGE_MM)) return { ok: false, reason: "invalid-width" };
  if (!(mark >= run.r0 && mark <= run.r1)) return { ok: false, reason: "outside-run" };

  const axis = run.vertical ? "y" : "x";
  const hook = from === "face" ? faceAt(input, axis) : mark;
  if (typeof hook !== "number") return hook;
  const near = hook + direction * gap;
  const far = hook + direction * (gap + width);
  const lo = Math.min(near, far);
  const hi = Math.max(near, far);
  if (lo < run.r0 - JUNCTION_EPS || hi > run.r1 + JUNCTION_EPS) return { ok: false, reason: "outside-run" };

  let covered: boolean | undefined;
  for (const s of bodies) {
    if (!onLine(s, run)) continue;
    const left = Math.min(s.a[axis], s.b[axis]);
    const right = Math.max(s.a[axis], s.b[axis]);
    if (left >= hi - JUNCTION_EPS || right <= lo + JUNCTION_EPS) continue;
    if (covered !== undefined) return { ok: false, reason: "multiple-bodies" };
    covered = left <= lo + JUNCTION_EPS && right >= hi - JUNCTION_EPS;
  }
  if (!covered) return { ok: false, reason: "missing-body" };
  return { ok: true, hook, near, far, centre: hook + direction * (gap + width / 2) };
}
