/**
 * Turn snapped survey runs into centrelines, in one resolution group's own frame.
 * No host, cap, source or evaluator state. A caller prepays FACE_RUN_STEPS per run:
 * two point reads, offsets, records, map keys/lookups/inserts and at most one
 * partner check/update per end, then a length and band check. No vertex fan-out.
 */
import type { Point } from "../ast.js";
import { MODEL_RANGE_MM, snapToGrid } from "../num-format.js";

export const FACE_RUN_STEPS = 64;

export interface MeasuredRun {
  points: readonly Point[];
  thickness: number;
  side: "left" | "right";
  demolished?: boolean;
}

export interface SurveyEnd {
  run: number;
  end: 0 | 1;
}

export interface AxisRun {
  points: [Point, Point];
  /** A corner or a continuation covering the full end width. */
  covered: [boolean, boolean];
  /** On the thick end only, the thinner continuation at the same written station. */
  thinner?: [SurveyEnd?, SurveyEnd?];
  /** Only perpendicular joints shift the axis along the run. */
  corners: [SurveyEnd?, SurveyEnd?];
}

type Refusal = {
  error: "shape" | "range" | "grid" | "third" | "side" | "reversal" | "collapse" | "thickness";
  at: SurveyEnd;
  other?: SurveyEnd;
};

interface End extends SurveyEnd {
  along: "x" | "y";
  /** Sign of the direction into the run, and of the offset across it. */
  into: number;
  offset: number;
  taken?: boolean;
}

/** Each incident end names its own support line. Never look up a neighbour's finished length. */
export function wallAxes(runs: readonly MeasuredRun[], grid = 0): { axes: AxisRun[] } | Refusal {
  const axes: AxisRun[] = [];
  const ends = new Map<string, End>();
  for (const [run, { points, thickness, side, demolished }] of runs.entries()) {
    const a = points[0];
    const b = points[1];
    const at: SurveyEnd = { run, end: 1 };
    if (!a || !b || points.length !== 2 || (a.x === b.x) === (a.y === b.y)) return { error: "shape", at };
    if (!(thickness > 0)) return { error: "thickness", at };
    const along = a.y === b.y ? "x" : "y";
    const across = along === "x" ? "y" : "x";
    const delta = b[along] - a[along];
    const half = thickness / 2;
    const offset = Math.sign(delta) * ((side === "left") === (along === "x") ? half : -half);
    const line = a[across] + offset;
    if (Math.max(Math.abs(delta), thickness, Math.abs(line) + half) > MODEL_RANGE_MM) return { error: "range", at };
    // Thickness is already snapped. Do not round an odd number of grid pitches to an even one.
    if (grid > 0 && snapToGrid(half, grid) !== half) return { error: "grid", at: { run, end: 0 } };
    const axis: AxisRun = {
      points: [
        { ...a, [across]: line },
        { ...b, [across]: line },
      ],
      covered: [false, false],
      corners: [],
    };
    axes.push(axis);
    for (const end of [0, 1] as const) {
      const p = points[end]!;
      const here: End = { run, end, along, into: Math.sign(delta) * (end ? -1 : 1), offset };
      if (Math.max(Math.abs(p.x), Math.abs(p.y)) > MODEL_RANGE_MM) return { error: "range", at: here };
      const key = `${demolished ? 1 : 0}:${p.x}:${p.y}`;
      const other = ends.get(key);
      if (!other) {
        ends.set(key, here);
        continue;
      }
      if (other.taken) return { error: "third", at: here, other };
      other.taken = true;
      const partner = axes[other.run]!;
      axis.covered[end] = partner.covered[other.end] = true;
      if (along === other.along) {
        if (here.into === other.into) return { error: "reversal", at: here, other };
        if (Math.sign(offset) !== Math.sign(other.offset)) return { error: "side", at: here, other };
        if (offset !== other.offset) {
          axis.covered[end] = half < Math.abs(other.offset);
          partner.covered[other.end] = !axis.covered[end];
          const thick = axis.covered[end] ? partner : axis;
          thick.thinner ??= [];
          if (axis.covered[end]) thick.thinner[other.end] = here;
          else thick.thinner[end] = other;
        }
        continue;
      }
      // A shift into one run must also shift into the other (or out of both).
      if (other.offset * here.into > 0 !== offset * other.into > 0) return { error: "side", at: here, other };
      const joint = { ...axis.points[end], [along]: p[along] + other.offset };
      axis.points[end] = partner.points[other.end] = joint;
      axis.corners[end] = { run: other.run, end: other.end };
      partner.corners[other.end] = { run, end };
    }
  }
  // Test after BOTH ends have been shortened or lengthened. Check the same square-cap
  // envelope as the ordinary wall's number-domain pass before final end treatment.
  for (const [
    run,
    {
      points: [a, b],
      corners,
    },
  ] of axes.entries()) {
    const { points, thickness } = runs[run]!;
    const along = points[0]!.y === points[1]!.y ? "x" : "y";
    const length = b[along] - a[along];
    const at: SurveyEnd = { run, end: corners[1] ? 1 : 0 };
    if (Math.sign(length) !== Math.sign(points[1]![along] - points[0]![along]))
      return { error: "collapse", at, other: corners[at.end] };
    if (Math.max(Math.abs(length), Math.max(Math.abs(a[along]), Math.abs(b[along])) + thickness / 2) > MODEL_RANGE_MM)
      return { error: "range", at };
  }
  return { axes };
}
