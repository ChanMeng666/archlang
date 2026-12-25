/**
 * The package's `toScene`: `scene-build.ts`'s, with the `circulation` overlay's drawer handed in. A module of
 * its own, so that the compile path (`src/compile-path.ts`), which imports `scene-build.ts`, holds no drawer.
 */
import type { ResolvedPlan } from "./ir.js";
import { circulationWalks } from "./overlays/circulation.js";
import { BUILTIN_RUNTIME, type Runtime } from "./registry.js";
import type { Scene } from "./scene.js";
import { toScene as sceneOf } from "./scene-build.js";
import type { CompileOptions } from "./types.js";

/** One storey drawn alone; see `toScene` in `scene-build.ts`, which this calls. */
export function toScene(plan: ResolvedPlan, opts: CompileOptions = {}, runtime: Runtime = BUILTIN_RUNTIME): Scene {
  return sceneOf(plan, opts, runtime, circulationWalks);
}
