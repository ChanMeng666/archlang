/**
 * The one `compile()` pipeline: parse → link → resolve → render.
 *
 * Extracted verbatim from `src/index.ts` (WP: one compile pipeline for `compile()`
 * and the `reroll` twin-compile proof) so there is exactly one implementation of
 * "what does this source compile to" — `compile()` (`compile.ts`, re-exported by `index.ts`) wraps
 * `compileUncached` (`compile-uncached.ts`: {@link compileUncachedWithoutErrorCard} and the
 * `onError: "svg"` card, card 3.19) with its memoization cache and stays the public surface;
 * `reroll.ts`'s proof obligation calls this SAME function (with `noCache: true`)
 * instead of re-deriving the pipeline, so the two can never drift apart.
 *
 * Pure, synchronous and isomorphic — see `compile()`'s own doc comment in
 * `index.ts` for the full contract; nothing here differs from what it always was.
 * `compileWork` (`test/helpers/compile-work.ts`) runs the same pipeline with the drawing's work counters
 * (`src/compile-work.ts`) handed down; the result is the same with or without them.
 */

import { parse } from "./parser.js";
import { drawnView, lineWeightOutOfRange, resolveAllWith } from "./ir.js";
import type { SiteKeepReader } from "./keep.js";
import type { KeepMeasures } from "./keep-measure.js";
import type { PluginChecks } from "./plugin-shape-check.js";
import type { PlanResolution, ResolvedPlan } from "./ir.js";
import { drawScene, planTheme, TEXT_PAST_SHEET } from "./scene-build.js";
import type { Captions } from "./describe/caption.js";
import type { CirculationWalks } from "./overlays/circulation.js";
import { DEFAULT_TOL } from "./analyze/rooms.js";
import { type CompileWork, newCompileWork } from "./compile-work.js";
import { offerScene } from "./scene-memo.js";
import { type DrawRoom, drawBudgetDiagnostic } from "./draw-budget.js";
import {
  drawStorey,
  labelSteps,
  MAX_JOINERY_SPLIT_WORK,
  MAX_JOINERY_SPLIT_WORK_TOTAL,
  MAX_JOINERY_WORK,
  MAX_JOINERY_WORK_TOTAL,
  MAX_LABEL_WORK,
  MAX_LABEL_WORK_TOTAL,
  MAX_TAG_TESTS,
  MAX_TAG_TESTS_TOTAL,
  meterDraw,
} from "./draw-meter.js";
import type { PlanNode } from "./ast.js";
import type { toIso } from "./view/iso.js";
import { renderSvgWith } from "./backends/svg-drawing.js";
import type { SheetRenderers } from "./sheet-renderers.js";
import { wordSpanOf } from "./id-spans.js";
import { uncheckedRoofWindows, zoneFillHints } from "./ir/side-tables.js";
import { capDiagnostics, MAX_DIAGNOSTICS, offsetToLineCol } from "./diagnostics.js";
import { createRegistry, BUILTIN_REGISTRY } from "./registry.js";
import type { Runtime } from "./registry.js";
import { resolvedBy, resolveWritten } from "./written-resolve.js";
import { NULL_WORLD } from "./world.js";
import { coversComment } from "./import.js";
import type { EditAdvice } from "./publish-fixes.js";
import type { Scene } from "./scene.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import type { CompileError, CompileOptions, CompilePage, CompileResult } from "./types.js";
import { THEMES } from "./theme.js";
import { closest } from "./expr.js";
import { analysis } from "./analysis-tally.js";
import { withoutTerrainMissOnError } from "./terrain-diagnostics.js";
import { pushAll } from "./many.js";

/**
 * `W_UNKNOWN_THEME` (product-roadmap RM1.4b): the plan's `theme <name>` is neither a built-in
 * theme (`THEMES`) nor one this call registers (`opts.themes`), so it selects nothing and the plan
 * is drawn in the default theme, as it always was. In the library only `compile()` raises it,
 * because only the compile knows the registered themes (like {@link apiLineWeightOutOfRange});
 * `describe()` and `lint()` do not. The CLI's `validate` and `lint`, where no theme is ever
 * registered, raise it against `THEMES` alone (`src/cli/commands-analyze.ts`). A built-in name
 * never reaches here (the parser records the span only for a name `THEMES` lacks). The hint names
 * the nearest known name, read from the same two lists: the same word in another case first, else
 * {@link closest}'s.
 */
