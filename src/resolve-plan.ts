/**
 * A source parsed, linked and resolved, for every reading of a plan but its drawing.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and `compile()` runs these steps itself (`src/pipeline.ts`).
 */
import { parse, type ParseResult } from "./parser.js";
import { link } from "./import.js";
import { EDIT_ADVICE, publishFixes } from "./publish-fixes.js";
import { resolveAllWith, type PlanResolution, type ResolvedLevel, type ResolvedPlan } from "./ir.js";
import type { SiteKeepReader } from "./keep.js";
import { KEEP_MEASURES } from "./keep-measure.js";
import type { PlanNode } from "./ast.js";
import { BUILTIN_REGISTRY, createRegistry, type Registry } from "./registry.js";
import { NULL_WORLD, type World } from "./world.js";
import { type Diagnostic, capDiagnostics } from "./diagnostics.js";
import { withoutTerrainMissOnError } from "./terrain-diagnostics.js";
import type { AnalyzeOptions } from "./analyze.js";
import { withPluginInput } from "./plugin-input.js";
import { PLUGIN_CHECKS } from "./plugin-shape-check.js";

/**
 * Run parse → link → resolve (the same pipeline as `compile`, semantics live in
 * {@link import("./ir.js").resolveAll}). Returns the resolved IR, or `null` when fatal
 * errors prevented resolution, alongside every diagnostic. Never throws on user-source
 * problems.
 *
 * Multi-storey (`level <n> { … }`): `ir` is the LOWEST storey — the same "page 1" that
 * `compile().svg` draws, so every existing single-plan consumer keeps working — while
 * `diagnostics` aggregates EVERY storey's problems (each tagged with `Diagnostic.level`),
 * so a fault on the top floor can never slip past a gate that only read `ir`. `levels`
 * carries the whole set for consumers that summarize or lint per storey; it is `[]` for a
 * single-storey plan (append-only field).
 *
 * This is the body of the package's `resolvePlan` (`src/resolve-full.ts`, public from the package
 * root, ADR 0031: fields of the result are only ever added, and the semantics above are the
 * promise; underscore-prefixed IR fields are not part of it). `site` is the reader of the plan's
 * site keeps, handed in as {@link import("./ir.js").resolveAllWith} takes it: `resolvePlan` passes
 * it, and with `undefined` a site keep is read by nothing and its row says so.
 */
export function resolvePlanWith(
  site: SiteKeepReader | undefined,
  source: string,
  opts: AnalyzeOptions = {},
): { ir: ResolvedPlan | null; diagnostics: Diagnostic[]; levels: ResolvedLevel[]; plan?: PlanNode } {
  return withPluginInput(opts.plugins, (plugins) => {
    const registry = plugins?.length ? createRegistry(plugins) : BUILTIN_REGISTRY;
    return resolveParsed(source, parse(source, registry), registry, opts.world ?? NULL_WORLD, (a, r, w) =>
      resolveAllWith(site, a, r, w, EDIT_ADVICE.attachPosFix, KEEP_MEASURES, PLUGIN_CHECKS),
    );
  });
}

/** Shared link, resolve and diagnostic handling for analysis and unmemoised repair trials. */
export function resolveParsed(
  source: string,
  { plan, diagnostics: parseDiags }: ParseResult,
  registry: Registry,
  world: World,
  resolve: (ast: PlanNode, registry: Registry, world: World) => PlanResolution,
  parseModule = parse,
): ReturnType<typeof resolvePlanWith> {
  const linked = plan ? link(plan, world, registry, parseModule) : null;
  const resolved = linked ? resolve(linked.plan, registry, world) : null;
  // Capped as `compile()` caps them (EH-D8): at most MAX_DIAGNOSTICS, then one `E_DIAGNOSTIC_LIMIT`;
  // a terrain no wall stands on yields to every error, a parse or import error included (RM9.112).
  const diagnostics: Diagnostic[] = capDiagnostics(
    withoutTerrainMissOnError([...parseDiags, ...(linked?.diagnostics ?? []), ...(resolved?.diagnostics ?? [])]),
    source.length,
  );

  publishFixes(source, linked?.plan, diagnostics);
  const hasError = diagnostics.some((d) => d.severity === "error");
  const ok = resolved !== null && !hasError;
  // The linked plan rides along only for a read that walks the source (`describe --facts
  // depends`); every other caller ignores it.
  return {
    ir: ok ? resolved.ir : null,
    diagnostics,
    levels: ok ? resolved.levels : [],
    ...(ok && linked ? { plan: linked.plan } : {}),
  };
}
