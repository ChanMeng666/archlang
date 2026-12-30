/**
 * A room as every way of writing its ring reads (PS0.22): a `room polygon` written from another vertex,
 * the other way round, with a vertex twice or with a point on a straight edge is the same room, so
 * what fingerprints a resolved room (`impact`'s rows, its label-only test, a lock) reads it here. A
 * rectangle and a circle are returned as they are. Linear in the vertices and curved edges.
 */

import { canonicalRing } from "./diff-shape.js";
import { edgeStart } from "./geometry/band.js";
import type { RRoom } from "./ir.js";

export function roomAsRewritten(room: RRoom) {
  if (!room.poly || room.circle) return room;
  // at and size are derived bounds. Their differences can compound two small
  // endpoint errors. The exact boundary carries every independent dimension.
  const { poly, edges, at: _at, size: _size, ...fields } = room;
  const arcs = (edges ?? []).flatMap((e) =>
    e.t === "arc" ? [{ from: e.arc.a, to: e.arc.b, center: e.arc.center, r: e.arc.r, sweep: e.arc.sweep }] : [],
  );
  return { ...fields, poly: canonicalRing(edges?.map(edgeStart) ?? poly, arcs, poly) };
}