export function unknownThemeDiagnostic(plan: PlanNode, themes: Runtime["themes"] | undefined): Diagnostic | undefined {
  const name = plan.themeBase;
  if (name === undefined || plan.themeBaseSpan === undefined) return undefined;
  const registered = (themes ?? []).map((t) => t.name);
  if (registered.includes(name)) return undefined;
  const known = [...new Set([...registered, ...Object.keys(THEMES)])];
  const near = known.find((k) => k.toLowerCase() === name.toLowerCase()) ?? closest(name, known);
  return {
    severity: "warning",
    code: "W_UNKNOWN_THEME",
    message: `Unknown theme "${name}": it selects nothing, so the plan is drawn in the default theme${near !== null ? ` — did you mean "${near}"?` : ""}`,
    span: plan.themeBaseSpan,
    hints: [`The known themes: ${known.join(", ")}.`],
  };
}

/**
 * `E_OUT_OF_RANGE` when the `lineWeight` the drawing will use came from the compile options
 * (`opts.theme`, or a theme registered in `opts.themes` that the plan selects and does not
 * override) and its heaviest pen leaves the modelling range, by the rule the source's
 * `lineWeight` is held to (`checkDrawnSizes`, `src/ir/checks.ts`). The value has no source span, so
 * it is reported at the plan header. A built-in theme's weight is bounded and a source
 * `lineWeight` is checked by the resolver, so neither is re-checked here.
 */
function apiLineWeightOutOfRange(
  plan: PlanNode,
  ir: ResolvedPlan,
  storeys: Parameters<StoreyLayer>[0],
  opts: CompileOptions,
  runtime: Runtime,
): Diagnostic | undefined {
  let from: string | undefined;
  if (opts.theme?.lineWeight !== undefined) from = "from the compile options' `theme`";
  else if (ir.theme?.lineWeight === undefined) {
    const reg = runtime.themes?.find((t) => t.name === ir.themeBase);
    if (reg?.theme.lineWeight !== undefined) from = `from the theme "${reg.name}" in the compile options' \`themes\``;
  }
  if (from === undefined) return undefined;
  const lw = planTheme(ir, opts, runtime).theme.lineWeight;
  return lineWeightOutOfRange(storeys, lw, plan.headerSpan, runtime.registry, from);
}

/**
 * A layer drawn over each storey once it is drawn (RM9.74: the opt-in headroom lines,
 * `src/overlays/headroom.ts`). Handed every storey before any is drawn, it returns the primitives it
 * may draw (`units`, added to the drawing budget's estimate), its own diagnostics, and, unless one is
 * an error, what draws it on storey `i`'s Scene (appended after every node, so the Scene `lint()`
 * reads, offered before it draws, never holds it). `compileUncached` alone hands one, so the
 * playground's compiler chunk (`src/compile-path.ts`) does not carry the layer. A placement
 * error that only the finished Scene reveals is reported by `draw` and blocks the whole drawing. `room` is
 * what the estimate left of the drawing budget: a stroke past `units` is drawn only out of it. `warn` takes a warning that only the finished
 * Scene reveals (a headroom line drawn without its label).
 */
export type StoreyLayer = (
  storeys: readonly { ir: ResolvedPlan; level?: number }[],
  span: Span | undefined,
) => {
  units: number;
  diagnostics: Diagnostic[];
  draw?: (
    i: number,
    scene: Scene,
    onError?: (error: Diagnostic) => void,
    room?: DrawRoom,
    warn?: (warning: Diagnostic) => void,
  ) => void;
};

