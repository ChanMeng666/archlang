/**
 * The resolver as every entry of the package runs it: with the reader of the site keeps
 * (`siteKeepReader`, `src/keep-site.ts`; ADR 0038), the measures of every other keep
 * (`KEEP_MEASURES`, `src/keep-measure.ts`) and the checks of a plugin's results
 * (`PLUGIN_CHECKS`, `src/plugin-shape-check.ts`) handed in, and what checks an opening's new place (`WALL_ADVICE`, `src/wall-advice.ts`).
 *
 * Apart because the playground's compiler and describe chunks take whole files
 * (`src/compile-path.ts`, `src/describe-path.ts`): the resolver itself (`src/ir.ts`,
 * `src/analyze.ts`) takes the reader as an argument and never imports it, so a page that only
 * draws does not carry the lot's geometry. Nothing those two entries reach may import this file;
 * they hand the reader on (`compileWithoutErrorCard`, `describeWithoutClearHeights`), and a plan
 * resolved with none says of each site keep that it was not checked, never that it holds.
 */
import { WALL_ADVICE } from "./wall-advice.js";
import type { PlanNode } from "./ast.js";
import type { AnalyzeOptions } from "./analyze.js";
import { readAsWritten, resolvePlanWith } from "./resolve-plan.js";
import type { Diagnostic } from "./diagnostics.js";
import {
  levelBlocks,
  makeLevelPlan,
  type PlanResolution,
  type ResolvedLevel,
  type ResolvedPlan,
  resolveAllWith,
  resolveImpl,
  resolveLevelsImpl,
  resolveWith,
  siteExtras,
  twoReadings,
} from "./ir.js";
import { KEEP_MEASURES } from "./keep-measure.js";
import { siteKeepReader } from "./keep-site.js";
import { PLUGIN_CHECKS } from "./plugin-shape-check.js";
import { BUILTIN_REGISTRY, type Registry } from "./registry.js";
import { NULL_WORLD, type World } from "./world.js";

/** {@link resolveWith} with the site keeps' reader: the single-plan projection of {@link resolveAll}. */
export function resolve(
  ast: PlanNode,
  registry: Registry = BUILTIN_REGISTRY,
  world: World = NULL_WORLD,
): { ir: ResolvedPlan; diagnostics: Diagnostic[] } {
  return resolveWith(siteKeepReader, ast, registry, world, WALL_ADVICE.attachPosFix, KEEP_MEASURES, PLUGIN_CHECKS);
}

/** {@link resolveAllWith} with the site keeps' reader: one resolved plan per storey, memoised. */
export function resolveAll(
  ast: PlanNode,
  registry: Registry = BUILTIN_REGISTRY,
  world: World = NULL_WORLD,
): PlanResolution {
  return resolveAllWith(siteKeepReader, ast, registry, world, WALL_ADVICE.attachPosFix, KEEP_MEASURES, PLUGIN_CHECKS);
}

/** Resolve a throwaway parsed plan, with the site keeps' reader, without inserting it or its storeys into any stage memo. */
export function resolveAllUnmemoised(ast: PlanNode, registry: Registry, world: World): PlanResolution {
  const blocks = levelBlocks(ast);
  if (blocks.length)
    return twoReadings<PlanResolution>((before) =>
      // biome-ignore format: one line per call, as the other entries write it
      resolveLevelsImpl(siteKeepReader, ast, blocks, registry, world, resolveImpl, makeLevelPlan, before ?? 0, WALL_ADVICE.attachPosFix, KEEP_MEASURES, PLUGIN_CHECKS),
    );
  const extras = siteExtras(siteKeepReader, WALL_ADVICE.attachPosFix, KEEP_MEASURES, PLUGIN_CHECKS);
  return twoReadings<PlanResolution>((stepsBefore) => ({
    ...resolveImpl(ast, registry, world, stepsBefore === undefined ? extras : { ...extras, stepsBefore }),
    levels: [],
  }));
}

/**
 * {@link resolvePlanWith} with the site keeps' reader: parse, link and resolve a source (its
 * promise is written there). Public from the package root (ADR 0031).
 */
export function resolvePlan(
  source: string,
  opts: AnalyzeOptions = {},
): { ir: ResolvedPlan | null; diagnostics: Diagnostic[]; levels: ResolvedLevel[]; plan?: PlanNode } {
  return resolvePlanWith(siteKeepReader, source, opts, WALL_ADVICE);
}

/** The resolution `compile()` drew `source` from, read by the written lengths as {@link resolvePlan}'s is. */
export const resolutionAsWritten = <T extends ReturnType<typeof resolvePlan>>(
  source: string,
  drawn: T,
  opts: AnalyzeOptions = {},
): T => readAsWritten(siteKeepReader, source, drawn, opts, WALL_ADVICE);
