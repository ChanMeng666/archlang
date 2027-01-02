/**
 * `compileUncached`: one compile, uncached, with `onError: "svg"`'s error card: the pipeline's
 * result ({@link compileUncachedWithoutErrorCard}, `pipeline.ts`), with the card drawn into `svg`
 * when there is an error. `compile()` (`compile.ts`), `finish()`, the `reroll` proof and `impact`
 * call it. A module of its own (card 3.19): the card's renderer and the catalogue's fix column it
 * prints (`renderCompileErrorSvg`, `src/catalog-fix.ts`) are reached through this file alone, so a
 * build entry that never asks for the card (`src/compile-path.ts`, the playground's compiler chunk)
 * reaches neither; esbuild splits shared code by the files each entry reaches, not by the
 * functions it calls.
 */
import { SHEET_RENDERERS } from "./sheet-renderers.js";
import { renderCompileErrorSvg } from "./backends/error-svg.js";
import { circulationWalks } from "./overlays/circulation.js";
import { headroomLayer } from "./overlays/headroom.js";
import { woflvTableLayer } from "./overlays/woflv-table.js";
import type { CompileWork } from "./compile-work.js";
import { compileUncachedWithoutErrorCard, type StoreyLayer } from "./pipeline.js";
import type { CompileOptions, CompileResult } from "./types.js";
import { siteKeepReader } from "./keep-site.js";
import { WALL_ADVICE } from "./wall-advice.js";
import { KEEP_MEASURES } from "./keep-measure.js";
import { withPluginInput } from "./plugin-input.js";
import { PLUGIN_CHECKS } from "./plugin-shape-check.js";
import { toIso } from "./view/iso.js";
import { captionsIn } from "./describe/caption.js";
import { SPOKEN } from "./describe/spoken.js";

/** The captions `compile()` writes: in words (card RM7.1). */
const IN_WORDS = captionsIn(SPOKEN);

/**
 * One compile, uncached; `work`, when given, counts the drawing's work (see `compileWork`,
 * `pipeline.ts`). It is {@link compileUncachedWithoutErrorCard}'s result, with `onError: "svg"`'s
 * error card drawn into `svg` when there is an error (the card is drawn nowhere else), and with
 * `overlays: ["headroom"]`'s lines drawn over each storey's plan (RM9.74, `src/overlays/headroom.ts`;
 * drawn nowhere else either, and never over the deprecated `view`), and `overlays: ["woflv"]`'s table
 * after them (RM9.75, `src/overlays/woflv-table.ts`; likewise, and not with `drawingOnly`, which draws
 * no table). The deprecated `view`'s drawer is handed in from here too (RM9.447), and so are
 * the `circulation` overlay's and the captions of an accessible drawing, in words (card RM7.1,
 * `src/describe/spoken.ts`), and the reader of the site keeps (ADR 0038), so the compiler chunk carries none of them.
 */
export function compileUncached(
  source: string,
  opts: CompileOptions,
  work?: CompileWork,
  read?: (resolved: import("./ir.js").PlanResolution, plan: import("./ast.js").PlanNode) => void,
): CompileResult {
  const layers = opts.view
    ? []
    : [
        ...(opts.overlays?.includes("headroom") ? [headroomLayer] : []),
        // A table is sheet furniture, which `drawingOnly` leaves out.
        ...(opts.overlays?.includes("woflv") && !opts.drawingOnly ? [woflvTableLayer] : []),
      ];
  const layer = layers.length > 1 ? both(layers) : layers[0];
  const result = withPluginInput(opts.plugins, (plugins, refused) =>
    compileUncachedWithoutErrorCard(
      source,
      plugins === opts.plugins && !refused.length ? opts : { ...opts, plugins, refused },
      SHEET_RENDERERS,
      work,
      read
        ? (storeys, span, resolved, plan) => {
            read(resolved, plan);
            return layer?.(storeys, span);
          }
        : layer,
      toIso,
      circulationWalks,
      IN_WORDS,
      siteKeepReader,
      WALL_ADVICE,
      KEEP_MEASURES,
      PLUGIN_CHECKS,
    ),
  );
  if (result.errors.length > 0 && opts.onError === "svg") {
    // Opt-in only: a broken plan yields a self-describing error card instead of
    // a blank. Default (no `onError`) leaves `svg === ""`, byte-identical to the
    // historical behavior. Errors/warnings/diagnostics are untouched.
    result.svg = renderCompileErrorSvg(source, result.diagnostics);
  }
  return result;
}

/** Several {@link StoreyLayer}s as one: their units summed, their diagnostics in order, each drawn in turn. */
function both(layers: readonly StoreyLayer[]): StoreyLayer {
  return (storeys, span) => {
    const each = layers.map((l) => l(storeys, span));
    return {
      units: each.reduce((n, e) => n + e.units, 0),
      diagnostics: each.flatMap((e) => e.diagnostics),
      ...(each.every((e) => e.draw)
        ? {
            draw: (i, scene, onError, room, warn) => {
              for (const e of each) e.draw!(i, scene, onError, room, warn);
            },
          }
        : {}),
    };
  };
}
