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
 * The same default on a plan whose `site` writes a `terrain` and no `ground`: `meta.groundZ` is one height, a
 * flat `ground 0`, and does not read the terrain. The mesh reads `meta.terrain`; a section, an elevation and the
 * roof plan draw the ground level.
 */
export const GROUND_Z_TERRAIN_RULE = "ground-z-terrain-not-read";

/** Every ledger row `groundZOf` writes: a fact of the Scene3D alone, never of the Mesh3D. */
export const GROUND_Z_RULES: ReadonlySet<string> = new Set([GROUND_Z_DEFAULT_RULE, GROUND_Z_TERRAIN_RULE]);

/**
 * Whether a storey is mostly buried: the outdoor ground (`ground`, on the levels' z) is over half its height.
 * The storey over it is then the nearer to the ground.
 */
export const buried = (lv: Pick<Level, "elevation" | "storeyHeight">, ground: Um): boolean =>
  ground - lv.elevation > lv.storeyHeight / 2;

/**
 * `meta.groundLevels` (card RM9.427): the storeys whose outdoor surfaces lie on the declared ground. From the
 * storey whose floor is nearest the ground (`buried`) up to the `datum level` storey when that one is higher: a
 * garden is drawn on the ground floor also where the ground is down at the cellar's door. `undefined` for a
 * plan that writes no `ground`.
 */
export function groundLevelsOf(
  ir: Pick<ResolvedPlan, "site" | "siteWithoutStreet">,
  levels: readonly Pick<Level, "level" | "elevation" | "storeyHeight">[],
  datumLevel: number | undefined,
  ground: Um,
): number[] | undefined {
  if ((ir.site ?? ir.siteWithoutStreet)?.ground === undefined) return undefined;
  return storeysAt(levels, datumLevel, ground, ground);
}

/** The storeys from the one nearest `low` to the one nearest `high`, or to the `datum level` one if that is higher. */
export function storeysAt(
  levels: readonly Pick<Level, "level" | "elevation" | "storeyHeight">[],
  datumLevel: number | undefined,
  low: Um,
  high: Um,
): number[] {
  const nearest = (ground: Um): number =>
    levels.reduce((n, _, i) => (i > 0 && buried(levels[i - 1] as Level, ground) ? i : n), 0);
  const datum = levels.findIndex((l) => l.level === datumLevel);
  return levels.slice(nearest(low), Math.max(nearest(high), datum) + 1).map((l) => l.level);
}

/** ±0 on the levels' z: the `datum level` storey's floor, else the lowest storey's. */
export const zeroOf = (levels: readonly Pick<Level, "level" | "elevation">[], datumLevel: number | undefined): Um =>
  (datumLevel === undefined ? undefined : levels.find((l) => l.level === datumLevel))?.elevation ?? 0;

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
  const zero = zeroOf(levels, datumLevel);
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
