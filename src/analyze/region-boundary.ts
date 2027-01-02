/** Probe allowances for shared and unassigned floor, wall faces and courts. */
import type { Point } from "../ast.js";
import {
  type BoundaryPiece,
  compactArcCuts,
  type Curve,
  gridLine,
  type NetAreaAdmit,
  pieceCount,
  regionBoundary,
  type Split,
  splitCurves,
} from "./net-area.js";

/** Fixed reservation for the original pairwise cuts, before sharing. */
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
  probes?: { paid: number } | { refuse(): void },
): number {
  // An allowance for distance scans alone (courts) does not pay for
  // additional probes. Only a caller that paid for the actual split
  // can use its full count without a fixed reservation.
  const paid = probes && "paid" in probes ? probes.paid : undefined;
  let pieces = paid ?? pieceCount(splits);
  const reserved = piecesBound(curves.length);
  let scanLeft = 2 * reserved;
  if (paid === undefined && pieces > reserved) {
    // Reserve the raw rows and their entries, group lookup, copy and
    // recount before allocation. Fixed readers use the scan allowance.
    const work = reserved + 3 * curves.length;
    if (admit ? !admit(work) : work > scanLeft) return Number.NaN;
    scanLeft -= work;
    splits = compactArcCuts(splits);
    pieces = pieceCount(splits);
    if (pieces > reserved) {
      if (probes && "refuse" in probes) probes.refuse();
      return Number.NaN;
    }
  }
  let scan = false;
  if (pieces && !curves.every(gridLine)) {
    const visits = curves.length * pieces;
    // Face readers have already paid for two probes per possible piece.
    // When an extra distance scan would not fit, keep the fixed probes.
    if (admit) {
      if (!admit(visits)) return Number.NaN;
      scan = true;
    } else scan = visits <= scanLeft;
  }
  return regionBoundary(curves, inS, origin, onPiece, splits, { pieces, scan });
}
