/**
 * The 3D preview's one way from a plan's source to its Mesh3D (card X5), apart from the DOM so a
 * Node test runs it exactly as the page does (`playground/test/glb-export.test.ts`): what the 3D
 * preview shows and what Download GLB writes both come from here.
 *
 * The page passes the package's adapter no options but the playground's `World` for a plan that may
 * `import` (the bundled library modules, libs.ts, card SR8.2; an import of anything else does not
 * resolve and the plan is refused, where the CLI reads imports from the file system); no `coreVersion` (a Scene3D
 * fact the GLB does not carry); the default curve tolerance; doors closed. The test proves that this
 * writes the CLI `build`'s bytes for every example the page can build.
 */
import type { World } from "archlang";
import { type AdaptResult, adaptPlan, buildMesh, type Mesh3D, type Scene3D } from "@chanmeng666/archlang-3d";

/**
 * The package's adapter over `source`, as the page calls it. `world` is the playground's World over
 * its bundled library modules (lib-world.ts, card SR8.2), which the page gives only for a source
 * that may `import`; every other source is adapted with no options, as the CLI test proves.
 */
export function adapt3d(source: string, world?: World): AdaptResult {
  return world ? adaptPlan(source, { world }) : adaptPlan(source);
}

/** The whole plan's Mesh3D (every storey, doors closed), as the page builds it. */
export function mesh3d(scene: Scene3D): Mesh3D {
  return buildMesh(scene);
}
