/**
 * The public `toScene` (`src/index.ts`): {@link drawScene} with the words an accessible drawing is
 * read aloud in handed in (card RM7.1, `src/describe/spoken.ts`), as `compile()` hands them. A
 * module of its own because `src/scene-build.ts` is on the playground's compile path, which must
 * not reach those words (`test/compile-path-intent.test.ts`); `scene-build.ts`'s own `toScene`,
 * which the compiler's internals call, draws without them.
 */
import { SPOKEN } from "./describe/spoken.js";
import { BUILTIN_RUNTIME, type Runtime } from "./registry.js";
import type { ResolvedPlan } from "./ir.js";
import type { Scene } from "./scene.js";
import { drawScene } from "./scene-build.js";
import type { CompileOptions } from "./types.js";

/**
 * Build the {@link Scene} for a resolved plan: `scene-build.ts`'s `toScene`, whose notes on the
 * drawing budget and on a storey drawn alone apply, and with `accessible` its caption, with
 * `annotate` its `dims auto` figures, in the spoken form `compile()` gives them.
 */
export function toScene(plan: ResolvedPlan, opts: CompileOptions = {}, runtime: Runtime = BUILTIN_RUNTIME): Scene {
  return drawScene(plan, opts, runtime, undefined, undefined, undefined, SPOKEN);
}
