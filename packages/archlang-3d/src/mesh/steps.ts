/**
 * The steps of an `outdoor` surface as solids (card RM9.432; `docs/plans/product-roadmap/design/entrance-steps.md`).
 *
 * With a height (`OutdoorSteps.drop`, the core's own answer) each tread stands from the foot of the steps up to its
 * own top, and a surface they lead `down` from is solid to that foot. Treads that lead `up` stand on the surface's
 * level. The core measures the height from the storey's floor, so such a surface stays at the floor on a declared
 * ground and on a terrain too, as a deck does.
 *
 * Without a height none is made up: the steps' plan is part of the flat surface, and the ledger says why.
 */
import { flightPlan, treadPlans, withFlight } from "../scene3d/steps.js";
import { FLOOR_SURFACES } from "../scene3d/terrain.js";
import type { Assumption, Level, Outdoor, OutdoorSteps, Polygon, Um } from "../scene3d/types.js";

/** The most treads a build stands up, in all its storeys: 317 flights of the most risers (64). A flight past it is
 *  built flat, and the ledger says so. */
export const MAX_STEP_TREADS = 20_000;

/**
 * The most flights the viewer's plane on a declared ground is opened over: the cut is read edge against edge, so its
 * time goes with the square of their number (0.3 s at this many). Past it the plane stays whole over all of them, and
 * the ledger says so.
 */
export const MAX_OPENED_FLIGHTS = 500;

/** Steps that are built with their height. */
export type SolidSteps = OutdoorSteps & { drop: Um };

/** The steps of a surface that are built with their height, once {@link settleSteps} has read it. */
export const solidSteps = (o: Pick<Outdoor, "steps">): SolidSteps | undefined =>
  o.steps?.drop ? (o.steps as SolidSteps) : undefined;

/** Whether a surface stays at its storey's floor whatever the ground outdoors. */
export const staysAtFloor = (o: Pick<Outdoor, "surface" | "steps">): boolean =>
  FLOOR_SURFACES.has(o.surface) || solidSteps(o) !== undefined;

/** The lowest height of a flight that leaves a surface at `e`: its foot, or for steps `up` the surface's own level. */
export const flightFoot = (s: SolidSteps, e: Um): Um => (s.dir === "down" ? e - s.drop : e);

/** The top of tread `k` (from 1, the one at the surface). A share of the whole height, so no rounding adds up. */
export const treadTop = (s: SolidSteps, e: Um, k: number): Um =>
  e + (s.dir === "down" ? -1 : 1) * Math.round((s.drop * k) / s.risers);

/** The treads of a flight: plan, foot and top. */
export function treadsOf(o: Pick<Outdoor, "polygon">, s: SolidSteps, e: Um): Array<{ plan: Polygon; z: [Um, Um] }> {
  const foot = flightFoot(s, e);
  return treadPlans(o.polygon, s).map((plan, k) => ({ plan, z: [foot, treadTop(s, e, k + 1)] }));
}

/** The top of a flight's lowest tread. */
export const lowestTop = (s: SolidSteps, e: Um): Um => Math.min(treadTop(s, e, 1), treadTop(s, e, s.risers - 1));

/** The flights of `lv` with a tread whose top lies below `z`, and the lowest such top: there the ground is over them. */
export const flightsBelow = (lv: Level, z: Um): Array<{ plan: Polygon; top: Um }> =>
  lv.outdoor.flatMap((o) => {
    const s = solidSteps(o);
    if (!s) return [];
    const top = lowestTop(s, lv.elevation);
    if (top >= z) return [];
    return [{ plan: flightPlan(o.polygon, s), top }];
  });

/** The lowest foot of the steps that lead down from a surface of `lv`; `undefined` when none do. */
export function lowestFoot(lv: Level): Um | undefined {
  let low: Um | undefined;
  for (const o of lv.outdoor) {
    const s = solidSteps(o);
    if (s?.dir === "down") low = Math.min(low ?? lv.elevation, flightFoot(s, lv.elevation));
  }
  return low;
}

/** The plans the viewer's plane at `z` is opened over for the steps under it, or the row that says why it is not. */
export function openedFlights(levels: readonly Level[], z: Um): { plans: Polygon[]; ledger: Assumption[] } {
  const plans = levels.flatMap((lv) => flightsBelow(lv, z).map((f) => f.plan));
  if (plans.length <= MAX_OPENED_FLIGHTS) return { plans, ledger: [] };
  const row: Assumption = {
    kind: "ground",
    field: "open_over_steps",
    value: { opened: false, flights_below_the_ground: plans.length, limit: MAX_OPENED_FLIGHTS },
    provenance: "default",
    rule: "ground-plane-over-steps",
  };
  return { plans: [], ledger: [row] };
}

/**
 * Settles, before anything is laid, which steps are built with their height. The others become part of their flat
 * surface: its outline takes in their plan, and `steps` goes. A plan without steps gets its own levels back.
 */
export function settleSteps(
  levels: readonly Level[],
  most = MAX_STEP_TREADS,
): { levels: Level[]; ledger: Assumption[] } {
  if (!levels.some((lv) => lv.outdoor.some((o) => o.steps))) return { levels: levels as Level[], ledger: [] };
  const ledger: Assumption[] = [];
  let left = most;
  const settled = levels.map((lv): Level => {
    if (!lv.outdoor.some((o) => o.steps)) return lv;
    const outdoor = lv.outdoor.map((o): Outdoor => {
      const s = o.steps;
      if (!s) return o;
      const field = `steps(L${lv.level})`;
      const treads = s.risers - 1;
      const solid = solidSteps(o);
      // Taken from the allowance here, so no tread is made that is not paid for.
      if (solid && treads <= left) {
        left -= treads;
        const e = lv.elevation;
        ledger.push({
          kind: "outdoor",
          id: o.id,
          field,
          value: {
            dir: s.dir,
            treads,
            drop_mm: solid.drop / 1000,
            drop_from: s.from,
            surface_mm: e / 1000,
            foot_mm: (s.dir === "down" ? e - solid.drop : e + solid.drop) / 1000,
          },
          provenance: "derived",
          rule: "outdoor-steps-solid",
        });
        if (s.startUnknown)
          ledger.push({
            kind: "outdoor",
            id: o.id,
            field: `steps_start_mm(L${lv.level})`,
            value: e / 1000,
            provenance: "default",
            rule: "outdoor-steps-start-at-floor",
          });
        return o;
      }
      ledger.push({
        kind: "outdoor",
        id: o.id,
        field,
        value: solid
          ? { built: "flat", why: "too many treads", treads, limit: most }
          : { built: "flat", why: s.omitted ?? "drop under 1 µm" },
        provenance: "default",
        rule: "outdoor-steps-flat",
      });
      const { steps: _, ...flat } = o;
      return { ...flat, polygon: withFlight(o.polygon, s) };
    });
    return { ...lv, outdoor };
  });
  return { levels: settled, ledger };
}
