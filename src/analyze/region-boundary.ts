/**
 * Boundary walks for floor comparisons, faces, courts and takeoff lengths.
 * The compiler only needs the net-area integral. Keep the other probe
 * allowances and edge reporting separate from its startup path.
 */
import type { Point } from "../ast.js";
import {
  boundaryIntegral,
  type Curve,
  gridLine,
  type NetAreaAdmit,
  type RecordPiece,
  type Split,
  splitCurves,
} from "./net-area.js";

/** What {@link regionBoundary} reads off one piece of the boundary of `S`. */
export interface BoundaryPiece {
  /** Index into the `curves` the measurement was given. */
  curve: number;
  /** The piece's midpoint. */
  mid: Point;
  /** `+1` when `S` lies on the piece's left (the `+n` side), `-1` on its right. */
  side: 1 | -1;
  /** The piece's length (mm), closed form: a line by its two ends, an arc by `r · |sweep| · Δt`. */
  length: number;
  /** Where the piece starts and ends along its curve (parameters, `t0 < t1`). */
  t0: number;
  t1: number;
  /** The piece's two ends, the split points themselves (at `t0` and `t1`). */
  p0: Point;
  p1: Point;
  /**
   * What the piece adds to the measured area: `½∫(x dy − y dx)` about the measurement's origin,
   * walked with `S` on its `+n` side. Summed round a closed loop of pieces, the loop's signed area.
   */
  signed: number;
}

/** Each curve starts as one piece. Each other curve can cut it twice. */
export const piecesBound = (c: number): number => c + 2 * c * Math.max(0, c - 1);

/** The pieces {@link regionBoundary} walks over `splits`, at most: each curve's crossings + 1. */
export function pieceCount(splits: readonly (readonly Split[])[]): number {
  let n = 0;
  for (const s of splits) n += s.length + 1;
  return n;
}

/**
 * The area (mm², signed as measured, unclamped) of a region `S` whose boundary lies on
 * `curves`, by Green's theorem (see `net-area.ts`): every curve is split at every
 * crossing with every other, closed form; a piece bounds `S` exactly when `inS` differs on
 * its two sides, and contributes `½∮(x dy − y dx)` about `origin`, once even when two curves
 * share it. Curves that do not bound `S` may be included; their pieces have `S` on both sides
 * or neither and contribute nothing. `onPiece`, when given, sees every counted piece.
 *
 * The caller bounds the pairwise split and the walk separately. Each prepaid
 * piece also supplies one comparison to the shared interval pool.
 */
export function regionBoundary(
  curves: readonly Curve[],
  inS: (p: Point) => boolean,
  origin: Point,
  onPiece?: (piece: BoundaryPiece) => void,
  splits: readonly (readonly Split[])[] = splitCurves(curves),
  payment?: "drawing" | NetAreaAdmit,
): number {
  // Takeoff lengths follow the drawing's point fuse and fixed offset. Other
  // area readers can shorten their probes by scanning nearby curves.
  const pieces = payment === "drawing" ? undefined : pieceCount(splits);
  let scan = false;
  if (pieces && !curves.every(gridLine)) {
    const visits = curves.length * pieces;
    // Face readers have already paid for two probes per possible piece.
    // When an extra distance scan would not fit, keep the fixed probes.
    if (typeof payment === "function") {
      if (!payment(visits)) return Number.NaN;
      scan = true;
    } else scan = visits <= 2 * piecesBound(curves.length);
  }
  const record: RecordPiece | undefined =
    onPiece &&
    ((curve, mid, side, t0, t1, p0, p1, signed) => {
      const c = curves[curve]!;
      const length =
        c.t === "line" ? Math.hypot(p1.x - p0.x, p1.y - p0.y) : Math.abs(c.arc.r * c.arc.sweep * (t1 - t0));
      onPiece({ curve, mid, side, length, t0, t1, p0, p1, signed });
    });
  return boundaryIntegral(curves, inS, origin, splits, pieces, undefined, scan, record);
}
