/**
 * Which exterior openings `dims auto all` leaves off every chain (`W_OPENING_NOT_DIMENSIONED`), asked of the
 * same facade model the chains are drawn from (`src/facade.ts`). Apart from it (card RM9.500), so a
 * compile, which draws the chains, does not load what only lint asks.
 */

import type { RDim, ResolvedPlan, RRoom } from "../ir.js";
import { wallFaceProbes } from "../geometry.js";
import { pointInRoomBox, roomBox } from "../analyze.js";
import type { Point } from "../ast.js";
import {
  type UnchainedOpening,
  measureExtent,
  sideGeoms,
  openingsBySide,
  facadeOpenings,
  SIDES,
  TICK_TOL,
  hostSegment,
  type UnchainedReason,
} from "../facade.js";

/**
 * The openings on `exterior` walls that `dims auto all` leaves off every chain — the
 * set `W_OPENING_NOT_DIMENSIONED` reports.
 *
 * It asks the functions the chain synthesis asks ({@link sideGeoms},
 * {@link facadeOpenings}, {@link openingsBySide}, {@link cleanTicks}' range), so an
 * opening is reported exactly when the drawing leaves it out. An opening is chained
 * when some side claims it AND both of its edges fall inside that side's corner-to-corner
 * span (a tick outside the span is clipped away, so the opening is not measured).
 *
 * An opening is a candidate only when it is on an `exterior` wall AND opens to the
 * outside: it does not join two different rooms, probed one wall thickness clear of
 * each face.
 * The category alone is not enough. A wing added outboard of a shell leaves doors on
 * that shell which join two rooms (the garage door in `hillside-villa`, the hall doors in
 * `museum-wings`), and a facade chain is not expected to measure those. The side test
 * reads each room's own ring through {@link pointInRoomBox}, never a bounding box. A
 * partition that carries the outer face is still chained when it is on the outline; it
 * just is not reported when it is not.
 */
export function unchainedOpenings(ir: ResolvedPlan): UnchainedOpening[] {
  const ext = measureExtent(ir);
  if (!ext) return [];
  const geoms = sideGeoms(ir, ext);
  const bySide = openingsBySide(facadeOpenings(ir), geoms);
  const chained = new Set<string>();
  for (const side of SIDES) {
    const g = geoms[side];
    for (const op of bySide[side]) {
      const a = op.along - op.width / 2;
      const b = op.along + op.width / 2;
      if (op.ownerId && a >= g.lo - TICK_TOL && b <= g.hi + TICK_TOL) chained.add(op.ownerId);
    }
  }
  // Every `dim` in the IR is hand-written (the auto chains never enter it). One with an
  // endpoint on the opening (a jamb, its centre, anywhere across its void) is the author
  // doing what the warning asks, so the opening is dimensioned.
  const handEnds = ir.elements.filter((el): el is RDim => el.kind === "dim").flatMap((d) => [d.from, d.to]);
  const boxes = ir.elements.filter((el): el is RRoom => el.kind === "room").map(roomBox);
  const roomAt = (p: Point): number => boxes.findIndex((b) => pointInRoomBox(p, b));
  const out: UnchainedOpening[] = [];
  for (const w of ir.walls) {
    if (w.category !== "exterior") continue;
    for (const op of w.openings) {
      if (!op.ownerId || chained.has(op.ownerId)) continue;
      const seg = hostSegment(w, op);
      if (!seg) continue;
      const reach = op.width / 2 + seg.thickness / 2 + TICK_TOL;
      if (handEnds.some((p) => Math.hypot(p.x - op.at.x, p.y - op.at.y) <= reach)) continue;
      const { plus: sideA, minus: sideB } = wallFaceProbes(seg, op.at, seg.thickness);
      // Joins two DIFFERENT rooms: a connection, not a facade opening. The same room on
      // both sides is a room ring overhanging its own wall, which still leaves this
      // opening on the facade.
      const ra = roomAt(sideA);
      const rb = roomAt(sideB);
      if (ra >= 0 && rb >= 0 && ra !== rb) continue;
      const straight = !seg.arc && (seg.a.x === seg.b.x || seg.a.y === seg.b.y);
      const reason: UnchainedReason = seg.arc ? "curve" : straight ? "inner" : "angled";
      out.push({ ownerId: op.ownerId, wallId: w.id, reason });
    }
  }
  return out;
}
