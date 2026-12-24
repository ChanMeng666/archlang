/**
 * A flat ground that lies higher than a floor, open over what stays at that floor (card RM9.471).
 */
import type { Assumption, Level, Polygon } from "../scene3d/types.js";
import { prism } from "./extrude.js";
import type { StoreyGround } from "./site-ground.js";
import { SlabCuts } from "./slab-cuts.js";
import { solidSteps } from "./steps.js";
import { isNothing } from "./terrain.js";

const unresolved = (id: string, level: number): Assumption => ({
  kind: "outdoor",
  id,
  field: `open(L${level})`,
  value: "not cut: it is whole over what stays at the floor under it",
  provenance: "default",
  rule: "outdoor-ground-cut-unresolved",
});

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
    lv.outdoor.flatMap((o) =>
      grounds[i]?.parts.has(o.id) ? [] : [{ e: lv.elevation, polygon: o.polygon, steps: !!solidSteps(o) }],
    ),
  );
  for (const [i, lv] of levels.entries()) {
    const ground = grounds[i];
    if (!ground) continue;
    const under: Polygon[] = [];
    const landings: Polygon[] = [];
    if (!cuts.charge(stays.length)) {
      for (const { id } of lv.outdoor) if (ground.parts.has(id)) ledger.push(unresolved(id, lv.level));
      continue;
    }
    for (const s of stays) {
      if (s.e >= ground.flat) continue;
      under.push(s.polygon);
      if (s.steps) landings.push(s.polygon);
    }
    if (under.length === 0) continue;
    for (const { id } of lv.outdoor) {
      const part = ground.parts.get(id);
      const flat = part && (part.off ?? part.clear);
      if (!part || !flat?.length) continue;
      const cut = flat.map((p) => cuts.cut(p, under, "roof"));
      if (cut.every((s) => s?.under.length === 0)) continue;
      const off = cut.flatMap((s): Polygon[] => s?.clear ?? []).filter((p) => !isNothing(p));
      // A piece whose outlines touch in a point is no prism.
      if (cut.includes(null) || off.some((p) => !prism(p, 0, 1))) ledger.push(unresolved(id, lv.level));
      else if ([part.on, off, part.under, part.past, part.raised].every((p) => !p?.length))
        ground.keep(id, "nothing of it is left on the ground");
      else {
        // Keep the original one-pass cut, including its fallback for a mat wholly on a landing.
        const before = cuts.refused;
        const openedOverSteps =
          part.openedOverSteps ||
          (landings.length > 0 && flat.some((p) => landings.some((q) => cuts.shared(p, q) !== 0)));
        if (cuts.refused !== before) ledger.push(unresolved(id, lv.level));
        else ground.parts.set(id, { ...part, off, openedOverSteps });
      }
    }
  }
  return ledger;
}
