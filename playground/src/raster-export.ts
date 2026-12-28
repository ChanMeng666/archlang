/** Save a blob directly. Only a raster export needs the browser's image and canvas code. */
import { levelFileName } from "./levels.js";

/**
 * Trigger a browser download of `blob` as `floorplan.<ext>` — or, when a storey of a
 * multi-storey plan is on screen, `floorplan.L<n>.<ext>`, which is the name
 * `arch compile -o floorplan.<ext>` gives that same page. `level` is `null` for every
 * single-storey plan, so the existing name is unchanged.
 */
export function saveBlob(blob: Blob, ext: string, level: number | null = null): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = levelFileName(`floorplan.${ext}`, level);
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Keep the drawing checks ahead of the rasterizer's first request. */
export async function svgToPng(svg: string): Promise<Blob> {
  return (await import("./raster-image.js")).svgToPng(svg);
}
