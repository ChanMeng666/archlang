/**
 * Ground-surface soundness — two advisory rules over `outdoor`.
 *
 * Both are `W_*`, both are pure, and both key off `outdoor`, so a plan without it can
 * see neither.
 */

import type { Point } from "../../ast.js";
import type { RDoor, ROutdoor, RRoom, RWindow } from "../../ir.js";
import type { Diagnostic } from "../../diagnostics.js";
import { rectCorners } from "../../geometry.js";
import {
  distToPolygonEdge,
  pointInPolygon,
  polygonLabelPoint,
  polygonsOverlap,
  rectRing,
} from "../../geometry/polygon.js";
import { polygonsOverlapCost } from "../../geometry/polygon-extra.js";
import { stepsRing } from "../../elements/outdoor-steps.js";
import type { LintContext, LintRule } from "../context.js";
import { storeyAllowance } from "../storey-allowance.js";
import { mm } from "../measure.js";
import { fmtMessage } from "../../num-format.js";
import { capFirst } from "../../naming.js";
import { maxOf, minOf } from "../../many.js";
import { echoLabel } from "../../element-name.js";

/** The ring a surface actually occupies — its own polygon, or its rectangle. */
function ringOf(o: ROutdoor): Point[] | null {
  if (o.poly) return o.poly;
  if (o.size.w <= 0 || o.size.h <= 0) return null;
  return rectCorners(o.at.x, o.at.y, o.size.w, o.size.h);
}

/**
 * How messages name the ground surfaces that warn (PS2.29: never by id): the surface's own label
 * when it has one (`terrace "Back terrace"`), else "the balcony off the living room" (the room
 * whose floor it touches or lies nearest, within `reach`), else "the lawn in the bottom left of the
 * plan". Two warning surfaces that would read alike are told apart by "(1 of 2)". Only the surfaces
 * that warn are named, and a room is measured against a surface only when its box can be within
 * `reach` of it, so a plan with a thousand rooms and a thousand surfaces pays for neither unless
 * something warns.
 */
export function surfaceNames(ctx: LintContext, surfaces: readonly ROutdoor[], reach: number): Map<ROutdoor, string> {
  const names = new Map<ROutdoor, string>();
  const base = new Map<ROutdoor, string>();
  for (const o of surfaces) {
    const label = echoLabel(o);
    if (label !== undefined) {
      names.set(o, `${o.surface} "${label}"`);
      continue;
    }
    const ring = ringOf(o);
    let near: RRoom | undefined;
    let best = Infinity;
    if (ring && reach >= 0) {
      const sb = boundsOfRing(ring);
      for (const r of ctx.rooms) {
        const box = ctx.roomRects.get(r.id);
        if (!box) continue;
        // Out of reach unless the boxes, one grown by `reach`, meet.
        if (
          box.x > sb.x1 + reach ||
          box.x + box.w < sb.x0 - reach ||
          box.y > sb.y1 + reach ||
          box.y + box.h < sb.y0 - reach
        )
          continue;
        const floor = box.poly ?? rectRing(box);
        const d = polygonsOverlap(ring, floor)
          ? 0
          : Math.min(
              minOf(ring.map((p) => distToPolygonEdge(p, floor))),
              minOf(floor.map((p) => distToPolygonEdge(p, ring))),
            );
        if (d <= reach && d < best) {
          best = d;
          near = r;
        }
      }
    }
    const centre = ring ? polygonLabelPoint(ring) : { x: o.at.x + o.size.w / 2, y: o.at.y + o.size.h / 2 };
    base.set(
      o,
      near !== undefined ? `the ${o.surface} off ${ctx.nameOf(near)}` : `the ${o.surface} ${ctx.placeAt(centre)}`,
    );
  }
  // Two surfaces worded alike are told apart by their place in the reading order.
  const alike = new Map<string, ROutdoor[]>();
  for (const [o, b] of base) {
    const group = alike.get(b);
    if (group) group.push(o);
    else alike.set(b, [o]);
  }
  for (const [b, group] of alike) {
    const ordered = [...group].sort((p, q) => p.at.y - q.at.y || p.at.x - q.at.x);
    for (const [i, o] of ordered.entries()) names.set(o, group.length > 1 ? `${b} (${i + 1} of ${group.length})` : b);
  }
  return names;
}

/** The extent of a ring. */
function boundsOfRing(ring: readonly Point[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of ring) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1 };
}

