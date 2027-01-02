/**
 * `toScene` with no caption's words, for what reads a Scene and never prints one.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and `compile()` draws by `drawScene`.
 */
import { settleAnnotations } from "./annotation-settle.js";
import { SCENE_RENDERERS } from "./sheet-table-nodes.js";
import type { CompileOptions } from "./types.js";
import type { ResolvedPlan } from "./ir.js";
import { type Runtime, BUILTIN_RUNTIME } from "./registry.js";
import type { Scene } from "./scene.js";
import type { CirculationWalks } from "./overlays/circulation.js";
import { drawScene } from "./scene-build.js";
import { captionsIn } from "./describe/caption.js";

const RENDERERS = { ...SCENE_RENDERERS, place: settleAnnotations };
const WITH_IDS = captionsIn();

/**
 * Build the {@link Scene} for a resolved plan. The theme is merged + sanitized
 * once here and baked into node paint; it is also carried on the Scene for the
 * page chrome (north/scale/title). `opts.width` does not affect the Scene (it is
 * an SVG-only attribute) — only `opts.theme` participates.
 *
 * **`compile()` is the guarded entry point.** It refuses, before calling this, a plan whose
 * drawing is estimated past the drawing budget (`E_DRAWING_LIMIT`, `MAX_DRAW_UNITS`,
 * `src/draw-budget.ts`) and a `lineWeight` from the options whose pen leaves the modelling
 * range. This function applies neither: a caller who draws a resolved IR directly
 * (`toScene(resolve(ast).ir)`) takes that budget on, and 500 escalators at the tread cap
 * drawn this way make 1.1 million nodes and about 240 MB. Use `compile().scene`.
 *
 * One storey of a building, drawn alone, cannot know which stairs or lifts arrive on it, so its
 * `--overlay circulation` is walked as a storey no shaft reaches; `compile().pages` passes each
 * page the building's arriving runs (M.4), and is the page `describe()` measures.
 *
 * The package exports `src/to-scene.ts`'s `toScene`, this one with the `circulation` overlay's drawer
 * handed in: without `walks` that overlay is not drawn. The playground's compiler chunk holds neither
 * this file nor a drawer (RM9.500's rule: what the embed page never draws stays off its first load).
 */
export function toScene(
  plan: ResolvedPlan,
  opts: CompileOptions = {},
  runtime: Runtime = BUILTIN_RUNTIME,
  walks?: CirculationWalks,
): Scene {
  return drawScene(plan, opts, runtime, undefined, RENDERERS, undefined, undefined, walks, WITH_IDS);
}
