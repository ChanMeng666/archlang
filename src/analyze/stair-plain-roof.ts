/**
 * The clear height over an arriving stair under a roof that is not carried up as rectangles (card RM9.572): one with
 * hips, or a `roof polygon`, of the storey the stair arrives on or of one below. `./stair-headroom.ts` asks it only where
 * the carried roofs (`./carried-roof.ts`) give no reading, so a stair under one of those reads as it did.
 *
 * A room under such a roof of a lower storey stays `roof-not-carried`: its floor runs to the wall centrelines, past the
 * lining. A stair is read where the declared faces cover all of it, and its void: nothing is prolonged. The faces are the
 * lining where some of it is above this floor, else the outer planes (`unlined`, an upper limit), lowered by the
 * difference of the two storeys' elevations, so every storey between must write its `height`.
 *
 * The nearest storey with a roof with planes over some of the stair settles it. One roof must stand over all of it, by its
 * wall ring's centreline (`overhang`) or its outline (`polygon`), and no other over any of it down to there: else the
 * reason is given, never a guess.
 *
 * @budget charges the step meter: each roof's ring and each face's, once per box of the stair and its void, before it is cut
 */

import type { Point } from "../ast.js";
import { planeOf, zAt } from "../geometry/roof-plane.js";
import { clipToBox, ringArea2 } from "../geometry/slab-area.js";
import type { RRoof } from "../ir.js";
import { maxOf, minOf } from "../many.js";
import { type PlanBox, type RoofLayers, SLIVER } from "./carried-roof.js";
import { charge } from "./charged-slabs.js";

/** What {@link readPlainRoof} finds over a stair. */
export interface StairUnderPlainRoof {
  /** Its roof, the index of the storey that writes it and of the one the stair arrives on, as `CarriedRoof` has them. */
  roof: { roof: RRoof; from: number; onto: number; unlined: boolean };
  /** The least height along the head's edge, mm above this storey's floor; 0 where the roof is below it. */
  headUnderRoof: number;
  /** {@link headUnderRoof} capped at the storey's clear height. */
  head: number;
  /** The least over the flights and landings, capped as {@link head} is. */
  flight: number;
  /** The roof's greatest height anywhere, mm above this floor. */
  highest: number;
  /** What reaches more than 1 mm in under floor the roof is below. */
  below?: "stair" | "void" | "both";
}

/** Why it is not measured. `roof-not-carried`: a storey between writes no `height`, or a face has no plane. */
export type PlainRoofOmitted = "roof-outline" | "overlapping-ceilings" | "partly-uncovered" | "roof-not-carried";

/** Float noise on a height, mm. */
const LEVEL = 1e-6;
/** How far in under the floor a stair may reach unreported, mm, as past a carried roof's line. */
const PAST_REACH = 1;

const areaOf = ([x0, y0, x1, y1]: PlanBox): number => (x1 - x0) * (y1 - y0);
const cut = (ring: readonly Point[], [x0, y0, x1, y1]: PlanBox): Point[] => clipToBox(ring, x0, y0, x1, y1);
const areaIn = (ring: readonly Point[], box: PlanBox): number => {
  charge(4 * (ring.length + 4));
  return Math.abs(ringArea2(cut(ring, box))) / 2;
};

/**
 * The roof over a stair of `pieces` (its flights and landings) and `holes` (the voids over it), whose top step runs along
 * `head`. `layers`: the storeys' roofs from the stair's own, `onto`, down (`layersDown`). Undefined when no roof with
 * planes that rises above this floor is over any of it.
 */
