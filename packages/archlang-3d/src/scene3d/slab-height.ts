/** Storey clearances shared by the mesh, the walker and the browser replay.
 * The browser opens leaves from Scene3D alone, without building a slab. */
import type { Mesh3D } from "../mesh/types.js";
import type { Level, Opening } from "./types.js";

const MM = 1000;
export const SLAB_MM = 200;

/**
 * A storey's slab thickness (µm): its own `level … slab` when the plan writes one (`Level.slab`,
 * card RM6.1b), else {@link SLAB_MM}, ledgered `slab-default-200`. Never guessed from anything else.
 */
const slabUm = (lv: Pick<Level, "slab">): number => lv.slab ?? SLAB_MM * MM;

type SlabLevel = Pick<Level, "slab" | "elevation">;

/**
 * Whether a storey's authored slab reaches the floor of the storey below it (the core's
 * `slab-above-too-thick`: the storey below's height less this slab is not positive). Only an
 * authored slab: the default's 200 mm keeps the build it always had.
 */
export const slabTooThick = (lv: SlabLevel, below: SlabLevel | undefined): boolean =>
  below !== undefined && lv.slab !== undefined && lv.elevation - lv.slab - below.elevation <= 0;

/**
 * A storey's slab underside (µm): `elevation − thickness`, except an authored slab that reaches the
 * storey below's floor ({@link slabTooThick}), which is laid down to that floor and no further
 * (ledgered `slab-above-too-thick`), so it never passes into the slab and storey below.
 */
export const slabBottom = (lv: SlabLevel, below: SlabLevel | undefined): number =>
  slabTooThick(lv, below) ? (below as SlabLevel).elevation : lv.elevation - slabUm(lv);

/** A low landing door needs no continuation. A taller one without a resolved
 * top was refused. Walking and proximity opening must agree on that distinction. */
export function clearLanding(o: Opening, lower: Level, upper: Level | undefined, base: Level = lower): boolean {
  return (
    !!o.on &&
    !o.on.slab &&
    // Over its own storey and not opened there: nothing of it is built.
    !o.on.unbuilt &&
    !!upper &&
    (o.on.top !== undefined || o.head <= slabBottom(upper, base) - lower.elevation)
  );
}

/** The outline a storey's slab was laid by. `mesh`: what the scene was built into. */
export const slabOutline = (l: Level, mesh?: Pick<Mesh3D, "wholeSlabs">): Level["footprint"] =>
  mesh?.wholeSlabs?.includes(l.level) ? l.footprint : (l.house ?? l.footprint);

/**
 * The storey a landing door's doorway starts in and the one over it: the door's own storey `levels[i]` and the
 * next, or, on a stair that climbs past storeys (`on.from`, card RM9.576), those many further up.
 */
export function landingStoreys(
  o: Opening,
  levels: readonly Level[],
  i: number,
): [Level | undefined, Level | undefined] {
  const b = i + (o.on?.from ?? 0);
  return [levels[b], levels[b + 1]];
}