/**
 * `W_OUTDOOR_OVERLAPS_ROOM` — a ground surface laid over a room's floor.
 *
 * Almost always a coordinate slip: a terrace written from the wrong corner, a lawn given
 * the building's own extent. It matters because the two areas are reported in DIFFERENT
 * totals (`floor_area_m2` and `outdoor_area_m2`), so an overlap silently double-counts
 * the same ground in a plot figure a reader computes by adding them.
 *
 * ## Why this is a boolean and not a "more than 0.5 m²" measurement
 *
 * The design asked for an area threshold. It is not implemented as one, deliberately.
 * `polygonsOverlap` answers "do the interiors meet", not "by how much". The one exact area
 * measure of overlapping shapes is the union sweep in `src/analyze/room-union.ts` (the floor
 * covered once by room outlines, straight and circular edges, charged to the step meter and
 * omitted past its allowance), from which an overlap's area is the two areas less their
 * union. This rule does not use it: a sampled or bbox-clipped estimate would be a claim the
 * geometry cannot back, and an exact one adds a metered measurement the verdict does not need.
 *
 * The threshold turns out to buy nothing anyway. `polygonsOverlap` already requires more
 * than 1 mm of INTERIOR overlap on both axes, so the case a grace area was meant to
 * forgive — a patio drawn flush against the house, sharing the wall line exactly — does
 * not fire in the first place. The rule is exact, and it is the same predicate
 * `W_ROOM_OVERLAP` uses one element over, which is the strongest available argument that
 * it is the right one. If a measured deficit is ever wanted here, it comes from that union
 * sweep, under the same allowance, never from an estimate.
 *
 * A surface's `steps` are drawn past it, so their footprint is read too, after the surface's own: still one
 * warning per surface, which says that it is the steps.
 */
export const outdoorOverlapsRoom: LintRule = {
  name: "outdoor-overlaps-room",
  family: "outdoor",
  layer: "validity",
  category: "suspicious",
  stage: "rooms",
  codes: ["W_OUTDOOR_OVERLAPS_ROOM"],
  check(ctx: LintContext): Diagnostic[] {
    const out: Diagnostic[] = [];
    const outdoors = ctx.ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor");
    if (outdoors.length === 0) return out;
    // Lint runs after the resolution, where the step meter is off, so each surface's pairs are
    // added up first, on the same count and the same budget. In source order, a surface whose
    // pairs no longer fit is not judged, the rest still are, and the skip says so.
    // A plan of several storeys holds them to its own total too.
    const allowance = storeyAllowance(ctx.building.planSteps);
    const hits: Array<{ o: ROutdoor; r: RRoom; steps: boolean }> = [];
    for (const o of outdoors) {
      const ring = ringOf(o);
      if (!ring) continue;
      const shapes = o.steps ? [ring, stepsRing(o)] : [ring];
      let cost = 0;
      for (const r of ctx.rooms) {
        const box = ctx.roomRects.get(r.id);
        if (box) for (const s of shapes) cost += polygonsOverlapCost(s, box.poly ?? rectRing(box));
      }
      if (!allowance.take(cost)) continue;
      // One warning per surface: a lawn laid over the whole building would otherwise
      // emit one per room and bury the finding in its own repetitions.
      for (const s of shapes) {
        const r = ctx.rooms.find((room) => {
          const box = ctx.roomRects.get(room.id);
          return box !== undefined && polygonsOverlap(s, box.poly ?? rectRing(box));
        });
        if (!r) continue;
        hits.push({ o, r, steps: s !== ring });
        break;
      }
    }
    for (const stop of allowance.refused) ctx.skip(stop === "budget" ? "outdoor-budget" : stop);
    // Named by place alone (reach -1): "off" the very room it overlaps would say nothing.
    const names = surfaceNames(
      ctx,
      hits.map((h) => h.o),
      -1,
    );
    for (const { o, r, steps } of hits)
      out.push({
        severity: "warning",
        message:
          `${steps ? `The steps of ${names.get(o)!} overlap` : `${capFirst(names.get(o)!)} overlaps`} the floor of ${ctx.nameOf(r, "room")}. ` +
          (steps
            ? "Outside steps lead away from the building, so they most likely leave the wrong side of the surface."
            : `Ground and floor are reported in separate totals, so the overlapping ground is counted ` +
              `twice by anything that adds them.`),
        code: "W_OUTDOOR_OVERLAPS_ROOM",
        ...ctx.at(o),
        hints: [
          steps
            ? `The surface whose steps these are is \`${o.id}\` and the room they overlap is \`${r.id}\`.`
            : `The surface is \`${o.id}\` and the room it overlaps is \`${r.id}\`.`,
        ],
      });
    return out;
  },
};

