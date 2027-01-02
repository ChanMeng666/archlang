/**
 * A throwaway plan resolved without inserting it or its storeys into any stage memo, by the readers
 * handed in. Apart from `src/resolve-full.ts` because the publisher of a report's fixes
 * (`src/publish-fixes.ts`) reads its trials so, and a page that loads it has no site keeps' reader.
 */
import type { PlanNode } from "./ast.js";
import type { PositionFix } from "./attach-pos-fix.js";
import {
  levelBlocks,
  makeLevelPlan,
  type PlanResolution,
  resolveImpl,
  resolveLevelsImpl,
  siteExtras,
  twoReadings,
} from "./ir.js";
import type { SiteKeepReader } from "./keep.js";
import type { KeepMeasures } from "./keep-measure.js";
import type { PluginChecks } from "./plugin-shape-check.js";
import type { Registry } from "./registry.js";
import type { World } from "./world.js";
import { stepsBeforeIn } from "./written-faces.js";

/** `stepsBefore`: the evaluation steps already spent, so that several resolutions can share one budget. Not given,
 *  it is what `world` carries, as for a reading of the written lengths (`startingAt`, `src/written-faces.ts`). */
export function resolveAllUnmemoisedWith(
  site: SiteKeepReader | undefined,
  ast: PlanNode,
  registry: Registry,
  world: World,
  stepsBefore = stepsBeforeIn(world),
  attachPosFix: PositionFix | undefined,
  keeps: KeepMeasures | undefined,
  checks: PluginChecks | undefined,
): PlanResolution {
  const blocks = levelBlocks(ast);
  if (blocks.length)
    return twoReadings<PlanResolution>((before = stepsBefore) =>
      // biome-ignore format: one line per call, as the other entries write it
      resolveLevelsImpl(site, ast, blocks, registry, world, resolveImpl, makeLevelPlan, before, attachPosFix, keeps, checks),
    );
  const extras = siteExtras(site, attachPosFix, keeps, checks);
  return twoReadings<PlanResolution>((before = stepsBefore) => ({
    ...resolveImpl(ast, registry, world, { ...extras, stepsBefore: before }),
    levels: [],
  }));
}