/**
 * One compile, uncached, without the error card; `work`, when given, counts the drawing's work
 * (see `compileWork`); `layer`, when given, draws over every storey ({@link StoreyLayer}); `iso`, when
 * given, draws `opts.view`'s axonometric, and without it `opts.view` is ignored (RM9.447); `walks`, when given,
 * draws the `circulation` overlay, and without it that overlay is not drawn; `words`, when
 * given, writes the caption of an accessible drawing and names its `dims auto` figures, and without it an accessible drawing has an
 * empty `<desc>` (`src/describe/caption.ts`); `site`, when
 * given, measures the plan's site keeps (`siteKeepReader`, `src/keep-site.ts`), and without it each is
 * reported as not checked, never as holding (`evaluateSiteKeeps`, `src/keep.ts`). An editor or API
 * supplies `advice` for position searches and final edit checks. The read-only embed omits it. `keeps`
 * (`KEEP_MEASURES`, `src/keep-measure.ts`) does the same for every other keep; `checks`
 * (`PLUGIN_CHECKS`, `src/plugin-shape-check.ts`) holds a plugin's results to their shape, and a caller that
 * hands none drops `opts.plugins` first (`chunkOptions`, `src/compile-drawing.ts`). `opts.refused` is what is wrong with the
 * `plugins` option itself (`src/plugin-input.ts`), reported first. `opts.onError` is not read here: a plan with an error has
 * `svg === ""`, as it has when `onError` is unset. `compileUncached` (`compile-uncached.ts`) is
 * this result with `onError: "svg"`'s card drawn into `svg` (card 3.19: in a module of its own, so
 * a bundle which never asks for the card, the playground's compiler chunk, `src/compile-path.ts`,
 * does not carry the card's renderer and the catalogue's fix column it prints).
 */
