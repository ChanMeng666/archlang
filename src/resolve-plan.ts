/**
 * A source parsed, linked and resolved, for every reading of a plan but its drawing.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and `compile()` runs these steps itself (`src/pipeline.ts`).
 */
import { parse, type ParseResult } from "./parser.js";
import { link } from "./import.js";
import { EDIT_ADVICE, type EditAdvice, publishFixes } from "./publish-fixes.js";
import { resolveAllWith, type PlanResolution, type ResolvedLevel, type ResolvedPlan, type RRoom } from "./ir.js";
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
import { noteAnalysisSteps } from "./analysis-steps.js";
import { asksReading } from "./written-faces.js";
import { onWrittenFaces, resolvedOn, writtenRoomsOf } from "./written-reading.js";
import { evaluationSteps } from "./ir/evaluation-steps.js";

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
 * it, and with `undefined` a site keep is read by nothing and its row says so. `advice` is what its edits are checked by.
 */
export function resolvePlanWith(
  site: SiteKeepReader | undefined,
  source: string,
  opts: AnalyzeOptions = {},
  advice: EditAdvice = EDIT_ADVICE,
): { ir: ResolvedPlan | null; diagnostics: Diagnostic[]; levels: ResolvedLevel[]; plan?: PlanNode } {
  const drawn = withPluginInput(opts.plugins, (plugins) => {
    const registry = plugins?.length ? createRegistry(plugins) : BUILTIN_REGISTRY;
    const world = opts.world ?? NULL_WORLD;
    const fix = advice.attachPosFix;
    const resolve = (a: PlanNode, r: Registry, w: World) =>
      resolveAllWith(site, a, r, w, fix, KEEP_MEASURES, PLUGIN_CHECKS);
    return resolveParsed(source, parse(source, registry), registry, world, resolve, parse, (a, spent) =>
      advice.resolveAllUnmemoisedWith(site, a, registry, world, spent, fix, KEEP_MEASURES, PLUGIN_CHECKS),
    );
  });
  return readAsWritten(site, source, drawn, opts, advice);
}

/** The steps {@link readAsWritten} noted for each resolution it has read. It reads none twice, and notes
 *  them again, so a count does not depend on what was read before (as `meteredScene` does). */
const read = new WeakMap<ResolvedPlan, number>();

/**
 * A resolution with its rooms on the wall faces the written lengths meet (`src/written-reading.ts`). For
 * {@link resolvePlanWith}, and for an analysis handed the resolution `compile()` drew from.
 */
export function readAsWritten<
  T extends { ir: ResolvedPlan | null; diagnostics: Diagnostic[]; levels: ResolvedLevel[]; plan?: PlanNode },
>(
  site: SiteKeepReader | undefined,
  source: string,
  drawn: T,
  opts: AnalyzeOptions = {},
  advice: EditAdvice = EDIT_ADVICE,
): T {
  const { ir, levels, diagnostics, plan } = drawn;
  // Without an imperial literal nothing was rounded, and the drawn lengths are the written ones.
  if (!ir || !plan?.imperial) return drawn;
  const before = read.get(ir);
  if (before !== undefined) {
    noteAnalysisSteps(before);
    return drawn;
  }
  const registry = opts.plugins?.length ? createRegistry(opts.plugins) : BUILTIN_REGISTRY;
  const world = opts.world ?? NULL_WORLD;
  const resolve = (a: PlanNode, r: Registry, w: World) =>
    resolveAllWith(site, a, r, w, advice.attachPosFix, KEEP_MEASURES, PLUGIN_CHECKS);
  const by = { registry, world, resolve, parse, link, plugins: registry !== BUILTIN_REGISTRY };
  const { rooms, steps } = writtenRoomsOf(source, plan, { ir, levels, diagnostics }, by);
  if (!rooms) {
    read.set(ir, steps);
    return drawn;
  }
  // What the stage memo holds, and what a compile drew, is shared and never marked.
  const fresh = resolvedOn(rooms, plan, by);
  const again = evaluationSteps(fresh);
  noteAnalysisSteps(again);
  for (const { elements } of fresh.levels.length ? fresh.levels.map((l) => l.ir) : [fresh.ir])
    for (const e of elements) if (e.kind === "room" && e._onFaces) (e as RRoom)._contact = e._onFaces;
  read.set(fresh.ir, steps + again);
  return { ...drawn, ir: fresh.ir, levels: fresh.levels };
}

/** Shared link, resolve and diagnostic handling for analysis and unmemoised repair trials. `trial` is for a
 *  report a person reads: its spelling fixes are tried (`proveSpelling`), and elsewhere they stay suggestions. */
export function resolveParsed(
  source: string,
  { plan, diagnostics: parseDiags }: ParseResult,
  registry: Registry,
  world: World,
  resolve: (ast: PlanNode, registry: Registry, world: World) => PlanResolution,
  parseModule = parse,
  trial?: (ast: PlanNode, stepsBefore: number) => PlanResolution,
): ReturnType<typeof resolvePlanWith> {
  const linked = plan ? link(plan, world, registry, parseModule) : null;
  const asDrawn = linked ? resolve(linked.plan, registry, world) : null;
  const sound = ![...parseDiags, ...(linked?.diagnostics ?? [])].some((d) => d.severity === "error");
  const resolved =
    linked && asDrawn && sound && asksReading(linked.plan, asDrawn)
      ? onWrittenFaces(source, linked.plan, asDrawn, {
          registry,
          world,
          resolve,
          parse: parseModule,
          link,
          plugins: registry !== BUILTIN_REGISTRY,
        })
      : asDrawn;
  // Capped as `compile()` caps them (EH-D8): at most MAX_DIAGNOSTICS, then one `E_DIAGNOSTIC_LIMIT`;
  // a terrain no wall stands on yields to every error, a parse or import error included (RM9.112).
  const diagnostics: Diagnostic[] = capDiagnostics(
    withoutTerrainMissOnError([...parseDiags, ...(linked?.diagnostics ?? []), ...(resolved?.diagnostics ?? [])]),
    source.length,
  );

  publishFixes(source, linked?.plan, diagnostics, registry, world, resolved, trial);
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