export function readPlainRoof(
  layers: RoofLayers,
  onto: number,
  pieces: readonly PlanBox[],
  holes: readonly PlanBox[],
  head: PlanBox,
  cap: number,
): StairUnderPlainRoof | { omitted: PlainRoofOmitted } | undefined {
  const boxes = [...pieces, ...holes];
  const total = boxes.reduce((n, b) => n + areaOf(b), 0);
  let [outlined, partial] = [false, false];
  for (const [down, layer] of layers.entries()) {
    const over = layer
      .map((s) => ({ s, covers: boxes.reduce((n, b) => n + areaIn(s.ring, b), 0) }))
      .filter((o) => o.covers > SLIVER);
    const whole = over.reduce((n, o) => n + o.covers, 0) >= total - SLIVER;
    const planed = over.filter(({ s }) => s.roof.surfaces);
    if (planed.length === 0) {
      if (over.length > 0) {
        if (whole) outlined = true;
        else partial = true;
      }
      continue;
    }
    const drop = down === 0 ? 0 : planed[0]!.s.drop;
    if (drop !== undefined && planed.every(({ s }) => s.top <= drop)) {
      // The stair stands on that roof: the one further down is not its ceiling.
      if (whole) return undefined;
      partial = true;
      continue;
    }
    if (outlined) return { omitted: "roof-outline" };
    const { s, covers } = planed[0]!;
    if (partial || !whole) return { omitted: "partly-uncovered" };
    if (over.length > 1) return { omitted: covers >= total - SLIVER ? "overlapping-ceilings" : "partly-uncovered" };
    if (drop === undefined || s.roof.dormers) return { omitted: "roof-not-carried" };
    return readFaces(s.roof, drop, { onto, from: onto - down }, pieces, holes, head, cap);
  }
  return undefined;
}

function readFaces(
  roof: RRoof,
  drop: number,
  storeys: { from: number; onto: number },
  pieces: readonly PlanBox[],
  holes: readonly PlanBox[],
  head: PlanBox,
  cap: number,
): StairUnderPlainRoof | { omitted: PlainRoofOmitted } {
  const surfaces = roof.surfaces!;
  charge(2 * surfaces.reduce((n, s) => n + s.ring.length, 0));
  const unlined = !surfaces.some((s) => s.kind === "ceiling" && s.z.some((z) => z > drop + LEVEL));
  const faces = surfaces
    .filter((s) => s.kind === (unlined ? "roof" : "ceiling"))
    .map((s) => ({ ring: s.ring, plane: planeOf(s), top: maxOf(s.z) - drop }));
  if (faces.some((f) => !f.plane)) return { omitted: "roof-not-carried" };
  const covered = (b: PlanBox): boolean =>
    areaOf(b) - faces.reduce((n, f) => n + areaIn(f.ring, b), 0) <= Math.max(SLIVER, 1e-6 * areaOf(b));
  if (![...pieces, ...holes].every(covered)) return { omitted: "partly-uncovered" };
  /** A face is flat, so the least over what of the box, or of the segment, it covers is at a corner of that. */
  const least = (b: PlanBox): number =>
    faces.reduce((m, f) => {
      charge(4 * (f.ring.length + 4));
      return cut(f.ring, b).reduce((n, p) => Math.min(n, zAt(f.plane!, p) - drop), m);
    }, Number.POSITIVE_INFINITY);
  const isBelow = ([x0, y0, x1, y1]: PlanBox): boolean =>
    x1 - x0 > 2 * PAST_REACH &&
    y1 - y0 > 2 * PAST_REACH &&
    least([x0 + PAST_REACH, y0 + PAST_REACH, x1 - PAST_REACH, y1 - PAST_REACH]) < -LEVEL;
  const [stair, hole] = [pieces.some(isBelow), holes.some(isBelow)];
  const headUnderRoof = Math.max(least(head), 0);
  return {
    roof: { roof, ...storeys, unlined },
    headUnderRoof,
    head: Math.min(headUnderRoof, cap),
    flight: Math.min(Math.max(minOf(pieces.map(least)), 0), cap),
    highest: maxOf(faces.map((f) => f.top)),
    ...(stair || hole
      ? { below: stair && hole ? ("both" as const) : stair ? ("stair" as const) : ("void" as const) }
      : {}),
  };
}
