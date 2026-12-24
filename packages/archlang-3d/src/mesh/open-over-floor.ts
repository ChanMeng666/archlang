/**
 * A flat ground that lies higher than a floor, open over what stays at that floor (card RM9.471).
 */
import type { Assumption, Level, Polygon } from "../scene3d/types.js";
import { prism } from "./extrude.js";
import type { StoreyGround } from "./site-ground.js";
import { SlabCuts } from "./slab-cuts.js";
import { solidSteps } from "./steps.js";
import { isNothing } from "./terrain.js";

/**
 * Opens the surfaces on a flat ground higher than a floor over what stays at that floor, as `StepsPlace.open` does
 * over steps: a deck, a balcony, a surface that was not cut, or a yard of a storey that is not at the ground. One
 * with nothing left goes back to the floor whole, as a mat on a deck. The parts are changed in `grounds`. Every pair
 * is paid for in `cuts` before it is read; a surface it does not reach stays whole, and is said.
 */
export function openOverFloor(
  levels: readonly Level[],
  grounds: ReadonlyArray<StoreyGround | undefined>,
  cuts = new SlabCuts(),
): Assumption[] {
  const ledger: Assumption[] = [];
  // Settled before any part is changed.
  const stays = levels.flatMap((lv, i) =>
    // StepsPlace cuts the landing along with its flight and records one row for the two.
    // Cutting it here first would hide an opening over only the landing from that ledger.
    lv.outdoor.flatMap((o) => (grounds[i]?.parts.has(o.id) || solidSteps(o) ? [] : [{ e: lv.elevation, polygon: o.polygon }])),
  );
  for (const [i, lv] of levels.entries()) {
    const ground = grounds[i];
    if (!ground) continue;
    const under = stays.filter((s) => s.e < ground.flat).map((s) => s.polygon);
    if (under.length === 0) continue;
    for (const { id } of lv.outdoor) {
      const part = ground.parts.get(id);
      const flat = part && (part.off ?? part.clear);
      if (!part || !flat?.length) continue;
      const cut = flat.map((p) => cuts.cut(p, under, "roof"));
      if (cut.every((s) => s?.under.length === 0)) continue;
      const off = cut.flatMap((s): Polygon[] => s?.clear ?? []).filter((p) => !isNothing(p));
      // A piece whose outlines touch in a point is no prism.
      if (cut.includes(null) || off.some((p) => !prism(p, 0, 1)))
        ledger.push({
          kind: "outdoor",
          id,
          field: `open(L${lv.level})`,
          value: "not cut: it is whole over what stays at the floor under it",
          provenance: "default",
          rule: "outdoor-ground-cut-unresolved",
        });
      else if ([part.on, off, part.under, part.past, part.raised].every((p) => !p?.length))
        ground.keep(id, "nothing of it is left on the ground");
      else ground.parts.set(id, { ...part, off });
    }
  }
  return ledger;
}
