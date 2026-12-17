/**
 * The Scene3D's outdoor ground level (card DS12), kept in a leaf with no core value import so the mesh
 * stage can name its ledger rule without reaching the core.
 */
import type { ResolvedPlan } from "@chanmeng666/archlang";
import { um } from "../units.js";
import type { Assumption, Level, Um } from "./types.js";

/** The ledger rule of a Scene3D whose plan writes no `site { ground }`: its `meta.groundZ` is 0. */
export const GROUND_Z_DEFAULT_RULE = "ground-z-default-0";

/**
 * `meta.groundZ` (DS12): the plan's `site { ground <mm> }`, measured from ±0 (the floor of the
 * `datum level` storey, else the lowest storey's), moved onto the Scene3D's z by adding that storey's
 * elevation; 0, ledgered, when the plan writes no `ground`. Both terms are integer µm, so the sum is
 * exact.
 */
export function groundZOf(
  ir: Pick<ResolvedPlan, "site" | "siteWithoutStreet">,
  levels: readonly Pick<Level, "level" | "elevation">[],
  datumLevel: number | undefined,
  ledger: Assumption[],
): Um {
  const ground = (ir.site ?? ir.siteWithoutStreet)?.ground;
  if (ground === undefined) {
    ledger.push({ kind: "site", field: "groundZ", value: 0, provenance: "default", rule: GROUND_Z_DEFAULT_RULE });
    return 0;
  }
  const datum = datumLevel === undefined ? undefined : levels.find((l) => l.level === datumLevel);
  return um(ground) + (datum?.elevation ?? 0);
}