export function compileUncachedWithoutErrorCard(
  source: string,
  opts: CompileOptions & { refused?: readonly Diagnostic[] },
  renderers: SheetRenderers,
  work?: CompileWork,
  // A pre-draw reader can reuse the same resolution for an edit check without adding a layer.
  layer?: (
    ...args: [...Parameters<StoreyLayer>, resolved: PlanResolution, plan: PlanNode]
  ) => ReturnType<StoreyLayer> | undefined,
  iso?: typeof toIso,
  walks?: CirculationWalks,
  words?: Captions,
  site?: SiteKeepReader,
  advice?: EditAdvice,
  keeps?: KeepMeasures,
  checks?: PluginChecks,
): CompileResult {
  // Per-call registry (built-ins + plugins) and runtime — fresh each compile, no
  // global mutation. Absent plugins/backend collapse to the built-in behavior.
  // Plugin-free compiles reuse the stable BUILTIN_REGISTRY so the parse/resolve
  // stage memos can hit across reparses (a fresh registry per call would defeat them).
  const registry = opts.plugins?.length ? createRegistry(opts.plugins) : BUILTIN_REGISTRY;
  const runtime: Runtime = { registry, backend: opts.backend, themes: opts.themes };
  const world = opts.world ?? NULL_WORLD;

  let parsed = parse(source, registry);
  // The parse is memoised, so it is copied and never added to.
  if (opts.refused?.length) parsed = { ...parsed, diagnostics: [...opts.refused, ...parsed.diagnostics] };
  const { plan, diagnostics: parseDiags } = parsed;

  // parse → link (resolve `import`s through the World — the one I/O phase) →
  // resolve (AST→IR, the single place semantics live) → render. `resolveAll` is the
  // level-aware resolve: one ResolvedPlan per `level` block (none → one plan, as before).
  const { linked, resolved } = resolveWritten(
    source,
    parsed,
    resolvedBy(registry, world, (a, r, w, unread) =>
      resolveAllWith(site, a, r, w, (unread && advice?.attachPosFix.unread) || advice?.attachPosFix, keeps, checks),
    ),
  );
  // A terrain no wall stands on yields to an error the stages report (parse, import, resolve; RM9.112,
  // RM9.124 (1)): any of them may have dropped the wall that stands on it, and they are the errors
  // `resolvePlan()` sees too. The errors only `compile()` adds below, from its options and budgets (a
  // pen, the drawing budget), do not suppress it, so both routes report the same.
  const all: Diagnostic[] = withoutTerrainMissOnError([
    ...parseDiags,
    ...(linked?.diagnostics ?? []),
    ...(resolved?.diagnostics ?? []),
  ]);
  // A `lineWeight` that comes from the compile options is held to the drawn-pen rule the
  // source's is; only the compile draws, so only the compile checks it.
  const storeys: readonly { ir: ResolvedPlan; level?: number; name?: string }[] = !resolved
    ? []
    : resolved.levels.length
      ? resolved.levels
      : [{ ir: resolved.ir }];
  const pen = plan && resolved ? apiLineWeightOutOfRange(plan, resolved.ir, storeys, opts, runtime) : undefined;
  if (pen) all.push(pen);
  const themeWord = plan ? unknownThemeDiagnostic(plan, runtime.themes) : undefined;
  if (themeWord) all.push(themeWord);
  const hasError = () => all.some((d) => d.severity === "error");
  let windowsUnchecked = false;
  let draw: ReturnType<StoreyLayer>["draw"];
  const room: DrawRoom = { units: 0 };
  // The drawing budget, before anything is drawn: estimated over every storey, and only for a
  // plan that would otherwise be drawn (an error already draws nothing).
  if (plan && resolved && !hasError()) {
    // Only the drawing explains paint. Keep resolve, describe and lint unchanged. Reserve at most
    // the ordinary diagnostic slots and one for the truncation marker across all storeys.
    for (const { ir } of storeys) {
      if (!site && uncheckedRoofWindows.has(ir)) windowsUnchecked = true;
      const hints = zoneFillHints.get(ir);
      if (!hints) continue;
      for (const [zone, file] of hints) {
        if (all.length > MAX_DIAGNOSTICS) break;
        all.push({
          severity: "warning",
          file,
          level: ir.level,
          span: zone.fillSpan ?? wordSpanOf(zone),
          ...(zone.fill
            ? {
                code: "W_ZONE_FILL_INSTANCE",
                message: "This fill has no effect where a placed instance used the name first",
                hints: ["Wrap `place` and any extra `outdoor` surfaces in a new filled zone."],
              }
            : {
                code: "W_ZONE_FILL_LABEL",
                message: "`fill` is the zone id and the colour is its label.",
                hints: [`Use a different unused id for each colour, e.g. \`zone west fill "${zone.label}"\`.`],
              }),
        });
      }
    }
    const extra = layer?.(storeys, plan.headerSpan, resolved, linked!.plan);
    const over = drawBudgetDiagnostic(storeys, registry, plan.headerSpan, extra?.units, room);
    if (over) all.push(over);
    else if (extra) {
      pushAll(all, extra.diagnostics);
      draw = extra.draw;
    }
  }
  // Warnings never block rendering; any error (or no plan) aborts with svg = "".
  // The Scene is built once and serialized to SVG; it is also exposed on the
  // result so consumers can target other backends (toDxf/toPdf) without re-resolving.
  // A multi-storey plan renders one page per storey, ascending — `svg`/`scene` are page 1
  // (the lowest level), so a level-unaware consumer still gets a complete drawing.
  let svg = "";
  let scene: Scene | undefined;
  let pages: CompilePage[] | undefined;
  let layerError: Diagnostic | undefined;
  // Optional ordering shares a work allowance across pages. Leave the drawing's
  // remaining strokes available to an overlay on the next storey.
  const orderRoom = { ...room };
  // The drawing's meter counts each storey against its own caps (`src/draw-meter.ts`).
  const metered = meterDraw(() => {
    if (!resolved || hasError()) return;
    const { ir, levels } = resolved;
    if (opts.view && iso) {
      // The opt-in axonometric. One drawing of the WHOLE building, so a
      // multi-storey plan yields no `pages` — its storeys are stacked into this one
      // Scene rather than issued as a set. `describe()`/`lint()` are untouched above and
      // never see the option.
      scene = iso(
        storeys.map((l) => drawnView(l.ir)),
        opts.view,
        opts,
        runtime,
      );
      svg = renderSvgWith(renderers, scene, opts);
      return;
    }
    const arrivals =
      levels.length && opts.overlays?.includes("circulation") ? walks?.arrivals(levels, DEFAULT_TOL) : undefined;
    // An accessible page with a building caption is not a function of its storey alone.
    const whole = opts.accessible && ir.accDescr === undefined && levels.length > 1;
    const captions = whole ? words?.storeys(levels) : undefined;
    const drawn = storeys.map(({ ir, level = 0, name }, i) => {
      if (levels.length) drawStorey(level);
      const scene = drawScene(
        ir,
        opts,
        runtime,
        work,
        renderers,
        arrivals?.get(level),
        captions?.[i],
        walks,
        words,
        true,
      );
      if (!whole) offerScene(ir, opts, runtime, scene);
      const past = TEXT_PAST_SHEET.get(scene);
      if (past)
        all.push({
          severity: "warning",
          code: "W_DRAWING_OVERFLOW",
          message: past,
          span: plan?.paperSpan,
          ...(levels.length ? { level } : {}),
        });
      if (!layerError)
        draw?.(
          i,
          scene,
          (error) => {
            layerError ??= error;
          },
          room,
          (warning) => all.push(warning),
        );
      const svg = layerError ? "" : renderSvgWith(renderers, scene, opts, orderRoom);
      return { level, ...(name !== undefined ? { name } : {}), svg, scene };
    });
    if (levels.length) pages = drawn;
    ({ scene, svg } = drawn[0]!);
  });
  if (work) work.openingTagTests += metered.used[1]!;
  // The room-label relocation the drawing counted, to where it stopped (`MAX_LABEL_WORK`), noted in
  // steps for `reroll()`, whose every proof compiles its twin again.
  analysis.current?.note(labelSteps(metered.used[3]!));
  if (metered.signal) {
    // Work the estimate cannot see crossed a storey's cap, or the whole compile's (card RM9.129), while
    // drawing: nothing is drawn or counted. Either way the storey being drawn is named; past the whole
    // compile's cap the message also says what the storeys before it counted.
    const { count, level, whole, prior } = metered.signal;
    const tags = count === 1;
    const what = `${["Joining the walls", "Placing the opening tags", "Cutting the walls where they cross"][count]}${level === undefined ? "" : ` of level ${level}`}`;
    const unit = tags ? "tests" : "units of work";
    const cap = [MAX_JOINERY_WORK, MAX_TAG_TESTS, MAX_JOINERY_SPLIT_WORK][count];
    const total = [MAX_JOINERY_WORK_TOTAL, MAX_TAG_TESTS_TOTAL, MAX_JOINERY_SPLIT_WORK_TOTAL][count];
    const fix = [
      "draw fewer walls over one another or fewer openings tens of metres wide, or draw a long curved wall as an `arc` or with fewer points",
      "or draw fewer tagged openings over one another",
      "or draw fewer walls over or across one another",
    ][count];
    all.push({
      severity: "error",
      message: whole
        ? `${what} takes the plan past ${total} ${unit}, the most one plan may take (the storeys before it took ${prior}); draw fewer storeys, or split this one or draw fewer ${tags ? "tagged openings" : "walls"} over one another${count === 0 ? " or fewer openings tens of metres wide" : ""} in it`
        : `${what} takes more than ${cap} ${unit}, the most one storey may take; split the storey, ${fix}`,
      code: "E_DRAWING_LIMIT",
      ...(plan?.headerSpan ? { span: plan.headerSpan } : {}),
      ...(level === undefined ? {} : { level }),
    });
  }
  if (layerError) all.push(layerError);
  if (metered.signal || layerError) {
    svg = "";
    scene = undefined;
    pages = undefined;
    if (work) Object.assign(work, newCompileWork());
  } else if (metered.stops.length > 0) {
    // The room-label relocation stopped at a cap (card RM9.178): the plan is drawn, the labels it had
    // not moved where they are drawn and the polygon labels it had not placed at their centroids. Noted at the plan header once for each storey that met a storey's
    // cap, and once for the plan's, at the first storey that met it, as `E_DRAWING_LIMIT` words them.
    let planNoted = false;
    for (const { level, whole, prior } of metered.stops) {
      if (whole && planNoted) continue;
      planNoted ||= whole;
      const what = `Moving the room labels${level === undefined ? "" : ` of level ${level}`} clear of what is drawn`;
      all.push({
        severity: "warning",
        message: whole
          ? `${what} takes the plan past ${MAX_LABEL_WORK_TOTAL} reads, the most one plan may take (the storeys before it took ${prior}); the labels not yet moved stay where they are drawn, as may those of the storeys after it; a polygon's label not yet placed stands at its centroid, and a piece's that does not fit there is left out. Draw fewer rooms, labelled polygons or storeys, or give the polygons fewer vertices`
          : `${what} takes more than ${MAX_LABEL_WORK} reads, the most one storey may take; the labels not yet moved stay where they are drawn; a polygon's label not yet placed stands at its centroid, and a piece's that does not fit there is left out. Draw fewer rooms or labelled polygons on the storey, give the polygons fewer vertices, or split the storey`,
        code: "W_LABEL_LIMIT",
        ...(plan?.headerSpan ? { span: plan.headerSpan } : {}),
        ...(level === undefined ? {} : { level }),
      });
    }
  }
  // Apply the diagnostic cap once, after the drawing and its layers have reported.
  // A truncated error still blocks rendering above and yields E_DIAGNOSTIC_LIMIT here; the layer's own
  // error is always kept.
  const diagnostics = capDiagnostics(all, source.length, false, layerError);
  advice?.publishFixes(source, linked?.plan, diagnostics, registry, world, resolved, (ast, spent) =>
    advice.resolveAllUnmemoisedWith(site, ast, registry, world, spent, advice.attachPosFix, keeps, checks),
  );
  // Preserve report order, then resolve each file's spans together so they share one line table.
  const errors: CompileError[] = [];
  const warnings: CompileError[] = [];
  const byFile = new Map<string | undefined, [CompileError, Span | undefined][]>();
  for (const [i, d] of diagnostics.entries()) {
    // Never mutate a report cached by the parser or resolver.
    if (!advice && d.fixes && needsEditAdvice(source, plan, d)) {
      const { fixes: _unused, ...report } = d;
      diagnostics[i] = report;
    }
    const { message, span, file, severity } = d;
    const out: CompileError = { message };
    (severity === "error" ? errors : warnings).push(out);
    let group = byFile.get(file);
    if (!group) {
      group = [];
      byFile.set(file, group);
    }
    group.push([out, span]);
  }
  for (const [file, group] of byFile) {
    // Never substitute the entry source for a missing module (e.g. a plugin report).
    const text = file === undefined ? source : linked?.modules?.get(file)?.src;
    for (const [out, span] of group) {
      if (span && text !== undefined) Object.assign(out, offsetToLineCol(text, span.start));
      if (file !== undefined) out.file = file;
    }
  }

  // `pages` is spread so a single-storey result has no such key at all (append-only).
  return {
    svg,
    errors,
    warnings,
    diagnostics,
    ast: plan,
    scene,
    ...(windowsUnchecked ? { windowsUnchecked } : {}),
    ...(pages ? { pages } : {}),
  };
}

/** Preserve self-contained edits in an embed. Without the editor's checks a
 * module offset, a token seam, a comment or a shared arc needs review. */
function needsEditAdvice(source: string, plan: PlanNode | undefined, d: Diagnostic): boolean {
  if (d.code === "E_ARC_RADIUS") return true;
  for (const fix of d.fixes ?? []) {
    if (fix.file !== undefined) return true;
    for (const edit of fix.edits) {
      const { start, end } = edit.span;
      if (/\w/.test(source.charAt(start - 1) + source.charAt(end))) return true;
      if (plan?.comments && coversComment(plan.comments, edit)) return true;
    }
  }
  return false;
}
