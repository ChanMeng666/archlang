/**
 * What stands under the foot of a stair that hangs over a lower outdoor ground (card RM9.502): a plain plinth, from
 * that ground up to the floor the stair climbs from. The plan says nothing of it, so it is assumed, in the ledger
 * (`stair-plinth-assumed`) and on a sheet. The stair stays the core's: its risers and their heights do not change.
 *
 * Only where the plan has a ground (`StoreyGround`), and only over it: what of the foot lies over the building, a deck or
 * a balcony stands on that floor already, and over a deck's own steps nothing is put. On a slope the plinth goes down
 * to the lowest ground round it.
 */
import type { Polygon, Stair, Um } from "../scene3d/types.js";
import { heightsMm } from "./terrain.js";
import type { StoreyGround } from "./site-ground.js";
import type { SlabCuts } from "./slab-cuts.js";
import { thinStrip } from "./roof.js";
import { isSliver } from "./slab.js";
import { stairFoot } from "./stair.js";

export const STAIR_PLINTH_RULE = "stair-plinth-assumed";

/**
 * A piece of the foot narrower than this (µm), one end to the other or on the average round a corner, hangs over by a
 * slip of the drawing, not by a plinth's width.
 */
const LEAST_UM = 20_000;

/** A piece of a plinth: its plan, and the ground it goes down to. */
export interface Plinth {
  poly: Polygon;
  foot: Um;
}

/**
 * The plinth under `stair`, which climbs `rise` µm from a floor at `floor`: no piece where its foot does not hang;
 * `undefined` where that cannot be told (a cut that does not resolve, or past the allowance).
 */
export function stairPlinth(
  stair: Stair,
  rise: Um,
  floor: Um,
  ground: Pick<StoreyGround, "atFloor" | "lowestUnder">,
  cuts: SlabCuts,
): Plinth[] | undefined {
  const plan = stairFoot(stair, rise);
  if (!plan) return [];
  const cut = cuts.cut(plan, ground.atFloor());
  if (!cut) return undefined;
  const out: Plinth[] = [];
  for (const poly of cut.clear) {
    if (thinStrip(poly, LEAST_UM) || isSliver(poly, LEAST_UM / 1000)) continue;
    const foot = ground.lowestUnder(poly, (n) => cuts.charge(n));
    if (foot === undefined) return undefined;
    if (foot !== "none" && foot < floor) out.push({ poly, foot });
  }
  return out;
}

/** A plinth's row in the ledger: what is assumed, and from where to where it goes. */
export const plinthValue = (plinth: readonly Plinth[], floor: Um) => ({
  foot: heightsMm(plinth.map((p) => p.foot)),
  top: floor / 1000,
  material: "as the floor slab",
});
