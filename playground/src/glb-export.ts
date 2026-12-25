/**
 * Share → Export → GLB (public-surfaces card X5; in the Share menu since card PG4): its own chunk,
 * loaded on the first click (actions.ts imports it dynamically, beside plan3d.ts), so glTF-Transform
 * never reaches the startup chunks or the 3D chunk.
 *
 * It writes the GLB the package's `archlang3d build plan.arch -o plan.glb` writes: the same
 * `writeGlb` over the same whole-plan Mesh3D (`plan3d.ts`). `playground/test/glb-export.test.ts`
 * holds the page's path to the CLI's bytes over the examples, and writes with `Math.random`
 * throwing, since the writer's library carries one (reached only when reading). The package
 * exports `writeGlb` from `./glb` (no Node) and `./node`; the writer is browser-agnostic
 * (glTF-Transform's `WebIO`), and the playground reads its module from source, as it reads the
 * rest of the package. What the browser cannot do is check it: the CLI
 * runs the Khronos glTF validator on every GLB it writes, a Node-only check the playground does not
 * load, and the button's note says so.
 */
import type { Mesh3D } from "@chanmeng666/archlang-3d";
import { writeGlb } from "../../packages/archlang-3d/src/glb/write.js";

/** The file name: the one `saveBlob` gives every other download of the plan, as a GLB. */
export const GLB_FILE_NAME = "floorplan.glb";

/** The GLB of `mesh`: the package's writer with its own generator, as `archlang3d build` writes. */
export function glbBytes(mesh: Mesh3D): Promise<Uint8Array> {
  return writeGlb(mesh);
}

/** Write the GLB of `mesh` and hand it to the browser as a download. */
export async function downloadGlb(mesh: Mesh3D): Promise<void> {
  const blob = new Blob([(await glbBytes(mesh)) as BlobPart], { type: "model/gltf-binary" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = GLB_FILE_NAME;
  a.click();
  URL.revokeObjectURL(a.href);
}

/**
 * Build the GLB of `source`'s whole plan with the 3D preview's own path (`plan3d.ts`, handed in so
 * this chunk carries no copy of it) and download it. Throws the reason for a plan the 3D package refuses.
 */
export async function downloadPlanGlb(
  plan3d: typeof import("./plan3d.js"),
  source: string,
  world: Parameters<typeof plan3d.adapt3d>[1],
): Promise<void> {
  const adapted = plan3d.adapt3d(source, world);
  if (!adapted.ok) throw new Error(`no 3D preview: ${adapted.refusal.message}`);
  await downloadGlb(plan3d.mesh3d(adapted.scene));
}
