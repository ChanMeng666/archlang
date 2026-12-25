/**
 * The floor under an outdoor surface over a room (card RM9.558). A storey's slab is its rooms and its wall outline
 * (`slab.ts`), so a room under the terrace of the storey above had only the 50 mm surface over it, and was drawn open
 * to the sky. What of an outdoor surface lies over a room of the storey below carries the slab of its own storey too.
 *
 * Left as it was: what lies over no room, a room under a roof the plan writes for it, a void, and what the slab covers
 * already.
 */
import type { Assumption, Level, Polygon } from "../scene3d/types.js";
import { roofsOver, thinStrip } from "./roof.js";
import { planArea, rectPolygon, slabPlan } from "./slab.js";
import type { SlabCuts } from "./slab-cuts.js";

/** Less than this (µm², 1 cm²) of a slab is not laid. */
const LEAST_UM2 = 1e8;
const UM2_PER_MM2 = 1e6;

/**
 * The slab of the storey at `at`, what outdoor surfaces over a room add to it included, `null` when `pay` refuses.
 * Without an outdoor surface over a room it is {@link slabPlan} itself. Every cut is paid for in `cuts`: a surface it
 * does not reach is left without a slab, and the ledger says so.
 */
export function storeySlab(
  levels: readonly Level[],
  at: number,
  ledger: Assumption[],
  cuts: SlabCuts,
  pay?: (n: number) => boolean,
): { region: Polygon[]; pieces: Polygon[] } | null {
  const lv = levels[at] as Level;
  const below = levels[at - 1];
  const own = slabPlan(lv, ledger, pay);
  if (!own || !below?.floors.length || !lv.outdoor.length) return own;
  const rooms = below.floors.map((f) => f.polygon);
  const taken: Polygon[] = [
    ...own.region,
    ...roofsOver(below, levels).flatMap((r) =>
      r.planes ? r.planes.map((p): Polygon => ({ outer: p.ring })) : [{ outer: r.ring }],
    ),
    ...lv.voids.map((v) => rectPolygon([v.at[0], v.at[1], v.at[0] + v.size.w, v.at[1] + v.size.h])),
  ];
  const [region, pieces] = [[...own.region], [...own.pieces]];
  for (const o of lv.outdoor) {
    const over = cuts.cut(o.polygon, rooms, "roof");
    const free = over?.under.map((p) => cuts.cut(p, taken, "roof"));
    const row = { kind: "slab", id: o.id, field: `under_outdoor(L${lv.level})` } as const;
    if (!free || free.includes(null)) {
      ledger.push({
        ...row,
        value: "not laid: what of it lies over a room could not be cut",
        provenance: "default",
        rule: "slab-under-outdoor-unresolved",
      });
      continue;
    }
    const laid = free.flatMap((s) => s?.clear ?? []).filter((p) => planArea([p]) > LEAST_UM2 && !thinStrip(p));
    if (!laid.length) continue;
    for (const p of laid) {
      region.push(p);
      pieces.push(p);
      taken.push(p);
    }
    ledger.push({
      ...row,
      value: { area_mm2: Math.round(planArea(laid) / UM2_PER_MM2), over_storey: below.level },
      provenance: "derived",
      rule: "slab-under-outdoor",
    });
  }
  return { region, pieces };
}
