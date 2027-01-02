/** Probe allowances for shared and unassigned floor, wall faces and courts. */
import type { Point } from "../ast.js";
import {
  type BoundaryPiece,
  type Curve,
  gridLine,
  type NetAreaAdmit,
  pieceCount,
  regionBoundary,
  type SplitRows,
  splitCurves,
} from "./net-area.js";

/** Fixed reservation for the original pairwise cuts, before sharing. */
export const piecesBound = (c: number): number => c + 2 * c * Math.max(0, c - 1);

// Each original row belongs to at most one group. Read its prepaid
// cuts once, before projecting the group onto any of its members.
// Equal coordinates have the same parameter on every sweep. Even very
// close but distinct crossings must keep both positions.
function compactCuts(splits: SplitRows): void {
  if (!splits.shared) return;
  for (const group of new Set(splits.shared.values())) {
    if (!group.displaced) continue;
    const points = new Set<string>();
    const row = [];
    for (const cuts of group.rows) {
      for (const cut of cuts) {
        const key = `${cut.p.x},${cut.p.y}`;
        if (points.has(key)) continue;
        points.add(key);
        row.push(cut);
      }
    }
    group.rows = [row];
    group.count = row.length;
  }
}

/** Measure floor with one prepaid comparison per piece. Only floor
 * readers use this scan policy. Takeoff lengths have separate budgets. */
export function floorBoundary(
  curves: readonly Curve[],
  inS: (p: Point) => boolean,
  origin: Point,
  onPiece?: (piece: BoundaryPiece) => void,
  splits: SplitRows = splitCurves(curves),
  admit?: NetAreaAdmit,
  paidPieces?: number,
): number {
  // An allowance for distance scans alone (courts) does not pay for
  // additional probes. Only a caller that paid for the actual split
  // can use its full count without a fixed reservation.
  let pieces = paidPieces ?? pieceCount(splits);
  const reserved = piecesBound(curves.length);
  if (paidPieces === undefined && pieces > reserved) {
    compactCuts(splits);
    pieces = pieceCount(splits);
    if (pieces > reserved) return Number.NaN;
  }
  let scan = false;
  if (pieces && !curves.every(gridLine)) {
    const visits = curves.length * pieces;
    // Face readers have already paid for two probes per possible piece.
    // When an extra distance scan would not fit, keep the fixed probes.
    if (admit) {
      if (!admit(visits)) return Number.NaN;
      scan = true;
    } else scan = visits <= 2 * reserved;
  }
  return regionBoundary(curves, inS, origin, onPiece, splits, { pieces, scan });
}
