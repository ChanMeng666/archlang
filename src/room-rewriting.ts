/**
 * A room as every way of writing its ring reads (PS0.22): a `room polygon` written from another vertex,
 * the other way round, with a vertex twice or with a point on a straight edge is the same room, so
 * what fingerprints a resolved room (`impact`'s rows, its label-only test, a lock) reads it here. A
 * rectangle and a circle are returned as they are. Pure; linear in the vertices, n log n in the curved edges.
 */

import { canonicalArcs, canonicalRing } from "./diff-shape.js";
import type { RRoom } from "./ir.js";

export function roomAsRewritten<R extends RRoom>(
  room: R,
): R | (Omit<R, "poly" | "edges"> & { poly: unknown; edges?: unknown }) {
  if (!room.poly || room.circle) return room;
  const arcs = (room.edges ?? []).flatMap((e) =>
    e.t === "arc" ? [{ from: e.arc.a, to: e.arc.b, center: e.arc.center, r: e.arc.r, sweep: e.arc.sweep }] : [],
  );
  const poly = canonicalRing(room.poly, arcs).map((p) => ({ x: p.x, y: p.y }));
  return { ...room, poly, ...(room.edges ? { edges: canonicalArcs(arcs) } : {}) };
}
