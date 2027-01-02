/**
 * The package's `toScene` (`src/index.ts`): `scene-plain.ts`'s, with the `circulation` overlay's drawer and
 * the words an accessible drawing is read aloud in (card RM7.1, `src/describe/spoken.ts`) handed in, as
 * `compile()` hands them. A module of its own, because the compile path (`src/compile-path.ts`) imports
 * `scene-build.ts` and must reach neither (`test/compile-path-intent.test.ts`); `scene-plain.ts`'s own
 * `toScene`, which the analysis calls, draws without the words.
 */
import { settleAnnotations } from "./annotation-settle.js";
import { SCENE_RENDERERS } from "./sheet-table-nodes.js";
import { captionsIn } from "./describe/caption.js";
import { SPOKEN } from "./describe/spoken.js";
import type { ResolvedPlan } from "./ir.js";
import { circulationWalks } from "./overlays/circulation.js";
import { BUILTIN_RUNTIME, type Runtime } from "./registry.js";
import type { Scene } from "./scene.js";
import { drawScene } from "./scene-build.js";
import type { CompileOptions } from "./types.js";

const RENDERERS = { ...SCENE_RENDERERS, place: settleAnnotations };

/** The captions `compile()` writes: in words (card RM7.1). */
const IN_WORDS = captionsIn(SPOKEN);

/**
 * Build the {@link Scene} for a resolved plan: `scene-plain.ts`'s `toScene`, whose notes on the
 * drawing budget and on a storey drawn alone apply, and with `accessible` its caption, with
 * `annotate` its `dims auto` figures, in the spoken form `compile()` gives them.
 */
export function toScene(plan: ResolvedPlan, opts: CompileOptions = {}, runtime: Runtime = BUILTIN_RUNTIME): Scene {
  return drawScene(plan, opts, runtime, undefined, RENDERERS, undefined, undefined, circulationWalks, IN_WORDS);
}
