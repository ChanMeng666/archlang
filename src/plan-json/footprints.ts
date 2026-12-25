/**
 * The floor a storey's vertical circulation and floor voids stand on, as Plan JSON rows
 * (`verticals`, `voids`; RM9.12). Output-only: `planFromJson` ignores both.
 *
 * Invariant: a row's rings are the shape the resolver already holds, read through the route
 * every other reader takes (`piecesOf` for a run, the void's own ring), never a bounding box, so a
 * `place` frame has carried them and this module does no geometry of its own. It charges nothing
 * to the step meter: one pass over elements the resolve has already charged.
 */

import type { ResolvedPlan, RVoid } from "../ir.js";
import { rectRing } from "../geometry/polygon.js";
import { piecesOf, verticalsOf } from "../vertical.js";
import type { PointJson, VerticalJson, VoidJson } from "./types.js";

const ring = (r: { x: number; y: number; w: number; h: number }): PointJson[] => rectRing(r);

/** The storey's stairs, lift shafts and escalators, in source order. */
export function verticalsJson(ir: ResolvedPlan): VerticalJson[] {
  return verticalsOf(ir).map((v) => ({
    kind: v.kind,
    id: v.id,
    ...(v.kind === "elevator" ? {} : { dir: v.dir }),
    footprint: piecesOf(v).map(ring),
  }));
}

/** The holes in the storey's floor plate, in source order. */
export function voidsJson(ir: ResolvedPlan): VoidJson[] {
  return ir.elements
    .filter((e): e is RVoid => e.kind === "void")
    .map((v) => ({
      id: v.id,
      footprint: [v.poly ? v.poly.map((p) => ({ x: p.x, y: p.y })) : ring({ x: v.at.x, y: v.at.y, ...v.size })],
    }));
}
