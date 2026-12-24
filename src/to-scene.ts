/**
 * The package's `toScene`: {@link drawToScene} (`src/scene-build.ts`) with the circulation overlay's
 * drawer handed in. A module of its own, so that a build entry which never draws the overlay (the
 * playground's compiler chunk, `src/compile-path.ts`) reaches `scene-build.ts` without it.
 */
import type { ResolvedPlan } from "./ir.js";
import { circulationOverlayNodes } from "./overlays/circulation.js";
import { BUILTIN_RUNTIME, type Runtime } from "./registry.js";
import type { Scene } from "./scene.js";
import { toScene as drawToScene } from "./scene-build.js";
import type { CompileOptions } from "./types.js";

/** Lower a resolved plan to its Scene; see `src/scene-build.ts` for what it does not check. */
export function toScene(plan: ResolvedPlan, opts: CompileOptions = {}, runtime: Runtime = BUILTIN_RUNTIME): Scene {
  return drawToScene(plan, opts, runtime, circulationOverlayNodes);
}
