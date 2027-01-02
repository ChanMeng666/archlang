/** Probe allowances for shared and unassigned floor, wall faces and courts. */
import type { Point } from "../ast.js";
import {
  type BoundaryPiece,
  type Curve,
  gridLine,
  type NetAreaAdmit,
  pieceCount,
  regionBoundary,
  type Split,
  splitCurves,
} from "./net-area.js";

/** Each curve starts as one piece. Each other curve can cut it twice. */
export const piecesBound = (c: number): number => c + 2 * c * Math.max(0, c - 1);

/** Measure floor with one prepaid comparison per piece. Only floor
 * readers use this scan policy. Takeoff lengths have separate budgets. */
export function floorBoundary(
  curves: readonly Curve[],
  inS: (p: Point) => boolean,
  origin: Point,
  onPiece?: (piece: BoundaryPiece) => void,
  splits: readonly (readonly Split[])[] = splitCurves(curves),
  admit?: NetAreaAdmit,
): number {
  const pieces = pieceCount(splits);
  // Some face readers reserve the pairwise bound up front. Shared cuts
  // must also fit that allowance before the walk materialises them.
  if (pieces > piecesBound(curves.length)) return Number.NaN;
  let scan = false;
  if (pieces && !curves.every(gridLine)) {
    const visits = curves.length * pieces;
    // Face readers have already paid for two probes per possible piece.
    // When an extra distance scan would not fit, keep the fixed probes.
    if (admit) {
      if (!admit(visits)) return Number.NaN;
      scan = true;
    } else scan = visits <= 2 * piecesBound(curves.length);
  }
  return regionBoundary(curves, inS, origin, onPiece, splits, { pieces, scan });
}
