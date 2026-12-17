/**
 * The Scene3D's outdoor ground level (card DS12), kept in a leaf with no core value import so the mesh
 * stage can name its ledger rule without reaching the core.
 */
import type { ResolvedPlan } from "@chanmeng666/archlang";
import { um } from "../units.js";
import type { Assumption, Level, Um } from "./types.js";

/**
 * The ledger rule of a Scene3D whose plan writes no `site { ground }`: the ground is taken as
 * `ground 0`, at ±0 (the `datum level` storey's floor, else the lowest storey's), so `meta.groundZ` is
 * that storey's elevation. The row's field names that zero: `ground_above_datum_mm`.
 */
export const GROUND_Z_DEFAULT_RULE = "ground-z-default-0";

/**
 * The same default on a plan whose `site` writes a `terrain` and no `ground`: the terrain is not read
 * into the Scene3D yet, so `meta.groundZ` is a flat `ground 0`, not the terrain's level.
 */
export const GROUND_Z_TERRAIN_RULE = "ground-z-terrain-not-read";

/** Every ledger row `groundZOf` writes: a fact of the Scene3D alone, never of the Mesh3D. */
export const GROUND_Z_RULES: ReadonlySet<string> = new Set([GROUND_Z_DEFAULT_RULE, GROUND_Z_TERRAIN_RULE]);

/**
 * `meta.groundZ` (DS12): the plan's `site { ground <mm> }`, measured from ±0 (the floor of the
 * `datum level` storey, else the lowest storey's), moved onto the Scene3D's z by adding that storey's
 * elevation. A plan that writes no `ground` reads as `ground 0` (ledgered: `ground-z-default-0`, or
 * `ground-z-terrain-not-read` when its `site` writes a `terrain`), so the answer is the datum storey's
 * floor, the same as writing `ground 0`. Both terms are integer µm, so the sum is exact.
 */
export function groundZOf(
  ir: Pick<ResolvedPlan, "site" | "siteWithoutStreet">,
  levels: readonly Pick<Level, "level" | "elevation">[],
  datumLevel: number | undefined,
  ledger: Assumption[],
): Um {
  const site = ir.site ?? ir.siteWithoutStreet;
  const datum = datumLevel === undefined ? undefined : levels.find((l) => l.level === datumLevel);
  const zero = datum?.elevation ?? 0;
  if (site?.ground === undefined) {
    ledger.push({
      kind: "site",
      field: "ground_above_datum_mm",
      value: 0,
      provenance: "default",
      rule: site?.terrain ? GROUND_Z_TERRAIN_RULE : GROUND_Z_DEFAULT_RULE,
    });
    return zero;
  }
  return um(site.ground) + zero;
}