/**
 * `W_BALCONY_NO_DOOR` — a balcony you cannot get onto.
 *
 * A balcony is reached through an opening in the wall it hangs off. One with no door and
 * no window within reach of any of its edges is either mis-placed or missing its opening,
 * and in both cases the drawing says something the building could not do.
 *
 * "Within reach" is one thickness of the opening's wall from the balcony boundary. Only
 * an unhosted opening falls back to the storey's widest wall (or 250 mm without walls).
 * The opening sits in the wall the balcony is against, so its centre is up to half a thickness inside
 * the slab edge and up to half a thickness outside it. A `window` counts as well as a
 * `door`, because a French window IS the way onto a balcony and refusing to see one would
 * make the rule fire on correct drawings.
 *
 * Unless the plan says otherwise ({@link stopsAboveFloor}): a window whose `sill` is authored above
 * the floor cannot be walked through. A window with no `sill` clause keeps counting. Its 900 mm is
 * the datum's default, heights are opt-in and nearly every plan writes none, so the rule would
 * otherwise fire on every plan that means a French window and never had to say so. A `fixed` or
 * `tilt` window says the opposite whatever its sill: no one walks through it.
 */
export const balconyNoDoor: LintRule = {
  name: "balcony-no-door",
  family: "outdoor",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_BALCONY_NO_DOOR"],
  check(ctx: LintContext): Diagnostic[] {
    const out: Diagnostic[] = [];
    const balconies = ctx.ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor" && e.surface === "balcony");
    if (balconies.length === 0) return out;
    const reach = ctx.ir.walls.length > 0 ? maxOf(ctx.ir.walls.map((w) => w.thickness)) : 250;
    const unserved: Array<{ b: ROutdoor; sealed: RWindow[]; distance: string }> = [];
    for (const b of balconies) {
      const ring = ringOf(b);
      if (!ring) continue;
      // Keep the numeric bound unless an opening inside it missed its own thinner wall's limit.
      let widest = 0;
      let nearestMiss = Infinity;
      const near = ({ at, host }: RDoor | RWindow): boolean => {
        const limit = host?.thickness ?? reach;
        widest = Math.max(widest, limit);
        const gap = pointInPolygon(at.x, at.y, ring) ? 0 : distToPolygonEdge(at, ring);
        if (gap <= limit) return true;
        nearestMiss = Math.min(nearestMiss, gap);
        return false;
      };
      if (ctx.doors.some(near)) continue;
      const windows = ctx.windows.filter(near);
      if (windows.some((w) => !stopsAboveFloor(w) && !shutToWalking(w))) continue;
      const distance = nearestMiss <= widest ? "one wall thickness" : `${fmtMessage(widest || reach)} mm`;
      unserved.push({ b, sealed: windows, distance });
    }
    const names = surfaceNames(
      ctx,
      unserved.map((u) => u.b),
      reach,
    );
    for (const { b, sealed, distance } of unserved) {
      out.push({
        severity: "warning",
        message:
          sealed.length === 0
            ? `${capFirst(names.get(b)!)} has no door or window within ${distance} of any of its edges, so there is ` +
              `no way onto it. Add a door (or a full-height window) on the wall it hangs off.`
            : sealed.some(shutToWalking)
              ? `${capFirst(names.get(b)!)} has no door within ${distance} of any of its edges, and ` +
                `${sealed.length === 1 ? "the window there is not one to walk through" : "no window there is one to walk through"}, ` +
                `so there is no way onto it. Add a door, or make the window a kind that opens.`
              : `${capFirst(names.get(b)!)} has no door within ${distance} of any of its edges, and ${sillPhrase(sealed)}, ` +
                `so there is no way onto it. Add a door, or bring the window down to the floor.`,
        code: "W_BALCONY_NO_DOOR",
        ...ctx.at(b),
        hints: [
          sealed.length === 0
            ? `The balcony is \`${b.id}\`.`
            : sealed.some(shutToWalking)
              ? `The balcony is \`${b.id}\`. Add a \`door\` on the wall it hangs off, or make ${sealed.map(windowRef).join(" or ")} a \`casement\`, \`tilt_turn\` or \`sliding\` window reaching the floor.`
              : `The balcony is \`${b.id}\`. Add a \`door\` on the wall it hangs off, or write \`sill 0\` on ${sealed.map(windowRef).join(" or ")}.`,
        ],
      });
    }
    return out;
  },
};

/** The plan says this window's glass stops above the floor: a `sill` above 0 that it wrote itself. */
const stopsAboveFloor = (w: RWindow): boolean => w._sillAuthored === true && w.sill > 0;

/** The window's kind says no one walks through it: a pane that does not open, or a sash that
 *  only tilts. */
const shutToWalking = (w: RWindow): boolean => w.windowKind === "fixed" || w.windowKind === "tilt";

/** The windows beside a balcony in a message: the one, or the lowest of them. */
function sillPhrase(windows: readonly RWindow[]): string {
  const lowest = mm(windows.reduce((least, w) => Math.min(least, w.sill), Infinity));
  return windows.length === 1
    ? `the window there has its sill at ${lowest} mm`
    : `the lowest of the ${windows.length} windows there has its sill at ${lowest} mm`;
}

/** A window in a hint: its id when the author wrote one, else its width. */
const windowRef = (w: RWindow): string =>
  w._idAuthored === true ? `window \`${w.id}\`` : `the ${mm(w.width)} mm window`;
